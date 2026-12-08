import { RotateCw } from "lucide-react";

interface ViewerFallbackProps {
  title: string;
  detail?: string;
  onRetry: () => void;
  busy?: boolean;
  /** 覆盖在 iframe / 图片上方，而不是占据正常文档流 */
  overlay?: boolean;
  /** 可选的兜底动作（例如懒加载 chunk 损坏时整页刷新） */
  secondaryLabel?: string;
  onSecondary?: () => void;
}

/** 内容暂停/加载失败时可见的回退卡片，避免静默空白（Issue #41） */
export function ViewerFallback({
  title,
  detail,
  onRetry,
  busy = false,
  overlay = false,
  secondaryLabel,
  onSecondary,
}: ViewerFallbackProps) {
  return (
    <div className={`viewer-fallback${overlay ? " overlay" : ""}`} role="alert">
      <div className="viewer-fallback-card">
        <h2>{title}</h2>
        {detail ? <p>{detail}</p> : null}
        <div className="viewer-fallback-actions">
          <button className="btn-ghost" onClick={onRetry} disabled={busy}>
            {busy ? <span className="spinner" /> : <RotateCw size={14} />}
            {busy ? "正在重新加载…" : "重新加载"}
          </button>
          {secondaryLabel && onSecondary ? (
            <button className="viewer-fallback-link" onClick={onSecondary}>
              {secondaryLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
