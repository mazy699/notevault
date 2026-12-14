import { describe, expect, it } from "vitest";
import { exportStore, openStore, migrate, run, sql, MIGRATIONS } from "./db";
import { freshDb } from "./test-util";
import { createTask } from "./task";
import { getTask } from "./models";
import { seedBuiltinHolidays, holidayYears } from "./holiday";

describe("存储层", () => {
  it("迁移幂等：重复执行 user_version 不变", async () => {
    const db = await freshDb();
    migrate(db);
    const v = Number(db.exec("PRAGMA user_version")[0].values[0][0]);
    expect(v).toBe(11);
  });

  it("迁移 11 只把旧 Jira created_at 回填为 started_at", async () => {
    const SQL = await sql();
    const db = new SQL.Database();
    db.run("PRAGMA foreign_keys = ON");
    for (const migration of MIGRATIONS.slice(0, 10)) db.run(migration);
    run(db, "INSERT INTO work_entry (entry_date, content, created_at, updated_at, entry_source) VALUES ('2026-12-01', 'jira', '2026-12-01 09:00:00', '2026-12-01 09:00:00', 'jira')");
    run(db, "INSERT INTO work_entry (entry_date, content, created_at, updated_at) VALUES ('2026-12-01', 'local', '2026-12-01 10:00:00', '2026-12-01 10:00:00')");
    run(db, "PRAGMA user_version = 10");
    migrate(db);
    const rows = db.exec("SELECT entry_source, started_at FROM work_entry ORDER BY id")[0].values;
    expect(rows).toEqual([
      ["jira", "2026-12-01 09:00:00"],
      ["local", null],
    ]);
  });

  it("导出字节后重新打开数据仍在", async () => {
    const s1 = await openStore(null);
    const t = createTask(s1.db, { title: "持久化测试", type: "planned_dev", priority: "medium" });
    const bytes = exportStore(s1);
    expect(bytes.length).toBeGreaterThan(0);
    const s2 = await openStore(bytes);
    expect(getTask(s2.db, t.id)!.title).toBe("持久化测试");
  });

  it("首次使用导入内置节假日（2024-2027）", async () => {
    const db = await freshDb();
    expect(holidayYears(db)).toEqual([]);
    seedBuiltinHolidays(db);
    const years = holidayYears(db);
    expect(years).toEqual([2024, 2025, 2026, 2027]);
  });
});
