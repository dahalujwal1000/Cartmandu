import { useSyncExternalStore } from "react";

/**
 * Whether a CSS media query matches, kept up to date as the window changes. Use it only where
 * the DOM itself must differ between sizes (content moving to another place in the page);
 * plain styling belongs in responsive classes. Where `matchMedia` is missing (tests, very old
 * browsers) the fallback is used.
 */
export function useMediaQuery(query: string, fallback: boolean): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener("change", onChange);
      return () => list?.removeEventListener("change", onChange);
    },
    () => window.matchMedia?.(query).matches ?? fallback,
    () => fallback,
  );
}
