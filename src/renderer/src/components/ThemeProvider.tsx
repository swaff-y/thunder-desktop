import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ThemePreference } from "../../../shared/settings";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { resolveTheme } from "../../../shared/settings";
import { applyTheme, PREFERS_DARK_QUERY, ThemeContext } from "../hooks/useTheme";

export function ThemeProvider({
  initialPreference,
  children,
}: {
  initialPreference: ThemePreference;
  children: ReactNode;
}): React.JSX.Element {
  const [preference, setPreference] = useState(initialPreference);
  const systemIsDark = useMediaQuery(PREFERS_DARK_QUERY);
  const theme = resolveTheme(preference, systemIsDark);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const value = useMemo(() => ({ preference, theme, setPreference }), [preference, theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
