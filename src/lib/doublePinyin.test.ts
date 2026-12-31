import { assert, test, run } from "./__testutil";
import { xiaoheCode } from "./doublePinyin";

test("xiaoheCode：官方示例与声母 zh/ch/sh", () => {
  const cases: Array<[string, string]> = [
    ["qiu", "qq"],
    ["wei", "ww"],
    ["de", "de"],
    ["quan", "qr"],
    ["yue", "yt"],
    ["chun", "iy"],
    ["shu", "uu"],
    ["chi", "ii"],
    ["duo", "do"],
    ["xie", "xp"],
    ["zhong", "vs"],
    ["shang", "uh"],
    ["shui", "uv"],
    ["xiao", "xn"],
    ["tian", "tm"],
  ];
  for (const [syllable, want] of cases) {
    assert.equal(xiaoheCode(syllable), want, syllable);
  }
});

test("xiaoheCode：ü 系列按 v 键与 üe/üan/ün 规则", () => {
  assert.equal(xiaoheCode("nü"), "nv");
  assert.equal(xiaoheCode("lüe"), "lt");
  // j/q/x/y 后的 u 按 U 键（浴/瑜 = yu、居 = ju、去 = qu），不转 ü
  assert.equal(xiaoheCode("yu"), "yu");
  assert.equal(xiaoheCode("ju"), "ju");
  assert.equal(xiaoheCode("qu"), "qu");
  assert.equal(xiaoheCode("xu"), "xu");
  assert.equal(xiaoheCode("xue"), "xt");
  assert.equal(xiaoheCode("jun"), "jy");
  assert.equal(xiaoheCode("yuan"), "yr");
});

test("xiaoheCode：零声母规则（单字母双写 / 双字母保原样 / ang、eng 取首字母+键）", () => {
  assert.equal(xiaoheCode("a"), "aa");
  assert.equal(xiaoheCode("e"), "ee");
  assert.equal(xiaoheCode("o"), "oo");
  assert.equal(xiaoheCode("ai"), "ai");
  assert.equal(xiaoheCode("an"), "an");
  assert.equal(xiaoheCode("ou"), "ou");
  assert.equal(xiaoheCode("er"), "er");
  assert.equal(xiaoheCode("ang"), "ah");
  assert.equal(xiaoheCode("eng"), "eg");
});

test("xiaoheCode：无法识别的叹词音节返回 null", () => {
  assert.equal(xiaoheCode("m"), null);
  assert.equal(xiaoheCode("ng"), null);
});

await run("doublePinyin");
