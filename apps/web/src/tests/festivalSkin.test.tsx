import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** A running festival dresses every shopping page, not only the home hero (DESIGN.md,
 * Festival themes): a stripe on the header, decorations hanging under it, a light moving layer
 * and one control that pauses it all. */
const HOUR = 3_600_000;
const at = (fromNow: number) => new Date(Date.now() + fromNow).toISOString();
const SALE = {
  id: "e1",
  slug: "christmas-sale",
  name_en: "Christmas Sale",
  name_ne: null,
  starts_at: at(-HOUR),
  ends_at: at(48 * HOUR),
  status: "running",
  theme: "christmas",
  available_offers: 2,
};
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

describe("festival skin on the shopping pages", () => {
  it("hangs the running festival's decorations and motion on a shopping page", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([SALE]) });
    renderApp("/products");
    await waitFor(() => expect(stripe()).toHaveAttribute("data-festival", "christmas"));
    expect(garland()).toHaveAttribute("data-festival", "christmas");
    expect(sky()).toHaveAttribute("data-festival", "christmas");
    // Decoration only: screen readers skip all of it.
    for (const layer of [stripe(), garland(), sky()])
      expect(layer?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "Pause all motion" })).toHaveLength(1);
  });

  it("keeps checkout to the header stripe", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([SALE]) });
    renderApp("/checkout");
    await waitFor(() => expect(stripe()).toHaveAttribute("data-festival", "christmas"));
    expect(garland()).toBeNull();
    expect(sky()).toBeNull();
    expect(screen.queryByRole("button", { name: "Pause all motion" })).toBeNull();
  });

  it("leaves a seller's screens plain and never asks for the sales", async () => {
    document.cookie = "tcn_csrf=test-token; path=/";
    try {
      const { requests } = mockApi({
        "GET /api/v1/auth/me": () => json(SELLER),
        "GET /api/v1/sales/current": () => json([SALE]),
      });
      renderApp("/products");
      await screen.findByText("My shop");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(stripe()).toBeNull();
      expect(garland()).toBeNull();
      expect(sky()).toBeNull();
      expect(requests.some((request) => request.url.includes("/sales/current"))).toBe(false);
    } finally {
      document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    }
  });

  it("shows nothing while no themed sale runs", async () => {
    const sales = vi.fn(() =>
      json([
        { ...SALE, id: "e2", slug: "plain-sale", theme: "classic" },
        { ...SALE, status: "upcoming", starts_at: at(HOUR), ends_at: at(9 * HOUR) },
      ]),
    );
    mockApi({ "GET /api/v1/sales/current": sales });
    renderApp("/products");
    await waitFor(() => expect(sales).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stripe()).toBeNull();
    expect(garland()).toBeNull();
    expect(sky()).toBeNull();
  });

  it("pauses every festival layer from one control and remembers it", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([{ ...SALE, theme: "dashain" }]) });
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

  it("shows the whole headline when the festival has nothing on sale yet", async () => {
    mockApi({ "GET /api/v1/sales/current": () => json([{ ...SALE, available_offers: 0 }]) });
    renderApp("/");
    const headline = await screen.findByRole("heading", { level: 1, name: /Your money waits/ });
    expect(headline).toHaveClass("hero-intro"); // smaller on phones and never cut (showcase.css)
  });

  it("takes a sale page's own festival", async () => {
    const tihar = {
      ...SALE,
      id: "e2",
      slug: "tihar-sale",
      name_en: "Tihar Sale",
      theme: "tihar",
      status: "upcoming",
      starts_at: at(24 * HOUR),
      ends_at: at(72 * HOUR),
      available_offers: 0,
    };
    mockApi({
      "GET /api/v1/sales/current": () => json([{ ...SALE, theme: "dashain" }, tihar]),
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
      mockApi({ "GET /api/v1/sales/current": () => json([SALE]) });
      renderApp("/products");
      await waitFor(() => expect(garland()).toHaveAttribute("data-festival", "christmas"));
      expect(sky()).toBeNull();
      expect(screen.queryByRole("button", { name: /motion|slideshow/ })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
