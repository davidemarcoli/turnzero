"use client";

import { useSyncExternalStore } from "react";

export function useMediaQuery(query: string, serverDefault = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverDefault,
  );
}

/** 7 days on desktop, 3 on tablets, 1 on phones. */
export function useVisibleDayCount(): 1 | 3 | 7 {
  const lg = useMediaQuery("(min-width: 1024px)", true);
  const sm = useMediaQuery("(min-width: 640px)", true);
  return lg ? 7 : sm ? 3 : 1;
}

export const useIsDesktop = () => useMediaQuery("(min-width: 640px)", true);
