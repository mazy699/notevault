import { describe, expect, it } from "vitest";
import { parseHolidayJson, importHolidays, holidayYears, seedBuiltinHolidays } from "./holiday";
import { HOLIDAY_CN_2025, HOLIDAY_CN_2026, HOLIDAY_CN_2027 } from "./holiday-data";
import { freshDb } from "./test-util";

describe("节假日数据", () => {
  it("解析 holiday-cn 格式：isOffDay 映射为 isWorkday 反值", () => {
    const p = parseHolidayJson(HOLIDAY_CN_2025);
    expect(p.year).toBe(2025);
    const first = p.entries[0];
    expect(first.name).toBe("元旦");
    expect(first.isWorkday).toBe(false);
    expect(p.entries.some((e) => e.isWorkday)).toBe(true);
  });

  it("解析 2027 年官方安排中的放假日与调休工作日", () => {
    const p = parseHolidayJson(HOLIDAY_CN_2027);
    const byDate = new Map(p.entries.map((entry) => [entry.date, entry]));

    expect(p.year).toBe(2027);
    expect(p.entries).toHaveLength(34);
    expect(byDate.get("2027-02-05")?.isWorkday).toBe(false);
    expect(byDate.get("2027-01-31")?.isWorkday).toBe(true);
    expect(byDate.get("2027-02-14")?.isWorkday).toBe(true);
    expect(byDate.get("2027-10-09")?.isWorkday).toBe(true);
  });

  it("解析自有格式 isWorkday 字段", () => {
    const p = parseHolidayJson(
      '{"year":2027,"days":[{"date":"2027-01-01","name":"元旦","isWorkday":false},{"date":"2027-01-09","name":"元旦调休","isWorkday":true}]}'
    );
    expect(p.year).toBe(2027);
    expect(p.entries[1].isWorkday).toBe(true);
  });

  it("非法 JSON 与缺字段报错", () => {
    expect(() => parseHolidayJson("not json")).toThrow();
    expect(() => parseHolidayJson('{"foo":1}')).toThrow();
    expect(() => parseHolidayJson('{"year":2026,"days":[]}')).toThrow();
  });

  it("按年覆盖导入：同年前数据被替换", async () => {
    const db = await freshDb();
    const r1 = importHolidays(db, HOLIDAY_CN_2026);
    expect(r1.years).toEqual([2026]);
    expect(r1.imported).toBeGreaterThan(30);
    const count1 = holidayYears(db);
    importHolidays(db, HOLIDAY_CN_2026);
    expect(holidayYears(db)).toEqual(count1);
    importHolidays(db, HOLIDAY_CN_2025);
    expect(holidayYears(db).sort()).toEqual([2025, 2026]);
  });

  it("已有数据库只追加较新的内置年度，不覆盖自定义数据", async () => {
    const db = await freshDb();
    importHolidays(
      db,
      '{"year":2026,"days":[{"date":"2026-01-03","name":"自定义","isWorkday":true}]}'
    );

    seedBuiltinHolidays(db);

    expect(holidayYears(db)).toEqual([2026, 2027]);
    expect(db.exec("SELECT name, is_workday FROM holiday WHERE date = '2026-01-03'")[0].values).toEqual([
      ["自定义", 1],
    ]);
  });

  it("已有的较新自定义年度不会被内置数据覆盖", async () => {
    const db = await freshDb();
    importHolidays(
      db,
      '{"year":2027,"days":[{"date":"2027-01-01","name":"自定义元旦","isWorkday":false}]}'
    );

    seedBuiltinHolidays(db);

    expect(holidayYears(db)).toEqual([2027]);
    expect(db.exec("SELECT name FROM holiday WHERE date = '2027-01-01'")[0].values).toEqual([
      ["自定义元旦"],
    ]);
  });
});
