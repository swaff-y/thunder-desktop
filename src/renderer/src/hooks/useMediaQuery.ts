import { useCallback, useSyncExternalStore } from "react";

/**
 * TD-112: live `matchMedia` result. A subscription rather than state plus an
 * effect, so the first render already reads the real value and an OS change
 * re-renders without a stale frame.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
