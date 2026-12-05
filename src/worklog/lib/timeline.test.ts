import { describe, expect, it } from "vitest";
import type { EntryGroup, WorkEntry } from "../types";
import { formatTimelineTime, layoutDayTimeline, layoutNowLineSegments } from "./timeline";

function entry(
  id: number,
  startedAt: string | null,
  effortHours: number | null,
  entryDate = "2026-12-04"
): WorkEntry {
  return {
    id,
    taskId: null,
    entryDate,
    content: `entry ${id}`,
    effortHours,
    startedAt,
    createdAt: `${entryDate} 12:00:00`,
    updatedAt: `${entryDate} 12:00:00`,
    entrySource: "local",
    externalWorklogId: null,
    externalUpdated: null,
  };
}

function groups(...entries: WorkEntry[]): EntryGroup[] {
  return [{ task: null, entries }];
}

describe("day timeline layout", () => {
  it("uses the default 08:00-22:00 range and expands by half-hour for earlier/later entries", () => {
    const defaultLayout = layoutDayTimeline(groups());
    expect([defaultLayout.startMinute, defaultLayout.endMinute]).toEqual([480, 1320]);

    const expanded = layoutDayTimeline(
      groups(
        entry(1, "2026-12-04 07:40:00", 0.5),
        entry(2, "2026-12-04 22:20:00", 1)
      )
    );
    expect([expanded.startMinute, expanded.endMinute]).toEqual([450, 1410]);
  });

  it("places overlapping intervals in separate lanes and reuses lanes when they no longer overlap", () => {
    const result = layoutDayTimeline(
      groups(
        entry(1, "2026-12-04 09:00:00", 2),
        entry(2, "2026-12-04 09:30:00", 1),
        entry(3, "2026-12-04 11:00:00", 0.5)
      )
    );
    expect(result.intervals.map(({ lane, laneCount }) => [lane, laneCount])).toEqual([
      [0, 2],
      [1, 2],
      [0, 1],
    ]);
  });

  it("keeps the now line out of occupied lanes while retaining it across free space", () => {
    const result = layoutDayTimeline(
      groups(
        entry(1, "2026-12-04 10:30:00", 1),
        entry(2, "2026-12-04 10:45:00", 0.25)
      )
    );

    expect(layoutNowLineSegments(result.intervals, 10 * 60 + 50)).toEqual([]);
    expect(layoutNowLineSegments(result.intervals, 11 * 60)).toEqual([
      { leftPercent: 50, widthPercent: 50 },
    ]);
    expect(layoutNowLineSegments(result.intervals, 12 * 60)).toEqual([
      { leftPercent: 0, widthPercent: 100 },
    ]);
  });

  it("keeps missing, invalid, and non-positive durations in the unscheduled section", () => {
    const result = layoutDayTimeline(
      groups(
        entry(1, null, 1),
        entry(2, "2026-12-04 10:00:00", null),
        entry(3, "2026-12-04 10:00:00", 0),
        entry(4, "2026-12-04 10:00:00", -1),
        entry(5, "invalid", 1),
        entry(6, "2026-12-03 10:00:00", 1)
      )
    );
    expect(result.intervals).toHaveLength(0);
    expect(result.unscheduled.map(({ entry: item }) => item.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("formats times beyond midnight without wrapping the hour", () => {
    expect(formatTimelineTime(24 * 60 + 30)).toBe("24:30");
  });
});
