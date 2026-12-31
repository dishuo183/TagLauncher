// ============================================================================
// lib/doublePinyin.ts — 小鹤双拼音节编码（与 src-tauri/src/search/pinyin.rs 的 xiaohe_code 对齐）
// ============================================================================
// 输入为 pinyin-pro 输出的单个完整拼音音节（无声调，可能含 ü），输出两键小鹤码；
// 无法识别的音节（m / ng 等叹词）返回 null，由调用方原样保留。

const ZERO_INITIAL: Record<string, string> = {
  a: "aa",
  e: "ee",
  o: "oo",
  ang: "ah",
  eng: "eg",
  ai: "ai",
  an: "an",
  ao: "ao",
  ei: "ei",
  en: "en",
  er: "er",
  ou: "ou",
};

const FINAL_KEYS: Record<string, string> = {
  a: "a",
  o: "o",
  uo: "o",
  e: "e",
  ai: "d",
  ei: "w",
  ao: "c",
  ou: "z",
  an: "j",
  en: "f",
  ang: "h",
  eng: "g",
  er: "r",
  i: "i",
  ia: "x",
  ua: "x",
  ie: "p",
  iao: "n",
  iu: "q",
  ian: "m",
  in: "b",
  iang: "l",
  uang: "l",
  ing: "k",
  uai: "k",
  iong: "s",
  ong: "s",
  u: "u",
  ui: "v",
  uan: "r",
  un: "y",
  "ü": "v",
  "üe": "t",
  "üan": "r",
  "ün": "y",
};

const INITIALS = "bpmfdtnlgkhjqxrzcsyw";

export function xiaoheCode(syllable: string): string | null {
  const zero = ZERO_INITIAL[syllable];
  if (zero !== undefined) return zero;

  let initial: string;
  let rest: string;
  if (syllable.startsWith("zh")) {
    initial = "v";
    rest = syllable.slice(2);
  } else if (syllable.startsWith("ch")) {
    initial = "i";
    rest = syllable.slice(2);
  } else if (syllable.startsWith("sh")) {
    initial = "u";
    rest = syllable.slice(2);
  } else if (syllable.length >= 1 && INITIALS.includes(syllable[0])) {
    initial = syllable[0];
    rest = syllable.slice(1);
  } else {
    return null;
  }
  if (!rest) return null;

  let fin = rest;
  if ("jqxy".includes(initial)) {
    // j/q/x/y 后的 u（居/去/需/鱼）按 U 键，不当作 ü；只有 pinyin-pro 输出的带点 ü 落 V/T 键
    if (fin === "ue") fin = "üe";
    else if (fin === "uan") fin = "üan";
    else if (fin === "un") fin = "ün";
  }
  const key = FINAL_KEYS[fin];
  if (key === undefined) return null;
  return `${initial}${key}`;
}
