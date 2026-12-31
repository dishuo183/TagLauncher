//! 汉字转拼音（搜索专用）：复刻 pinyin-pro 3.29.5 在搜索里用到的两种调用，
//! 结果须与旧前端实现逐字一致（对照语料 tests/fixtures/pinyin_corpus.json）：
//! - `full`：`pinyin(v, { toneType: "none", type: "array" }).join("")`
//! - `initials`：`pinyin(v, { pattern: "first", toneType: "none", type: "array" }).join("")`
//!
//! 算法同 pinyin-pro（MIT, Copyright (c) zh-lx）：多字词按最大概率分词
//! （Aho-Corasick 命中 + 自后向前 DP，姓氏词典关闭），未落在多字词里的字逐字取第一读音，
//! 「了」在句首/非汉字后读 liao、「々」重复前字读音。词典数据见 pinyin_data.txt
//! （scripts/search-corpus/export-pinyin-data.mjs 导出，已去声调）。

use std::collections::HashMap;
use std::sync::OnceLock;

use super::engine::{js_space, normalize};

const DATA: &str = include_str!("pinyin_data.txt");
/// pinyin-pro Probability.Unknown：未成词的单字
const PROB_UNKNOWN: f64 = 1e-13;

struct Word {
    /// 逐字读音（已去调），与词的字数相同
    syllables: Vec<&'static str>,
    probability: f64,
}

struct Dict {
    chars: HashMap<char, &'static str>,
    words: HashMap<&'static str, Word>,
    max_word_chars: usize,
}

fn dict() -> &'static Dict {
    static DICT: OnceLock<Dict> = OnceLock::new();
    DICT.get_or_init(|| {
        let mut chars = HashMap::with_capacity(22_000);
        let mut words = HashMap::with_capacity(4_500);
        let mut max_word_chars = 0;
        let mut section = "";
        for line in DATA.lines() {
            if line.is_empty() || line.starts_with('#') {
                continue;
            }
            if line.starts_with('[') {
                section = line;
                continue;
            }
            let mut cols = line.split('\t');
            let key = cols.next().unwrap_or_default();
            let value = cols.next().unwrap_or_default();
            if section == "[chars]" {
                if let Some(c) = key.chars().next() {
                    chars.insert(c, value);
                }
            } else {
                let probability = cols
                    .next()
                    .and_then(|p| p.parse().ok())
                    .unwrap_or(PROB_UNKNOWN);
                max_word_chars = max_word_chars.max(key.chars().count());
                words.insert(
                    key,
                    Word {
                        syllables: value.split(' ').collect(),
                        probability,
                    },
                );
            }
        }
        Dict {
            chars,
            words,
            max_word_chars,
        }
    })
}

/// 预热词典（启动后台调用，避免首个搜索承担解析耗时）。
pub fn warm_up() {
    dict();
}

/// 每个字的读音（未识别为汉字的保留原字符，`is_zh=false`）。
struct Syllable {
    text: String,
    is_zh: bool,
}

#[derive(Clone, Copy)]
struct Dp {
    probability: f64,
    decimal: i32,
    /// 以此处开始的多字词：(起点, 字数)
    word: Option<(usize, usize)>,
    next: usize,
}

/// pinyin-pro getMaxProbability：decimal 小者胜；相等时概率严格更大者胜，否则取后来者。
fn better(a: Option<Dp>, b: Dp) -> Dp {
    match a {
        None => b,
        Some(a) if a.decimal < b.decimal => a,
        Some(a) if a.decimal == b.decimal => {
            if a.probability > b.probability {
                a
            } else {
                b
            }
        }
        Some(_) => b,
    }
}

fn check_decimal(dp: &mut Dp) {
    if dp.probability < 1e-300 {
        dp.probability *= 1e300;
        dp.decimal += 1;
    }
}

