import { describe, expect, it } from "vitest";
import type { FileNode } from "../../shared/types";
import { ancestorDirectoryPaths, collectDirectoryPaths, findFileNode } from "./fileTree";

const tree: FileNode = {
  path: "",
  name: "notes",
  dir: true,
  kind: "other",
  size: 0,
  mtimeMs: 0,
  children: [
    {
      path: "root.md",
      name: "root.md",
      dir: false,
      kind: "markdown",
      size: 1,
      mtimeMs: 1,
      children: null,
    },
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

describe("file tree helpers", () => {
  it("finds files without treating directories as file matches", () => {
    expect(findFileNode(tree, "projects/2026/plan.md")?.name).toBe("plan.md");
    expect(findFileNode(tree, "projects")).toBeNull();
    expect(findFileNode(tree, "missing.md")).toBeNull();
    expect(findFileNode(null, "root.md")).toBeNull();
  });

  it("collects every folder including the root for expand-all", () => {
    expect(collectDirectoryPaths(tree)).toEqual(["", "projects", "projects/2026"]);
    expect(collectDirectoryPaths(null)).toEqual([]);
  });

  it("returns all ancestor folders for deeply nested and root-level files", () => {
    expect(ancestorDirectoryPaths("projects/2026/plan.md")).toEqual(["projects", "projects/2026"]);
    expect(ancestorDirectoryPaths("root.md")).toEqual([]);
  });
});
