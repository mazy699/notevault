import { describe, expect, it } from "vitest";
import type { JiraConfigView } from "../../../../shared/types";
import { freshDb } from "../test-util";
import { q, run } from "../db";
import { nowStr } from "../dates";
import { createTask, deleteTask, insertEntryRaw, setTaskStatus, updateTask } from "../task";
import { getEntry, getTask, taskStats } from "../models";
import { createEntry, removeEntry, updateEntry } from "../entry";
import { applyIssueWorklogs, fetchIssueWorklogs, mapJiraWorklog } from "./worklog";
import type { JiraTransport, JiraWorklog } from "./types";

const CFG: JiraConfigView = {
  baseUrl: "https://jira.example.com",
  authType: "pat",
  email: "",
  jql: "assignee = currentUser()",
  includeStorySubtasks: false,
  intervalMinutes: 15,
  enabled: true,
  hasToken: true,
  tokenHint: "abcd",
};

function mockTransport(handler: (path: string) => { status: number; body: string }): JiraTransport {
  return {
    getConfig: async () => CFG,
    saveConfig: async () => CFG,
    clearConfig: async () => undefined,
    request: async (req) => handler(req.path),
  };
}

function jiraWorklog(over: Partial<JiraWorklog> = {}): JiraWorklog {
  return {
    id: "100",
    author: { name: "mazho" },
    started: "2026-11-28T09:00:00.000+0800",
    timeSpentSeconds: 5400,
    comment: "修复登录超时",
    updated: "2026-11-28T10:00:00.000+0800",
    ...over,
  };
}

async function jiraTask(db: Awaited<ReturnType<typeof freshDb>>, key = "PROJ-1"): Promise<number> {
  const t = createTask(db, { title: "Jira 任务", type: "planned_dev", priority: "medium" });
  run(db, "UPDATE task SET external_source = 'jira', external_id = ? WHERE id = ?", [key, t.id]);
  return t.id;
}

describe("Jira worklog 映射", () => {
  it("工时秒 → 小时，started 取日期，comment 支持字符串", () => {
    expect(mapJiraWorklog(jiraWorklog())).toEqual({
      externalId: "100",
      entryDate: "2026-11-28",
      startedAt: "2026-11-28 09:00:00",
      content: "修复登录超时",
      effortHours: 1.5,
      externalUpdated: "2026-11-28T10:00:00.000+0800",
    });
  });

  it("ADF comment 抽取纯文本；空 comment 用默认文案", () => {
    const adf = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "联调完成" }] }],
    };
    expect(mapJiraWorklog(jiraWorklog({ comment: adf }))!.content).toContain("联调完成");
    expect(mapJiraWorklog(jiraWorklog({ comment: "" }))!.content).toBe("Jira 工时记录");
  });

  it("缺 id / 日期 / 工时的记录跳过", () => {
    expect(mapJiraWorklog(jiraWorklog({ id: "" }))).toBeNull();
    expect(mapJiraWorklog(jiraWorklog({ started: "bad" }))).toBeNull();
    expect(mapJiraWorklog(jiraWorklog({ timeSpentSeconds: 0 }))).toBeNull();
  });
});

describe("Jira worklog 拉取", () => {
  it("分页且只保留当前用户", async () => {
    const paths: string[] = [];
    const transport = mockTransport((path) => {
      paths.push(path);
      const startAt = Number(/startAt=(\d+)/.exec(path)?.[1] ?? 0);
      const page =
        startAt === 0
          ? {
              total: 3,
              worklogs: [
                jiraWorklog({ id: "1", author: { name: "mazho" } }),
                jiraWorklog({ id: "2", author: { name: "other" } }),
              ],
            }
          : { total: 3, worklogs: [jiraWorklog({ id: "3", author: { name: "mazho" } })] };
      return { status: 200, body: JSON.stringify(page) };
    });
    const list = await fetchIssueWorklogs(transport, CFG, "PROJ-1", { name: "mazho" });
    expect(list.map((w) => w.externalId)).toEqual(["1", "3"]);
    expect(paths[0]).toContain("startAt=0");
    expect(paths[1]).toContain("startAt=2");
  });

  it("无法确定当前用户时拒绝拉取，避免把同事工时算进来", async () => {
    const transport = mockTransport(() => ({ status: 200, body: JSON.stringify({ total: 0, worklogs: [] }) }));
    await expect(fetchIssueWorklogs(transport, CFG, "PROJ-1", {})).rejects.toThrow(/当前用户/);
  });
});

