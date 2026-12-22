import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdLeaderboard } from "../features/ads/AdLeaderboard";

const ads = ["Everest Sports", "Gadget Hub", "Book Corner"].map((brand, i) => ({
  campaign_id: `c${i}`,
  brand,
  headline: `${brand} headline`,
  sub: "Sub line",
  cta: "Visit the store",
  href: "/shops/everest",
  image_url: null,
  image_alt: null,
  bg: "#0e3b3a",
  fg: "#ffffff",
  audience: "Sports",
  token: `token-${i}`,
}));

const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** The one ad a shopper can read and use; the others lie hidden underneath. */
const shown = () => screen.getByRole("link").closest("[data-ad]")?.getAttribute("data-ad");

function pointer(type: string, pointerType: string) {
  const event = new MouseEvent(type, { bubbles: true });
  Object.defineProperty(event, "pointerType", { value: pointerType });
  fireEvent(screen.getByRole("region", { name: "Advertisement" }), event);
}

function show() {
  render(
    <MemoryRouter>
      <AdLeaderboard ads={ads} />
    </MemoryRouter>,
  );
}

describe("ad banner", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows each ad for seven seconds and keeps the others in place underneath", () => {
    show();
    expect(shown()).toBe("c0");
    advance(6999);
    expect(shown()).toBe("c0");
    advance(1);
    expect(shown()).toBe("c1");
    // Still there, so the banner keeps its height, but out of reach.
    expect(
      screen.getByText("Everest Sports headline").closest("[aria-hidden=true]"),
    ).not.toBeNull();
    advance(7000);
    advance(7000);
    expect(shown()).toBe("c0");
  });

  it("stands still while a finger or the mouse is on it, then starts a full turn", () => {
    show();
    for (const [on, off, kind] of [
      ["pointerdown", "pointerup", "touch"],
      ["pointerdown", "pointercancel", "touch"],
      ["pointerover", "pointerout", "mouse"],
    ] as const) {
      const before = shown();
      advance(5000);
      pointer(on, kind);
      advance(20000);
      expect(shown()).toBe(before);
      pointer(off, kind);
      advance(6999);
      expect(shown()).toBe(before);
      advance(1);
      expect(shown()).not.toBe(before);
    }
  });

  it("does not stay stuck after a tap, which phones also report as a mouse", () => {
    show();
    pointer("pointerdown", "touch");
    pointer("pointerup", "touch");
    fireEvent.mouseEnter(screen.getByRole("region", { name: "Advertisement" }));
    advance(7000);
    expect(shown()).toBe("c1");
  });

  it("stands still while something in it has the focus", () => {
    show();
    act(() => screen.getByRole("link").focus());
    advance(20000);
    expect(shown()).toBe("c0");
  });

  it("goes to the ad of a dot and marks that dot", () => {
    show();
    const dot = screen.getByRole("button", { name: "Show ad 3 of 3" });
    fireEvent.click(dot);
    expect(shown()).toBe("c2");
    expect(dot).toHaveAttribute("aria-current", "true");
  });

  it("does not move by itself under reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    show();
    advance(30000);
    expect(shown()).toBe("c0");
  });
});
