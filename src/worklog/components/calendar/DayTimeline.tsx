import { useEffect, useMemo, useState } from "react";
import type { WorkEntry } from "../../types";
import { DEFAULT_TASK_TYPES, rgba, taskTypeColor } from "../../lib/colors";
import { fmtHours } from "../../lib/effort";
import { todayStr } from "../../lib/date";
import { formatTimelineTime, layoutDayTimeline, layoutNowLineSegments } from "../../lib/timeline";
import { useVaultTheme } from "../../lib/theme";
import { useTaskTypes } from "../../queries/hooks";

const MINUTE_HEIGHT = 1.25;
const TIME_AXIS_WIDTH = 48;

export function DayTimeline({
  date,
  groups,
  onOpenEntry,
  className = "",
}: {
  date: string;
  groups: Parameters<typeof layoutDayTimeline>[0];
  onOpenEntry: (entry: WorkEntry) => void;
  className?: string;
}) {
  const layout = useMemo(() => layoutDayTimeline(groups), [groups]);
  const taskTypes = useTaskTypes().data ?? DEFAULT_TASK_TYPES;
  const theme = useVaultTheme();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const timelineHeight = (layout.endMinute - layout.startMinute) * MINUTE_HEIGHT;
  const laneCount = Math.max(1, ...layout.intervals.map((item) => item.laneCount));
  const chartWidth = Math.max(280, laneCount * 116);
  const ticks: number[] = [];
  for (let minute = layout.startMinute; minute <= layout.endMinute; minute += 30) {
    ticks.push(minute);
  }
  const nowMinute = now.getHours() * 60 + now.getMinutes();
  const showNow = date === todayStr() && nowMinute >= layout.startMinute && nowMinute <= layout.endMinute;
  const nowLineSegments = showNow ? layoutNowLineSegments(layout.intervals, nowMinute) : [];

  const openEntry = (entry: WorkEntry): void => onOpenEntry(entry);
  const intervalTitle = (item: (typeof layout.intervals)[number]): string => {
    const task = item.task?.title ?? "独立记录";
    return `${task} · ${item.entry.content}\n${formatTimelineTime(item.startMinute)}-${formatTimelineTime(item.endMinute)}（结束时间按工时估算） · ${fmtHours(item.entry.effortHours)}`;
  };

  return (
    <div className={`min-h-0 overflow-y-auto ${className}`}>
      <div className="sticky top-0 z-20 border-b border-gray-200 bg-white px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-gray-800">当天时间轴</h3>
          <span className="text-[10px] text-gray-400">
            {layout.intervals.length} 条 · {formatTimelineTime(layout.startMinute)}–{formatTimelineTime(layout.endMinute)}
          </span>
        </div>
        <p className="mt-1 text-[10px] leading-4 text-gray-500">
          结束时间根据记录工时估算，并非实际结束时间
        </p>
      </div>

      {layout.intervals.length === 0 && layout.unscheduled.length === 0 ? (
        <div className="px-3 py-10 text-center text-xs text-gray-400">当天还没有记录</div>
      ) : (
        <>
          {layout.intervals.length > 0 && (
            <div className="overflow-x-auto px-2 py-3">
              <div className="flex" style={{ minWidth: `${TIME_AXIS_WIDTH + chartWidth}px` }}>
                <div className="relative shrink-0" style={{ width: TIME_AXIS_WIDTH, height: timelineHeight }}>
                  {ticks.filter((minute) => !showNow || Math.abs(minute - nowMinute) > 12).map((minute) => (
                    <span
                      key={minute}
                      className="absolute right-1 -translate-y-1/2 text-[10px] tabular-nums text-gray-400"
                      style={{ top: (minute - layout.startMinute) * MINUTE_HEIGHT }}
                    >
                      {formatTimelineTime(minute)}
                    </span>
                  ))}
                  {showNow && (
                    <span
                      className="absolute left-0 z-20 -translate-y-1/2 rounded bg-red-500 px-1 text-[9px] leading-4 text-white"
                      style={{ top: (nowMinute - layout.startMinute) * MINUTE_HEIGHT }}
                    >
                      现在
                    </span>
                  )}
                </div>
                <div className="relative flex-1" style={{ height: timelineHeight }}>
                  {ticks.map((minute) => (
                    <div
                      key={minute}
                      className={`absolute inset-x-0 border-t ${
                        minute % 60 === 0 ? "border-gray-300" : "border-gray-100"
                      }`}
                      style={{ top: (minute - layout.startMinute) * MINUTE_HEIGHT }}
                    />
                  ))}
                  {layout.intervals.map((item) => {
                    const height = (item.endMinute - item.startMinute) * MINUTE_HEIGHT;
                    const color = item.task ? taskTypeColor(taskTypes, item.task.type) : "#14b8a6";
                    const background = theme === "dark" ? 0.3 : 0.12;
                    const showDetails = height >= 46;
                    return (
                      <button
                        key={item.entry.id}
                        type="button"
                        title={intervalTitle(item)}
                        aria-label={intervalTitle(item)}
                        onClick={() => openEntry(item.entry)}
                        className="absolute z-10 flex min-w-0 flex-col overflow-hidden rounded-sm border-l-[3px] px-1.5 py-1 text-left shadow-sm hover:brightness-105 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        style={{
                          top: (item.startMinute - layout.startMinute) * MINUTE_HEIGHT,
                          left: `${(item.lane * 100) / item.laneCount}%`,
                          width: `calc(${100 / item.laneCount}% - 3px)`,
                          height: Math.max(8, height),
                          borderLeftColor: color,
                          backgroundColor: rgba(color, background),
                          color: theme === "dark" ? "#e2e8f0" : "#1f2937",
                        }}
                      >
                        <span className="truncate text-[10px] font-semibold leading-4">
                          {item.task?.title ?? "独立记录"}
                        </span>
                        {showDetails && (
                          <>
                            <span className="truncate text-[10px] leading-4">{item.entry.content}</span>
                            <span className="truncate text-[9px] leading-4 opacity-75">
                              {formatTimelineTime(item.startMinute)}–{formatTimelineTime(item.endMinute)} · {fmtHours(item.entry.effortHours)} · {item.entry.entrySource === "jira" ? "Jira" : "本地"}
                            </span>
                          </>
                        )}
                      </button>
                    );
                  })}
                  {showNow && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-20"
                      style={{ top: (nowMinute - layout.startMinute) * MINUTE_HEIGHT }}
                    >
                      {nowLineSegments.map(({ leftPercent, widthPercent }, index) => (
                        <span
                          key={index}
                          className="absolute top-0 border-t-2 border-red-500"
                          style={{
                            left: `${leftPercent}%`,
                            width: `${widthPercent}%`,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {layout.unscheduled.length > 0 && (
            <section className="border-t border-gray-200 px-3 py-3">
              <h4 className="mb-2 text-xs font-semibold text-gray-600">未定时间 · {layout.unscheduled.length}</h4>
              <div className="space-y-1.5">
                {layout.unscheduled.map(({ entry, task }) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => openEntry(entry)}
                    className="block w-full rounded border border-gray-200 bg-gray-50 px-2.5 py-2 text-left hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11px] font-medium text-gray-700">
                        {task?.title ?? "独立记录"}
                      </span>
                      <span className="shrink-0 text-[10px] text-gray-400">
                        {entry.effortHours != null && entry.effortHours > 0 ? fmtHours(entry.effortHours) : "未填写工时"}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-gray-500">{entry.content}</span>
                    <span className="mt-1 block text-[9px] text-gray-400">
                      {entry.startedAt ? "开始时间无效" : "未填写开始时间"} · {entry.entrySource === "jira" ? "Jira" : "本地"}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
