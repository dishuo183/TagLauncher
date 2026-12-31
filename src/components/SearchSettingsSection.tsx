import { useEffect, useState } from "react";
import * as db from "../lib/db";
import { showToast } from "../lib/toast";
import {
  SEARCH_PINYIN_OPTIONS,
  SEARCH_PINYIN_SCHEME_SETTING,
  getSearchPinyinScheme,
  setSearchPinyinScheme,
} from "../lib/searchPinyin";
import { SelectMenu } from "./SelectMenu";

/** 设置 → 搜索：拼音搜索方案（全拼 / 小鹤双拼）。写入 app_meta 后主窗、快速窗与 tl 共享。 */
export function SearchSettingsSection() {
  const [scheme, setScheme] = useState(() => getSearchPinyinScheme());

  useEffect(() => {
    let cancelled = false;
    void db
      .getSetting(SEARCH_PINYIN_SCHEME_SETTING)
      .then((value) => {
        if (cancelled || !value) return;
        setSearchPinyinScheme(value);
        setScheme(getSearchPinyinScheme());
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChange = (value: string) => {
    setSearchPinyinScheme(value);
    setScheme(getSearchPinyinScheme());
    void db.setSetting(SEARCH_PINYIN_SCHEME_SETTING, getSearchPinyinScheme()).catch((error) => {
      showToast(`保存拼音搜索方案失败：${error instanceof Error ? error.message : String(error)}`, "error");
    });
  };

  return (
    <section aria-labelledby="settings-search-title">
      <h3 id="settings-search-title" className="text-lg font-semibold text-[var(--text-primary)]">
        搜索
      </h3>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        选择拼音搜索使用的编码方案；汉字搜索始终可用，切换后下次搜索自动按新方案匹配。
      </p>

      <div className="mt-5 max-w-sm">
        <label className="instrument-label mb-2 block">拼音搜索方案</label>
        <SelectMenu
          value={scheme}
          onChange={handleChange}
          ariaLabel="拼音搜索方案"
          options={SEARCH_PINYIN_OPTIONS}
          className="flex h-10 w-full items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-input)] px-3 text-sm text-[var(--text-primary)]"
        />
        <p className="mt-2 text-[length:calc(13px*var(--ui-font-scale,1))] text-[var(--text-faint)]">
          {scheme === "xiaohe"
            ? "小鹤双拼：只认小鹤双拼码（如「玻璃水」按 bo、li、uv 输入）；数字与符号前缀照常输入。"
            : "全拼：按全拼字母匹配拼音，支持从任意汉字词首起搜。"}
        </p>
      </div>
    </section>
  );
}
