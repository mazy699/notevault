import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getHorizontalScrollState, getHorizontalScrollStep } from "../../lib/markdownTable";

export function MarkdownTable({ children, ...props }: ComponentProps<"table">) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrollState, setScrollState] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  useLayoutEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    const updateScrollState = () => {
      const next = getHorizontalScrollState(scrollElement);
      setScrollState((current) =>
        current.hasOverflow === next.hasOverflow &&
        current.canScrollLeft === next.canScrollLeft &&
        current.canScrollRight === next.canScrollRight
          ? current
          : next
      );
    };

    updateScrollState();
    scrollElement.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);

    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateScrollState);
    observer?.observe(scrollElement);
    const tableElement = scrollElement.querySelector("table");
    if (tableElement) observer?.observe(tableElement);

    return () => {
      scrollElement.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
      observer?.disconnect();
    };
  }, []);

  const scroll = (direction: -1 | 1) => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;
    scrollElement.scrollBy({
      left: direction * getHorizontalScrollStep(scrollElement.clientWidth),
      behavior: "smooth",
    });
  };

  return (
    <div className={`markdown-table-frame${scrollState.hasOverflow ? " has-overflow" : ""}`}>
      <div
        className="markdown-table-scroll"
        ref={scrollRef}
        tabIndex={0}
        aria-label="表格，可使用左右方向键横向滚动"
      >
        <table {...props}>{children}</table>
      </div>
      {scrollState.hasOverflow && (
        <div className="markdown-table-controls" role="group" aria-label="表格横向滚动">
          <button
            type="button"
            className="markdown-table-control"
            aria-label="向左滚动表格"
            title="向左滚动表格"
            disabled={!scrollState.canScrollLeft}
            onClick={() => scroll(-1)}
          >
            <ArrowLeft size={15} />
          </button>
          <button
            type="button"
            className="markdown-table-control"
            aria-label="向右滚动表格"
            title="向右滚动表格"
            disabled={!scrollState.canScrollRight}
            onClick={() => scroll(1)}
          >
            <ArrowRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
