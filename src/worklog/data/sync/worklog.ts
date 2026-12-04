import { inTxn, q, run, type Database } from "../db";
import { nowStr } from "../dates";
import type { JiraConfigView } from "../../../../shared/types";
import { adfToText, apiVersionOf, httpMessage } from "./jira";
import type {
  JiraCurrentUser,
  JiraTransport,
  JiraWorklog,
  JiraWorklogAuthor,
  JiraWorklogResponse,
  MappedJiraWorklog,
} from "./types";

const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const DEFAULT_CONTENT = "Jira 工时记录";

export interface WorklogApplyResult {
  added: number;
  updated: number;
  removed: number;
}

function commentText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object") return adfToText(value).trim();
  return "";
}

function authorMatches(author: JiraWorklogAuthor | undefined, me: JiraCurrentUser): boolean {
  if (!author) return false;
  const mine = new Set(
    [me.name, me.key, me.accountId]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase())
  );
  if (mine.size === 0) return false;
  return [author.name, author.key, author.accountId].some(
    (v) => typeof v === "string" && mine.has(v.trim().toLowerCase())
  );
}

/** Jira worklog → 本地只读条目；缺 id / 日期 / 工时的记录跳过 */
export function mapJiraWorklog(raw: JiraWorklog): MappedJiraWorklog | null {
  const externalId = String(raw.id ?? "").trim();
  if (!externalId) return null;
  const started = String(raw.started ?? "");
  const entryDate = started.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) return null;
  const seconds = Number(raw.timeSpentSeconds ?? 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const effortHours = Math.round((seconds / 3600) * 100) / 100;
  if (effortHours <= 0) return null;
  // 保留 worklog 登记时的钟点，避免详情页显示成“同步时间”
  const startedAt = /^\d{4}-\d{2}-\d{2}T/.test(started)
    ? started.replace("T", " ").slice(0, 19)
    : `${entryDate} 00:00:00`;
  return {
    externalId,
    entryDate,
    startedAt,
    content: commentText(raw.comment) || DEFAULT_CONTENT,
    effortHours,
    externalUpdated: typeof raw.updated === "string" ? raw.updated : null,
  };
}

/**
 * 拉取单个 issue 的全部 worklog，并只保留当前登录用户的记录。
 * 任何一页失败都抛错，调用方据此跳过该 issue 的工时的“删除对账”，避免误删。
 */
export async function fetchIssueWorklogs(
  transport: JiraTransport,
  cfg: JiraConfigView,
  issueKey: string,
  me: JiraCurrentUser
): Promise<MappedJiraWorklog[]> {
  const mine = [me.name, me.key, me.accountId].filter((v): v is string => Boolean(v && v.trim()));
  if (mine.length === 0) throw new Error("无法确定 Jira 当前用户，已跳过工时同步");

  const out: MappedJiraWorklog[] = [];
  let startAt = 0;
  let total = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const path =
      `/rest/api/${apiVersionOf(cfg)}/issue/${encodeURIComponent(issueKey)}/worklog` +
      `?startAt=${startAt}&maxResults=${PAGE_SIZE}`;
    const res = await transport.request({ path });
    if (res.status !== 200) throw new Error(httpMessage(res.status, res.body));
    let data: JiraWorklogResponse;
    try {
      data = JSON.parse(res.body) as JiraWorklogResponse;
    } catch {
      throw new Error("Jira worklog 返回的不是合法 JSON");
    }
    const batch = Array.isArray(data.worklogs) ? data.worklogs : [];
    for (const raw of batch) {
      if (!authorMatches(raw.author, me)) continue;
      const mapped = mapJiraWorklog(raw);
      if (mapped) out.push(mapped);
    }
    total = Number(data.total ?? out.length);
    if (batch.length === 0 || startAt + batch.length >= total) return out;
    startAt += batch.length;
  }
  // 超过分页上限时抛错，调用方会跳过该 issue 的对账，避免误删未拉到的镜像
  throw new Error(`worklog 超过 ${MAX_PAGES * PAGE_SIZE} 条，已跳过该 issue 的工时同步`);
}

