import { useLayoutEffect, type RefObject } from "react";
import { getScrollPosition, planScrollRestore, saveScrollPosition } from "../lib/scrollRestore";
import { useTabs } from "../stores/tabs";

/** 内容可能异步撑开（懒加载 Markdown / Mermaid / 图片），最多持续校正这么久 */
export const SCROLL_RESTORE_MAX_MS = 3000;
/** 滚动位置写入节流间隔 */
export const SCROLL_SAVE_THROTTLE_MS = 120;

const SCROLL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== "string") return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
}

/**
 * 在 `.content` 滚动容器上保存 / 恢复当前标签的阅读位置（Issue #45）。
 *
 * - 挂载、切换标签、刷新替换内容（contentKey 变化）后恢复；
 * - 内容异步渲染时逐帧校正，目标可达后继续观察到超时（或用户主动滚动），
 *   避免分阶段渲染 / 滚动锚定再次改变位置；内容变短时按当前高度安全夹取；
 * - 恢复期间临时关闭浏览器滚动锚定：内容分阶段撑开时 Chromium 会为“保持视觉位置”
 *   改写 scrollTop（实测 1800 → 3871），导致恢复的不是用户保存的阅读位置；
 * - 用户主动滚动（滚轮 / 触摸 / 键盘 / 滚动条 / 位置明显偏离）时立即停止校正，
 *   避免和用户抢滚动；
 * - 滚动时节流写入，卸载时补写；标签关闭后不再写回（避免重新打开时恢复旧位置）。
 */
export function useScrollRestore(
  ref: RefObject<HTMLElement | null>,
  path: string | null,
  contentKey: string
): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !path) return;

    const target = getScrollPosition(path) ?? 0;
    const startedAt = performance.now();
    const prevOverflowAnchor = el.style.overflowAnchor;
    let restoring = true;
    let settled = false;
    let userScrolled = false;
    let hasApplied = false;
    let lastApplied = el.scrollTop;
    let lastHeight = el.scrollHeight;
    /** 最后一次观察到的位置（不节流）；卸载时 DOM 可能已脱离文档，不能重新读取 */
    let lastKnownTop = el.scrollTop;
    let raf = 0;
    let saveTimer: number | null = null;

    const saveNow = (): void => {
      if (saveTimer != null) {
        window.clearTimeout(saveTimer);
        saveTimer = null;
      }
      saveScrollPosition(path, lastKnownTop);
    };

    const scheduleSave = (): void => {
      if (saveTimer != null) return;
      saveTimer = window.setTimeout(() => {
        saveTimer = null;
        saveScrollPosition(path, lastKnownTop);
      }, SCROLL_SAVE_THROTTLE_MS);
    };

    const endRestore = (): void => {
      restoring = false;
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      // 恢复结束，把滚动锚定交还给浏览器
      el.style.overflowAnchor = prevOverflowAnchor;
    };

    const onUserScrollIntent = (): void => {
      if (!restoring) return;
      userScrolled = true;
      endRestore();
      saveNow();
    };

    const onScroll = (): void => {
      lastKnownTop = el.scrollTop;
      if (restoring) {
        // 内容高度稳定、位置却偏离上次校正值：用户或程序主动滚动了，优先保留
        if (hasApplied && el.scrollHeight === lastHeight && Math.abs(lastKnownTop - lastApplied) > 2) {
          userScrolled = true;
          endRestore();
          saveNow();
        }
        return;
      }
      userScrolled = true;
      scheduleSave();
    };

    const onWheel = (): void => onUserScrollIntent();
    const onTouchMove = (): void => onUserScrollIntent();
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!SCROLL_KEYS.has(e.key) || isEditableTarget(e.target)) return;
      onUserScrollIntent();
    };
    const onPointerDown = (e: PointerEvent): void => {
      // 拖动滚动条不会触发 wheel/touch/key；按指针是否落在滚动条槽位判定
      const rect = el.getBoundingClientRect();
      if (e.clientX - rect.left >= el.clientWidth || e.clientY - rect.top >= el.clientHeight) {
        onUserScrollIntent();
      }
    };

    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);

    if (target <= 0) {
      if (el.scrollTop !== 0) el.scrollTop = 0;
      lastKnownTop = el.scrollTop;
      settled = true;
      restoring = false;
    } else {
      // 内容分阶段撑开时禁止浏览器改写 scrollTop，恢复的是保存的数值位置
      el.style.overflowAnchor = "none";
      const step = (): void => {
        raf = 0;
        if (!restoring) return;
        const now = performance.now();
        const height = el.scrollHeight;
        const heightChanged = height !== lastHeight;
        const plan = planScrollRestore(
          target,
          height,
          el.clientHeight,
          now - startedAt,
          SCROLL_RESTORE_MAX_MS
        );
        // 高度未变、位置却偏离上次校正值：用户或程序主动滚动，下一帧不要抢回来
        if (hasApplied && !heightChanged && Math.abs(el.scrollTop - lastApplied) > 2) {
          lastKnownTop = el.scrollTop;
          userScrolled = true;
          endRestore();
          saveNow();
          return;
        }
        // 高度变化时重新写入目标位置（抵消滚动锚定）；到达目标后继续观察到超时，
        // 防止后续异步渲染再次改变位置。
        if (!hasApplied || heightChanged || Math.abs(el.scrollTop - plan.apply) > 0.5) {
          if (Math.abs(el.scrollTop - plan.apply) > 0.5) {
            el.scrollTop = plan.apply;
          }
          lastApplied = el.scrollTop;
          lastKnownTop = el.scrollTop;
          hasApplied = true;
        }
        lastHeight = height;
        if (plan.timedOut) {
          // 目标可达说明恢复完成；不可达可能是内容仍在加载（保留原记录，等下次
          // 渲染继续恢复）或文档确实变短（保留目标，下次恢复继续夹取；
          // 用户一旦滚动就会写入新位置）。
          if (plan.reachable) settled = true;
          endRestore();
          return;
        }
        raf = requestAnimationFrame(step);
      };
      step();
    }

    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      if (raf) cancelAnimationFrame(raf);
      if (saveTimer != null) window.clearTimeout(saveTimer);
      el.style.overflowAnchor = prevOverflowAnchor;
      // 恢复尚未完成且用户没有滚动时保留原记录：此刻的 scrollTop 可能只是
      // 内容尚未渲染完导致的夹取值，不能覆盖用户真正的阅读位置。
      // 标签已关闭时 store 已删除记录，不能再写回（否则重新打开会恢复旧位置）。
      const stillOpen = useTabs.getState().tabs.some((t) => t.path === path);
      if ((userScrolled || settled) && stillOpen) {
        saveScrollPosition(path, lastKnownTop);
      }
    };
  }, [ref, path, contentKey]);
}
