import { createContext, useContext } from "react";
import {
  DEFAULT_THEME_PREFERENCE,
  isThemePreference,
  type Theme,
  type ThemePreference,
} from "../../../shared/settings";

export const PREFERS_DARK_QUERY = "(prefers-color-scheme: dark)";

export interface ThemeContextValue {
  preference: ThemePreference;
  theme: Theme;
  /**
   * Previews a preference by re-theming the app. It does not persist: the
   * Settings modal saves on Save and restores the saved one on Cancel.
   */
  setPreference: (preference: ThemePreference) => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function resolveTheme(preference: ThemePreference, systemIsDark: boolean): Theme {
  if (preference !== "system") return preference;
  return systemIsDark ? "dark" : "light";
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
}

/**
 * TD-112: runs before the React tree mounts so the first paint is already in
 * the saved palette. Falls back to Original when IPC is unavailable.
 */
export async function bootstrapTheme(): Promise<ThemePreference> {
  let preference = DEFAULT_THEME_PREFERENCE;
  try {
    const saved = await window.thunder?.settings.get("theme");
    if (isThemePreference(saved)) preference = saved;
  } catch {
    // IPC failure (or no thunder bridge in tests) — keep Original.
  }
  applyTheme(resolveTheme(preference, window.matchMedia(PREFERS_DARK_QUERY).matches));
  return preference;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
