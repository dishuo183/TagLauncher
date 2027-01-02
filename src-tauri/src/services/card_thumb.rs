//! 卡片缩略图（大图标视图性能优化）：
//! 右键「设置缩略图」的自定义图标与图片对象此前直接以原图（≥1000px、可达数 MB）经
//! asset:// 交给 WebView 解码；大图标视图同屏数十张时解码位图可达数百 MB，办公机
//! 集成显卡下滚动卡顿、行滚出视口卸载后回滚还要重新解码。这里把源图统一降采样为
//! ≤320px JPEG 落盘 `Save/item-icons/thumbs/`，取数时零 IO 命中目录索引直出
//! `card_thumb_path`，前端 `immediateItemVisual` 优先显示小图：
//! - `update_item_icon` 设置缩略图时同步生成（命令已移到工作线程）；
//! - `warm_card_thumbs` 启动后台对存量补齐（4 路常驻 STA 池并行，全部已缓存时空转返回 0）；
//! - 生成失败或云盘占位源跳过，前端回退原图显示（与旧行为一致）。
//! 缩略图文件名只依赖源路径哈希：用户缩略图为静态图片，内容被原位替换时右键重设一次即可刷新。

#[cfg(any(target_os = "windows", target_os = "macos"))]
use std::path::{Path, PathBuf};
use tauri::AppHandle;

/// 缩略图最长边：覆盖大图标视图 168–252px 网格在 2x DPI 下的显示尺寸
/// （Windows 侧 GDI+ 链路用 `shell_thumbnail::CARD_THUMB_EDGE` 同值）。
#[cfg(target_os = "macos")]
const CARD_THUMB_EDGE: i32 = 320;

/// 源路径 → 缩略图文件名（跨版本确定性 FNV-1a，与 `icon_service::item_cache_key` 同风格；
/// 仅依赖路径文本本身，不含 mtime——静态缩略图内容替换可手动重设刷新）。
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn thumb_file_name(source_path: &str) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in source_path.bytes() {
        let norm = if b == b'/' {
            b'\\'
        } else {
            b.to_ascii_lowercase()
        };
        h ^= u64::from(norm);
        h = h.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{h:016x}-ct.jpg")
}

/// 卡片缩略图的展示源：自定义图标（设置缩略图）优先，图片对象用本体路径。
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn thumb_source<'a>(
    icon_path: Option<&'a str>,
    item_type: &str,
    item_path: &'a str,
) -> Option<&'a str> {
    icon_path
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| (item_type == "image").then_some(item_path))
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn thumbs_dir(app: &AppHandle) -> Option<PathBuf> {
    let dir = crate::services::icon_service::resolve_cache_dir(app)?.join("thumbs");
    let _ = std::fs::create_dir_all(&dir);
    Some(dir)
}

#[cfg(any(target_os = "windows", target_os = "macos"))]
fn thumb_path(app: &AppHandle, source_path: &str) -> Option<PathBuf> {
    thumbs_dir(app).map(|dir| dir.join(thumb_file_name(source_path)))
}

/// 取不到就同步生成（走常驻 STA/GDI+ 池，单张办公机约 20–80ms）。成功后把文件名记入
/// icon_service 的目录索引，随后的分页直出立即可命中。
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn ensure_thumb_file(app: &AppHandle, source_path: &str) -> Option<String> {
    if !Path::new(source_path).is_absolute() {
        return None;
    }
    let path = thumb_path(app, source_path)?;
    if path.is_file() {
        return Some(path.to_string_lossy().into_owned());
    }
    match generate_thumb_file(source_path, &path) {
        Ok(()) => {
            let name = thumb_file_name(source_path);
            crate::services::icon_service::record_cached_file(&name);
            Some(path.to_string_lossy().into_owned())
        }
        Err(error) => {
            log::warn!("[card-thumb] 缩略图生成失败 ({source_path}): {error}");
            None
        }
    }
}

