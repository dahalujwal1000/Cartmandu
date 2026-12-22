import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EMPTY_CART, json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** A page that is still loading shows boxes in the shape of what comes next, and nothing that
 * is already on screen moves when it arrives (DESIGN.md, Loading). */
const BUYER = {
  id: "00000000-0000-4000-8000-000000000021",
  email: "maya@example.com",
  full_name: "Maya Gurung",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};
const PRODUCT = {
  id: "p1",
  slug: "kettle-1",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: null,
  description: null,
  colour: null,
  material: null,
  category: { slug: "home", name_en: "Home", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 200000,
  is_local_product: false,
  images: [],
  variants: [],
  price_history: [],
  lowest_in_30_days: false,
  rating_average: 4.3,
  rating_count: 3,
};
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

const waiting = () => new Promise<Response>(() => {});
const boxes = () => document.querySelectorAll("main .animate-pulse");
const garland = () => document.querySelector(".festival-garland");

beforeEach(() => {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
});
afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("a page that is still loading", () => {
  it.each([
    ["/products/kettle-1", "products/kettle-1"],
    ["/c/home", "categories/home"],
    ["/sale/christmas-sale", "sales/christmas-sale"],
    ["/deals", "deals"],
    ["/shops/hamro-pasal", "shops/hamro-pasal"],
    ["/help", "site/policies"],
    ["/cart", "cart"],
    ["/checkout", "cart"],
    ["/orders", "orders"],
    ["/orders/o1", "orders/o1"],
    ["/wishlist", "wishlist"],
    ["/notifications", "notifications"],
    ["/messages", "chat/threads"],
    ["/account", "auth/me"],
  ])("%s has boxes in the shape of what comes next", async (path, request) => {
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/wishlist": () => json({ items: [] }),
      "GET /api/v1/addresses": () => json([]),
      [`GET /api/v1/${request}`]: waiting,
    });
    renderApp(path);
    await waitFor(() => expect(boxes().length).toBeGreaterThan(2));
    expect(screen.getAllByText("Loading…").length).toBeGreaterThan(0);
  });

  it("keeps the page a full screen tall, so the footer is never drawn first", () => {
    mockApi({ "GET /api/v1/deals": waiting });
    renderApp("/deals");
    expect(screen.getByRole("main")).toHaveClass("min-h-svh");
  });

  it("waits for a buyer's saved addresses instead of showing an empty form first", async () => {
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/cart": () => json({ ...EMPTY_CART, item_count: 1, can_checkout: true }),
      "GET /api/v1/addresses": waiting,
    });
    renderApp("/checkout");
    await waitFor(() => expect(boxes().length).toBeGreaterThan(2));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(boxes().length).toBeGreaterThan(2);
    expect(screen.queryByRole("heading", { name: "Checkout" })).toBeNull();
  });

  it("leaves the category bar off the account page from the start", () => {
    mockApi({ "GET /api/v1/auth/me": waiting });
    renderApp("/account");
    expect(screen.queryByRole("navigation", { name: "Categories" })).toBeNull();
  });
});

describe("what arrives late keeps its place", () => {
  it("shows the rating with the product, before the reviews arrive", async () => {
    mockApi({
      "GET /api/v1/products/kettle-1": () => json(PRODUCT),
      "GET /api/v1/products/kettle-1/reviews": waiting,
      "GET /api/v1/products/kettle-1/recommendations": waiting,
      "GET /api/v1/products/kettle-1/reviews/mine": waiting,
    });
    renderApp("/products/kettle-1");
    expect(await screen.findByRole("link", { name: /4\.3.*3 reviews/ })).toBeVisible();
  });

  it("holds the latest order's place on the account page", async () => {
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/auth/me/notifications": waiting,
      "GET /api/v1/addresses": waiting,
      "GET /api/v1/orders": waiting,
    });
    renderApp("/account");
    const profile = await screen.findByRole("region", { name: "Personal details" });
    expect(profile.previousElementSibling).toHaveAttribute("aria-busy", "true");
  });

  it("shows the last visit's sale and festival until today's answers arrive", async () => {
    mockApi({
      "GET /api/v1/festival/look": () => json({ look: "christmas" }),
      "GET /api/v1/sales/current": () => json([SALE]),
    });
    const first = renderApp("/deals");
    expect(await screen.findByRole("link", { name: /Christmas Sale/ })).toBeVisible();
    await waitFor(() => expect(garland()).not.toBeNull());
    first.unmount();

    mockApi({
      "GET /api/v1/auth/me": waiting,
      "GET /api/v1/festival/look": waiting,
      "GET /api/v1/sales/current": waiting,
    });
    renderApp("/deals");
    expect(garland()).toHaveAttribute("data-festival", "christmas");
    expect(screen.getByRole("link", { name: /Christmas Sale/ })).toBeVisible();
  });

  it("drops a remembered sale once it has ended or the answer says so", async () => {
    const link = () => screen.queryByRole("link", { name: /Christmas Sale/ });
    mockApi({ "GET /api/v1/sales/current": () => json([{ ...SALE, ends_at: at(150) }]) });
    const first = renderApp("/deals");
    await waitFor(() => expect(link()).not.toBeNull());
    first.unmount();
    await new Promise((resolve) => setTimeout(resolve, 200));
    mockApi({ "GET /api/v1/sales/current": waiting });
    const second = renderApp("/deals");
    expect(link()).toBeNull();
    second.unmount();

    mockApi({ "GET /api/v1/sales/current": () => json([SALE]) });
    const third = renderApp("/deals");
    await waitFor(() => expect(link()).not.toBeNull());
    third.unmount();
    mockApi({ "GET /api/v1/sales/current": () => json([]) });
    renderApp("/deals");
    expect(link()).not.toBeNull();
    await waitFor(() => expect(link()).toBeNull());
  });

  it("never dresses a seller's screens from a shopper's visit", async () => {
    mockApi({ "GET /api/v1/festival/look": () => json({ look: "christmas" }) });
    const shopper = renderApp("/products");
    await waitFor(() => expect(garland()).not.toBeNull());
    shopper.unmount();

    const seller = {
      ...BUYER,
      role: "seller",
      seller_profile: { business_name: "Hamro Pasal", verification_status: "verified" },
    };
    mockApi({ "GET /api/v1/auth/me": () => json(seller) });
    const first = renderApp("/products");
    await screen.findByText("My shop");
    await waitFor(() => expect(garland()).toBeNull());
    first.unmount();

    mockApi({ "GET /api/v1/auth/me": waiting });
    renderApp("/products");
    expect(garland()).toBeNull();
  });
});
