import { createContext, useContext, useSyncExternalStore } from "react";

/**
 * One choice pauses all festival motion in this browser: the scenes, the decorations and the
 * page's moving layer (DESIGN.md, Festival themes). It survives reloads, and other open tabs
 * follow it.
 */
const key = "cartmandu.pauseFestival";
let paused = false;
try {
  paused = localStorage.getItem(key) === "yes";
} catch {
  /* Storage can be unavailable in private browsing. */
}
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== key) return;
    paused = event.newValue === "yes";
    notify();
  });
}

export function useFestivalPaused() {
  return useSyncExternalStore(subscribe, () => paused);
}

export function toggleFestivalPause() {
  paused = !paused;
  try {
    localStorage.setItem(key, paused ? "yes" : "no");
  } catch {
    /* Keep this tab's preference. */
  }
  notify();
}

/** True where the page's own pause control stands in for each festival scene's. */
export const PageWidePause = createContext(false);

/** For what moves on every day of the year (the home slides, the ad banner): it stands still too
 * while the page's one control is there and paused. */
export function usePagePaused() {
  const stopped = useFestivalPaused();
  return useContext(PageWidePause) && stopped;
}
