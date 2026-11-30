import { useState } from "react";
import { useTaskList, useProjects, useTaskTypes, useJiraArchiveMissing } from "../queries/hooks";
import { useUi } from "../stores/ui";
import { Select } from "../components/common/Select";
import { QuickStatusActions } from "../components/task/QuickStatusActions";
import { ExternalBadge } from "../components/task/ExternalBadge";
import {
  DEFAULT_TASK_TYPES,
  PRIORITY_LABELS,
  STATUS_OPTIONS,
  taskTypeColor,
  taskTypeLabel,
  taskTypeOptions,
} from "../lib/colors";

export function TaskListPage() {
  const [status, setStatus] = useState<string>("");
  const [type, setType] = useState<string>("");
  const [project, setProject] = useState<string>("");
  const [source, setSource] = useState<string>("");
  const [search, setSearch] = useState("");
  const projects = useProjects();
  const taskTypes = useTaskTypes().data ?? DEFAULT_TASK_TYPES;
  const typeOptions = taskTypeOptions(taskTypes);
  const { data, isLoading } = useTaskList({
    status: status || null,
    type: type || null,
    search: search || null,
    projectId: project ? Number(project) : null,
  });
  const openTask = useUi((s) => s.openTask);
  const projectNameById = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
  const archiveMissing = useJiraArchiveMissing();
  // 来源筛选在前端完成（任务列表接口不分页）
  const visible = (data ?? []).filter((t) =>
    source === "jira" ? t.externalSource === "jira" : source === "local" ? !t.externalSource : true
  );
  const missingCount = (data ?? []).filter(
    (t) => t.externalSource === "jira" && t.externalMissing && t.status !== "cancelled"
  ).length;

  const archiveAllMissing = (): void => {
    if (
      !window.confirm(
        `归档 ${missingCount} 个已不可见的 Jira 任务？\n\n只把本地任务标记为已取消，不会删除任务、工作记录或 Jira 数据。`
      )
    ) {
      return;
    }
    archiveMissing.mutate(undefined, {
      onError: (e) => window.alert(e instanceof Error ? e.message : String(e)),
    });
  };

  return (
    <div className="h-full overflow-auto px-4 py-4">
      <div className="mx-auto max-w-[1000px]">
        <div className="mb-3 flex items-center gap-2">
          <h1 className="text-base font-semibold text-gray-800">任务列表</h1>
          <span className="text-[11px] text-gray-400">已完成/已取消的任务保留全部历史记录与色块</span>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <Select
            value={project}
            onChange={setProject}
            options={[{ value: "", label: "全部项目" }, ...(projects.data ?? []).map((p) => ({ value: String(p.id), label: p.name }))]}
            className="w-36"
          />
          <Select
            value={status}
            onChange={setStatus}
            options={[{ value: "", label: "全部状态" }, ...STATUS_OPTIONS]}
            className="w-32"
          />
          <Select
            value={type}
            onChange={setType}
            options={[{ value: "", label: "全部类型" }, ...typeOptions]}
            className="w-32"
          />
          <Select
            value={source}
            onChange={setSource}
            options={[
              { value: "", label: "全部分类" },
              { value: "local", label: "手动创建" },
              { value: "jira", label: "Jira 同步" },
            ]}
            className="w-32"
          />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索标题 / 描述 / Jira key"
            className="min-w-[180px] flex-1 rounded border border-gray-300 bg-white px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
          />
          {missingCount > 0 && (
            <button
              type="button"
              onClick={archiveAllMissing}
              disabled={archiveMissing.isPending}
              className="shrink-0 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-700 hover:bg-amber-100 disabled:opacity-50"
            >
              {archiveMissing.isPending ? "归档中…" : `归档已不可见 (${missingCount})`}
            </button>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          {isLoading && <div className="py-16 text-center text-sm text-gray-400">加载中…</div>}
          {!isLoading && visible.length === 0 && (
            <div className="py-16 text-center text-sm text-gray-400">没有匹配的任务</div>
          )}
          {visible.map((t) => (
              <div
                key={t.id}
                className="grid grid-cols-[minmax(0,1fr)_140px_136px] items-center gap-4 border-b border-gray-100 px-4 py-2.5 text-left last:border-b-0 hover:bg-blue-50/40"
              >
                <div className="min-w-0">
                  <button type="button" onClick={() => openTask(t.id)} className="flex w-full min-w-0 items-center gap-3 text-left">
                    <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: taskTypeColor(taskTypes, t.type) }} />
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-sm font-medium ${t.status === "cancelled" ? "text-gray-400 line-through" : "text-gray-800"}`}>
                        {t.title}
                      </div>
                      <div className="text-[11px] text-gray-400">
                        {projectNameById.get(t.projectId) ? `${projectNameById.get(t.projectId)} · ` : ""}
                        {taskTypeLabel(taskTypes, t.type)} · 优先级 {PRIORITY_LABELS[t.priority]}
                        {t.lastActivity ? ` · 最近活动 ${t.lastActivity}` : " · 尚无记录"}
                      </div>
                    </div>
                  </button>
                  {t.externalSource && (
                    <div className="mt-0.5 pl-6">
                      <ExternalBadge task={t} showParent />
                    </div>
                  )}
                </div>
                <div className="text-right text-[11px]">
                  {!t.externalSource && t.status !== "in_progress" && t.status !== "done" && (
                    <div className="mb-1 text-gray-500">
                      {t.status === "todo"
                        ? "待开始"
                        : t.status === "on_hold"
                          ? "搁置"
                          : t.status === "cancelled"
                            ? "已取消"
                            : t.status}
                    </div>
                  )}
                  <div className="text-gray-400">
                    {t.estimateDays != null ? `预估 ${t.estimateDays} 天` : "未预估"}
                    {` / 实际 ${t.occupiedDays} 天`}
                  </div>
                </div>
                {t.externalSource ? (
                  <span
                    className="justify-self-end rounded bg-gray-100 px-2 py-1 text-[11px] text-gray-500"
                    title="Jira 同步任务：状态以 Jira 为准，本地只读"
                  >
                    {STATUS_OPTIONS.find((o) => o.value === t.status)?.label ?? t.status} · Jira 只读
                  </span>
                ) : (
                  <QuickStatusActions taskId={t.id} status={t.status} className="justify-self-end" />
                )}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
