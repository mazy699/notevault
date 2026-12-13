import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tab } from "../stores/tabs";

vi.mock("../api/client", () => ({
  api: {
    fsRead: vi.fn(),
    settingsSet: vi.fn(async () => null),
    settingsGet: vi.fn(async () => null),
  },
}));

import {
  clampScrollTop,
  clearAllScrollPositions,
  clearScrollPosition,
  clearScrollPositionsExcept,
  getScrollPosition,
  planScrollRestore,
  saveScrollPosition,
  scrollPositionCount,
} from "./scrollRestore";
import { useTabs } from "../stores/tabs";

describe("scrollRestore 纯逻辑（Issue #45）", () => {
  beforeEach(() => {
    clearAllScrollPositions();
  });

  it("clampScrollTop 把目标夹取到可滚动范围", () => {
    expect(clampScrollTop(500, 2000, 600)).toBe(500);
    expect(clampScrollTop(5000, 2000, 600)).toBe(1400);
    expect(clampScrollTop(-10, 2000, 600)).toBe(0);
    expect(clampScrollTop(Number.NaN, 2000, 600)).toBe(0);
    expect(clampScrollTop(100, 300, 600)).toBe(0);
  });

  it("planScrollRestore：目标可达时标记 reachable", () => {
    expect(planScrollRestore(500, 2000, 600, 0, 3000)).toEqual({
      apply: 500,
      reachable: true,
      timedOut: false,
    });
  });

  it("planScrollRestore：内容尚未撑开时先夹取，未超时", () => {
    expect(planScrollRestore(5000, 2000, 600, 100, 3000)).toEqual({
      apply: 1400,
      reachable: false,
      timedOut: false,
    });
  });

  it("planScrollRestore：超时后标记 timedOut（调用方保留原记录）", () => {
    expect(planScrollRestore(5000, 2000, 600, 3000, 3000)).toEqual({
      apply: 1400,
      reachable: false,
      timedOut: true,
    });
  });

  it("planScrollRestore：目标为 0 时可达且无需等待", () => {
    expect(planScrollRestore(0, 2000, 600, 0, 3000)).toEqual({
      apply: 0,
      reachable: true,
      timedOut: false,
    });
  });

  it("按路径保存 / 读取 / 删除阅读位置，0 视为默认值", () => {
    saveScrollPosition("a.md", 420);
    saveScrollPosition("b.md", 120);
    expect(getScrollPosition("a.md")).toBe(420);
    expect(getScrollPosition("b.md")).toBe(120);
    expect(scrollPositionCount()).toBe(2);

    saveScrollPosition("a.md", 0);
    expect(getScrollPosition("a.md")).toBeUndefined();

    clearScrollPosition("b.md");
    expect(getScrollPosition("b.md")).toBeUndefined();
    expect(scrollPositionCount()).toBe(0);
  });

  it("closeOthers 只保留目标标签的位置", () => {
    saveScrollPosition("a.md", 420);
    saveScrollPosition("b.md", 120);
    saveScrollPosition("c.md", 80);
    clearScrollPositionsExcept(["a.md"]);
    expect(getScrollPosition("a.md")).toBe(420);
    expect(getScrollPosition("b.md")).toBeUndefined();
    expect(getScrollPosition("c.md")).toBeUndefined();
  });
});

const tabA: Tab = { path: "a.md", name: "a.md", kind: "markdown", size: 10, mtimeMs: 1, viewMode: "render" };
const tabB: Tab = { path: "b.md", name: "b.md", kind: "markdown", size: 10, mtimeMs: 1, viewMode: "render" };

function resetTabs(): void {
  useTabs.setState({
    tabs: [tabA, tabB],
    active: tabA.path,
    recents: [tabA.path, tabB.path],
    content: {},
    loading: {},
    errors: {},
  });
}

describe("标签关闭时清理阅读位置（Issue #45）", () => {
  beforeEach(() => {
    clearAllScrollPositions();
    resetTabs();
  });

  it("closeTab 删除被关闭标签的阅读位置", () => {
    saveScrollPosition(tabA.path, 420);
    saveScrollPosition(tabB.path, 120);

    useTabs.getState().closeTab(tabA.path);

    expect(getScrollPosition(tabA.path)).toBeUndefined();
    expect(getScrollPosition(tabB.path)).toBe(120);
  });

  it("closeOthers 删除其他标签的阅读位置，保留目标标签", () => {
    saveScrollPosition(tabA.path, 420);
    saveScrollPosition(tabB.path, 120);

    useTabs.getState().closeOthers(tabA.path);

    expect(getScrollPosition(tabA.path)).toBe(420);
    expect(getScrollPosition(tabB.path)).toBeUndefined();
  });
});
