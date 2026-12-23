import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PersistentReadPane } from "../components/layout/PersistentReadPane";

describe("PersistentReadPane", () => {
  it("keeps the HTML iframe mounted but inactive while another workbench is active", () => {
    const markup = renderToStaticMarkup(
      createElement(PersistentReadPane, {
        active: false,
        children: createElement("iframe", { title: "long HTML document" }),
      })
    );

    expect(markup).toContain('class="read-col read-col-inactive"');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).toContain('inert=""');
    expect(markup).not.toContain('hidden=""');
    expect(markup).toContain('title="long HTML document"');
  });

  it("shows the reader when its workbench is active", () => {
    const markup = renderToStaticMarkup(
      createElement(PersistentReadPane, {
        active: true,
        children: createElement("div", null, "reader"),
      })
    );

    expect(markup).toContain('class="read-col"');
    expect(markup).toContain('aria-hidden="false"');
    expect(markup).not.toContain('inert=""');
    expect(markup).not.toContain('hidden=""');
    expect(markup).toContain(">reader</div>");
  });
});