/// 最大概率分词：返回选中的多字词 (起点, 字数)，按起点升序。
fn segment(chars: &[char]) -> Vec<(usize, usize)> {
    let d = dict();
    let n = chars.len();
    // AC 命中序：终点升序；同一终点内由长到短
    let mut matches: Vec<(usize, usize, f64)> = Vec::new();
    let mut key = String::new();
    for end in 0..n {
        let longest = d.max_word_chars.min(end + 1);
        for len in (2..=longest).rev() {
            let start = end + 1 - len;
            key.clear();
            key.extend(&chars[start..=end]);
            if let Some(w) = d.words.get(key.as_str()) {
                matches.push((start, len, w.probability));
            }
        }
    }
    if matches.is_empty() {
        return Vec::new();
    }
    let terminal = Dp {
        probability: 1.0,
        decimal: 0,
        word: None,
        next: n,
    };
    let mut dp: Vec<Option<Dp>> = vec![None; n];
    let mut idx = matches.len();
    for i in (0..n).rev() {
        let suffix = if i + 1 >= n {
            terminal
        } else {
            dp[i + 1].expect("dp filled")
        };
        let next = if suffix.word.is_some() {
            i + 1
        } else {
            suffix.next
        };
        while idx > 0 && matches[idx - 1].0 + matches[idx - 1].1 - 1 == i {
            let (start, len, probability) = matches[idx - 1];
            let mut cur = Dp {
                probability: probability * suffix.probability,
                decimal: suffix.decimal,
                word: Some((start, len)),
                next,
            };
            check_decimal(&mut cur);
            dp[start] = Some(better(dp[start], cur));
            idx -= 1;
        }
        let mut single = Dp {
            probability: PROB_UNKNOWN * suffix.probability,
            decimal: 0,
            word: None,
            next,
        };
        check_decimal(&mut single);
        dp[i] = Some(better(dp[i], single));
    }
    let mut out = Vec::new();
    let mut i = 0;
    while i < n {
        let item = dp[i].expect("dp filled");
        if let Some(w) = item.word {
            out.push(w);
        }
        i = item.next;
    }
    out
}

fn single_char(chars: &[char], i: usize, has_repeat_mark: bool) -> &'static str {
    let d = dict();
    let cur = chars[i];
    let pre = if i > 0 { Some(chars[i - 1]) } else { None };
    let pre_known = pre.and_then(|p| d.chars.get(&p).copied());
    if has_repeat_mark && cur == '々' {
        return pre_known.unwrap_or("tong");
    }
    if cur == '了' && pre_known.is_none() {
        return "liao";
    }
    d.chars.get(&cur).copied().unwrap_or("")
}

fn syllables(text: &str) -> Vec<Syllable> {
    let d = dict();
    let chars: Vec<char> = text.chars().collect();
    let words = segment(&chars);
    let has_repeat_mark = chars.contains(&'々');
    let mut out = Vec::with_capacity(chars.len());
    let mut w = 0;
    let mut i = 0;
    while i < chars.len() {
        if let Some(&(start, len)) = words.get(w) {
            if start == i {
                let key: String = chars[start..start + len].iter().collect();
                let word = &d.words[key.as_str()];
                for j in 0..len {
                    out.push(Syllable {
                        text: word.syllables.get(j).copied().unwrap_or("").to_string(),
                        is_zh: true,
                    });
                }
                i += len;
                w += 1;
                continue;
            }
        }
        let py = single_char(&chars, i, has_repeat_mark);
        if py.is_empty() {
            out.push(Syllable {
                text: chars[i].to_string(),
                is_zh: false,
            });
        } else {
            out.push(Syllable {
                text: py.to_string(),
                is_zh: true,
            });
        }
        i += 1;
    }
    out
}

/// 全拼（无声调、无分隔）：非汉字原样保留。
pub fn full(text: &str) -> String {
    syllables(text).into_iter().map(|s| s.text).collect()
}

