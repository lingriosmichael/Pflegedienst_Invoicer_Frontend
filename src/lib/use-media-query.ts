"use client";

import { useSyncExternalStore } from "react";

/** True while the media query matches. On the server and the first paint: `fallback`. */
export function useMediaQuery(query: string, fallback = false): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => fallback
  );
}

/** Below Tailwind's `sm` (640 px): list rows instead of tables (review G8). */
export const NARROW_QUERY = "(max-width: 639.98px)";
