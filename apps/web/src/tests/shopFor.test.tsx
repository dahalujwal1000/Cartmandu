import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** Women, men and children: tiles on the home page, and the way between children's clothes and toys. */
const category = (slug: string, name_en: string, name_ne: string | null = null) => ({
  id: slug,
  slug,
  name_en,
  name_ne,
  children: [],
});
const WOMEN = category("womens-fashion", "Women's Fashion", "महिला फेसन");
const MEN = category("mens-fashion", "Men's Fashion", "पुरुष फेसन");
const KIDS = category("kids-fashion", "Kids' Fashion", "बालबालिका फेसन");
const TOYS = category("babies-toys", "Babies & Toys");

const shop = (...categories: object[]) =>
  mockApi({ "GET /api/v1/categories": () => json(categories) });

afterEach(async () => {
  vi.unstubAllGlobals();
  await i18n.changeLanguage("en");
});

describe("the tiles for women, men and children", () => {
  it("lead to their categories, in this order", async () => {
    shop(KIDS, MEN, WOMEN);
    renderApp("/");

    const tiles = await screen.findByRole("navigation", { name: "Shop for women, men and kids" });
    const links = within(tiles).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/c/womens-fashion",
      "/c/mens-fashion",
      "/c/kids-fashion",
    ]);
    expect(links.map((link) => link.textContent)).toEqual(["Women", "Men", "Kids"]);
  });

  it("speak Nepali", async () => {
    await i18n.changeLanguage("ne");
    shop(WOMEN, MEN, KIDS);
    renderApp("/");

    const link = await screen.findByRole("link", { name: "बालबालिका · बालबालिका फेसन" });
    expect(link).toHaveAttribute("href", "/c/kids-fashion");
  });

  it("leave out a category that an admin has hidden", async () => {
    shop(WOMEN, MEN);
    renderApp("/");

    const tiles = await screen.findByRole("navigation", { name: "Shop for women, men and kids" });
    expect(within(tiles).getAllByRole("link")).toHaveLength(2);
    expect(within(tiles).getByRole("list"), "the others keep their size").toHaveClass(
      "grid-cols-3",
    );
  });

  it("are not there when the shop has none of them", async () => {
    shop(TOYS);
    renderApp("/");

    await screen.findByRole("navigation", { name: "Shop by category" });
    await waitFor(() =>
      expect(screen.queryByRole("navigation", { name: /Shop for women/ })).toBeNull(),
    );
  });

  it("say on the about page who took the photos", async () => {
    shop();
    renderApp("/about");

    const credit = await screen.findByRole("link", { name: /^Women: / });
    expect(credit.getAttribute("href")).toMatch(/^https:\/\/unsplash\.com\/@.+utm_source=/);
  });
});

describe("children's clothes and toys", () => {
  const pageOf = (one: ReturnType<typeof category>, ...others: object[]) => {
    mockApi({
      "GET /api/v1/categories": () => json([one, ...others]),
      [`GET /api/v1/categories/${one.slug}`]: () => json({ category: one, parent: null }),
    });
    return renderApp(`/c/${one.slug}`);
  };

  it.each([
    [KIDS, TOYS, "See also: Babies & Toys"],
    [TOYS, KIDS, "See also: Kids' Fashion"],
  ])("lead to each other", async (here, there, name) => {
    pageOf(here, there);

    const link = await screen.findByRole("link", { name });
    expect(link).toHaveAttribute("href", `/c/${there.slug}`);
  });

  it("don't lead to a hidden category", async () => {
    pageOf(KIDS);

    await screen.findByRole("heading", { level: 1, name: "Kids' Fashion" });
    expect(screen.queryByRole("link", { name: /See also/ })).toBeNull();
  });

  it("are linked on the page of all categories too", async () => {
    windowOf(390);
    shop(KIDS, TOYS);
    renderApp("/categories?in=kids-fashion");

    expect(await screen.findByRole("link", { name: "See also: Babies & Toys" })).toBeVisible();
  });
});
