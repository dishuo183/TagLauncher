// ============================================================================
// lib/searchPinyin.ts — 搜索拼音方案（全拼 / 小鹤双拼）
// ============================================================================
// 后端搜索索引在重建时读取 app_meta 的 `search.pinyin_scheme`（键与后端共用常量）；
// 前端高亮需要同步值，因此同时写入 localStorage 并在模块内缓存，变更时通知订阅组件重渲染。

export type SearchPinyinScheme = "full" | "xiaohe";

export const SEARCH_PINYIN_SCHEME_SETTING = "search.pinyin_scheme";
const STORAGE_KEY = "taglauncher.search_pinyin_scheme";

export const SEARCH_PINYIN_OPTIONS: { value: SearchPinyinScheme; label: string }[] = [
  { value: "full", label: "全拼" },
  { value: "xiaohe", label: "小鹤双拼" },
];

export function parseSearchPinyinScheme(value: string | null | undefined): SearchPinyinScheme {
  return value === "xiaohe" ? "xiaohe" : "full";
}

function readInitial(): SearchPinyinScheme {
  try {
    return parseSearchPinyinScheme(localStorage.getItem(STORAGE_KEY));
  } catch {
    return "full";
  }
}

let current: SearchPinyinScheme = readInitial();
const listeners = new Set<() => void>();

export function getSearchPinyinScheme(): SearchPinyinScheme {
  return current;
}

/** 设置当前方案（同步 localStorage 并通知高亮组件）；非法/空值回退为全拼。 */
export function setSearchPinyinScheme(value: string | null | undefined): void {
  const next = parseSearchPinyinScheme(value);
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // 隐私模式或配额不足时仅内存生效
  }
  for (const listener of listeners) listener();
}

export function subscribeSearchPinyinScheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
