import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { api } from "../api/client";

const serverAnswers = () =>
  api.GET("/api/v1/health").then(
    ({ response }) => response.ok,
    () => false,
  );

/**
 * Without a connection every request waits, and goes on by itself when it is back (TanStack Query).
 * The browser only knows whether this device has a network, and a shop that runs on this very
 * computer answers without one: then nothing has to wait. This is also looked at when the app
 * opens, because it can open from its offline copy (public/sw.js).
 */
onlineManager.setEventListener((setOnline) => {
  const look = () => {
    setOnline(navigator.onLine);
    if (!navigator.onLine) void serverAnswers().then((answered) => answered && setOnline(true));
  };
  look();
  window.addEventListener("online", look);
  window.addEventListener("offline", look);
  return () => {
    window.removeEventListener("online", look);
    window.removeEventListener("offline", look);
  };
});

const subscribe = (changed: () => void) => onlineManager.subscribe(changed);
const isOnline = () => onlineManager.isOnline();

/** False while requests have to wait for a connection. */
export const useOnline = () => useSyncExternalStore(subscribe, isOnline);
