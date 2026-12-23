import { act } from "@testing-library/react";
import { vi } from "vitest";

/** What a browser does when this device loses its network, or finds it again. */
export function network(there: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(there);
  act(() => void window.dispatchEvent(new Event(there ? "online" : "offline")));
}
