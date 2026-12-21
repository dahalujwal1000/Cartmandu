import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { forgetSearches, recentSearches, rememberSearch } from "../features/search/recentSearches";
import { EMPTY_CART, json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const banner = () => within(screen.getByRole("banner"));
const trigger = () => banner().getByRole("button", { name: "Search Cartmandu" });
const queryField = () => screen.findByRole("combobox", { name: "Search products" });

beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("width <"),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  forgetSearches();
});

describe("mobile shopping header", () => {
  it("keeps the same search and cart controls while filtering small changes in direction", async () => {
    mockApi({ "GET /api/v1/cart": () => json({ ...EMPTY_CART, item_count: 101 }) });
    renderApp("/");
    const cart = await banner().findByRole("link", { name: "Cart, 101 items" });
    expect(cart).toHaveTextContent("99+");
    const header = screen.getByRole("banner");
    const search = trigger();
    function scroll(y: number) {
      vi.stubGlobal("scrollY", y);
      fireEvent.scroll(window);
    }
    scroll(60);
    expect(header).toHaveAttribute("data-condensed", "false");
    scroll(170);
    scroll(166);
    expect(header).toHaveAttribute("data-condensed", "true");
    expect(trigger()).toBe(search);
    expect(cart).toHaveAttribute("href", "/cart");
    scroll(130);
    expect(header).toHaveAttribute("data-condensed", "false");
  });

  it("offers a way back to the catalogue even for a directly opened product", async () => {
    mockApi({ "GET /api/v1/products/no-such-item": () => problem(404, "product_not_found") });
    const user = userEvent.setup();
    const { router } = renderApp("/products/no-such-item");
    expect(await banner().findByRole("link", { name: "Wishlist" })).toHaveAttribute(
      "href",
      "/wishlist",
    );
    expect(trigger()).toBeVisible();
    expect(await banner().findByRole("link", { name: /^Cart,/ })).toBeVisible();
    await user.click(banner().getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/products"));
  });

  it("uses a single search entry and restores the previous page and focus on dismissal", async () => {
    const viewport = Object.assign(new EventTarget(), { height: 640, offsetTop: 0 });
    vi.stubGlobal("visualViewport", viewport);
    mockApi();
    const user = userEvent.setup();
    const { router } = renderApp("/deals");
    const opener = trigger();
    await user.click(opener);
    const input = await queryField();
    const dialog = screen.getByRole("dialog", { name: "Search products" });
    expect(input).toHaveFocus();
    viewport.height = 320;
    viewport.dispatchEvent(new Event("resize"));
    expect(dialog.style.height).toBe("320px");
    await user.type(input, "x");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(opener).toHaveFocus();
    expect(recentSearches()).toEqual([]);
    expect(document.body.style.overflow).toBe("");
    await user.click(opener);
    await user.type(await queryField(), "tea{Enter}");
    await waitFor(() => expect(router.state.location.search).toBe("?q=tea"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(banner().getByRole("button", { name: "Search products, tea" })).toHaveTextContent("tea");
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe("/deals");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(trigger());
    const sheet = within(await screen.findByRole("dialog"));
    expect(sheet.getByRole("button", { name: "tea" })).toBeVisible();
    await user.click(sheet.getByRole("button", { name: "Clear recent searches" }));
    expect(recentSearches()).toEqual([]);
    expect(sheet.queryByText("tea")).toBeNull();
    await user.click(sheet.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("selects a thumbnail suggestion without recording an unfinished query", async () => {
    mockApi({
      "GET /api/v1/search/suggest": () =>
        json({
          query: "tea",
          categories: [],
          products: [
            {
              slug: "tea",
              name_en: "Ilam Tea",
              category: { slug: "tea", name_en: "Tea" },
              best_price_paisa: 42000,
              image: { thumb: "/thumb.webp", url: "/large.webp", alt: "Ilam Tea", source: "abo" },
            },
          ],
        }),
      "GET /api/v1/products/tea": () => problem(404, "product_not_found"),
    });
    const user = userEvent.setup();
    const { router } = renderApp("/");
    await user.click(trigger());
    await user.type(await queryField(), "te");
    const match = await screen.findByRole("option", { name: /Ilam Tea/ });
    expect(match).toHaveTextContent("Rs. 420");
    expect(match.querySelector("img")).toHaveAttribute("src", "/thumb.webp");
    await user.click(match);
    expect(router.state.location.pathname).toBe("/products/tea");
    expect(screen.getByRole("main")).toHaveFocus();
    expect(recentSearches()).toEqual([]);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("allows full search after a suggestion failure, with storage disabled", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    mockApi({ "GET /api/v1/search/suggest": () => problem(503, "unavailable") });
    const user = userEvent.setup();
    const { router } = renderApp("/products");
    await user.click(trigger());
    await user.type(await queryField(), "जुत्ता");
    expect(await screen.findByText(/Suggestions are unavailable/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(await queryField()).toHaveFocus();
    await user.type(await queryField(), "tea{Enter}");
    await waitFor(() => expect(router.state.location.search).toBe("?q=tea"));
  });

  it("keeps five unique recent searches and tolerates corrupted storage", () => {
    localStorage.setItem("cartmandu.recentSearches", "invalid");
    expect(recentSearches()).toEqual([]);
    for (const query of ["a", "b", "c", "d", "e", "f", " B "]) rememberSearch(query);
    expect(recentSearches()).toEqual(["B", "f", "e", "d", "c"]);
  });
});