describe("Jira worklog 镜像写入", () => {
  it("幂等 upsert，且不碰本地记录", async () => {
    const db = await freshDb();
    const taskId = await jiraTask(db);
    insertEntryRaw(db, taskId, "2026-11-27", "本地历史记录", 1, nowStr());
    const worklogs = [
      { externalId: "1", entryDate: "2026-11-28", startedAt: "2026-11-28 09:00:00", content: "A", effortHours: 1, externalUpdated: null },
      { externalId: "2", entryDate: "2026-11-28", startedAt: "2026-11-28 10:00:00", content: "B", effortHours: 2, externalUpdated: null },
    ];

    expect(applyIssueWorklogs(db, taskId, worklogs, { reconcile: true })).toEqual({
      added: 2,
      updated: 0,
      removed: 0,
    });
    expect(applyIssueWorklogs(db, taskId, worklogs, { reconcile: true })).toEqual({
      added: 0,
      updated: 0,
      removed: 0,
    });
    expect(
      applyIssueWorklogs(
        db,
        taskId,
        [{ ...worklogs[0], content: "A（Jira 已修改）" }, worklogs[1]],
        { reconcile: true }
      )
    ).toEqual({ added: 0, updated: 1, removed: 0 });

    const entries = q<{
      entry_source: string;
      external_worklog_id: string | null;
      started_at: string | null;
      created_at: string;
    }>(
      db,
      "SELECT entry_source, external_worklog_id, started_at, created_at FROM work_entry WHERE task_id = ? ORDER BY entry_source, id",
      [taskId]
    );
    expect(entries.filter((e) => e.entry_source === "jira")).toHaveLength(2);
    expect(entries.filter((e) => e.entry_source === "local")).toHaveLength(1);
    const jiraEntry = entries.find((e) => e.external_worklog_id === "1")!;
    expect(jiraEntry.started_at).toBe("2026-11-28 09:00:00");
    expect(jiraEntry.created_at).not.toBe("2026-11-28 09:00:00");
  });

  it("reconcile 删除 Jira 侧已消失的镜像，不删除本地记录", async () => {
    const db = await freshDb();
    const taskId = await jiraTask(db);
    insertEntryRaw(db, taskId, "2026-11-27", "本地历史记录", 1, nowStr());
    applyIssueWorklogs(
      db,
      taskId,
      [
        { externalId: "1", entryDate: "2026-11-28", startedAt: "2026-11-28 09:00:00", content: "A", effortHours: 1, externalUpdated: null },
        { externalId: "2", entryDate: "2026-11-28", startedAt: "2026-11-28 10:00:00", content: "B", effortHours: 2, externalUpdated: null },
      ],
      { reconcile: true }
    );

    expect(
      applyIssueWorklogs(
        db,
        taskId,
        [{ externalId: "1", entryDate: "2026-11-28", startedAt: "2026-11-28 09:00:00", content: "A", effortHours: 1, externalUpdated: null }],
        { reconcile: true }
      )
    ).toEqual({ added: 0, updated: 0, removed: 1 });

    expect(
      applyIssueWorklogs(db, taskId, [], { reconcile: true })
    ).toEqual({ added: 0, updated: 0, removed: 1 });

    const rows = q<{ entry_source: string }>(
      db,
      "SELECT entry_source FROM work_entry WHERE task_id = ?",
      [taskId]
    );
    expect(rows).toEqual([{ entry_source: "local" }]);
  });

  it("Jira 工时计入任务统计", async () => {
    const db = await freshDb();
    const taskId = await jiraTask(db);
    applyIssueWorklogs(
      db,
      taskId,
      [{ externalId: "1", entryDate: "2026-11-28", startedAt: "2026-11-28 09:00:00", content: "A", effortHours: 2, externalUpdated: null }],
      { reconcile: true }
    );
    expect(taskStats(db, taskId)).toMatchObject({ occupiedDays: 1, totalHours: 2, lastActivity: "2026-11-28" });
  });
});

