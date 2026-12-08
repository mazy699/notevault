import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import type { FileContent } from "../../shared/types";
import type { Tab } from "../stores/tabs";

const mocks = vi.hoisted(() => ({
  fsRead: vi.fn(),
  settingsSet: vi.fn(async () => null),
  settingsGet: vi.fn(async () => null),
}));

vi.mock("../api/client", () => ({
  api: {
    fsRead: mocks.fsRead,
    settingsSet: mocks.settingsSet,
    settingsGet: mocks.settingsGet,
  },
}));

import { useTabs } from "../stores/tabs";

const tab: Tab = { path: "a.md", name: "a.md", kind: "markdown", size: 10, mtimeMs: 1, viewMode: "render" };

function fileContent(text: string): FileContent {
  return {
    path: "a.md",
    name: "a.md",
    kind: "markdown",
    size: text.length,
    mtimeMs: 1,
    content: text,
    truncated: false,
    encoding: "utf-8",
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let now = 1_000_000;

function resetStore(): void {
  useTabs.setState({ tabs: [tab], active: tab.path, recents: [], content: {}, loading: {}, errors: {} });
}

function state() {
  return useTabs.getState();
}

describe("tabs.loadContent / invalidate 原子刷新（Issue #41）", () => {
  beforeEach(() => {
    now += 10_000; // 让上一用例的请求开始时间超过去重窗口
    vi.spyOn(Date, "now").mockImplementation(() => now);
    mocks.fsRead.mockReset();
    mocks.settingsSet.mockClear();
    resetStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("已有内容时普通加载直接复用缓存，不重复请求", async () => {
    mocks.fsRead.mockResolvedValueOnce(fileContent("old"));
    await state().loadContent("a.md");
    await state().loadContent("a.md");
    expect(mocks.fsRead).toHaveBeenCalledTimes(1);
  });

  it("刷新期间旧内容保持可见，新内容成功后才替换", async () => {
    mocks.fsRead.mockResolvedValueOnce(fileContent("old"));
    await state().loadContent("a.md");

    const pending = deferred<FileContent>();
    mocks.fsRead.mockReturnValueOnce(pending.promise);
    const refresh = state().invalidate("a.md");

    expect(state().content["a.md"]?.content).toBe("old");
    expect(state().loading["a.md"]).toBe(true);

    pending.resolve(fileContent("new"));
    await refresh;
    expect(state().content["a.md"]?.content).toBe("new");
    expect(state().loading["a.md"]).toBeUndefined();
    expect(state().errors["a.md"]).toBeUndefined();
  });

  it("刷新失败时保留旧内容，只记录错误，不写入占位内容", async () => {
    mocks.fsRead.mockResolvedValueOnce(fileContent("old"));
    await state().loadContent("a.md");

    const pending = deferred<FileContent>();
    mocks.fsRead.mockReturnValueOnce(pending.promise);
    const refresh = state().invalidate("a.md");
    pending.reject(new Error("Failed to fetch"));
    await refresh;

    expect(state().content["a.md"]?.content).toBe("old");
    expect(state().errors["a.md"]).toBe("Failed to fetch");
    expect(state().loading["a.md"]).toBeUndefined();
  });

  it("强制重读会丢弃旧请求结果，避免慢请求覆盖新内容", async () => {
    const first = deferred<FileContent>();
    mocks.fsRead.mockReturnValueOnce(first.promise);
    const p1 = state().loadContent("a.md", { force: true });

    const second = deferred<FileContent>();
    mocks.fsRead.mockReturnValueOnce(second.promise);
    const p2 = state().loadContent("a.md", { force: true });

    first.resolve(fileContent("stale"));
    await p1;
    expect(state().content["a.md"]).toBeUndefined();
    expect(state().loading["a.md"]).toBe(true);

    second.resolve(fileContent("fresh"));
    await p2;
    expect(state().content["a.md"]?.content).toBe("fresh");
    expect(state().loading["a.md"]).toBeUndefined();
  });
});
