import { describe, expect, it } from "vitest";
import {
  DEFAULT_EXCLUDE_CHARS,
  DEFAULT_GEN_OPTS,
  estimateEntropyBits,
  generatePassword,
  strengthInfo,
} from "./pwgen";

const charClass = (c: string): "upper" | "lower" | "digit" | "symbol" => {
  if (/[A-Z]/.test(c)) return "upper";
  if (/[a-z]/.test(c)) return "lower";
  if (/[0-9]/.test(c)) return "digit";
  return "symbol";
};

describe("generatePassword（密码生成器）", () => {
  it("默认配置：20 位且四类字符齐备", () => {
    for (let i = 0; i < 30; i++) {
      const pw = generatePassword(DEFAULT_GEN_OPTS);
      expect(pw.length).toBe(20);
      const classes = new Set([...pw].map(charClass));
      expect(classes.has("upper")).toBe(true);
      expect(classes.has("lower")).toBe(true);
      expect(classes.has("digit")).toBe(true);
      expect(classes.has("symbol")).toBe(true);
    }
  });

  it("排除字符：结果不含排除集", () => {
    const opts = { ...DEFAULT_GEN_OPTS, excludeChars: DEFAULT_EXCLUDE_CHARS };
    for (let i = 0; i < 30; i++) {
      const pw = generatePassword(opts);
      for (const c of DEFAULT_EXCLUDE_CHARS) {
        expect(pw.includes(c)).toBe(false);
      }
    }
  });

  it("排除清空某类时该类被弃用（如数字全部排除仍可生成）", () => {
    const opts = { ...DEFAULT_GEN_OPTS, digits: true, excludeChars: "0123456789" };
    for (let i = 0; i < 20; i++) {
      const pw = generatePassword(opts);
      expect(/[0-9]/.test(pw)).toBe(false);
      expect(pw.length).toBe(20);
    }
  });

  it("仅小写：不出现其他类", () => {
    const opts = { ...DEFAULT_GEN_OPTS, upper: false, digits: false, symbols: false, excludeChars: "" };
    const pw = generatePassword({ ...opts, length: 32 });
    expect(/^[a-z]{32}$/.test(pw)).toBe(true);
  });

  it("避免与历史重复", () => {
    // 用极小的候选空间构造必然碰撞场景
    const opts = { length: 4, upper: false, lower: true, digits: false, symbols: false, excludeChars: "" };
    const pw = generatePassword(opts, ["aaaa", "bbbb"]);
    expect(["aaaa", "bbbb"]).not.toContain(pw);
  });

  it("允许的特殊字符只限制符号池：字母/数字保持完整（100 次）", () => {
    const allowed = "~!^*_=:,;";
    const allowedSet = new Set([...allowed]);
    const opts = { ...DEFAULT_GEN_OPTS, length: 20, excludeChars: "", allowedSymbols: allowed };
    for (let i = 0; i < 100; i++) {
      const pw = generatePassword(opts);
      expect(pw.length).toBe(20);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/[0-9]/.test(pw)).toBe(true);
      for (const c of pw) {
        // 特殊字符只来自允许集；字母/数字不受该集合限制
        if (!/[A-Za-z0-9]/.test(c)) expect(allowedSet.has(c)).toBe(true);
      }
    }
  });

  it("allowedSymbols 中的字母/数字不会限制对应字符类", () => {
    const opts = { ...DEFAULT_GEN_OPTS, length: 64, excludeChars: "", allowedSymbols: "a1!" };
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      for (const c of generatePassword(opts)) seen.add(c);
    }
    // 大写、小写、数字仍取完整池，不会因为 allowedSymbols 只写了 a/1 而被收窄
    expect([...seen].some((c) => /[A-Z]/.test(c))).toBe(true);
    expect([...seen].some((c) => /[a-z]/.test(c) && c !== "a")).toBe(true);
    expect([...seen].some((c) => /[0-9]/.test(c) && c !== "1")).toBe(true);
    // 特殊字符只保留与默认池的交集 "!"
    expect([...seen].some((c) => /[^A-Za-z0-9]/.test(c) && c !== "!")).toBe(false);
  });

  it("允许的特殊字符留空：与旧默认行为一致", () => {
    const opts = { ...DEFAULT_GEN_OPTS, allowedSymbols: "" };
    for (let i = 0; i < 50; i++) {
      const pw = generatePassword(opts);
      expect(pw.length).toBe(20);
      const classes = new Set([...pw].map(charClass));
      expect(classes.has("upper")).toBe(true);
      expect(classes.has("lower")).toBe(true);
      expect(classes.has("digit")).toBe(true);
      expect(classes.has("symbol")).toBe(true);
    }
  });

  it("允许的特殊字符为空白时按留空处理", () => {
    const opts = { ...DEFAULT_GEN_OPTS, allowedSymbols: "   " };
    for (let i = 0; i < 20; i++) {
      const pw = generatePassword(opts);
      expect(pw.length).toBe(20);
      expect(new Set([...pw].map(charClass)).size).toBe(4);
    }
  });

  it("排除字符在特殊字符交集之后仍然生效", () => {
    const opts = {
      ...DEFAULT_GEN_OPTS,
      length: 24,
      excludeChars: "~!",
      allowedSymbols: "~!^*_=:,;",
    };
    for (let i = 0; i < 100; i++) {
      const pw = generatePassword(opts);
      expect(pw.includes("~")).toBe(false);
      expect(pw.includes("!")).toBe(false);
      for (const c of pw) {
        if (!/[A-Za-z0-9]/.test(c)) expect("^*_=:,;".includes(c)).toBe(true);
      }
    }
  });

  it("特殊字符类被排除字符清空时给出明确错误", () => {
    const opts = {
      ...DEFAULT_GEN_OPTS,
      excludeChars: "~!^*_=:,;",
      allowedSymbols: "~!^*_=:,;",
    };
    expect(() => generatePassword(opts)).toThrow(/特殊字符类已被排除字符清空/);
  });

  it("允许的特殊字符与默认池无交集且启用特殊字符时抛错", () => {
    const opts = { ...DEFAULT_GEN_OPTS, excludeChars: "", allowedSymbols: "abc123" };
    expect(() => generatePassword(opts)).toThrow(/没有交集/);
  });

  it("未勾选特殊字符时，无交集的 allowedSymbols 不影响生成", () => {
    const opts = { ...DEFAULT_GEN_OPTS, symbols: false, excludeChars: "", allowedSymbols: "abc123" };
    for (let i = 0; i < 50; i++) {
      const pw = generatePassword(opts);
      expect(pw.length).toBe(20);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/[0-9]/.test(pw)).toBe(true);
      expect(/[^A-Za-z0-9]/.test(pw)).toBe(false);
    }
  });

  it("全部类被排除字符清空时抛错", () => {
    const opts = { length: 16, upper: false, lower: true, digits: false, symbols: false, excludeChars: "abcdefghijklmnopqrstuvwxyz" };
    expect(() => generatePassword(opts)).toThrow(/候选字符集为空/);
  });

  it("长度边界收敛（4-128）", () => {
    expect(generatePassword({ ...DEFAULT_GEN_OPTS, length: 1 }).length).toBe(4);
    expect(generatePassword({ ...DEFAULT_GEN_OPTS, length: 500 }).length).toBe(128);
  });
});

describe("strengthInfo（强度评级）", () => {
  it("熵估算与分级", () => {
    expect(estimateEntropyBits("")).toBe(0);
    const weak = strengthInfo("abc");
    expect(weak.label).toBe("弱");
    const mid = strengthInfo("abcdefg1"); // 8×log2(36)≈41 中
    expect(mid.label).toBe("中");
    const strong = strengthInfo("Abcdefgh1234"); // 12×log2(62)≈71 强
    expect(strong.label).toBe("强");
    const extreme = strengthInfo("Xk9$mQ2#vR7&pL4!zW1@");
    expect(extreme.label).toBe("极强");
    expect(extreme.bits).toBeGreaterThanOrEqual(80);
  });
});
