import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { json, mockApi, NO_ADS, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** Ads on the home page (DESIGN.md 0 and 4, ADR 0032). */

const product = (n: number) => ({
  id: `p${n}`,
  slug: `product-${n}`,
  name_en: `Product ${n}`,
  name_ne: null,
  brand: null,
  category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
  best_price_paisa: 100_000 + n,
  mrp_paisa: null,
  offer_count: 2,
  in_stock: true,
  cod_available: true,
  image: null,
  rating_average: null,
  rating_count: 0,
});

const creative = (id: string, brand: string) => ({
  campaign_id: id,
  brand,
  headline: `${brand} headline`,
  sub: "Sub line",
  cta: "Visit the store",
  href: "/shops/everest",
  image_url: null,
  image_alt: null,
  bg: "#1f3557",
  fg: "#ffffff",
  audience: "Sports and outdoor",
  token: `token-${id}`,
});

const sponsored = (n: number, brand: string) => ({
  product: product(n),
  brand,
  audience: "Electronics",
  campaign_id: `c${n}`,
  token: `token-s${n}`,
});

const FULL = {
  promo: {
    headline: "Winter warmers",
    sub: "Warm clothes",
    cta: "Shop warm clothes",
    href: "/products?q=jacket",
  },
  leaderboard: [creative("a", "Everest Sports Nepal"), creative("b", "Kathmandu Gadget Hub")],
  // Product 3 is also a popular product: it must not appear twice.
  sponsored: [sponsored(3, "Newroad Electronics"), sponsored(90, "Himalayan Fashion Point")],
  split_paid: creative("c", "Kalimati Kirana Pasal"),
  split_house: {
    headline: "Sell on Cartmandu",
    sub: "Reach buyers",
    cta: "Open a store",
    href: "/register?as=seller",
  },
  brand_row: {
    creative: creative("d", "Baneshwor Book Corner"),
    shop_slug: "baneshwor-book-corner",
    products: [product(50), product(51), product(52)],
  },
};

const POPULAR = {
  items: Array.from({ length: 10 }, (_, i) => ({ product: product(i + 1), reason: "popular" })),
  fallback: true,
  model_version: null,
};

function withAds(ads: unknown = FULL) {
  return mockApi({
    "GET /api/v1/ads/home": () => json(ads),
    "GET /api/v1/recommendations": () => json(POPULAR),
  });
}

async function pickedCards() {
  const section = await screen.findByRole("region", { name: "Popular right now" });
  // The skeleton has 8 items too: wait until the real cards (with links) are there.
  await waitFor(() =>
    expect(within(section).getAllByRole("link", { name: /^Product/ })).toHaveLength(8),
  );
  return within(section).getAllByRole("listitem");
}

describe("home page ads", () => {
  it("puts sponsored cards at positions 1 and 6 only, labelled, and never twice", async () => {
    withAds();
    renderApp("/");
    const cards = await pickedCards();
    const flags = cards.map((c) => c.getAttribute("data-sponsored") === "true");
    expect(flags).toEqual([true, false, false, false, false, true, false, false]);
    expect(flags.filter(Boolean).length / cards.length).toBeLessThanOrEqual(0.25);
    expect(within(cards[0]!).getByText("Sponsored")).toBeVisible();
    expect(within(cards[0]!).getByText(/Promoted by Newroad Electronics/)).toBeVisible();
    // Product 3 is sponsored, so the organic list skips it.
    expect(screen.getAllByRole("link", { name: "Product 3" })).toHaveLength(1);
  });

  it("labels every paid slot and keeps the hero free of ads", async () => {
    withAds();
    renderApp("/");
    const board = await screen.findByRole("region", { name: "Advertisement" });
    expect(within(board).getAllByText("Ad")).toHaveLength(2); // one on each of its ads
    expect(within(board).getByText("Everest Sports Nepal headline")).toBeVisible();
    expect(within(board).getByRole("button", { name: "Show ad 2 of 2" })).toBeVisible();
    expect(screen.getByText("Kalimati Kirana Pasal headline")).toBeVisible();
    const row = screen.getByRole("region", { name: "Sponsored: Baneshwor Book Corner" });
    expect(within(row).getByText("Sponsored brand")).toBeVisible();
    // House ads say so instead of "Ad".
    expect(screen.getAllByText("From Cartmandu").length).toBeGreaterThan(0);
    expect(screen.queryByText("Winter warmers")).toBeNull();
    const hero = screen.getByRole("region", { name: "Featured collection" });
    expect(within(hero).queryByText("Ad")).toBeNull();
    expect(within(hero).queryByText("Sponsored")).toBeNull();
    expect(within(hero).queryByRole("button", { name: "Why this ad?" })).toBeNull();
  });

  it("uses the house promotion when there is no leaderboard", async () => {
    withAds({ ...FULL, leaderboard: [] });
    renderApp("/");
    expect(await screen.findByText("Winter warmers")).toBeVisible();
  });

  it("keeps phones to two ad placements: sponsored cards and one banner", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      withAds();
      renderApp("/");
      await pickedCards();
      expect(await screen.findByRole("region", { name: "Advertisement" })).toBeVisible();
      expect(screen.queryByText("Kalimati Kirana Pasal headline")).toBeNull();
      expect(screen.queryByRole("region", { name: "Sponsored: Baneshwor Book Corner" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("explains an ad in a dialog that Escape closes", async () => {
    withAds();
    const user = userEvent.setup();
    renderApp("/");
    const board = await screen.findByRole("region", { name: "Advertisement" });
    const why = within(board).getByRole("button", { name: "Why this ad?" });
    await user.click(why);
    const dialog = screen.getByRole("dialog", { name: "Why you see this ad" });
    expect(dialog).toHaveTextContent(
      "Everest Sports Nepal paid to show this in Sports and outdoor. It does not change search results",
    );
    expect(within(dialog).getByRole("link", { name: "How ads work on Cartmandu" })).toHaveAttribute(
      "href",
      "/ad-choices",
    );
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(why).toHaveFocus();
  });

  it("counts a click on a sponsored card", async () => {
    const { requests } = withAds();
    const user = userEvent.setup();
    renderApp("/");
    const cards = await pickedCards();
    await user.click(within(cards[0]!).getByRole("link", { name: "Product 3" }));
    await waitFor(() => {
      const sent = requests.find((r) => new URL(r.url).pathname === "/api/v1/ads/events");
      expect(sent).toBeDefined();
    });
    const sent = requests.find((r) => new URL(r.url).pathname === "/api/v1/ads/events")!;
    expect(await sent.json()).toEqual({ token: "token-s3", kind: "click" });
  });

  it("collapses empty slots and still shows products when ads fail", async () => {
    mockApi({
      "GET /api/v1/ads/home": () => problem(500, "internal_error"),
      "GET /api/v1/recommendations": () => json(POPULAR),
    });
    renderApp("/");
    const cards = await pickedCards();
    expect(cards.every((c) => c.getAttribute("data-sponsored") === null)).toBe(true);
    expect(screen.queryByRole("region", { name: "Advertisement" })).toBeNull();
    expect(screen.queryByText("Sponsored")).toBeNull();
  });

  it("shows no ads with no campaigns", async () => {
    withAds(NO_ADS);
    renderApp("/");
    await pickedCards();
    expect(screen.queryByText("Ad")).toBeNull();
    expect(screen.queryByText("From Cartmandu")).toBeNull();
  });
});

describe("pages without ads", () => {
  it.each(["/cart", "/checkout", "/products?q=juta"])("%s never asks for ads", async (path) => {
    const { requests } = withAds();
    renderApp(path);
    await waitFor(() => expect(requests.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(requests.some((r) => new URL(r.url).pathname.startsWith("/api/v1/ads"))).toBe(false);
    expect(screen.queryByText("Sponsored")).toBeNull();
  });
});
