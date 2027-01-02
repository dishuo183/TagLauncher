// ============================================================================
// lib/scrollActivity.ts — 图片起载闸门（方案 C）：快速滚动时新挂载的图片延迟到停稳
// ----------------------------------------------------------------------------
// - SelectionCanvas 在 scroll 事件里调用 noteImageScrollActivity()（高频、passive）；
// - ItemVisualIcon 经 useScrollSettled() 订阅：停稳（静默 SETTLE_DELAY_MS）前，
//   新挂载的封面先渲染类型占位图标；已显示的图片不受影响（不回退、不闪烁）；
// - 模块级单例 + useSyncExternalStore：每个滚动手势只产生两次重渲染波（起/停）。
// 配合 card_thumb ≤320px 缩略图（方案 A），overscan 提前行在停稳瞬间即可解码完成。
// ============================================================================

import { useSyncExternalStore } from "react";

/** 最后一次 scroll 事件后静默此时长即视为停稳 */
const SETTLE_DELAY_MS = 160;

const listeners = new Set<() => void>();
let settled = true;
let timer: ReturnType<typeof setTimeout> | undefined;

function setSettled(next: boolean): void {
  if (settled === next) return;
  settled = next;
  for (const listener of listeners) listener();
}

/** 滚动进行中（每个 scroll 事件调用；高频路径，仅翻转一次 + 重置定时器） */
export function noteImageScrollActivity(): void {
  setSettled(false);
  if (timer !== undefined) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = undefined;
    setSettled(true);
  }, SETTLE_DELAY_MS);
}

/** 当前是否停稳（可安全起载新图片） */
export function isScrollSettled(): boolean {
  return settled;
}

export function subscribeScrollSettled(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** 供 ItemVisualIcon 使用：未停稳时新挂载的图片延迟起载 */
export function useScrollSettled(): boolean {
  return useSyncExternalStore(subscribeScrollSettled, isScrollSettled);
}

/** 把滚动容器的 scroll 事件接入闸门；返回解绑函数 */
export function attachImageScrollGate(el: HTMLElement | null): () => void {
  if (!el) return () => {};
  const onScroll = () => noteImageScrollActivity();
  el.addEventListener("scroll", onScroll, { passive: true });
  return () => el.removeEventListener("scroll", onScroll);
}
