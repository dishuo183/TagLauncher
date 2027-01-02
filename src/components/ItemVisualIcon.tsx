import { useState, useEffect, useMemo, useRef } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  AppWindow,
  File,
  FileAudio,
  FileCode,
  FileImage,
  FileText,
  Film,
  Folder,
  SquareTerminal,
  type LucideIcon,
} from "lucide-react";
import type { ItemWithTags } from "../types";
import { getTypeLabel } from "../lib/itemUtils";
import { useItemVisual } from "../hooks/useItemVisual";
import { useScrollSettled } from "../lib/scrollActivity";

const FALLBACK_ICONS: Record<string, LucideIcon> = {
  folder: Folder,
  image: FileImage,
  audio: FileAudio,
  video: Film,
  text: FileText,
  exe: AppWindow,
  bat: SquareTerminal,
  ps1: FileCode,
};

export function ItemVisualIcon({ item, emojiClass, imageClass }: { item: ItemWithTags; emojiClass: string; imageClass: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const iconPath = useItemVisual(item);

  // 图标路径不变时复用同一资源 URL，避免大列表每次渲染重复做路径转换
  const imageSrc = useMemo(
    () => (iconPath ? convertFileSrc(iconPath.replace(/\\/g, "/")) : null),
    [iconPath],
  );

  useEffect(() => {
    setImageFailed(false);
  }, [iconPath]);

  // 方案 C：快速滚动期间新挂载的封面延迟到停稳后再起载（先渲染类型占位图标）；
  // 已显示的图片保留在 shownRef，不回退、不闪烁。停稳瞬间 overscan 行一起解码小图。
  const settled = useScrollSettled();
  const shownRef = useRef<string | null>(null);
  if (settled && imageSrc) shownRef.current = imageSrc;
  const shown = settled ? imageSrc : shownRef.current;

  if (shown && !imageFailed) {
    return (
      <img
        src={shown}
        alt={`${item.name} 缩略图`}
        className={imageClass}
        decoding="async"
        onError={() => setImageFailed(true)}
        draggable={false}
      />
    );
  }
  return <ItemTypeIcon item={item} emojiClass={emojiClass} />;
}

/** 只按类型画图标，不取缩略图（快速窗前 N 条之外的行用它，不发 IPC）。 */
export function ItemTypeIcon({ item, emojiClass }: { item: ItemWithTags; emojiClass: string }) {
  const FallbackIcon = FALLBACK_ICONS[item.type] ?? File;
  return (
    <FallbackIcon
      className={`h-[1em] w-[1em] text-[var(--accent-primary)] ${emojiClass}`}
      strokeWidth={1.65}
      role="img"
      aria-label={`${getTypeLabel(item.type)}图标`}
    />
  );
}