/// 首字母：汉字取读音首字母，非汉字原样保留。
pub fn initials(text: &str) -> String {
    syllables(text)
        .into_iter()
        .map(|s| {
            if s.is_zh {
                s.text.chars().next().map(String::from).unwrap_or_default()
            } else {
                s.text
            }
        })
        .collect()
}

/// 一次分词同时得到全拼与首字母。
pub fn full_and_initials(text: &str) -> (String, String) {
    let mut full = String::new();
    let mut initials = String::new();
    for s in syllables(text) {
        if s.is_zh {
            if let Some(c) = s.text.chars().next() {
                initials.push(c);
            }
        } else {
            initials.push_str(&s.text);
        }
        full.push_str(&s.text);
    }
    (full, initials)
}

/// 搜索拼音方案：全拼（默认）或小鹤双拼。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Scheme {
    #[default]
    Full,
    Xiaohe,
}

/// 设置表 `app_meta` 中保存搜索拼音方案的 key（前端设置面板与索引构建共用）。
pub const SCHEME_SETTING_KEY: &str = "search.pinyin_scheme";

impl Scheme {
    pub fn parse(value: &str) -> Self {
        match value {
            "xiaohe" => Scheme::Xiaohe,
            _ => Scheme::Full,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Scheme::Full => "full",
            Scheme::Xiaohe => "xiaohe",
        }
    }
}

/// 小鹤双拼：把一个完整拼音音节（如 `shui` / `lüe` / `ang`）编码为两键码。
/// 规则来自小鹤官方（flypy）与 Rime double_pinyin_flypy：
/// - 声母 `zh/ch/sh` → `v/i/u`，其余声母取本键；`j/q/x/y` 的 `u` 类韵母按 ü 处理，`ü` 落 `v` 键；
/// - 韵母键：iu=q ei=w uan=r ue=t un=y uo=o ie=p ong/iong=s ai=d en=f eng=g ang=h an=j
///   ing/uai=k iang/uang=l ou=z ia/ua=x ao=c ui=v in=b iao=n ian=m；
/// - 零声母（a/o/e 起）：单字母双写（a→aa）、双字母保持全拼（an→an、ai→ai）、ang/eng → ah/eg。
/// 无法识别的音节（如 `m`/`ng` 等叹词）返回 `None`，由调用方原样保留。
pub fn xiaohe_code(syllable: &str) -> Option<String> {
    match syllable {
        "a" => return Some("aa".into()),
        "e" => return Some("ee".into()),
        "o" => return Some("oo".into()),
        "ang" => return Some("ah".into()),
        "eng" => return Some("eg".into()),
        "ai" | "an" | "ao" | "ei" | "en" | "er" | "ou" => return Some(syllable.to_string()),
        _ => {}
    }
    let (initial, rest) = if let Some(r) = syllable.strip_prefix("zh") {
        ('v', r)
    } else if let Some(r) = syllable.strip_prefix("ch") {
        ('i', r)
    } else if let Some(r) = syllable.strip_prefix("sh") {
        ('u', r)
    } else {
        let mut it = syllable.chars();
        let c = it.next()?;
        if !matches!(
            c,
            'b' | 'p' | 'm' | 'f' | 'd' | 't' | 'n' | 'l' | 'g' | 'k' | 'h' | 'j' | 'q' | 'x'
                | 'r' | 'z' | 'c' | 's' | 'y' | 'w'
        ) {
            return None;
        }
        (c, it.as_str())
    };
    if rest.is_empty() {
        return None;
    }
    let fin = match (initial, rest) {
        // 注意：j/q/x/y 后的 `u`（居/去/需/鱼）在小鹤里按 U 键输入，不能当作 ü→v；
        // 只有 pinyin-pro 输出的带点 ü（女 nü / 绿 lü / 略 lüe）落 V/T 键。
        ('j' | 'q' | 'x' | 'y', "ue") => "üe",
        ('j' | 'q' | 'x' | 'y', "uan") => "üan",
        ('j' | 'q' | 'x' | 'y', "un") => "ün",
        _ => rest,
    };
    let key = match fin {
        "a" => 'a',
        "o" | "uo" => 'o',
        "e" => 'e',
        "ai" => 'd',
        "ei" => 'w',
        "ao" => 'c',
        "ou" => 'z',
        "an" => 'j',
        "en" => 'f',
        "ang" => 'h',
        "eng" => 'g',
        "er" => 'r',
        "i" => 'i',
        "ia" | "ua" => 'x',
        "ie" => 'p',
        "iao" => 'n',
        "iu" => 'q',
        "ian" => 'm',
        "in" => 'b',
        "iang" | "uang" => 'l',
        "ing" | "uai" => 'k',
        "iong" | "ong" => 's',
        "u" => 'u',
        "ui" => 'v',
        "uan" => 'r',
        "un" => 'y',
        "ü" => 'v',
        "üe" => 't',
        "üan" => 'r',
        "ün" => 'y',
        _ => return None,
    };
    Some(format!("{initial}{key}"))
}

