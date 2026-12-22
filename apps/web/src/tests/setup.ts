import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";

import "../i18n";

// The first seller, admin or rider screen of a file also waits for its code (app/lazyPages.tsx).
configure({ asyncUtilTimeout: 3000 });

// Without a remembered look the shop opens in the calendar's, which would make every test depend
// on today's date (features/sales/shopLook.ts).
beforeEach(() => localStorage.setItem("cartmandu.look", "classic"));

afterEach(() => {
  cleanup();
  localStorage.clear(); // every test starts as a first visit
  sessionStorage.clear();
  vi.restoreAllMocks();
});
