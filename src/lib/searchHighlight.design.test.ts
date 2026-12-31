import assert from "node:assert/strict";
import test from "node:test";
import { ensurePinyin } from "./pinyinProvider";
import { splitHighlightSegments } from "./searchHighlight";

// pinyin-pro 经 pinyinProvider 懒加载：模块就绪后再注册与执行用例
await ensurePinyin();

test("splitHighlightSegments：空查询不高亮", () => {
  assert.deepEqual(splitHighlightSegments("忍者神龟", ""), [{ text: "忍者神龟", highlighted: false }]);
});

test("splitHighlightSegments：子串命中拆分", () => {
  assert.deepEqual(splitHighlightSegments("忍者神龟", "忍者"), [
    { text: "忍者", highlighted: true },
    { text: "神龟", highlighted: false },
  ]);
});

test("splitHighlightSegments：忽略布尔操作符取首词", () => {
  assert.deepEqual(splitHighlightSegments("TagLauncher", "tag || 忍者"), [
    { text: "Tag", highlighted: true },
    { text: "Launcher", highlighted: false },
  ]);
});

test("splitHighlightSegments：表达式中所有字面词项都参与高亮", () => {
  assert.deepEqual(splitHighlightSegments("tag忍者abc", "tag 忍者"), [
    { text: "tag", highlighted: true },
    { text: "忍者", highlighted: true },
    { text: "abc", highlighted: false },
  ]);
});

test("splitHighlightSegments：剥离 !! 与 @ 前缀，字面词仍高亮", () => {
  assert.deepEqual(splitHighlightSegments("TagX", "!!tag"), [
    { text: "Tag", highlighted: true },
    { text: "X", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("忍者神龟", "@忍者"), [
    { text: "忍者", highlighted: true },
    { text: "神龟", highlighted: false },
  ]);
});

test("splitHighlightSegments：拼音首字母缩写高亮对应汉字", () => {
  assert.deepEqual(splitHighlightSegments("忍者神龟", "rz"), [
    { text: "忍者", highlighted: true },
    { text: "神龟", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("忍者神龟", "rzsg"), [
    { text: "忍者神龟", highlighted: true },
  ]);
});

test("splitHighlightSegments：整词拼音前缀高亮覆盖的汉字区间", () => {
  assert.deepEqual(splitHighlightSegments("忍者神龟", "renzhe"), [
    { text: "忍者", highlighted: true },
    { text: "神龟", highlighted: false },
  ]);
});

test("splitHighlightSegments：拼音未命中不高亮", () => {
  assert.deepEqual(splitHighlightSegments("忍者神龟", "abc"), [
    { text: "忍者神龟", highlighted: false },
  ]);
});

test("splitHighlightSegments：拼音前缀从任意汉字音节起点高亮（非汉字前缀不再阻断）", () => {
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "boli"), [
    { text: "29-", highlighted: false },
    { text: "玻璃", highlighted: true },
    { text: "水导流嘴", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "shuidao"), [
    { text: "29-玻璃", highlighted: false },
    { text: "水导", highlighted: true },
    { text: "流嘴", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "sdlz"), [
    { text: "29-玻璃", highlighted: false },
    { text: "水导流嘴", highlighted: true },
  ]);
});

test("splitHighlightSegments：小鹤双拼方案按双拼码高亮并忽略全拼/首字母", () => {
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "boliuv", "xiaohe"), [
    { text: "29-", highlighted: false },
    { text: "玻璃水", highlighted: true },
    { text: "导流嘴", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "uv", "xiaohe"), [
    { text: "29-玻璃", highlighted: false },
    { text: "水", highlighted: true },
    { text: "导流嘴", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "dclq", "xiaohe"), [
    { text: "29-玻璃水", highlighted: false },
    { text: "导流", highlighted: true },
    { text: "嘴", highlighted: false },
  ]);
  // j/q/x/y 后的 u 按 U 键：31-浴室发带 → yu ui fa dd
  assert.deepEqual(splitHighlightSegments("31-浴室发带", "yuui", "xiaohe"), [
    { text: "31-", highlighted: false },
    { text: "浴室", highlighted: true },
    { text: "发带", highlighted: false },
  ]);
  // 19-瑜伽垫收纳夹 → yu jx dm uz na jx
  assert.deepEqual(splitHighlightSegments("19-瑜伽垫收纳夹", "yujx", "xiaohe"), [
    { text: "19-", highlighted: false },
    { text: "瑜伽", highlighted: true },
    { text: "垫收纳夹", highlighted: false },
  ]);
  // 双拼方案下全拼与首字母不触发拼音高亮
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "shui", "xiaohe"), [
    { text: "29-玻璃水导流嘴", highlighted: false },
  ]);
  assert.deepEqual(splitHighlightSegments("29-玻璃水导流嘴", "blsdlz", "xiaohe"), [
    { text: "29-玻璃水导流嘴", highlighted: false },
  ]);
});

test("splitHighlightSegments：无匹配返回整段", () => {
  assert.deepEqual(splitHighlightSegments("abc", "xyz"), [{ text: "abc", highlighted: false }]);
});
