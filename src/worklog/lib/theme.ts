import { useEffect, useState } from "react";

/**
 * 真实主题来源：NoteVault 全局主题（<html class="dark">）。
 * worklog 内置的 theme 状态是旧版遗留（只在自身 toggleTheme 时更新），
 * 与 NoteVault 全局切换不同步；色块透明度/文字对比度必须按真实主题计算。
 */
export function useVaultTheme(): "light" | "dark" {
  const read = (): "light" | "dark" =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";
  const [theme, setTheme] = useState<"light" | "dark">(read);
  useEffect(() => {
    const el = document.documentElement;
    const observer = new MutationObserver(() => setTheme(read()));
    observer.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}
