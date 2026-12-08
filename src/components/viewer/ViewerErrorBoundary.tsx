import { Component, type ErrorInfo, type ReactNode } from "react";
import { ViewerFallback } from "./ViewerFallback";

interface ViewerErrorBoundaryProps {
  onRetry: () => void;
  children: ReactNode;
}

interface ViewerErrorBoundaryState {
  error: Error | null;
}

/**
 * 查看器渲染边界：懒加载 chunk 失败、Markdown/Mermaid 渲染抛错时只替换内容区，
 * 不再让整个 React 根卸载成空白页（Issue #41）。父组件通过 key 变化重置本边界。
 */
export class ViewerErrorBoundary extends Component<ViewerErrorBoundaryProps, ViewerErrorBoundaryState> {
  state: ViewerErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ViewerErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[viewer] 内容渲染失败", error, info);
  }

  private retry = (): void => {
    this.setState({ error: null });
    this.props.onRetry();
  };

  render(): ReactNode {
    if (this.state.error) {
      const detail = this.state.error.message ? String(this.state.error.message).slice(0, 300) : "未知错误";
      return (
        <ViewerFallback
          title="内容渲染失败"
          detail={`${detail}。可能是渲染引擎未加载完成或文件内容异常，可先重试；若仍失败（例如应用更新后旧 chunk 失效）请刷新整个页面。`}
          onRetry={this.retry}
          secondaryLabel="刷新整个页面"
          onSecondary={() => window.location.reload()}
        />
      );
    }
    return this.props.children;
  }
}
