import type { MonthOverview } from "../../types";
import { useUi } from "../../stores/ui";
import { DEFAULT_TASK_TYPES, STATUS_COLORS, rgba, taskTypeColor } from "../../lib/colors";
import { useTaskTypes } from "../../queries/hooks";
import { todayStr } from "../../lib/date";
import { useVaultTheme } from "../../lib/theme";

/** 月视图：日历格子 + 任务 chip（上限 3 个），悬浮 chip 跨天高亮同任务 */
export function MonthGrid({ overview }: { overview: MonthOverview }) {
  const taskTypes = useTaskTypes().data ?? DEFAULT_TASK_TYPES;
  const hoverTaskId = useUi((s) => s.hoverTaskId);
  const setHover = useUi((s) => s.setHover);
  const openTask = useUi((s) => s.openTask);
  const setAnchor = useUi((s) => s.setAnchor);
  const openDayDetail = useUi((s) => s.openDayDetail);
  const theme = useVaultTheme();
  const today = todayStr();

  const chipsByDate = new Map(overview.monthDays.map((d) => [d.date, d.chips]));
  const plansByDate = new Map(overview.monthDays.map((d) => [d.date, d.plans]));
  const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <div className="grid grid-cols-7 border-b border-gray-200 bg-gray-50/60">
        {weekdays.map((w) => (
          <div key={w} className="px-2 py-1.5 text-center text-xs font-medium text-gray-400">
            {w}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {overview.days.map((meta) => {
          const chips = chipsByDate.get(meta.date) ?? [];
          const plans = plansByDate.get(meta.date) ?? [];
          const off = !meta.isWorkday;
          const isToday = meta.date === today;
          const shown = chips.slice(0, 3);
          // 已记录优先；剩余槽位展示 Jira / 外部计划（虚线）
          const shownPlans = plans.slice(0, Math.max(0, 3 - shown.length));
          const rest = chips.length - shown.length + plans.length - shownPlans.length;
          return (
            <div
              key={meta.date}
              className={`min-h-[96px] cursor-pointer border-b border-r border-gray-100 p-1.5 transition-colors last:border-r-0 hover:bg-blue-50/40 ${
                off ? "bg-gray-50/80" : ""
              } ${isToday ? "bg-blue-50/50 ring-1 ring-inset ring-blue-200" : ""}`}
              title="点击查看当天详情"
              onClick={() => {
                setAnchor(meta.date);
                openDayDetail(meta.date);
              }}
            >
              <div className="mb-1 flex items-center gap-1">
                <span
                  className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-xs font-medium ${
                    isToday
                      ? "bg-blue-600 text-white"
                      : meta.isOffTag
                        ? "text-red-500"
                        : off
                          ? "text-gray-400"
                          : "text-gray-600"
                  }`}
                >
                  {Number(meta.date.slice(8))}
                </span>
                {meta.tag && meta.isOffTag && <span className="truncate text-[10px] text-red-400">{meta.tag}</span>}
                {meta.tag && !meta.isOffTag && (
                  <span className="rounded bg-orange-100 px-1 text-[10px] font-medium text-orange-600">班</span>
                )}
              </div>
              <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
                {shown.map((chip) => {
                  const dimmed = hoverTaskId !== null && hoverTaskId !== chip.taskId;
                  const done = chip.status === "done";
                  const color = taskTypeColor(taskTypes, chip.type);
                  return (
                    <div
                      key={chip.taskId}
                      className={`flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 transition-opacity hover:brightness-95 ${
                        dimmed ? "opacity-20" : ""
                      }`}
                      style={{
                        backgroundColor: rgba(color, theme === "dark" ? 0.3 : 0.12),
                        borderLeft: `3px solid ${color}`,
                      }}
                      title={`${chip.title}${done ? "（已完成）" : ""}`}
                      onMouseEnter={() => setHover(chip.taskId)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => openTask(chip.taskId)}
                    >
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: done ? STATUS_COLORS.done : color }}
                      />
                      <span className={`truncate text-[11px] text-gray-700 ${done ? "line-through opacity-60" : ""}`}>
                        {chip.title}
                      </span>
                    </div>
                  );
                })}
                {shownPlans.map((chip) => {
                  const dimmed = hoverTaskId !== null && hoverTaskId !== chip.taskId;
                  // 计划日期已过仍处于未完成状态：红色提示逾期
                  const overdue = meta.date < today;
                  const color = overdue ? "#ef4444" : taskTypeColor(taskTypes, chip.type);
                  return (
                    <div
                      key={`plan-${chip.taskId}`}
                      className={`flex cursor-pointer items-center gap-1 rounded border border-dashed px-1.5 py-1 transition-opacity hover:brightness-95 ${
                        dimmed ? "opacity-20" : ""
                      }`}
                      style={{
                        borderColor: color,
                        backgroundColor: rgba(color, theme === "dark" ? 0.12 : 0.04),
                      }}
                      title={`计划${overdue ? "（已逾期）" : ""}：${chip.title}${chip.externalId ? `（${chip.externalId}）` : ""}`}
                      onMouseEnter={() => setHover(chip.taskId)}
                      onMouseLeave={() => setHover(null)}
                      onClick={() => openTask(chip.taskId)}
                    >
                      <span className="truncate text-[11px] text-gray-500">
                        {chip.externalId ? `${chip.externalId} · ` : "计划 · "}
                        {chip.title}
                      </span>
                    </div>
                  );
                })}
                {rest > 0 && <div className="px-1.5 text-[10px] text-gray-400">+{rest} 个任务</div>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
