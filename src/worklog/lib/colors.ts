import type { TaskPriority, TaskStatus, TaskType, TaskTypeDefinition } from "../types";

export const DEFAULT_TASK_TYPES: TaskTypeDefinition[] = [
  { id: "planned_dev", label: "排期开发", color: "#3b82f6", order: 0, builtin: true },
  { id: "prod_issue", label: "线上/排查", color: "#f59e0b", order: 1, builtin: true },
  { id: "daily_ops", label: "日常运维", color: "#14b8a6", order: 2, builtin: true },
  { id: "urgent_insert", label: "紧急插入", color: "#ef4444", order: 3, builtin: true },
];

export const TYPE_COLORS: Record<string, string> = {
  planned_dev: "#3b82f6",
  urgent_insert: "#ef4444",
  prod_issue: "#f59e0b",
  daily_ops: "#14b8a6",
};

export const TYPE_LABELS: Record<string, string> = {
  planned_dev: "排期开发",
  urgent_insert: "紧急插入",
  prod_issue: "线上/排查",
  daily_ops: "日常运维",
};

export const TYPE_ORDER: string[] = ["planned_dev", "prod_issue", "daily_ops", "urgent_insert"];

export function taskTypeLabel(types: TaskTypeDefinition[], type: TaskType): string {
  return types.find((item) => item.id === type)?.label ?? TYPE_LABELS[type] ?? type;
}

export function taskTypeColor(types: TaskTypeDefinition[], type: TaskType): string {
  return types.find((item) => item.id === type)?.color ?? TYPE_COLORS[type] ?? "#64748b";
}

export function taskTypeOptions(types: TaskTypeDefinition[]): { value: string; label: string }[] {
  return types.map((item) => ({ value: item.id, label: item.label }));
}

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "高",
  medium: "中",
  low: "低",
};

export const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: "待开始",
  in_progress: "进行中",
  on_hold: "搁置",
  done: "已完成",
  cancelled: "已取消",
};

export const STATUS_COLORS: Record<TaskStatus, string> = {
  todo: "#94a3b8",
  in_progress: "#2563eb",
  on_hold: "#d97706",
  done: "#16a34a",
  cancelled: "#9ca3af",
};

export function rgba(hex: string, alpha: number): string {
  const v = hex.replace("#", "");
  const r = parseInt(v.slice(0, 2), 16);
  const g = parseInt(v.slice(2, 4), 16);
  const b = parseInt(v.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ---------------- 工时块文字对比度 ----------------

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const v = m[1];
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

/** 颜色按 alpha 叠加到指定底色上的实际混合色（与浏览器渲染一致） */
export function mixOver(hex: string, alpha: number, base: Rgb): Rgb {
  const c = parseHex(hex) ?? [100, 116, 139];
  const a = Math.min(1, Math.max(0, alpha));
  return [0, 1, 2].map((i) => Math.round(c[i] * a + base[i] * (1 - a))) as Rgb;
}

function channelLuminance(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: Rgb): number {
  return 0.2126 * channelLuminance(rgb[0]) + 0.7152 * channelLuminance(rgb[1]) + 0.0722 * channelLuminance(rgb[2]);
}

function contrastRatio(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT_DARK = "rgba(15, 23, 42, 0.92)";
const TEXT_DARK_SUB = "rgba(15, 23, 42, 0.62)";
const TEXT_LIGHT = "rgba(255, 255, 255, 0.95)";
const TEXT_LIGHT_SUB = "rgba(255, 255, 255, 0.8)";
const DARK_TEXT_LUM = relativeLuminance([15, 23, 42]);
const WHITE_LUM = 1;

export interface EffortTextColors {
  text: string;
  sub: string;
}

/**
 * 工时块文字色（Issue #33）：
 * - 浅色主题的浅/中档优先深色文字，深色档与深色主题用白色文字；
 * - 安全兜底：所选颜色对比度不足 3:1 时（自定义深色类型色 + 低透明度档）改用对比度更高的一档。
 */
export function effortTextColors(hex: string, alpha: number, theme: "light" | "dark"): EffortTextColors {
  const base: Rgb = theme === "dark" ? [22, 26, 34] : [255, 255, 255];
  const bgLum = relativeLuminance(mixOver(hex, alpha, base));
  const ratioDark = contrastRatio(bgLum, DARK_TEXT_LUM);
  const ratioWhite = contrastRatio(bgLum, WHITE_LUM);
  const preferredDark = theme === "light" && alpha < 1;
  const preferredRatio = preferredDark ? ratioDark : ratioWhite;
  const useDark = preferredRatio >= 3 ? preferredDark : ratioDark >= ratioWhite;
  return useDark ? { text: TEXT_DARK, sub: TEXT_DARK_SUB } : { text: TEXT_LIGHT, sub: TEXT_LIGHT_SUB };
}

/** 自绘 Select 组件的选项集 */
export const TYPE_OPTIONS = taskTypeOptions(DEFAULT_TASK_TYPES);
export const PRIORITY_OPTIONS = (Object.keys(PRIORITY_LABELS) as TaskPriority[]).map((p) => ({
  value: p,
  label: PRIORITY_LABELS[p],
}));
export const STATUS_OPTIONS = (Object.keys(STATUS_LABELS) as TaskStatus[]).map((s) => ({
  value: s,
  label: STATUS_LABELS[s],
}));