/**
 * 写入某个 Jira 任务的工时镜像：
 * - 按 (entry_source='jira', external_worklog_id) 幂等；
 * - 只动 entry_source='jira' 的行，绝不碰本地记录；
 * - reconcile=true 时删除本次未返回的旧镜像（Jira 侧已删除的 worklog）。
 */
export function applyIssueWorklogs(
  db: Database,
  taskId: number,
  worklogs: MappedJiraWorklog[],
  opts: { reconcile: boolean }
): WorklogApplyResult {
  const now = nowStr();
  let added = 0;
  let updated = 0;
  let removed = 0;
  const byId = new Map<string, MappedJiraWorklog>();
  for (const w of worklogs) byId.set(w.externalId, w);

  inTxn(db, () => {
    const existing = q<{
      id: number;
      external_worklog_id: string;
      entry_date: string;
      started_at: string | null;
      content: string;
      effort_hours: number | null;
      external_updated: string | null;
    }>(
      db,
      `SELECT id, external_worklog_id, entry_date, started_at, content, effort_hours, external_updated
       FROM work_entry WHERE task_id = ? AND entry_source = 'jira'`,
      [taskId]
    );
    const existingById = new Map(existing.map((r) => [r.external_worklog_id, r]));

    for (const w of byId.values()) {
      const ex = existingById.get(w.externalId);
      if (ex) {
        // 内容完全一致时跳过写入，保证“更新”统计不虚高
        const changed =
          ex.entry_date !== w.entryDate ||
          ex.started_at !== w.startedAt ||
          ex.content !== w.content ||
          Number(ex.effort_hours ?? 0) !== w.effortHours ||
          (ex.external_updated ?? null) !== (w.externalUpdated ?? null);
        if (!changed) continue;
        run(
          db,
          `UPDATE work_entry SET entry_date = ?, started_at = ?, content = ?, effort_hours = ?,
             external_updated = ?, updated_at = ? WHERE id = ?`,
          [w.entryDate, w.startedAt, w.content, w.effortHours, w.externalUpdated, now, Number(ex.id)]
        );
        updated++;
      } else {
        run(
          db,
          `INSERT INTO work_entry (
             task_id, entry_date, content, effort_hours, entry_source,
             external_worklog_id, external_updated, started_at, created_at, updated_at
           ) VALUES (?,?,?,?, 'jira', ?, ?, ?, ?, ?)`,
          [taskId, w.entryDate, w.content, w.effortHours, w.externalId, w.externalUpdated, w.startedAt, now, now]
        );
        added++;
      }
    }

    if (opts.reconcile) {
      const keep = [...byId.keys()];
      if (keep.length === 0) {
        const n = Number(
          q<{ n: number }>(
            db,
            "SELECT COUNT(*) AS n FROM work_entry WHERE task_id = ? AND entry_source = 'jira'",
            [taskId]
          )[0]?.n ?? 0
        );
        run(db, "DELETE FROM work_entry WHERE task_id = ? AND entry_source = 'jira'", [taskId]);
        removed += n;
      } else {
        const ph = keep.map(() => "?").join(",");
        const n = Number(
          q<{ n: number }>(
            db,
            `SELECT COUNT(*) AS n FROM work_entry
             WHERE task_id = ? AND entry_source = 'jira'
               AND external_worklog_id NOT IN (${ph})`,
            [taskId, ...keep]
          )[0]?.n ?? 0
        );
        run(
          db,
          `DELETE FROM work_entry
           WHERE task_id = ? AND entry_source = 'jira'
             AND external_worklog_id NOT IN (${ph})`,
          [taskId, ...keep]
        );
        removed += n;
      }
    }
  });

  return { added, updated, removed };
}
