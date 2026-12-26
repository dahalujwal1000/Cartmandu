import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** All categories on one screen (DESIGN.md, Phones): the main ones on the left, the chosen one's
 * subcategories on the right. */
const entry = (slug: string, name_en: string, children: unknown[] = []) => ({
  id: slug,
  slug,
  name_en,
  name_ne: null,
  children,
});
const CATEGORIES = [
  entry("electronic-devices", "Electronic Devices", [entry("mobiles", "Mobiles")]),
  entry("mens-fashion", "Men's Fashion", [
    entry("mens-clothing", "Clothing"),
    entry("mens-footwear", "Footwear"),
  ]),
  entry("books-stationery", "Books & Stationery"),
];
const withCategories = (extra = {}) =>
  mockApi({ "GET /api/v1/categories": () => json(CATEGORIES), ...extra });

const rail = async () => within(await screen.findByRole("navigation", { name: "All categories" }));
const chosen = (name: string) => screen.findByRole("region", { name });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-12T06:00:00Z") });
});
afterEach(() => vi.useRealTimers());

describe("the page of all categories", () => {
  it("opens on the first category and shows what is in it", async () => {
    withCategories();
    renderApp("/categories");

    expect(await screen.findByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    const inside = within(await chosen("Electronic Devices"));
    expect(inside.getByRole("link", { name: "Mobiles" })).toHaveAttribute("href", "/c/mobiles");
    const first = (await rail()).getByRole("link", { name: "Electronic Devices" });
    expect(first).toHaveAttribute("aria-current", "true");
    await waitFor(() => expect(document.title).toBe("All categories · Cartmandu"));
  });

  it("shows another category's parts at once, and Back leaves the page", async () => {
    withCategories();
    const user = userEvent.setup();
    const { router } = renderApp("/cart");
    await screen.findByRole("heading", { level: 1 });
    await router.navigate("/categories");

    await user.click((await rail()).getByRole("link", { name: "Men's Fashion" }));

    const inside = within(await chosen("Men's Fashion"));
    expect(inside.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/c/mens-fashion",
      "/c/mens-clothing",
      "/c/mens-footwear",
    ]);
    expect(screen.queryByRole("region", { name: "Electronic Devices" })).toBeNull();
    expect(router.state.location.search).toBe("?in=mens-fashion");
    await router.navigate(-1);
    expect(router.state.location.pathname).toBe("/cart");
  });

  it("leads to everything in a category that has no parts", async () => {
    withCategories();
    renderApp("/categories?in=books-stationery");
    const inside = within(await chosen("Books & Stationery"));
    expect(
      inside.getByRole("link", { name: "See everything in Books & Stationery" }),
    ).toHaveAttribute("href", "/c/books-stationery");
  });

  it("falls back to the first category for an address that names none", async () => {
    withCategories();
    renderApp("/categories?in=no-such-thing");
    expect(await chosen("Electronic Devices")).toBeVisible();
  });

  it("has all products, the deals and the festival's gifts on top", async () => {
    vi.setSystemTime(new Date("2026-12-20T06:00:00Z"));
    withCategories({ "GET /api/v1/festival/look": () => json({ look: "dashain" }) });
    renderApp("/categories");
    const top = within(await screen.findByRole("list", { name: "Shopping shortcuts" }));
    expect(top.getByRole("link", { name: "All products" })).toHaveAttribute("href", "/products");
    expect(top.getByRole("link", { name: "Deals" })).toHaveAttribute("href", "/deals");
    expect(await top.findByRole("link", { name: "Dashain gifts" })).toHaveAttribute(
      "href",
      "/gifts/dashain",
    );
  });

  it("can be tried again when the categories do not arrive", async () => {
    let fail = true;
    mockApi({
      "GET /api/v1/categories": () => (fail ? problem(500, "server_error") : json(CATEGORIES)),
    });
    const user = userEvent.setup();
    renderApp("/categories");
    const again = await within(await screen.findByRole("alert")).findByRole("button", {
      name: "Try again",
    });
    fail = false;
    await user.click(again);
    expect(await chosen("Electronic Devices")).toBeVisible();
  });
});
