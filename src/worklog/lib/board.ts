import type { TaskStatus, TaskWithStats } from "../types";

/** 看板列（顺序即展示顺序）；已取消默认隐藏，可切换显示 */
export const BOARD_COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: "todo", label: "待开始" },
  { status: "in_progress", label: "进行中" },
  { status: "on_hold", label: "搁置" },
  { status: "done", label: "已完成" },
];

/** 仅这四个状态列接受拖拽落点（已取消列不接受） */
export const BOARD_DROP_STATUSES: TaskStatus[] = ["todo", "in_progress", "on_hold", "done"];

export interface BoardFilter {
  projectId?: number | null;
  type?: string | null;
  /** "local" | "jira" | 空（全部） */
  source?: string | null;
  search?: string | null;
}

/** 看板过滤：与任务列表同口径（来源在前端过滤，搜索覆盖标题/描述/issue key/父 key） */
export function filterBoardTasks(tasks: TaskWithStats[], filter: BoardFilter): TaskWithStats[] {
  const search = (filter.search ?? "").trim().toLowerCase();
  return tasks.filter((t) => {
    if (filter.projectId != null && t.projectId !== filter.projectId) return false;
    if (filter.type && t.type !== filter.type) return false;
    if (filter.source === "local" && t.externalSource) return false;
    if (filter.source === "jira" && t.externalSource !== "jira") return false;
    if (search) {
      const haystack = [t.title, t.description, t.externalId ?? "", t.externalParentKey ?? ""]
        .join("\n")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }
    return true;
  });
}

/** 按状态分组（保持传入顺序 = 任务列表的最近活动倒序） */
export function groupTasksByStatus(
  tasks: TaskWithStats[],
  opts: { showCancelled: boolean }
): { status: TaskStatus; label: string; tasks: TaskWithStats[] }[] {
  const columns = [...BOARD_COLUMNS];
  if (opts.showCancelled) columns.push({ status: "cancelled", label: "已取消" });
  return columns.map((col) => ({
    ...col,
    tasks: tasks.filter((t) => t.status === col.status),
  }));
}
