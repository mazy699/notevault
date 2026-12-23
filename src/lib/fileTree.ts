import type { FileNode } from "../../shared/types";

export function findFileNode(tree: FileNode | null, path: string): FileNode | null {
  if (!tree) return null;
  const pending = [tree];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (!node.dir && node.path === path) return node;
    if (node.children) pending.push(...node.children);
  }
  return null;
}

export function collectDirectoryPaths(tree: FileNode | null): string[] {
  if (!tree) return [];
  const paths: string[] = [];
  const pending = [tree];
  while (pending.length > 0) {
    const node = pending.pop()!;
    if (!node.dir) continue;
    paths.push(node.path);
    if (node.children) pending.push(...node.children);
  }
  return paths;
}

export function ancestorDirectoryPaths(path: string): string[] {
  const parts = path.split("/").filter(Boolean);
  const paths: string[] = [];
  for (let i = 1; i < parts.length; i++) {
    paths.push(parts.slice(0, i).join("/"));
  }
  return paths;
}