describe("本地记录与 Jira 任务的边界", () => {
  it("Jira 任务禁止本地新增工时", async () => {
    const db = await freshDb();
    const taskId = await jiraTask(db);
    expect(() =>
      createEntry(db, { taskId, entryDate: "2026-11-28", content: "本地补记", effortHours: 1 })
    ).toThrow(/只读/);
  });

  it("Jira 任务禁止本地改状态/编辑/删除；源缺失任务允许软归档", async () => {
    const db = await freshDb();
    const taskId = await jiraTask(db, "PROJ-2");
    const task = getTask(db, taskId)!;
    expect(() => setTaskStatus(db, taskId, "done")).toThrow(/只读/);
    expect(() => updateTask(db, { ...task, title: "本地改标题" })).toThrow(/只读/);
    expect(() => deleteTask(db, taskId, false)).toThrow(/不能本地归档/);
    expect(() => deleteTask(db, taskId, true)).toThrow(/不能永久删除/);

    run(db, "UPDATE task SET external_missing = 1 WHERE id = ?", [taskId]);
    deleteTask(db, taskId, false);
    expect(getTask(db, taskId)!.status).toBe("cancelled");
  });

  it("手动任务仍可正常记录", async () => {
    const db = await freshDb();
    const t = createTask(db, { title: "本地任务", type: "planned_dev", priority: "medium" });
    const e = createEntry(db, { taskId: t.id, entryDate: "2026-11-28", content: "本地记录", effortHours: 1 });
    expect(e.entrySource).toBe("local");
    expect(e.startedAt).toBeNull();
    expect(updateEntry(db, e.id, { content: "改过" }).content).toBe("改过");
  });

  it("本地记录可选填写、修改或清空开始时间", async () => {
    const db = await freshDb();
    const t = createTask(db, { title: "本地任务", type: "planned_dev", priority: "medium" });
    const e = createEntry(db, {
      taskId: t.id,
      entryDate: "2026-11-28",
      content: "本地记录",
      effortHours: 1,
      startedAt: "2026-11-28 09:30:00",
    });
    expect(e.startedAt).toBe("2026-11-28 09:30:00");
    expect(updateEntry(db, e.id, { startedAt: "2026-11-28 10:00:00" }).startedAt).toBe(
      "2026-11-28 10:00:00"
    );
    expect(updateEntry(db, e.id, { startedAt: null }).startedAt).toBeNull();
    expect(() => updateEntry(db, e.id, { startedAt: "2026-11-28 25:00:00" })).toThrow(
      /开始时间格式无效/
    );
    expect(() => updateEntry(db, e.id, { entryDate: "2026-11-29" })).not.toThrow();
    expect(() => updateEntry(db, e.id, { entryDate: "2026-11-29", startedAt: "2026-11-28 10:00:00" }))
      .toThrow(/必须属于记录日期/);
  });

  it("Jira worklog 镜像只读，不能编辑或删除", async () => {
    const db = await freshDb();
    const taskId = await jiraTask(db);
    applyIssueWorklogs(
      db,
      taskId,
      [{ externalId: "1", entryDate: "2026-11-28", startedAt: "2026-11-28 09:00:00", content: "A", effortHours: 1, externalUpdated: null }],
      { reconcile: true }
    );
    const entry = q<{ id: number }>(db, "SELECT id FROM work_entry WHERE entry_source = 'jira'")[0];
    expect(getEntry(db, Number(entry.id)).entrySource).toBe("jira");
    expect(() => updateEntry(db, Number(entry.id), { content: "x" })).toThrow(/只读/);
    expect(() => removeEntry(db, Number(entry.id))).toThrow(/只读/);
  });
});
