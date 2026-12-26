import { vi } from "vitest";

const REM = 16;

/** Whether a window of this width in pixels matches `(width >= 80rem)` or `(width < 40rem)`. */
function matches(query: string, width: number): boolean {
  const [, sign, rem] = /^\(width (>=|<) ([\d.]+)rem\)$/.exec(query) ?? [];
  if (!sign) return false;
  return sign === "<" ? width < Number(rem) * REM : width >= Number(rem) * REM;
}

/** Gives the page a window of this width until `vi.unstubAllGlobals()`. The answer resizes it. */
export function windowOf(width: number): (next: number) => void {
  const listeners = new Set<() => void>();
  let now = width;
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return matches(query, now);
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return (next) => {
    now = next;
    listeners.forEach((listener) => listener());
  };
}
