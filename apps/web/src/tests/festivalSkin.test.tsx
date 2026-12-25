import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** A festival dresses every shopping page (DESIGN.md, Festival themes; ADR 0038): a stripe on the
 * header, decorations hanging under it, a light moving layer and one control that pauses it all.
 * Which festival is the calendar's or the admin's choice, never a sale's. */
const SALE = {
  id: "e1",
  slug: "dashain-sale",
  name_en: "Dashain Sale",
  name_ne: null,
  starts_at: "2026-12-19T00:00:00Z",
  ends_at: "2026-12-24T00:00:00Z",
  status: "running",
  theme: "dashain",
  available_offers: 2,
};
const look = (value: string) => ({ "GET /api/v1/festival/look": () => json({ look: value }) });
const SELLER = {
  id: "00000000-0000-4000-8000-000000000002",
  email: "hari@example.com",
  full_name: "Hari Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Hamro Juta Pasal", verification_status: "verified" },
};

const stripe = () => document.querySelector(".festival-stripe");
const garland = () => document.querySelector(".festival-garland");
const sky = () => document.querySelector(".festival-sky");
/** Long enough for an answer to arrive and be drawn. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

// Two days before Christmas, in the evening in Kathmandu: the look is on in full.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T04:00:00Z") });
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("festival skin on the shopping pages", () => {
  it("hangs the decorations of the festival the calendar brings", async () => {
    mockApi(look("calendar"));
    renderApp("/products");
    await waitFor(() => expect(stripe()).toHaveAttribute("data-festival", "christmas"));
    expect(garland()).toHaveAttribute("data-festival", "christmas");
    expect(sky()).toHaveAttribute("data-festival", "christmas");
    // Decoration only: screen readers skip all of it.
    for (const layer of [stripe(), garland(), sky()])
      expect(layer?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "Pause all motion" })).toHaveLength(1);
  });

  it("starts light: decorations, but nothing moving over the page until the last days", async () => {
    vi.setSystemTime(new Date("2026-12-20T14:00:00Z"));
    mockApi(look("calendar"));
    renderApp("/products");
    await waitFor(() => expect(garland()).toHaveAttribute("data-festival", "christmas"));
    expect(stripe()).toHaveAttribute("data-festival", "christmas");
    expect(sky()).toBeNull();
  });

  it("keeps a product's page still, with its decorations", async () => {
    mockApi(look("dashain"));
    renderApp("/products/kettle");
    await waitFor(() => expect(garland()).toHaveAttribute("data-festival", "dashain"));
    expect(sky()).toBeNull();
  });

  it("is plain on a day between two festivals", async () => {
    vi.setSystemTime(new Date("2027-01-12T06:00:00Z"));
    const { requests } = mockApi(look("calendar"));
    renderApp("/products");
    await waitFor(() => expect(requests.some((r) => r.url.includes("/festival/look"))).toBe(true));
    await settle();
    expect(stripe()).toBeNull();
    expect(garland()).toBeNull();
  });

  it("wears the festival the admin chose, whatever the day", async () => {
    mockApi(look("holi"));
    renderApp("/products");
    await waitFor(() => expect(garland()).toHaveAttribute("data-festival", "holi"));
    expect(stripe()).toHaveAttribute("data-festival", "holi");
  });

  it("wears nothing once the admin turned the festival look off", async () => {
    mockApi({ ...look("classic"), "GET /api/v1/sales/current": () => json([SALE]) });
    renderApp("/products");
    await waitFor(() => expect(localStorage.getItem("cartmandu.look")).toBe("classic"));
    expect(stripe()).toBeNull();
    expect(garland()).toBeNull();
    expect(sky()).toBeNull();
  });

  it("does not change clothes for a sale of another festival", async () => {
    const sales = vi.fn(() => json([SALE]));
    mockApi({ ...look("calendar"), "GET /api/v1/sales/current": sales });
    renderApp("/");
    const hero = screen.getByRole("region", { name: "Featured collection" });
    // The sale's own banner keeps the sale's artwork.
    await waitFor(() => expect(hero.querySelector('[data-festival="dashain"]')).not.toBeNull());
    expect(garland()).toHaveAttribute("data-festival", "christmas");
  });

  it("opens in the look of the last visit while today's is on its way", async () => {
    localStorage.setItem("cartmandu.look", "tihar");
    mockApi({ "GET /api/v1/festival/look": () => new Promise<Response>(() => {}) });
    renderApp("/products");
    expect(garland()).toHaveAttribute("data-festival", "tihar");
    await settle();
    expect(garland()).toHaveAttribute("data-festival", "tihar");
  });

  it("follows the calendar when the look cannot be read", async () => {
    localStorage.setItem("cartmandu.look", "not a look");
    const failing = vi.fn(() => problem(503, "unavailable"));
    mockApi({ "GET /api/v1/festival/look": failing });
    renderApp("/products");
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await settle();
    expect(garland()).toHaveAttribute("data-festival", "christmas");
  });

  it("keeps checkout to the header stripe", async () => {
    mockApi(look("calendar"));
    renderApp("/checkout");
    await waitFor(() => expect(stripe()).toHaveAttribute("data-festival", "christmas"));
    expect(garland()).toBeNull();
    expect(sky()).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause all motion" })).toBeNull();
  });

  it("leaves a seller's screens plain and never asks for the look", async () => {
    document.cookie = "tcn_csrf=test-token; path=/";
    try {
      const { requests } = mockApi({
        ...look("calendar"),
        "GET /api/v1/auth/me": () => json(SELLER),
        "GET /api/v1/sales/current": () => json([SALE]),
      });
      renderApp("/products");
      await screen.findByText("My shop");
      await settle();
      expect(stripe()).toBeNull();
      expect(garland()).toBeNull();
      expect(sky()).toBeNull();
      expect(requests.some((r) => /festival\/look|sales\/current/.test(r.url))).toBe(false);
      // Their next page opens plain at once.
      expect(localStorage.getItem("cartmandu.look")).toBe("classic");
    } finally {
      document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    }
  });

  it("pauses every festival layer from one control and remembers it", async () => {
    mockApi(look("dashain"));
    const user = userEvent.setup();
    renderApp("/");
    const hero = screen.getByRole("region", { name: "Featured collection" });
    await waitFor(() => expect(hero.querySelector('[data-festival="dashain"]')).not.toBeNull());
    expect(hero.querySelector("canvas")).toBeNull();
    // The page's control stands in for the hero's own.
    expect(within(hero).queryByRole("button", { name: /motion|slideshow/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Pause all motion" }));
    expect(screen.getAllByRole("button", { name: "Play all motion" })).toHaveLength(1);
    expect(localStorage.getItem("cartmandu.pauseFestival")).toBe("yes");
    expect(garland()).toHaveAttribute("data-paused");
    expect(sky()).toHaveAttribute("data-paused");
    expect(hero.querySelector(".hero-progress")).toBeNull(); // the slides stand still too
    await user.click(screen.getByRole("button", { name: "Play all motion" }));
    expect(localStorage.getItem("cartmandu.pauseFestival")).toBe("no");
    expect(garland()).not.toHaveAttribute("data-paused");
    expect(sky()).not.toHaveAttribute("data-paused");
  });

  it("takes a sale page's own festival", async () => {
    const tihar = {
      ...SALE,
      id: "e2",
      slug: "tihar-sale",
      name_en: "Tihar Sale",
      theme: "tihar",
      status: "upcoming",
      starts_at: "2026-12-24T00:00:00Z",
      ends_at: "2026-12-26T00:00:00Z",
      available_offers: 0,
    };
    mockApi({
      ...look("calendar"),
      "GET /api/v1/sales/current": () => json([SALE, tihar]),
      "GET /api/v1/sales/tihar-sale": () => json({ event: tihar, items: [] }),
    });
    renderApp("/sale/tihar-sale");
    await waitFor(() => expect(stripe()).toHaveAttribute("data-festival", "tihar"));
    expect(garland()).toHaveAttribute("data-festival", "tihar");
  });

  it("keeps the decorations still under reduced motion, with nothing moving to pause", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      mockApi(look("calendar"));
      renderApp("/products");
      await waitFor(() => expect(garland()).toHaveAttribute("data-festival", "christmas"));
      expect(sky()).toBeNull();
      expect(screen.queryByRole("button", { name: /motion|slideshow/ })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