/// 供搜索索引使用的派生结果：
/// - `full` / `initials` 为归一化（trim + 小写）后的拼音串与首字母；
///   `Scheme::Full` 时 `full` 是全拼；`Scheme::Xiaohe` 时每个汉字音节替换为小鹤两键码（非汉字原样保留）；
/// - `full_han_starts` / `initials_han_starts` 为其中每个汉字音节起始处的字节偏移（升序去重，不含 0），
///   用于「拼音前缀从任意汉字词首起匹配」——例如 `29-玻璃水导流嘴` 的 `bo` / `boli` / `shuidao`。
pub struct Derived {
    pub full: String,
    pub initials: String,
    pub full_han_starts: Vec<u32>,
    pub initials_han_starts: Vec<u32>,
}

/// 归一化串中某前缀位置对应的字节偏移：前导空白被 normalize 裁掉，其余按小写后的长度计。
fn normalized_prefix_len(raw_prefix: &str) -> usize {
    raw_prefix.trim_start_matches(js_space).to_lowercase().len()
}

pub fn derived(text: &str) -> Derived {
    derived_with_scheme(text, Scheme::Full)
}

pub fn derived_with_scheme(text: &str, scheme: Scheme) -> Derived {
    let list = syllables(text);
    let mut raw_full = String::new();
    let mut raw_initials = String::new();
    let mut full_marks: Vec<usize> = Vec::new();
    let mut initials_marks: Vec<usize> = Vec::new();
    for s in &list {
        if s.is_zh {
            if !raw_full.is_empty() {
                full_marks.push(raw_full.len());
            }
            if !raw_initials.is_empty() {
                initials_marks.push(raw_initials.len());
            }
        }
        match scheme {
            Scheme::Full => raw_full.push_str(&s.text),
            Scheme::Xiaohe if s.is_zh => match xiaohe_code(&s.text) {
                Some(code) => raw_full.push_str(&code),
                None => raw_full.push_str(&s.text),
            },
            Scheme::Xiaohe => raw_full.push_str(&s.text),
        }
        if s.is_zh {
            if let Some(c) = s.text.chars().next() {
                raw_initials.push(c);
            }
        } else {
            raw_initials.push_str(&s.text);
        }
    }
    let full = normalize(&raw_full);
    let initials = normalize(&raw_initials);
    let to_offsets = |marks: &[usize], raw: &str| -> Vec<u32> {
        let mut out: Vec<u32> = marks
            .iter()
            .map(|&pos| normalized_prefix_len(&raw[..pos]) as u32)
            .filter(|&off| off > 0)
            .collect();
        out.sort_unstable();
        out.dedup();
        out
    };
    let full_han_starts = to_offsets(&full_marks, &raw_full);
    let initials_han_starts = to_offsets(&initials_marks, &raw_initials);
    Derived {
        full,
        initials,
        full_han_starts,
        initials_han_starts,
    }
}
