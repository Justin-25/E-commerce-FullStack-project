import { useSyncExternalStore } from "react";

/** Tailwind's `lg:` (64rem): from here the desktop layouts show, e.g. the account menu beside the page. */
export const DESKTOP = "(min-width: 64rem)";

/** Whether a media query matches now, and again whenever that changes (a resized window, a tablet turned sideways). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches
  );
}
