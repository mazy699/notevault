import { useMemo, useState, type DragEvent } from "react";
import { useProjects, useTaskList, useTaskSetStatus, useTaskTypes } from "../queries/hooks";
import { useUi } from "../stores/ui";
import { Select } from "../components/common/Select";
import { ExternalBadge } from "../components/task/ExternalBadge";
import { BOARD_DROP_STATUSES, filterBoardTasks, groupTasksByStatus } from "../lib/board";
import {
  DEFAULT_TASK_TYPES,
  PRIORITY_LABELS,
  STATUS_COLORS,
  taskTypeColor,
  taskTypeLabel,
  taskTypeOptions,
} from "../lib/colors";
import { fmtHours } from "../lib/effort";
import type { TaskStatus, TaskWithStats } from "../types";

/**
 * 看板视图：按状态分列（待开始/进行中/搁置/已完成，已取消默认隐藏）。
 * - 手动创建任务可拖到其他状态列（落库 task_set_status）；
 * - Jira 同步任务只读：不可拖拽，状态以 Jira 为准；
 * - 过滤/搜索口径与任务列表一致（来源在前端过滤）。
 */
export function BoardPage() {
  const [project, setProject] = useState("");
  const [type, setType] = useState("");
  const [source, setSource] = useState("");
  const [search, setSearch] = useState("");
  const [showCancelled, setShowCancelled] = useState(false);
  const [dragTaskId, setDragTaskId] = useState<number | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);

  const { data, isLoading } = useTaskList({});
  const projects = useProjects();
  const taskTypes = useTaskTypes().data ?? DEFAULT_TASK_TYPES;
  const projectNameById = new Map((projects.data ?? []).map((p) => [p.id, p.name]));
  const typeOptions = taskTypeOptions(taskTypes);
  const openTask = useUi((s) => s.openTask);
  const statusMut = useTaskSetStatus();

  const visible = useMemo(
    () =>
      filterBoardTasks(data ?? [], {
        projectId: project ? Number(project) : null,
        type: type || null,
        source: source || null,
        search: search || null,
      }),
    [data, project, type, source, search]
  );
  const columns = useMemo(
    () => groupTasksByStatus(visible, { showCancelled }),
    [visible, showCancelled]
  );

  const clearDrag = (): void => {
    setDragTaskId(null);
    setOverStatus(null);
  };

  const onDragStart = (e: DragEvent<HTMLDivElement>, task: TaskWithStats): void => {
    // Jira 同步任务只读：状态以 Jira 为准，不允许拖拽
    if (task.externalSource) {
      e.preventDefault();
      return;
    }
    setDragTaskId(task.id);
    e.dataTransfer.setData("text/plain", String(task.id));
    e.dataTransfer.effectAllowed = "move";
  };

  const onColumnDragOver = (e: DragEvent<HTMLDivElement>, status: TaskStatus): void => {
    if (dragTaskId == null || !BOARD_DROP_STATUSES.includes(status)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (overStatus !== status) setOverStatus(status);
  };

  const onColumnDrop = (e: DragEvent<HTMLDivElement>, status: TaskStatus): void => {
    e.preventDefault();
    const raw = e.dataTransfer.getData("text/plain");
    const taskId = Number(raw || dragTaskId);
    const task = (data ?? []).find((t) => t.id === taskId);
    clearDrag();
    if (!task || task.externalSource || !BOARD_DROP_STATUSES.includes(status)) return;
    if (task.status === status) return;
    statusMut.mutate(
      { taskId: task.id, status },
      { onError: (err) => window.alert(err instanceof Error ? err.message : String(err)) }
    );
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <h1 className="text-base font-semibold text-gray-800">看板</h1>
        <span className="text-[11px] text-gray-400">
          拖动「手动创建」的卡片到其他状态列即可改状态；Jira 同步任务只读，状态以 Jira 为准
        </span>
        <span className="flex-1" />
        <Select
          value={project}
          onChange={setProject}
          options={[
            { value: "", label: "全部项目" },
            ...(projects.data ?? []).map((p) => ({ value: String(p.id), label: p.name })),
          ]}
          className="w-36"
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
        <label className="flex shrink-0 items-center gap-1.5 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={showCancelled}
            onChange={(e) => setShowCancelled(e.target.checked)}
            className="h-3.5 w-3.5"
          />
          显示已取消
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-x-auto px-4 pb-4">
        {isLoading && <div className="py-20 text-center text-sm text-gray-400">加载中…</div>}
        {!isLoading && (
          <div className="flex h-full min-h-[320px] gap-3">
            {columns.map((col) => {
              const dropEnabled = BOARD_DROP_STATUSES.includes(col.status);
              const active = overStatus === col.status;
              return (
                <div
                  key={col.status}
                  onDragOver={(e) => onColumnDragOver(e, col.status)}
                  onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                      setOverStatus((s) => (s === col.status ? null : s));
                    }
                  }}
                  onDrop={(e) => onColumnDrop(e, col.status)}
                  className={`flex h-full w-[264px] shrink-0 flex-col rounded-xl border bg-white shadow-sm transition-colors ${
                    active && dropEnabled
                      ? "border-blue-300 ring-2 ring-blue-200"
                      : "border-gray-200"
                  }`}
                >
                  <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-3 py-2">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ backgroundColor: STATUS_COLORS[col.status] }}
                    />
                    <span className="text-xs font-semibold text-gray-700">{col.label}</span>
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500">
                      {col.tasks.length}
                    </span>
                    {!dropEnabled && <span className="ml-auto text-[10px] text-gray-400">只读展示</span>}
                  </div>
                  <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
                    {col.tasks.length === 0 && (
                      <div className="rounded-lg border border-dashed border-gray-200 py-8 text-center text-[11px] text-gray-400">
                        暂无任务
                      </div>
                    )}
                    {col.tasks.map((t) => {
                      const dragging = dragTaskId === t.id;
                      const color = taskTypeColor(taskTypes, t.type);
                      const overEstimate =
                        t.estimateDays != null && t.occupiedDays > t.estimateDays;
                      return (
                        <div
                          key={t.id}
                          draggable={!t.externalSource}
                          onDragStart={(e) => onDragStart(e, t)}
                          onDragEnd={clearDrag}
                          onClick={() => openTask(t.id)}
                          title={t.externalSource ? "Jira 同步任务：状态以 Jira 为准，不能在看板拖动" : undefined}
                          className={`cursor-pointer rounded-lg border border-gray-200 bg-white p-2.5 text-left shadow-sm transition-all hover:border-blue-300 ${
                            dragging ? "opacity-40" : ""
                          } ${t.externalSource ? "" : "active:cursor-grabbing"}`}
                        >
                          <div className="flex items-start gap-1.5">
                            <span
                              className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span className="line-clamp-2 min-w-0 text-[12.5px] font-medium leading-snug text-gray-800">
                              {t.title}
                            </span>
                          </div>
                          <div className="mt-1 truncate pl-3.5 text-[10.5px] text-gray-400">
                            {projectNameById.get(t.projectId) ? `${projectNameById.get(t.projectId)} · ` : ""}
                            {taskTypeLabel(taskTypes, t.type)} · 优先级 {PRIORITY_LABELS[t.priority]}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-3.5 text-[10.5px] text-gray-500">
                            {t.estimateDays != null && <span>预估 {t.estimateDays} 天</span>}
                            {t.occupiedDays > 0 && (
                              <span className={overEstimate ? "text-red-500" : ""}>
                                实际 {t.occupiedDays} 天
                              </span>
                            )}
                            {t.totalHours != null && <span>{fmtHours(t.totalHours)}</span>}
                            {t.estimateDays == null && t.occupiedDays === 0 && (
                              <span className="text-gray-300">尚无记录</span>
                            )}
                          </div>
                          <div className="mt-1.5 flex items-center justify-between gap-1 pl-3.5">
                            {t.externalSource ? (
                              <ExternalBadge task={t} showParent className="min-w-0" />
                            ) : (
                              <span className="text-[10px] text-gray-300">手动创建</span>
                            )}
                            <span className="shrink-0 text-[10px] text-gray-400">
                              {t.lastActivity ? `最近 ${t.lastActivity.slice(5)}` : ""}
                            </span>
                          </div>
                          {t.externalSource && (
                            <div className="mt-1 pl-3.5">
                              <span className="rounded bg-gray-100 px-1 py-px text-[9.5px] text-gray-500">
                                Jira 只读
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
