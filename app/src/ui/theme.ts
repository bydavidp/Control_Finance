import { syncStatusBar } from "../native";

export type Theme = "auto" | "light" | "dark";

const KEY = "cf.theme";
const dark = matchMedia("(prefers-color-scheme: dark)");

export function getTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === "light" || saved === "dark" ? saved : "auto";
}

// index.html aplica el mismo criterio antes de pintar, para evitar un destello.
function apply(): void {
  const theme = getTheme();
  const resolved = theme === "auto" ? (dark.matches ? "dark" : "light") : theme;
  document.documentElement.dataset.theme = resolved;
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg);
  void syncStatusBar(resolved);
}

export function setTheme(theme: Theme): void {
  if (theme === "auto") localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  apply();
}

export function startTheme(): void {
  apply();
  dark.addEventListener("change", apply);
}
