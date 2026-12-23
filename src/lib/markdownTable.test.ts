import { describe, expect, it } from "vitest";
import { getHorizontalScrollState, getHorizontalScrollStep } from "./markdownTable";

describe("Markdown table horizontal scrolling", () => {
  it("only exposes paging controls when horizontal content overflows", () => {
    expect(
      getHorizontalScrollState({ scrollLeft: 0, scrollWidth: 800, clientWidth: 800 })
    ).toEqual({ hasOverflow: false, canScrollLeft: false, canScrollRight: false });
    expect(
      getHorizontalScrollState({ scrollLeft: 0, scrollWidth: 1200, clientWidth: 800 })
    ).toEqual({ hasOverflow: true, canScrollLeft: false, canScrollRight: true });
  });

  it("tracks the available directions at both ends of a table", () => {
    expect(
      getHorizontalScrollState({ scrollLeft: 240, scrollWidth: 1200, clientWidth: 800 })
    ).toEqual({ hasOverflow: true, canScrollLeft: true, canScrollRight: true });
    expect(
      getHorizontalScrollState({ scrollLeft: 400, scrollWidth: 1200, clientWidth: 800 })
    ).toEqual({ hasOverflow: true, canScrollLeft: true, canScrollRight: false });
  });

  it("pages most of the visible width, with a minimum step for narrow viewers", () => {
    expect(getHorizontalScrollStep(800)).toBe(640);
    expect(getHorizontalScrollStep(100)).toBe(120);
  });
});
