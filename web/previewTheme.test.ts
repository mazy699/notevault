import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { buildPreviewScript, injectPreviewScript, PREVIEW_THEME_MESSAGE } from "../shared/previewTheme";

type Listener = (event: { source: object; data: unknown }) => void;

function createFrameContext(mode: "web" | "desktop") {
  const listeners: Record<string, Listener> = {};
  const parent = {};
  const attributes: Record<string, string> = {};
  const root = {
    nodeType: 1,
    tagName: "HTML",
    style: {} as { colorScheme?: string },
    setAttribute(name: string, value: string) {
      attributes[name] = value;
    },
  };
  function element(tagName: string) {
    const classes = new Set<string>();
    return {
      nodeType: 1,
      tagName,
      parentElement: null as object | null,
      classList: {
        add: (...names: string[]) => names.forEach((name) => classes.add(name)),
        remove: (...names: string[]) => names.forEach((name) => classes.delete(name)),
        contains: (name: string) => classes.has(name),
      },
      closest: () => null,
    };
  }
  const paragraph = element("P");
  const image = element("IMG");
  const body = {
    nodeType: 1,
    tagName: "BODY",
    parentElement: root,
    querySelectorAll: () => [paragraph, image],
  };
  paragraph.parentElement = body;
  image.parentElement = body;
  let styleElement: { id: string; textContent: string } | null = null;
  const document = {
    documentElement: root,
    body,
    head: {
      appendChild(element: { id: string; textContent: string }) {
        styleElement = element;
      },
    },
    addEventListener() {},
    createElement() {
      return { id: "", textContent: "" };
    },
    getElementById(id: string) {
      return styleElement?.id === id ? styleElement : null;
    },
  };
  const window = {
    parent,
    getComputedStyle(target: typeof paragraph | typeof image | typeof body | typeof root) {
      if (target === paragraph) {
        return {
          color: "rgb(0, 0, 0)",
          backgroundColor: paragraph.classList.contains("nv-preview-theme-surface")
            ? "rgb(35, 36, 40)"
            : "rgb(255, 255, 255)",
        };
      }
      if (target === body) return { color: "rgb(0, 0, 0)", backgroundColor: "rgba(0, 0, 0, 0)" };
      if (target === root) return { color: "rgb(215, 218, 221)", backgroundColor: "rgb(30, 31, 34)" };
      return { color: "rgb(0, 0, 0)", backgroundColor: "rgba(0, 0, 0, 0)" };
    },
    addEventListener(name: string, listener: Listener) {
      listeners[name] = listener;
    },
  };
  const script = buildPreviewScript(mode).replace(/^<script>/, "").replace(/<\/script>$/, "");
  runInNewContext(script, { document, window });
  return { attributes, image, listeners, parent, paragraph, root, getStyle: () => styleElement };
}

describe("HTML preview theme messages", () => {
  it("only accepts the parent theme message and updates the same stylesheet", () => {
    const frame = createFrameContext("web");
    const message = frame.listeners.message;

    message({ source: {}, data: { __nv: PREVIEW_THEME_MESSAGE, theme: "dark" } });
    expect(frame.attributes["data-notevault-theme"]).toBeUndefined();
    expect(frame.getStyle()).toBeNull();

    message({ source: frame.parent, data: { __nv: PREVIEW_THEME_MESSAGE, theme: "dark" } });
    const style = frame.getStyle();
    expect(frame.attributes["data-notevault-theme"]).toBe("dark");
    expect(frame.root.style.colorScheme).toBe("dark");
    expect(style?.textContent).toContain("#1e1f22");
    expect(style?.textContent).toContain("#d7dadd");
    expect(frame.paragraph.classList.contains("nv-preview-theme-surface")).toBe(true);
    expect(frame.paragraph.classList.contains("nv-preview-theme-foreground")).toBe(true);
    expect(frame.image.classList.contains("nv-preview-theme-surface")).toBe(false);
    expect(frame.image.classList.contains("nv-preview-theme-foreground")).toBe(false);

    message({ source: frame.parent, data: { __nv: PREVIEW_THEME_MESSAGE, theme: "light" } });
    expect(frame.attributes["data-notevault-theme"]).toBe("light");
    expect(frame.root.style.colorScheme).toBe("light");
    expect(frame.getStyle()).toBe(style);
    expect(style?.textContent).toContain("#ffffff");
    expect(frame.paragraph.classList.contains("nv-preview-theme-surface")).toBe(false);
    expect(frame.paragraph.classList.contains("nv-preview-theme-foreground")).toBe(false);
  });

  it("keeps link handling and theme support in both host scripts", () => {
    for (const mode of ["web", "desktop"] as const) {
      const script = buildPreviewScript(mode);
      expect(script).toContain("notevault-preview-link");
      expect(script).toContain(PREVIEW_THEME_MESSAGE);
      expect(script).toContain(`var MODE="${mode}"`);
      expect(script).toContain("nv-preview-theme-foreground");
      expect(script).toContain("function skip(el)");
    }
  });

  it("injects before the closing body and appends when there is no body", () => {
    const script = buildPreviewScript("web");
    const withBody = injectPreviewScript("<html><body>content</BODY></html>", "web");
    expect(withBody.indexOf(script)).toBe(withBody.toLowerCase().indexOf("</body>") - script.length);

    const withoutBody = injectPreviewScript("<main>content</main>", "web");
    expect(withoutBody).toBe("<main>content</main>" + script);
  });
});
