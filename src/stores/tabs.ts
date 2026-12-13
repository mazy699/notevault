import { create } from "zustand";
import type { FileContent, FileKind } from "../../shared/types";
import { isTextKind } from "../../shared/types";
import { api } from "../api/client";
import { clearScrollPosition, clearScrollPositionsExcept } from "../lib/scrollRestore";

export type ViewMode = "render" | "source";

export interface Tab {
  path: string;
  name: string;
  kind: FileKind;
  size: number;
  mtimeMs: number;
  viewMode: ViewMode;
}

interface TabsState {
  tabs: Tab[];
  active: string | null;
  recents: string[];
  /** 内容缓存：path → 文件内容 */
  content: Record<string, FileContent>;
  loading: Record<string, boolean>;
  /** 读取失败信息：保留旧内容，不把错误文本塞进 content 缓存（Issue #41） */
  errors: Record<string, string>;
  openFile: (meta: { path: string; name: string; kind: FileKind; size: number; mtimeMs: number }) => void;
  closeTab: (path: string) => void;
  closeOthers: (path: string) => void;
  setActive: (path: string) => void;
  setViewMode: (mode: ViewMode, path?: string) => void;
  toggleViewMode: (path?: string) => void;
  loadContent: (path: string, options?: { force?: boolean }) => Promise<void>;
  /** 手动刷新：原子重读（旧内容在新内容成功返回前保持可见） */
  invalidate: (path?: string) => Promise<void>;
}

function sortTabsRecency(recents: string[]): (a: string, b: string) => number {
  return (a, b) => recents.indexOf(a) - recents.indexOf(b);
}

/** 内容缓存上限：超过时淘汰最旧的条目（当前打开的标签始终保留），控制长会话内存 */
const MAX_CACHED_FILES = 12;

/** 每个文件的读取令牌：强制重读时递增，旧请求返回后丢弃，避免旧结果覆盖新结果 */
const loadTokens = new Map<string, number>();

export function evictIfNeeded(
  content: Record<string, FileContent>,
  keepPaths: string[],
  justLoaded: string
): Record<string, FileContent> {
  const keys = Object.keys(content);
  if (keys.length <= MAX_CACHED_FILES) return content;
  const keep = new Set([...keepPaths, justLoaded]);
  const out: Record<string, FileContent> = {};
  // 从最旧（对象键插入顺序）开始保留到上限
  const excess = keys.length - MAX_CACHED_FILES;
  let removed = 0;
  for (const k of keys) {
    if (removed < excess && !keep.has(k)) {
      removed++;
      continue;
    }
    out[k] = content[k];
  }
  return out;
}

export const useTabs = create<TabsState>((set, get) => ({
  tabs: [],
  active: null,
  recents: [],
  content: {},
  loading: {},
  errors: {},

  openFile: (meta) => {
    const s = get();
    const existing = s.tabs.find((t) => t.path === meta.path);
    const tabs = existing
      ? s.tabs.map((t) => (t.path === meta.path ? { ...t, ...meta } : t))
      : [...s.tabs, { ...meta, viewMode: "render" as ViewMode }];
    const recents = [meta.path, ...s.recents.filter((p) => p !== meta.path)].slice(0, 100);
    set({ tabs, active: meta.path, recents });
    void api.settingsSet("recents", JSON.stringify(recents));
    void get().loadContent(meta.path);
  },

  closeTab: (path) => {
    const s = get();
    const idx = s.tabs.findIndex((t) => t.path === path);
    if (idx === -1) return;
    const tabs = s.tabs.filter((t) => t.path !== path);
    let active = s.active;
    if (s.active === path) {
      // 激活相邻标签
      const rest = [...s.tabs.slice(0, idx), ...s.tabs.slice(idx + 1)].sort(
        (a, b) => sortTabsRecency(s.recents)(a.path, b.path)
      );
      active = rest[rest.length - 1]?.path ?? null;
    }
    const content = { ...s.content };
    delete content[path];
    const errors = { ...s.errors };
    delete errors[path];
    // 关闭标签即丢弃阅读位置（Issue #45），重新打开时从顶部开始
    clearScrollPosition(path);
    set({ tabs, active, content, errors });
  },

  closeOthers: (path) => {
    const s = get();
    const tabs = s.tabs.filter((t) => t.path === path);
    const content: Record<string, FileContent> = {};
    for (const t of tabs) if (s.content[t.path]) content[t.path] = s.content[t.path];
    clearScrollPositionsExcept(tabs.map((t) => t.path));
    set({ tabs, active: path, content, errors: {} });
  },

  setActive: (path) => {
    if (!get().tabs.find((t) => t.path === path)) return;
    set({ active: path });
    void get().loadContent(path);
  },

  setViewMode: (mode, path) =>
    set((s) => {
      const target = path !== undefined ? path : s.active;
      if (!target) return s;
      return { tabs: s.tabs.map((t) => (t.path === target ? { ...t, viewMode: mode } : t)) };
    }),

  toggleViewMode: (path) => {
    const s = get();
    const target = path ?? s.active ?? undefined;
    const tab = s.tabs.find((t) => t.path === target);
    if (!tab) return;
    get().setViewMode(tab.viewMode === "render" ? "source" : "render", target);
  },

  loadContent: async (path, options) => {
    const force = options?.force === true;
    const s = get();
    if (!force && (s.content[path] || s.loading[path])) return;
    if (!isTextKind(s.tabs.find((t) => t.path === path)?.kind ?? "other")) return;
    // 强制重读时递增令牌：旧请求（可能已被冻结/悬挂）返回后直接丢弃
    const token = (loadTokens.get(path) ?? 0) + 1;
    loadTokens.set(path, token);
    set((st) => {
      const errors = { ...st.errors };
      delete errors[path];
      return { loading: { ...st.loading, [path]: true }, errors };
    });
    try {
      const fc = await api.fsRead(path);
      if (loadTokens.get(path) !== token) return;
      // 原子替换：只有成功读到新内容后才写入缓存，期间旧内容始终可见
      set((st) => ({
        content: evictIfNeeded({ ...st.content, [path]: fc }, st.tabs.map((t) => t.path), path),
      }));
    } catch (e) {
      if (loadTokens.get(path) !== token) return;
      // 失败时保留旧内容，只记录错误；绝不写入假的占位文件覆盖缓存
      set((st) => ({ errors: { ...st.errors, [path]: e instanceof Error ? e.message : String(e) } }));
    } finally {
      if (loadTokens.get(path) === token) {
        set((st) => {
          const loading = { ...st.loading };
          delete loading[path];
          return { loading };
        });
      }
    }
  },

  invalidate: async (path) => {
    const s = get();
    const candidates = path ? [path] : [...new Set([...Object.keys(s.content), ...(s.active ? [s.active] : [])])];
    const targets = candidates.filter((p) => isTextKind(s.tabs.find((t) => t.path === p)?.kind ?? "other"));
    for (const p of targets) {
      // 逐个强制重读：旧内容保留到新读取成功，避免刷新瞬间出现空白
      // eslint-disable-next-line no-await-in-loop
      await get().loadContent(p, { force: true });
    }
  },
}));

/** 从服务端恢复最近打开列表（启动时调用一次） */
export async function loadRecents(): Promise<void> {
  try {
    const raw = await api.settingsGet("recents");
    if (raw) useTabs.setState({ recents: JSON.parse(raw) as string[] });
  } catch {
    /* ignore */
  }
}
