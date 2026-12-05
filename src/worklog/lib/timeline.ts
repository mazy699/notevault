import type { EntryGroup, Task, WorkEntry } from "../types";

export interface TimelineEntry {
  entry: WorkEntry;
  task: Task | null;
}

export interface TimelineInterval extends TimelineEntry {
  startMinute: number;
  endMinute: number;
  lane: number;
  laneCount: number;
}

export interface DayTimelineLayout {
  startMinute: number;
  endMinute: number;
  intervals: TimelineInterval[];
  unscheduled: TimelineEntry[];
}

export interface TimelineNowLineSegment {
  leftPercent: number;
  widthPercent: number;
}

const DEFAULT_START = 8 * 60;
const DEFAULT_END = 22 * 60;

function startedMinute(entry: WorkEntry): number | null {
  const value = entry.startedAt;
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (!match || value.slice(0, 10) !== entry.entryDate) return null;
  const [, year, month, day, hour, minute, second] = match.map(Number);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  return hour * 60 + minute + second / 60;
}

export function layoutDayTimeline(
  groups: EntryGroup[],
  bounds: { startMinute?: number; endMinute?: number } = {}
): DayTimelineLayout {
  const entries = groups.flatMap((group) =>
    group.entries.map((entry) => ({ entry, task: group.task }))
  );
  const intervals: Omit<TimelineInterval, "lane" | "laneCount">[] = [];
  const unscheduled: TimelineEntry[] = [];

  for (const item of entries) {
    const startMinute = startedMinute(item.entry);
    const effortHours = item.entry.effortHours;
    if (startMinute === null || effortHours == null || !Number.isFinite(effortHours) || effortHours <= 0) {
      unscheduled.push(item);
      continue;
    }
    intervals.push({
      ...item,
      startMinute,
      endMinute: startMinute + effortHours * 60,
    });
  }

  intervals.sort(
    (a, b) =>
      a.startMinute - b.startMinute ||
      a.endMinute - b.endMinute ||
      a.entry.id - b.entry.id
  );

  const laidOut: TimelineInterval[] = [];
  let component: typeof intervals = [];
  let componentEnd = -Infinity;
  const placeComponent = (): void => {
    if (component.length === 0) return;
    const laneEnds: number[] = [];
    const assigned = component.map((interval) => {
      let lane = laneEnds.findIndex((end) => end <= interval.startMinute);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = interval.endMinute;
      return { ...interval, lane };
    });
    laidOut.push(...assigned.map((interval) => ({ ...interval, laneCount: laneEnds.length })));
    component = [];
    componentEnd = -Infinity;
  };

  for (const interval of intervals) {
    if (component.length > 0 && interval.startMinute >= componentEnd) placeComponent();
    component.push(interval);
    componentEnd = Math.max(componentEnd, interval.endMinute);
  }
  placeComponent();

  const defaultStart = bounds.startMinute ?? DEFAULT_START;
  const defaultEnd = bounds.endMinute ?? DEFAULT_END;
  const first = intervals.length ? Math.min(...intervals.map((item) => item.startMinute)) : defaultStart;
  const last = intervals.length ? Math.max(...intervals.map((item) => item.endMinute)) : defaultEnd;
  const startMinute = Math.min(defaultStart, Math.floor(first / 30) * 30);
  const endMinute = Math.max(defaultEnd, Math.ceil(last / 30) * 30);

  return { startMinute, endMinute, intervals: laidOut, unscheduled };
}

export function layoutNowLineSegments(
  intervals: TimelineInterval[],
  minute: number
): TimelineNowLineSegment[] {
  const active = intervals.filter(
    (item) => item.startMinute <= minute && minute < item.endMinute
  );
  if (active.length === 0) return [{ leftPercent: 0, widthPercent: 100 }];

  const laneCount = Math.max(...active.map((item) => item.laneCount));
  const occupied = active
    .map((item) => ({
      left: item.lane / laneCount,
      right: (item.lane + 1) / laneCount,
    }))
    .sort((a, b) => a.left - b.left);

  const segments: TimelineNowLineSegment[] = [];
  let cursor = 0;
  for (const range of occupied) {
    if (range.left > cursor) {
      segments.push({
        leftPercent: cursor * 100,
        widthPercent: (range.left - cursor) * 100,
      });
    }
    cursor = Math.max(cursor, range.right);
  }
  if (cursor < 1) {
    segments.push({
      leftPercent: cursor * 100,
      widthPercent: (1 - cursor) * 100,
    });
  }
  return segments;
}

export function formatTimelineTime(value: number): string {
  const minutes = Math.round(value);
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
