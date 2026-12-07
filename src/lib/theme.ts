export type ThemeMode = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "skripsi_theme";
export const THEME_EVENT_NAME = "skripsi-theme-change";

export function getStoredTheme(): ThemeMode {
  if (typeof window === "undefined") return "system";
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    /* abaikan */
  }
  return "system";
}

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(mode: ThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    /* abaikan */
  }
  const isDark = resolveIsDark(mode);
  document.documentElement.classList.toggle("dark", isDark);
  window.dispatchEvent(new CustomEvent(THEME_EVENT_NAME, { detail: { mode, isDark } }));
}
