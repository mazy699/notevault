import { describe, expect, it } from "vitest";
import { DataService } from "../index";
import { memoryPersist } from "../persist";
import type { Task, TaskDetailData } from "../../types";
import type { JiraConfigView } from "../../../../shared/types";
import type { JiraTransport } from "./types";

const CONFIG: JiraConfigView = {
  baseUrl: "https://jira.example.com",
  authType: "pat",
  email: "",
  jql: "assignee = currentUser() AND issuetype in (Sub-task, Bug) ORDER BY updated ASC",
  includeStorySubtasks: false,
  intervalMinutes: 15,
  enabled: true,
  hasToken: true,
  tokenHint: "abcd",
};

const ISSUE = {
  key: "PROJ-1",
  fields: {
    summary: "登录超时修复",
    description: "描述",
    status: { name: "In Progress", statusCategory: { key: "indeterminate" } },
    priority: { name: "High" },
    issuetype: { name: "Sub-task", subtask: true },
    project: { key: "PROJ", name: "订单系统" },
    parent: { key: "PROJ-100", fields: { summary: "登录改造" } },
    duedate: "2026-12-01",
    timeoriginalestimate: 8 * 3600,
    updated: "2026-11-27T10:00:00.000+0800",
  },
};

function transport(): JiraTransport {
  return {
    getConfig: async () => CONFIG,
    saveConfig: async () => CONFIG,
    clearConfig: async () => undefined,
    request: async (req) => {
      if (req.path.endsWith("/myself")) {
        return { status: 200, body: JSON.stringify({ name: "mazho", displayName: "Mazho" }) };
      }
      if (req.path.includes("/worklog")) {
        return {
          status: 200,
          body: JSON.stringify({
            total: 1,
            worklogs: [
              {
                id: "200",
                author: { name: "mazho" },
                started: "2026-11-28T09:00:00.000+0800",
                timeSpentSeconds: 2 * 3600,
                comment: "联调完成",
                updated: "2026-11-28T10:00:00.000+0800",
              },
              {
                id: "201",
                author: { name: "other" },
                started: "2026-11-28T09:00:00.000+0800",
                timeSpentSeconds: 3 * 3600,
                comment: "同事的工时",
              },
            ],
          }),
        };
      }
      return { status: 200, body: JSON.stringify({ total: 1, issues: [ISSUE] }) };
    },
  };
}

