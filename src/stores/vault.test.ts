import { afterEach, describe, expect, it } from "vitest";
import type { FileNode } from "../../shared/types";
import { useVault } from "./vault";

const tree: FileNode = {
  path: "",
  name: "notes",
  dir: true,
  kind: "other",
  size: 0,
  mtimeMs: 0,
  children: [
    {
      path: "projects",
      name: "projects",
      dir: true,
      kind: "other",
      size: 0,
      mtimeMs: 0,
      children: [
        {
          path: "projects/2026",
          name: "2026",
          dir: true,
          kind: "other",
          size: 0,
          mtimeMs: 0,
          children: [
            {
              path: "projects/2026/plan.md",
              name: "plan.md",
              dir: false,
              kind: "markdown",
              size: 1,
              mtimeMs: 1,
              children: null,
            },
          ],
        },
      ],
    },
  ],
};

afterEach(() => {
  useVault.setState({ tree: null, expanded: {} });
});

describe("vault tree expansion", () => {
  it("reopens the root and every ancestor after collapse-all", () => {
    useVault.setState({ tree, expanded: { "": true, projects: true, "projects/2026": true } });
    useVault.getState().collapseAll();

    expect(useVault.getState().expanded).toEqual({});
    useVault.getState().expandPath("projects/2026/plan.md");

    expect(useVault.getState().expanded).toEqual({
      "": true,
      projects: true,
      "projects/2026": true,
    });
  });

  it("expands every directory, including the root", () => {
    useVault.setState({ tree });
    useVault.getState().expandAll();

    expect(useVault.getState().expanded).toEqual({
      "": true,
      projects: true,
      "projects/2026": true,
    });
  });
});
