import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PersistentReadPane } from "../components/layout/PersistentReadPane";

describe("PersistentReadPane", () => {
  it("keeps the HTML iframe inside the hidden pane while another workbench is active", () => {
    const markup = renderToStaticMarkup(
      createElement(PersistentReadPane, {
        active: false,
        children: createElement("iframe", { title: "long HTML document" }),
      })
    );

    expect(markup).toContain('class="read-col"');
    expect(markup).toContain('hidden=""');
    expect(markup).toContain('title="long HTML document"');
  });

  it("shows the reader when its workbench is active", () => {
    const markup = renderToStaticMarkup(
      createElement(PersistentReadPane, {
        active: true,
        children: createElement("div", null, "reader"),
      })
    );

    expect(markup).not.toContain('hidden=""');
    expect(markup).toContain(">reader</div>");
  });
});