describe("Jira 同步与数据服务集成", () => {
  it("同步 → 导出 → 导入后仍保留外部字段与项目", async () => {
    const persist = memoryPersist();
    const svc = new DataService();
    await svc.init(persist);
    svc.setJiraTransport(transport());

    const result = await svc.jiraSync({ full: true });
    expect(result).toMatchObject({
      ok: true,
      fetched: 1,
      created: 1,
      missing: 0,
      worklogsAdded: 1,
      worklogsUpdated: 0,
      worklogsRemoved: 0,
    });

    const before = (await svc.dispatch("task_list", {})) as Task[];
    const task = before.find((t) => t.externalId === "PROJ-1");
    expect(task).toBeTruthy();
    expect(task!.externalSource).toBe("jira");
    expect(task!.externalParentKey).toBe("PROJ-100");
    expect(task!.externalStatus).toBe("In Progress");
    expect(task!.externalMissing).toBe(false);
    expect(task!.projectId).not.toBe(1);

    const detail = (await svc.dispatch("task_get", { taskId: task!.id })) as TaskDetailData;
    const jiraEntries = detail.days.flatMap((d) => d.entries).filter((e) => e.entrySource === "jira");
    expect(jiraEntries).toHaveLength(1);
    expect(jiraEntries[0].effortHours).toBe(2);
    expect(jiraEntries[0].startedAt).toBe("2026-11-28 09:00:00");
    expect(jiraEntries[0].content).toContain("联调完成");

    const json = (await svc.dispatch("export_json")) as string;
    expect(JSON.parse(json).entries[0]).toHaveProperty("started_at");
    const svc2 = new DataService();
    await svc2.init(memoryPersist());
    await svc2.dispatch("import_json", { text: json });

    const after = (await svc2.dispatch("task_list", {})) as Task[];
    const restored = after.find((t) => t.externalId === "PROJ-1");
    expect(restored).toBeTruthy();
    expect(restored!.externalUrl).toBe("https://jira.example.com/browse/PROJ-1");
    expect(restored!.externalParentSummary).toBe("登录改造");
    expect(restored!.externalUpdated).toBe("2026-11-27T10:00:00.000+0800");
    expect(restored!.projectId).toBe(task!.projectId);

    const detail2 = (await svc2.dispatch("task_get", { taskId: restored!.id })) as TaskDetailData;
    const restoredEntries = detail2.days.flatMap((d) => d.entries);
    expect(restoredEntries).toHaveLength(1);
    expect(restoredEntries[0].entrySource).toBe("jira");
    expect(restoredEntries[0].externalWorklogId).toBe("200");
    expect(restoredEntries[0].startedAt).toBe("2026-11-28 09:00:00");
  });

  it("旧导出按 Jira created_at 回退开始时间，旧本地记录仍不推断开始时间", async () => {
    const svc = new DataService();
    await svc.init(memoryPersist());
    svc.setJiraTransport(transport());
    await svc.jiraSync({ full: true });

    const legacy = JSON.parse(svc.exportJson()) as {
      entries: Array<Record<string, unknown>>;
    };
    for (const entry of legacy.entries) {
      if (entry.entry_source === "jira") {
        entry.created_at = "2026-11-28 09:00:00";
      }
      delete entry.started_at;
    }

    const target = new DataService();
    await target.init(memoryPersist());
    target.importJson(JSON.stringify(legacy));
    const tasks = target.taskList({});
    const jiraTask = tasks.find((task) => task.externalId === "PROJ-1")!;
    const jiraEntry = target.taskGet(jiraTask.id).days.flatMap((day) => day.entries)[0];
    expect(jiraEntry.startedAt).toBe("2026-11-28 09:00:00");

    const local = target.entryCreate({
      taskId: null,
      entryDate: "2026-11-28",
      content: "local",
      effortHours: 1,
    });
    const localExport = JSON.parse(target.exportJson()) as {
      entries: Array<Record<string, unknown>>;
    };
    const localRow = localExport.entries.find((entry) => entry.id === local.id)!;
    delete localRow.started_at;
    const localTarget = new DataService();
    await localTarget.init(memoryPersist());
    localTarget.importJson(JSON.stringify({
      ...localExport,
      entries: [...localExport.entries, {
        ...localRow,
        id: 999,
        entry_date: "2026-11-28",
        content: "legacy local",
        entry_source: "local",
        created_at: "2026-11-28 10:00:00",
        updated_at: "2026-11-28 10:00:00",
      }],
    }));
    expect(localTarget.dayDetail("2026-11-28").groups.flatMap((group) => group.entries)
      .find((entry) => entry.content === "legacy local")?.startedAt).toBeNull();
  });

  it("同步状态可读，清除配置后状态归零", async () => {
    const svc = new DataService();
    await svc.init(memoryPersist());
    svc.setJiraTransport(transport());
    await svc.jiraSync({ full: true });

    const status = (await svc.dispatch("jira_status", {})) as {
      lastSync: string | null;
      lastResult: { ok: boolean; fetched: number; worklogsAdded: number } | null;
    };
    expect(status.lastSync).toBeTruthy();
    expect(status.lastResult?.ok).toBe(true);
    expect(status.lastResult?.fetched).toBe(1);
    expect(status.lastResult?.worklogsAdded).toBe(1);

    await svc.jiraConfigClear();
    const cleared = (await svc.dispatch("jira_status", {})) as {
      lastSync: string | null;
      lastResult: unknown;
    };
    expect(cleared.lastSync).toBeNull();
    expect(cleared.lastResult).toBeNull();
  });
});
