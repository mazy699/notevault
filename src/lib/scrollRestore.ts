/**
 * 阅读位置记忆与恢复判定（Issue #45）。
 *
 * 切换工作台会卸载读取工作台的 Viewer 及其 `.content` 滚动容器，
 * 浏览器不会保留被移除节点的滚动位置，因此按标签路径把 scrollTop
 * 保存在 React 之外的会话级 Map 中：
 * - 滚动时（节流）与卸载时写入；
 * - 标签关闭 / 切换笔记库时删除；
 * - 返回标签或工作台后，等内容真正渲染出来再恢复，内容变短时夹取到最大值。
 *
 * 只在当前会话内有效，不做持久化（重启应用后从顶部开始是合理行为）。
 */

const positions = new Map<string, number>();

/** 把目标位置夹取到当前可滚动范围；非法值按 0 处理 */
export function clampScrollTop(top: number, scrollHeight: number, clientHeight: number): number {
  if (!Number.isFinite(top) || top <= 0) return 0;
  const max = Math.max(0, scrollHeight - clientHeight);
  return Math.min(top, max);
}

export interface ScrollRestorePlan {
  /** 本帧应写入的 scrollTop（已按当前内容高度夹取） */
  apply: number;
  /** 目标位置在当前内容高度下是否可达 */
  reachable: boolean;
  /** 是否已超过等待上限 */
  timedOut: boolean;
}

/**
 * 单帧恢复决策（纯函数，便于单测）。
 * 懒加载 Markdown / Mermaid / 图片会异步改变内容高度：目标位置暂时不可达时
 * 先夹取到当前最大值，由调用方决定继续观察还是接受夹取值。
 */
export function planScrollRestore(
  target: number,
  scrollHeight: number,
  clientHeight: number,
  elapsedMs: number,
  maxWaitMs: number
): ScrollRestorePlan {
  const apply = clampScrollTop(target, scrollHeight, clientHeight);
  return {
    apply,
    // apply 不会超过 target；相等即说明目标位置在当前内容中可达
    reachable: apply >= target,
    timedOut: elapsedMs >= maxWaitMs,
  };
}

/** 记录某标签的阅读位置；0 视为默认值，直接删除以控制内存 */
export function saveScrollPosition(path: string, top: number): void {
  if (!path) return;
  if (!Number.isFinite(top) || top <= 0) {
    positions.delete(path);
    return;
  }
  positions.set(path, top);
}

export function getScrollPosition(path: string): number | undefined {
  return positions.get(path);
}

/** 标签关闭时删除对应记录 */
export function clearScrollPosition(path: string): void {
  positions.delete(path);
}

/** 关闭其他标签时只保留指定路径的记录 */
export function clearScrollPositionsExcept(paths: Iterable<string>): void {
  const keep = new Set(paths);
  for (const p of positions.keys()) {
    if (!keep.has(p)) positions.delete(p);
  }
}

/** 切换笔记库时清空全部记录，避免新旧库同相对路径互相影响 */
export function clearAllScrollPositions(): void {
  positions.clear();
}

/** 仅测试用：当前记录数量 */
export function scrollPositionCount(): number {
  return positions.size;
}
