/** 轻量渲染组件（HTML iframe / 图片），不依赖 Markdown 渲染栈 */
import { useEffect, useRef, useState } from "react";
import { Code2 } from "lucide-react";
import { fileUrl } from "../../api/client";
import { openPreviewHref } from "../../lib/links";
import { PREVIEW_LINK_MESSAGE, PREVIEW_THEME_MESSAGE, type PreviewTheme } from "../../../shared/previewTheme";
import { ViewerFallback } from "./ViewerFallback";

/** iframe 注入脚本与宿主约定的消息标记（web/server.ts 与 vault_proto.rs 使用同一字符串） */
/** iframe 迟迟没有 load 事件时显示可点击的回退卡片（本地文件通常 <1s） */
const FRAME_LOAD_TIMEOUT_MS = 20_000;

/**
 * HTML 文件：浏览器内核 iframe 渲染。
 * 通过 ?nv_preview=1 让宿主在 HTML 中注入点击拦截脚本（Issue #7）：
 * 库内链接 → 应用内新标签；外链 → 系统浏览器/新浏览器标签；#锚点保持页内滚动。
 * sandbox 不授予 allow-top-navigation，避免把整个应用导航走。
 */
export function HtmlView({
  path,
  theme,
  reloadToken = 0,
}: {
  path: string;
  theme: PreviewTheme;
  reloadToken?: number;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [manualRetry, setManualRetry] = useState(0);
  const [status, setStatus] = useState<"loading" | "loaded" | "failed">("loading");
  const frameKey = `${path}:${reloadToken}:${manualRetry}`;

  // 页面从后台恢复 / 手动重试时 key 变化 → iframe 重建；超时未 load 则给出可点击提示
  useEffect(() => {
    setStatus("loading");
    const timer = window.setTimeout(() => {
      setStatus((s) => (s === "loaded" ? s : "failed"));
    }, FRAME_LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [frameKey]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frameRef.current?.contentWindow) return;
      const data = e.data as { __nv?: unknown; href?: unknown } | null;
      if (!data || data.__nv !== PREVIEW_LINK_MESSAGE || typeof data.href !== "string") return;
      if (data.href.length > 4096) return;
      openPreviewHref(data.href, path);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [path]);

  useEffect(() => {
    if (status !== "loaded") return;
    frameRef.current?.contentWindow?.postMessage({ __nv: PREVIEW_THEME_MESSAGE, theme }, "*");
  }, [status, theme]);

  return (
    <div className="html-view">
      <div className="html-notice">
        <Code2 size={13} style={{ color: "var(--warn)" }} />
        已使用浏览器内核渲染此 HTML 文件 · 工具条可切换源码或在系统浏览器打开
      </div>
      <div className="html-frame-wrap">
        <iframe
          key={frameKey}
          ref={frameRef}
          className="html-frame"
          src={fileUrl(path) + "?nv_preview=1"}
          sandbox="allow-scripts allow-forms allow-popups allow-modals"
          title="HTML 预览"
          onLoad={() => setStatus("loaded")}
          onError={() => setStatus("failed")}
        />
        {status === "failed" ? (
          <ViewerFallback
            overlay
            title="HTML 预览未能加载"
            detail="预览窗口可能在后台被浏览器回收，或本地服务暂时无响应。点击重新加载即可恢复。"
            onRetry={() => setManualRetry((n) => n + 1)}
          />
        ) : null}
      </div>
    </div>
  );
}

/** 图片文件 */
export function ImageView({ path }: { path: string }) {
  const [retry, setRetry] = useState(0);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [path, retry]);

  return (
    <div className="img-view">
      <img
        key={`${path}:${retry}`}
        src={fileUrl(path)}
        alt={path}
        decoding="async"
        onError={() => setBroken(true)}
      />
      {broken ? (
        <ViewerFallback
          overlay
          title="图片未能加载"
          detail="图片可能在后台被浏览器释放，或本地服务暂时无响应。点击重新加载即可恢复。"
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : null}
    </div>
  );
}
