import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { giftFestival } from "../features/sales/festivalCalendar";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** The festival in the shop's header (DESIGN.md, Festival themes; ADR 0048): a small ornament on
 * the logo, and a link to the festival's gifts in the menu. */
const CATEGORIES = [
  ["electronic-devices", "Electronic Devices"],
  ["womens-fashion", "Women's Fashion"],
  ["home-lifestyle", "Home & Lifestyle"],
].map(([slug, name_en]) => ({ id: slug, slug, name_en, name_ne: null, parent_id: null }));
const look = (value: string, extra = {}) => ({
  "GET /api/v1/festival/look": () => json({ look: value }),
  "GET /api/v1/categories": () => json(CATEGORIES),
  ...extra,
});
const ornaments = () =>
  [...document.querySelectorAll(".logo-ornament")].map((el) => el.getAttribute("data-festival"));
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function onPhone() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: /width < (64|40)rem/.test(query),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-20T14:00:00Z") });
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the festive logo", () => {
  it("wears one ornament in the header, and none in the footer", async () => {
    mockApi(look("calendar"));
    renderApp("/products");
    await waitFor(() => expect(ornaments()).toEqual(["christmas"]));
    const header = document.querySelector("header")!;
    const ornament = header.querySelector(".logo-ornament");
    expect(ornament).not.toBeNull();
    expect(ornament?.closest('[aria-hidden="true"]')).not.toBeNull();
    // The name of the shop is said as always.
    expect(within(header).getByRole("link", { name: "Cartmandu" })).toBeVisible();
  });

  it("wears it on a phone too", async () => {
    onPhone();
    mockApi(look("dashain"));
    renderApp("/");
    await waitFor(() => expect(ornaments()).toEqual(["dashain"]));
  });

  it("is the plain logo without a festival, and on staff screens", async () => {
    mockApi(look("classic"));
    localStorage.setItem("cartmandu.look", "classic");
    renderApp("/products");
    await settle();
    expect(ornaments()).toEqual([]);
  });
});

describe("the festival's gifts in the menu", () => {
  // The header's; the footer lists categories too.
  const menu = async () =>
    (await screen.findAllByRole("navigation", { name: "Categories" }))[0] as HTMLElement;

  it("names the festival and leads to its gifts", async () => {
    mockApi(look("dashain"));
    renderApp("/products");
    const link = await within(await menu()).findByRole("link", { name: "Dashain gifts" });
    expect(link).toHaveAttribute("href", "/gifts/dashain");
  });

  it("keeps one name through Christmas and New Year", async () => {
    mockApi(look("calendar"));
    const { unmount } = renderApp("/products");
    const name = "Christmas and New Year gifts";
    const link = await within(await menu()).findByRole("link", { name });
    expect(link).toHaveAttribute("href", "/gifts/christmas");
    unmount();
    vi.setSystemTime(new Date("2026-12-27T06:00:00Z"));
    renderApp("/products");
    const later = await within(await menu()).findByRole("link", { name });
    expect(later).toHaveAttribute("href", "/gifts/new-year");
  });

  it("says it in Nepali", async () => {
    await i18n.changeLanguage("ne");
    try {
      mockApi(look("tihar"));
      renderApp("/products");
      expect(await screen.findByRole("link", { name: "तिहारका उपहार" })).toBeVisible();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("comes first among the shortcuts on a phone", async () => {
    onPhone();
    mockApi(look("dashain"));
    renderApp("/");
    const shortcuts = await screen.findByRole("navigation", { name: "Shop by category" });
    const gifts = await within(shortcuts).findByRole("link", { name: "Dashain gifts" });
    expect(gifts).toHaveAttribute("href", "/gifts/dashain");
    expect(within(shortcuts).getAllByRole("link")[0]).toBe(gifts);
  });

  it("is not there without a festival", async () => {
    vi.setSystemTime(new Date("2027-01-12T06:00:00Z"));
    mockApi(look("calendar"));
    renderApp("/products");
    await within(await menu()).findByRole("link", { name: "Deals" });
    await settle();
    expect(screen.queryByRole("link", { name: /gifts$/ })).toBeNull();
  });
});

describe("whose gifts the menu leads to", () => {
  const on = (day: string) => giftFestival("calendar", day)?.theme;

  it("is the festival people can still buy for", () => {
    expect(on("2026-12-20")).toBe("christmas");
    // Lhosar's day, and too late for it: New Year is next.
    expect(on("2026-12-30")).toBe("new_year");
    // Eid and Lhosar are today; what is ordered now can reach people for Holi.
    expect(on("2027-03-09")).toBe("holi");
  });

  it("stays with the festival of the day when nothing else is near", () => {
    expect(on("2026-12-25")).toBe("christmas");
    expect(on("2027-01-01")).toBe("new_year");
    expect(on("2027-01-12")).toBeUndefined();
  });

  it("follows the admin's choice", () => {
    expect(giftFestival("holi", "2026-12-20")?.theme).toBe("holi");
    expect(giftFestival("classic", "2026-12-20")).toBeUndefined();
  });
});
