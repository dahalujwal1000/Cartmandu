import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import "../i18n";

// The first seller, admin or rider screen of a file also waits for its code (app/lazyPages.tsx).
configure({ asyncUtilTimeout: 3000 });

afterEach(() => {
  cleanup();
  localStorage.clear(); // every test starts as a first visit
  sessionStorage.clear();
  vi.restoreAllMocks();
});
