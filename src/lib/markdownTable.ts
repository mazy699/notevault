export interface HorizontalScrollMetrics {
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

export function getHorizontalScrollState({
  scrollLeft,
  scrollWidth,
  clientWidth,
}: HorizontalScrollMetrics) {
  const maxScrollLeft = Math.max(0, scrollWidth - clientWidth);
  return {
    hasOverflow: maxScrollLeft > 1,
    canScrollLeft: scrollLeft > 1,
    canScrollRight: scrollLeft < maxScrollLeft - 1,
  };
}

export function getHorizontalScrollStep(clientWidth: number): number {
  return Math.max(120, Math.floor(clientWidth * 0.8));
}
