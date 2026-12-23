import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import { loadPanelWords } from "../i18n";

// The first screen of a file also waits for its code (app/laterPages.ts).
configure({ asyncUtilTimeout: 3000 });

// Most panel tests render one part of a panel, without the route that fetches its texts.
await loadPanelWords();

// Without a remembered look the shop opens in the calendar's, which would make every test depend
// on today's date (features/sales/shopLook.ts).
beforeEach(() => localStorage.setItem("cartmandu.look", "classic"));

afterEach(() => {
  cleanup();
  localStorage.clear(); // every test starts as a first visit
  sessionStorage.clear();
  vi.restoreAllMocks();
});
