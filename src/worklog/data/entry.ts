import { inTxn, run, type Database } from "./db";
import { isDateStr, nowStr } from "./dates";
import { getEntry, getTask } from "./models";
import { autoTransitionOnEntry, insertEntryRaw } from "./task";
import type { WorkEntry } from "../types";

export interface CreateEntryInput {
  taskId: number | null;
  entryDate: string;
  content: string;
  effortHours: number | null;
}

function validate(input: {
  entryDate?: string;
  content?: string;
  effortHours?: number | null;
}): void {
  if (input.entryDate !== undefined && !isDateStr(input.entryDate)) {
    throw new Error(`无效日期: ${input.entryDate}`);
  }
  if (input.content !== undefined && !input.content.trim()) {
    throw new Error("记录内容不能为空");
  }
  if (
    input.effortHours !== undefined &&
    input.effortHours !== null &&
    !(Number(input.effortHours) > 0 && Number(input.effortHours) <= 24)
  ) {
    throw new Error("投入量应为 0~24 之间的小时数，不填则留空");
  }
}

/** 新增工作条目；taskId 为空即"独立记录"。Jira 同步任务为只读，不允许本地新增工时 */
export function createEntry(db: Database, input: CreateEntryInput): WorkEntry {
  validate(input);
  if (input.taskId !== null) {
    const task = getTask(db, input.taskId);
    if (!task) throw new Error(`任务不存在: ${input.taskId}`);
    if (task.externalSource === "jira") {
      throw new Error("Jira 同步任务为只读：工时请在 Jira 记录，同步后会显示在这里");
    }
  }
  const content = input.content.trim();
  const now = nowStr();
  let id = 0;
  inTxn(db, () => {
    id = insertEntryRaw(db, input.taskId, input.entryDate, content, input.effortHours, now);
    if (input.taskId !== null) autoTransitionOnEntry(db, input.taskId, now);
  });
  return getEntry(db, id);
}

export function updateEntry(
  db: Database,
  entryId: number,
  patch: { entryDate?: string; content?: string; effortHours?: number | null }
): WorkEntry {
  validate(patch);
  const existing = getEntry(db, entryId);
  if (existing.entrySource === "jira") {
    throw new Error("Jira worklog 为只读镜像，不能在本地修改");
  }
  const entryDate = patch.entryDate ?? existing.entryDate;
  const content = patch.content !== undefined ? patch.content.trim() : existing.content;
  const effortHours = patch.effortHours !== undefined ? patch.effortHours : existing.effortHours;
  run(
    db,
    "UPDATE work_entry SET entry_date = ?, content = ?, effort_hours = ?, updated_at = ? WHERE id = ?",
    [entryDate, content, effortHours, nowStr(), entryId]
  );
  return getEntry(db, entryId);
}

export function removeEntry(db: Database, entryId: number): void {
  const existing = getEntry(db, entryId);
  if (existing.entrySource === "jira") {
    throw new Error("Jira worklog 为只读镜像，不能在本地删除");
  }
  run(db, "DELETE FROM work_entry WHERE id = ?", [entryId]);
}
