import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  attachImageScrollGate,
  isScrollSettled,
  noteImageScrollActivity,
  subscribeScrollSettled,
} from "./scrollActivity";

describe("图片起载闸门", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("滚动事件使闸门未停稳，静默 160ms 后停稳并通知订阅者", () => {
    expect(isScrollSettled()).toBe(true);
    const changes: boolean[] = [];
    const unsubscribe = subscribeScrollSettled(() => changes.push(isScrollSettled()));

    noteImageScrollActivity();
    expect(isScrollSettled()).toBe(false);
    expect(changes).toEqual([false], "起滚即通知一次");

    vi.advanceTimersByTime(159);
    expect(isScrollSettled()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(isScrollSettled()).toBe(true);
    expect(changes).toEqual([false, true], "停稳再通知一次");
    unsubscribe();
  });

  it("连续滚动不断重置停判定：只在最后一次事件后 160ms 停稳", () => {
    const changes: boolean[] = [];
    const unsubscribe = subscribeScrollSettled(() => changes.push(isScrollSettled()));

    for (let i = 0; i < 5; i++) {
      noteImageScrollActivity();
      vi.advanceTimersByTime(100);
    }
    expect(isScrollSettled()).toBe(false);
    expect(changes).toEqual([false], "持续滚动期间不重复通知");

    vi.advanceTimersByTime(160);
    expect(isScrollSettled()).toBe(true);
    expect(changes).toEqual([false, true]);
    unsubscribe();
  });

  it("attachImageScrollGate 接管容器 scroll 事件，解绑后不再记录活动", () => {
    const el = document.createElement("div");
    const changes: boolean[] = [];
    const unsubscribe = subscribeScrollSettled(() => changes.push(isScrollSettled()));

    const detach = attachImageScrollGate(el);
    el.dispatchEvent(new Event("scroll"));
    expect(isScrollSettled()).toBe(false);
    detach();

    vi.advanceTimersByTime(160);
    expect(changes).toEqual([false, true]);
    el.dispatchEvent(new Event("scroll"));
    expect(isScrollSettled()).toBe(true, "解绑后 scroll 不再影响闸门");
    unsubscribe();
  });
});
