import { isTextKind, type FileKind } from "../../shared/types";

/**
 * 页面从后台恢复时的内容恢复决策（纯逻辑，便于单测）。
 *
 * 背景（Issue #41）：PWA 窗口在后台放置后，浏览器可能冻结页面 / 丢弃 iframe /
 * 挂起请求；而读取失败或刷新中的内容如果先被清空，就会留下空白。恢复策略必须
 * 保守：只在“隐藏了足够久 + 确实需要”时重新拉取，并用冷却时间避免循环重载。
 */

export type ResumeTrigger = "visibility" | "pageshow" | "online" | "manual";

/** 切回前台后至少隐藏这么久才自动恢复，避免普通切标签/切窗口产生无谓请求 */
export const RESUME_MIN_HIDDEN_MS = 2500;
/** HTML iframe 重建会丢失滚动位置/表单状态，因此只对更长的后台停留强制重建 */
export const RESUME_FRAME_RELOAD_MIN_HIDDEN_MS = 15_000;
/** 两次自动恢复的最小间隔，防止 visibility/pageshow/online 连续触发形成重载循环 */
export const RESUME_COOLDOWN_MS = 10_000;

export interface ResumeSignals {
  /** 当前是否有激活标签 */
  hasActiveTab: boolean;
  /** 激活标签的文件类型 */
  kind: FileKind | null;
  /** 内容缓存中是否已有当前文件 */
  contentPresent: boolean;
  /** 当前文件是否仍在读取中（可能被冻结挂起） */
  contentLoading: boolean;
  /** 内容区 DOM 探测：没有可渲染的节点/文字/图 */
  areaEmpty: boolean;
  /** 从隐藏到可见的时长；pageshow 等无法得知时传 Infinity */
  hiddenForMs: number;
  /** 浏览器是否在线 */
  online: boolean;
  /** 距上次自动恢复的时长；从未恢复传 Infinity */
  sinceLastRecoveryMs: number;
}

export interface ResumeAction {
  recover: boolean;
  /** 重新拉取文件内容（原子替换，不清空旧内容） */
  refetch: boolean;
  /** 强制重载 HTML iframe */
  reloadFrame: boolean;
  /** 键控重挂载渲染主体（恢复空白、重试懒加载错误） */
  remount: boolean;
}

const NONE: ResumeAction = { recover: false, refetch: false, reloadFrame: false, remount: false };

export function decideResume(trigger: ResumeTrigger, s: ResumeSignals): ResumeAction {
  if (!s.hasActiveTab) return NONE;

  // 手动“重新加载”不受在线状态/冷却限制：用户已经明确要求重试
  if (trigger === "manual") {
    return {
      recover: true,
      refetch: isTextKind(s.kind ?? "other"),
      reloadFrame: s.kind === "html",
      remount: true,
    };
  }

  if (!s.online) return NONE;
  if (trigger === "visibility" && s.hiddenForMs < RESUME_MIN_HIDDEN_MS) return NONE;
  if (s.sinceLastRecoveryMs < RESUME_COOLDOWN_MS) return NONE;

  const needsContent = isTextKind(s.kind ?? "other") && !s.contentPresent;
  // 请求可能被冻结/挂起，长时间隐藏后仍未结束就强制开启新请求（旧请求由 store 令牌丢弃）
  const stuckLoading = s.contentLoading;
  const refetch = isTextKind(s.kind ?? "other") && (needsContent || s.areaEmpty || stuckLoading);
  // iframe 内部文档无法可靠探测；只有长时间后台/bfcache 恢复才重建，
  // 避免普通切窗口就丢失滚动位置或 iframe 内的表单状态。
  const reloadFrame =
    s.kind === "html" &&
    (trigger !== "visibility" || s.hiddenForMs >= RESUME_FRAME_RELOAD_MIN_HIDDEN_MS);
  const remount = s.areaEmpty;

  return { recover: refetch || reloadFrame || remount, refetch, reloadFrame, remount };
}

/** DOM 探测结果（由调用方从 .content 节点采集，纯函数只负责判定） */
export interface ViewerAreaProbe {
  /** 内容区容器是否存在 */
  hasContainer: boolean;
  /** 是否有 iframe（其内部空白无法探测，交由 reloadFrame 处理） */
  hasFrame: boolean;
  hasImage: boolean;
  /** 图片是否已加载失败 */
  imageBroken: boolean;
  /** svg / canvas / mermaid 等可视节点 */
  hasVisual: boolean;
  /** 加载指示器（空白加载中也算有反馈，不触发重挂载） */
  hasSpinner: boolean;
  /** 去掉空白后的文字长度 */
  textLength: number;
}

export function isViewerAreaEmpty(p: ViewerAreaProbe): boolean {
  if (!p.hasContainer) return true;
  if (p.hasFrame) return false;
  if (p.hasVisual) return false;
  if (p.hasSpinner) return false;
  if (p.hasImage) return p.imageBroken;
  return p.textLength === 0;
}
