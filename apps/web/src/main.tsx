import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { wordsReady } from "./i18n";
import "./styles/index.css";
import { App } from "./app/App";
import { fetchNextPages } from "./app/laterPages";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

void wordsReady.then(() =>
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);

window.addEventListener("load", fetchNextPages);

// Installable app and an offline shell, in the production build only (M13, public/sw.js). The
// dev server would serve stale modules from the cache, so it never registers one.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}
