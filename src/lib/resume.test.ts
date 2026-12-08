import { describe, expect, it } from "vitest";
import {
  RESUME_COOLDOWN_MS,
  RESUME_FRAME_RELOAD_MIN_HIDDEN_MS,
  RESUME_MIN_HIDDEN_MS,
  decideResume,
  isViewerAreaEmpty,
  type ResumeSignals,
  type ViewerAreaProbe,
} from "./resume";

const base: ResumeSignals = {
  hasActiveTab: true,
  kind: "markdown",
  contentPresent: true,
  contentLoading: false,
  areaEmpty: false,
  hiddenForMs: RESUME_MIN_HIDDEN_MS,
  online: true,
  sinceLastRecoveryMs: RESUME_COOLDOWN_MS,
};

describe("decideResume 生命周期恢复决策", () => {
  it("没有激活标签时不恢复", () => {
    expect(decideResume("visibility", { ...base, hasActiveTab: false }).recover).toBe(false);
  });

  it("短暂切走不触发恢复，长时间隐藏且内容正常也不无谓重载", () => {
    expect(decideResume("visibility", { ...base, hiddenForMs: RESUME_MIN_HIDDEN_MS - 1 }).recover).toBe(false);
    expect(decideResume("visibility", base)).toEqual({
      recover: false,
      refetch: false,
      reloadFrame: false,
      remount: false,
    });
  });

  it("回到前台时内容缺失或渲染区为空才重新拉取", () => {
    const missing = decideResume("visibility", { ...base, contentPresent: false });
    expect(missing).toMatchObject({ recover: true, refetch: true, remount: false });

    const empty = decideResume("visibility", { ...base, areaEmpty: true });
    expect(empty).toMatchObject({ recover: true, refetch: true, remount: true });
  });

  it("读取悬挂（contentLoading）时回到前台会强制开启新请求", () => {
    const r = decideResume("visibility", { ...base, contentPresent: false, contentLoading: true });
    expect(r.refetch).toBe(true);
  });

  it("冷却窗口内抑制自动恢复，手动重试不受限", () => {
    const signals = { ...base, contentPresent: false, sinceLastRecoveryMs: RESUME_COOLDOWN_MS - 1 };
    expect(decideResume("visibility", signals).recover).toBe(false);
    expect(decideResume("pageshow", signals).recover).toBe(false);
    expect(decideResume("manual", signals)).toMatchObject({ recover: true, refetch: true, remount: true });
  });

  it("离线时自动恢复不发起请求，手动仍可尝试", () => {
    const signals = { ...base, contentPresent: false, online: false };
    expect(decideResume("online", signals).recover).toBe(false);
    expect(decideResume("manual", signals).recover).toBe(true);
  });

  it("pageshow/online 不要求最小隐藏时长，但受内容状态约束", () => {
    expect(decideResume("pageshow", { ...base, hiddenForMs: 0 }).recover).toBe(false);
    expect(decideResume("pageshow", { ...base, hiddenForMs: 0, areaEmpty: true }).recover).toBe(true);
    expect(decideResume("online", { ...base, hiddenForMs: 0, contentPresent: false }).refetch).toBe(true);
  });

  it("HTML 短时间后台不重建 iframe（保留滚动/表单状态）", () => {
    const r = decideResume("visibility", { ...base, kind: "html", hiddenForMs: 10_000 });
    expect(r).toMatchObject({ recover: false, refetch: false, reloadFrame: false });
  });

  it("HTML 长时间后台或 pageshow 恢复时重建 iframe", () => {
    const longHidden = decideResume("visibility", {
      ...base,
      kind: "html",
      hiddenForMs: RESUME_FRAME_RELOAD_MIN_HIDDEN_MS,
    });
    expect(longHidden).toMatchObject({ recover: true, refetch: false, reloadFrame: true });

    const bfcache = decideResume("pageshow", { ...base, kind: "html", hiddenForMs: Infinity });
    expect(bfcache).toMatchObject({ recover: true, reloadFrame: true });
  });

  it("HTML 内容缺失时重新拉取；长时间后台同时重载 iframe", () => {
    const r = decideResume("visibility", {
      ...base,
      kind: "html",
      contentPresent: false,
      hiddenForMs: RESUME_FRAME_RELOAD_MIN_HIDDEN_MS,
    });
    expect(r).toMatchObject({ recover: true, refetch: true, reloadFrame: true, remount: false });
  });

  it("图片损坏时只重挂载，不做文本读取", () => {
    const r = decideResume("visibility", { ...base, kind: "image", contentPresent: false, areaEmpty: true });
    expect(r).toMatchObject({ recover: true, refetch: false, reloadFrame: false, remount: true });
  });

  it("不支持预览的文件类型不做恢复", () => {
    expect(decideResume("visibility", { ...base, kind: "other", contentPresent: false }).recover).toBe(false);
  });
});

const probe: ViewerAreaProbe = {
  hasContainer: true,
  hasFrame: false,
  hasImage: false,
  imageBroken: false,
  hasVisual: false,
  hasSpinner: false,
  textLength: 10,
};

describe("isViewerAreaEmpty DOM 探测判定", () => {
  it("容器不存在视为空白", () => {
    expect(isViewerAreaEmpty({ ...probe, hasContainer: false })).toBe(true);
  });

  it("有 iframe 时交给 reloadFrame，不判空白", () => {
    expect(isViewerAreaEmpty({ ...probe, hasFrame: true, textLength: 0 })).toBe(false);
  });

  it("正常图片不空白，损坏图片视为空白", () => {
    expect(isViewerAreaEmpty({ ...probe, hasImage: true, textLength: 0 })).toBe(false);
    expect(isViewerAreaEmpty({ ...probe, hasImage: true, imageBroken: true, textLength: 0 })).toBe(true);
  });

  it("svg/mermaid/spinner 都算有可见内容", () => {
    expect(isViewerAreaEmpty({ ...probe, hasVisual: true, textLength: 0 })).toBe(false);
    expect(isViewerAreaEmpty({ ...probe, hasSpinner: true, textLength: 0 })).toBe(false);
  });

  it("纯空白文字视为空白", () => {
    expect(isViewerAreaEmpty({ ...probe, textLength: 0 })).toBe(true);
    expect(isViewerAreaEmpty(probe)).toBe(false);
  });
});
