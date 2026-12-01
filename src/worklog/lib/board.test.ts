import { describe, expect, it } from "vitest";
import { BOARD_COLUMNS, BOARD_DROP_STATUSES, filterBoardTasks, groupTasksByStatus } from "./board";
import type { TaskWithStats } from "../types";

function task(p: Partial<TaskWithStats> & { id: number }): TaskWithStats {
  return {
    title: `任务 ${p.id}`,
    description: "",
    type: "planned_dev",
    priority: "medium",
    status: "todo",
    estimateDays: null,
    windowStart: null,
    windowEnd: null,
    projectId: 1,
    createdAt: "2026-12-01 10:00:00",
    updatedAt: "2026-12-01 10:00:00",
    completedAt: null,
    externalSource: null,
    externalId: null,
    externalUrl: null,
    externalParentKey: null,
    externalParentSummary: null,
    externalStatus: null,
    externalUpdated: null,
    externalSyncedAt: null,
    externalMissing: false,
    occupiedDays: 0,
    totalHours: null,
    lastActivity: null,
    ...p,
  };
}

const jiraTask = (id: number, status: TaskWithStats["status"] = "in_progress", key = "RA-1"): TaskWithStats =>
  task({
    id,
    status,
    projectId: 2,
    type: "prod_issue",
    externalSource: "jira",
    externalId: key,
    externalParentKey: "RA-100",
    externalParentSummary: "父 Story",
  });

describe("看板过滤", () => {
  const tasks = [
    task({ id: 1, title: "本地任务 A", type: "planned_dev", projectId: 1 }),
    task({ id: 2, title: "本地任务 B", type: "prod_issue", projectId: 2, description: "含 SQL 关键词" }),
    jiraTask(3, "in_progress", "RA-7"),
    jiraTask(4, "todo", "RA-9"),
  ];

  it("来源筛选：全部 / 手动创建 / Jira 同步", () => {
    expect(filterBoardTasks(tasks, {}).map((t) => t.id)).toEqual([1, 2, 3, 4]);
    expect(filterBoardTasks(tasks, { source: "local" }).map((t) => t.id)).toEqual([1, 2]);
    expect(filterBoardTasks(tasks, { source: "jira" }).map((t) => t.id)).toEqual([3, 4]);
  });

  it("项目与类型筛选", () => {
    expect(filterBoardTasks(tasks, { projectId: 2 }).map((t) => t.id)).toEqual([2, 3, 4]);
    expect(filterBoardTasks(tasks, { projectId: 1, type: "planned_dev" }).map((t) => t.id)).toEqual([1]);
    expect(filterBoardTasks(tasks, { type: "prod_issue" }).map((t) => t.id)).toEqual([2, 3, 4]);
  });

  it("搜索覆盖标题 / 描述 / issue key / 父 key（忽略大小写）", () => {
    expect(filterBoardTasks(tasks, { search: "任务 a" }).map((t) => t.id)).toEqual([1]);
    expect(filterBoardTasks(tasks, { search: "sql" }).map((t) => t.id)).toEqual([2]);
    expect(filterBoardTasks(tasks, { search: "ra-7" }).map((t) => t.id)).toEqual([3]);
    expect(filterBoardTasks(tasks, { search: "ra-100" }).map((t) => t.id)).toEqual([3, 4]);
  });

  it("空白搜索不生效", () => {
    expect(filterBoardTasks(tasks, { search: "   " })).toHaveLength(4);
  });
});

describe("看板分组", () => {
  const tasks = [
    task({ id: 1, status: "todo" }),
    task({ id: 2, status: "in_progress" }),
    jiraTask(3, "in_progress"),
    task({ id: 4, status: "done" }),
    task({ id: 5, status: "cancelled" }),
    task({ id: 6, status: "on_hold" }),
  ];

  it("默认四列，已取消隐藏；列内保持传入顺序", () => {
    const cols = groupTasksByStatus(tasks, { showCancelled: false });
    expect(cols.map((c) => c.status)).toEqual(BOARD_COLUMNS.map((c) => c.status));
    expect(cols.find((c) => c.status === "in_progress")!.tasks.map((t) => t.id)).toEqual([2, 3]);
    expect(cols.every((c) => c.tasks.every((t) => t.status === c.status))).toBe(true);
  });

  it("勾选显示已取消后追加第五列", () => {
    const cols = groupTasksByStatus(tasks, { showCancelled: true });
    expect(cols.map((c) => c.status)).toEqual(["todo", "in_progress", "on_hold", "done", "cancelled"]);
    expect(cols.find((c) => c.status === "cancelled")!.tasks.map((t) => t.id)).toEqual([5]);
  });

  it("已取消列不接受拖拽落点", () => {
    expect(BOARD_DROP_STATUSES).not.toContain("cancelled");
    expect(BOARD_DROP_STATUSES).toEqual(["todo", "in_progress", "on_hold", "done"]);
  });
});
