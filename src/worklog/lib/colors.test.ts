import { describe, expect, it } from "vitest";
import { effortTextColors, mixOver, relativeLuminance } from "./colors";

const DARK_TEXT = "rgba(15, 23, 42, 0.92)";
const LIGHT_TEXT = "rgba(255, 255, 255, 0.95)";

describe("颜色混合与亮度", () => {
  it("按 alpha 叠加到底色", () => {
    expect(mixOver("#000000", 0.5, [255, 255, 255])).toEqual([128, 128, 128]);
    expect(mixOver("#ffffff", 0.2, [0, 0, 0])).toEqual([51, 51, 51]);
    expect(mixOver("#f59e0b", 0, [255, 255, 255])).toEqual([255, 255, 255]);
  });

  it("非法颜色回退为灰蓝色，不抛错", () => {
    expect(mixOver("oops", 1, [255, 255, 255])).toEqual([100, 116, 139]);
  });

  it("相对亮度：白 1、黑 0", () => {
    expect(relativeLuminance([255, 255, 255])).toBeCloseTo(1, 5);
    expect(relativeLuminance([0, 0, 0])).toBeCloseTo(0, 5);
  });
});

describe("工时块文字对比度（Issue #33）", () => {
  it("橙色 0.8 叠加白底 → 深色文字（原白字不可读）", () => {
    expect(effortTextColors("#f59e0b", 0.8, "light").text).toBe(DARK_TEXT);
  });

  it("浅蓝（light 档）与中蓝（mid 档）→ 深色文字", () => {
    expect(effortTextColors("#3b82f6", 0.35, "light").text).toBe(DARK_TEXT);
    expect(effortTextColors("#3b82f6", 0.8, "light").text).toBe(DARK_TEXT);
  });

  it("深蓝（dark 档）→ 白色文字", () => {
    expect(effortTextColors("#3b82f6", 1, "light").text).toBe(LIGHT_TEXT);
  });

  it("深色自定义类型色（近黑）→ 白色文字", () => {
    expect(effortTextColors("#1e293b", 1, "light").text).toBe(LIGHT_TEXT);
    expect(effortTextColors("#000000", 1, "light").text).toBe(LIGHT_TEXT);
  });

  it("深色主题：蓝色中档块叠加暗底 → 白色文字", () => {
    expect(effortTextColors("#3b82f6", 0.72, "dark").text).toBe(LIGHT_TEXT);
    expect(effortTextColors("#f59e0b", 0.72, "dark").text).toBe(LIGHT_TEXT);
  });

  it("副文本与正文同色系但更淡", () => {
    const light = effortTextColors("#f59e0b", 0.8, "light");
    const dark = effortTextColors("#3b82f6", 1, "light");
    expect(light.sub).not.toBe(light.text);
    expect(dark.sub).not.toBe(dark.text);
    expect(light.text.startsWith("rgba(15, 23, 42")).toBe(true);
    expect(dark.text.startsWith("rgba(255, 255, 255")).toBe(true);
  });
});