#[cfg(target_os = "windows")]
fn generate_thumb_file(source_path: &str, output: &Path) -> Result<(), String> {
    crate::services::shell_thumbnail::save_image_jpeg_thumb(source_path, output)
}

#[cfg(target_os = "macos")]
fn generate_thumb_file(source_path: &str, output: &Path) -> Result<(), String> {
    let tmp = crate::extensions::fs_util::unique_sibling_temp_path(output);
    let status = std::process::Command::new("/usr/bin/sips")
        .args([
            "-s",
            "format",
            "jpeg",
            "-Z",
            &CARD_THUMB_EDGE.to_string(),
        ])
        .arg(source_path)
        .arg("--out")
        .arg(&tmp)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() && tmp.is_file() {
        std::fs::rename(&tmp, output).map_err(|e| {
            let _ = std::fs::remove_file(&tmp);
            e.to_string()
        })?;
        Ok(())
    } else {
        let _ = std::fs::remove_file(&tmp);
        Err("sips 缩略图生成失败".into())
    }
}

/// 启动后台补齐库内全部卡片缩略图（自定义图标 + 图片对象），返回新生成张数。
/// 4 路并行跑在常驻 STA 池上（命令本身在工作线程，不占 UI）；退出期间静默停止。
#[cfg(any(target_os = "windows", target_os = "macos"))]
pub fn warm_missing_thumbs(app: &AppHandle, sources: &[String]) -> usize {
    if sources.is_empty() {
        return 0;
    }
    let Some(dir) = thumbs_dir(app) else {
        return 0;
    };
    // 先一遍 stat 过滤已缓存的，其余交给 STA 池并行生成（同输出路径自动去重）
    let pending: Vec<(&str, PathBuf)> = sources
        .iter()
        .filter_map(|src| {
            let path = dir.join(thumb_file_name(src));
            (!path.is_file()).then_some((src.as_str(), path))
        })
        .collect();
    if pending.is_empty() {
        return 0;
    }
    let next = std::sync::atomic::AtomicUsize::new(0);
    let generated = std::sync::atomic::AtomicUsize::new(0);
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| loop {
                let index = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let Some((source, path)) = pending.get(index) else {
                    break;
                };
                if crate::lifecycle::is_shutting_down() {
                    break;
                }
                if generate_thumb_file(source, path).is_ok() {
                    crate::services::icon_service::record_cached_file(&thumb_file_name(source));
                    generated.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                }
            });
        }
    });
    generated.load(std::sync::atomic::Ordering::Relaxed)
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
pub fn warm_missing_thumbs(_app: &AppHandle, _sources: &[String]) -> usize {
    0
}

#[cfg(all(test, any(target_os = "windows", target_os = "macos")))]
mod tests {
    use super::{thumb_file_name, thumb_source};

    #[test]
    fn thumb_name_is_deterministic_and_path_case_insensitive() {
        let a = thumb_file_name("D:\\Pic\\Cover.JPG");
        let b = thumb_file_name("d:/pic/cover.jpg");
        assert_eq!(a, b, "同一路径不同分隔符/大小写必须命中同一缩略图");
        assert!(a.ends_with("-ct.jpg"));
        assert_ne!(a, thumb_file_name("D:\\Pic\\Other.jpg"));
    }

    #[test]
    fn thumb_source_prefers_custom_icon_then_image_self() {
        assert_eq!(thumb_source(Some(" D:/a.jpg "), "exe", "D:/b.exe"), Some("D:/a.jpg"));
        assert_eq!(thumb_source(Some("   "), "image", "D:/p.png"), Some("D:/p.png"));
        assert_eq!(thumb_source(None, "image", "D:/p.png"), Some("D:/p.png"));
        assert_eq!(thumb_source(None, "exe", "D:/b.exe"), None);
        assert_eq!(thumb_source(Some(""), "image", "  "), None);
    }
}
