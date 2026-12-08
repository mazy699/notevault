import { useEffect, useRef } from "react";
import {
  decideResume,
  isViewerAreaEmpty,
  type ResumeAction,
  type ResumeTrigger,
  type ViewerAreaProbe,
} from "../lib/resume";
import { useTabs } from "../stores/tabs";

/** 从渲染区 DOM 采集“是否空白”的探测信息（纯判定在 lib/resume.ts） */
export function probeViewerArea(): ViewerAreaProbe {
  const el = document.querySelector<HTMLElement>(".content");
  if (!el) {
    return {
      hasContainer: false,
      hasFrame: false,
      hasImage: false,
      imageBroken: false,
      hasVisual: false,
      hasSpinner: false,
      textLength: 0,
    };
  }
  const image = el.querySelector<HTMLImageElement>("img");
  return {
    hasContainer: true,
    hasFrame: !!el.querySelector("iframe"),
    hasImage: !!image,
    imageBroken: !!image && image.complete && image.naturalWidth === 0,
    hasVisual: !!el.querySelector("svg, canvas, .mm-svg"),
    hasSpinner: !!el.querySelector(".spinner"),
    textLength: (el.textContent ?? "").replace(/\s+/g, "").length,
  };
}

/**
 * 页面恢复（后台切回、bfcache、网络恢复）时检查当前查看器：
 * 内容缺失或渲染区空白才重新拉取；HTML iframe 在长时间后台后重建；用冷却时间防止循环。
 */
export function useResumeRecovery(onRecover: (action: ResumeAction) => void): void {
  const onRecoverRef = useRef(onRecover);
  const hiddenAt = useRef<number | null>(null);
  const lastRecoveryAt = useRef(0);
  const recovering = useRef(false);

  useEffect(() => {
    onRecoverRef.current = onRecover;
  }, [onRecover]);

  useEffect(() => {
    let disposed = false;

    const evaluate = (trigger: ResumeTrigger, hiddenForOverride?: number): void => {
      if (disposed || recovering.current) return;
      if (typeof document === "undefined" || document.visibilityState !== "visible") return;
      const now = Date.now();
      const tabs = useTabs.getState();
      const tab = tabs.tabs.find((t) => t.path === tabs.active) ?? null;
      const hiddenForMs =
        hiddenForOverride ?? (hiddenAt.current == null ? Infinity : now - hiddenAt.current);
      const action = decideResume(trigger, {
        hasActiveTab: !!tab,
        kind: tab?.kind ?? null,
        contentPresent: !!(tab && tabs.content[tab.path]),
        contentLoading: !!(tab && tabs.loading[tab.path]),
        areaEmpty: isViewerAreaEmpty(probeViewerArea()),
        hiddenForMs,
        online: typeof navigator === "undefined" ? true : navigator.onLine,
        sinceLastRecoveryMs: lastRecoveryAt.current ? now - lastRecoveryAt.current : Infinity,
      });
      if (!action.recover || !tab) return;
      lastRecoveryAt.current = now;
      recovering.current = true;
      try {
        if (action.refetch) void useTabs.getState().loadContent(tab.path, { force: true });
        onRecoverRef.current(action);
      } finally {
        recovering.current = false;
      }
    };

    const onVisibilityChange = (): void => {
      if (document.visibilityState === "hidden") {
        hiddenAt.current = Date.now();
        return;
      }
      const hiddenFor = hiddenAt.current == null ? Infinity : Date.now() - hiddenAt.current;
      hiddenAt.current = null;
      evaluate("visibility", hiddenFor);
    };
    // Page Lifecycle：部分浏览器冻结/恢复时不改 visibilityState，用 freeze/resume 兜底
    const onFreeze = (): void => {
      if (hiddenAt.current == null) hiddenAt.current = Date.now();
    };
    const onResume = (): void => {
      // resume 事件在 document 上派发且不冒泡；若可见性尚未切回，交给 visibilitychange 处理
      if (document.visibilityState !== "visible") return;
      const hiddenFor = hiddenAt.current == null ? Infinity : Date.now() - hiddenAt.current;
      hiddenAt.current = null;
      evaluate("visibility", hiddenFor);
    };
    const onPageShow = (e: PageTransitionEvent): void => {
      if (e.persisted) evaluate("pageshow", Infinity);
    };
    const onOnline = (): void => {
      evaluate("online", hiddenAt.current == null ? Infinity : Date.now() - hiddenAt.current);
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("freeze", onFreeze);
    document.addEventListener("resume", onResume);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("freeze", onFreeze);
      document.removeEventListener("resume", onResume);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, []);
}
