import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EMPTY_CART, json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";
import { windowOf } from "./windowOf";

/** The shop's two bars on a phone (DESIGN.md, Phones; R87): one top bar with three places, and
 * five tabs at the bottom wherever the page has no bar of its own there. */
const BUYER = {
  id: "b1",
  email: "maya@example.com",
  full_name: "Maya Gurung",
  phone: null,
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};
const banner = () => within(screen.getByRole("banner"));
const tabs = async () => within(await screen.findByRole("navigation", { name: "Shopping" }));
const language = () => banner().queryByRole("button", { name: /^EN,/ });
function as(user: object, extra = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return { "GET /api/v1/auth/me": () => json(user), ...extra };
}

beforeEach(() => {
  localStorage.clear();
  windowOf(360);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("the five tabs", () => {
  it("are home, categories, cart, orders and signing in, with the number in the cart", async () => {
    mockApi({ "GET /api/v1/cart": () => json({ ...EMPTY_CART, item_count: 3 }) });
    renderApp("/");
    const bar = await tabs();
    // The word comes first in the page's code too, as in the name that is read out.
    expect(await bar.findByRole("link", { name: "Cart, 3 items" })).toHaveTextContent(/^Cart ?3$/);
    expect(bar.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/",
      "/categories",
      "/cart",
      "/orders",
      "/login",
    ]);
  });

  it.each([
    ["/", "Home"],
    ["/categories", "Categories"],
    ["/products", "Categories"],
    ["/deals", "Categories"],
    ["/cart", "Cart, 0 items"],
    ["/orders", "Orders"],
    ["/track", "Orders"],
    ["/login", "Sign in"],
    ["/register", "Sign in"],
  ])("on %s mark %s", async (path, name) => {
    mockApi();
    renderApp(path);
    const bar = await tabs();
    const marked = bar.getAllByRole("link").filter((link) => link.hasAttribute("aria-current"));
    expect(
      marked.map((link) => link.getAttribute("aria-label") ?? link.textContent?.trim()),
    ).toEqual([name]);
  });

  it.each(["/help", "/contact", "/complaints", "/reset-password", "/nothing-here"])(
    "are there on %s too, where none is marked",
    async (path) => {
      mockApi();
      renderApp(path);
      const bar = await tabs();
      expect(bar.getAllByRole("link").some((link) => link.hasAttribute("aria-current"))).toBe(
        false,
      );
    },
  );

  it("tell a signed-in buyer that something new is in the account", async () => {
    mockApi(as(BUYER, { "GET /api/v1/notifications/unread": () => json({ unread: 2 }) }));
    renderApp("/");
    const account = await (await tabs()).findByRole("link", { name: "Account, something new" });
    expect(account).toHaveAttribute("href", "/account");
  });

  it("say nothing of that when everything is read", async () => {
    mockApi(as(BUYER));
    renderApp("/");
    expect(await (await tabs()).findByRole("link", { name: "Account" })).toBeVisible();
  });

  it("lead to the order that is on its way, always with the same short word", async () => {
    const order = { id: "o1", status: "SHIPPED", events: [] };
    mockApi(as(BUYER, { "GET /api/v1/orders": () => json({ items: [order], next_cursor: null }) }));
    renderApp("/help");
    const orders = await (await tabs()).findByRole("link", { name: "Orders: Track order" });
    expect(orders).toHaveAttribute("href", "/orders/o1");
    expect(orders).toHaveTextContent(/^Orders$/); // A longer one breaks onto a second line.
  });

  it("are not on a computer, nor on a seller's screens", async () => {
    windowOf(1366);
    mockApi();
    const { unmount } = renderApp("/");
    await screen.findByRole("link", { name: /^Cart,/ });
    expect(screen.queryByRole("navigation", { name: "Shopping" })).toBeNull();
    unmount();
    windowOf(360);
    mockApi(as({ ...BUYER, role: "seller" }));
    renderApp("/help");
    await screen.findByText("My shop");
    expect(screen.queryByRole("navigation", { name: "Shopping" })).toBeNull();
  });
});

describe("the one top bar", () => {
  it("has the shop's mark on the home page, and the way back everywhere else", async () => {
    mockApi();
    const { unmount } = renderApp("/");
    expect(banner().getByRole("link", { name: "Cartmandu" })).toHaveAttribute("href", "/");
    expect(banner().queryByRole("button", { name: "Back" })).toBeNull();
    unmount();
    for (const path of ["/categories", "/products", "/cart", "/login", "/help", "/track"]) {
      const view = renderApp(path);
      expect(banner().getByRole("button", { name: "Back" })).toBeVisible();
      expect(banner().getByRole("button", { name: "Search Cartmandu" })).toBeVisible();
      expect(language()).toBeVisible();
      expect(banner().queryByRole("link", { name: /^Cart,/ })).toBeNull(); // it is a tab
      view.unmount();
    }
  });

  it.each(["/products/no-such-item", "/checkout", "/pay/mock"])(
    "has the cart on %s, where the page's own bar stands at the bottom",
    async (path) => {
      mockApi();
      renderApp(path);
      expect(await banner().findByRole("link", { name: "Cart, 0 items" })).toBeVisible();
      expect(language()).toBeNull();
      expect(screen.queryByRole("navigation", { name: "Shopping" })).toBeNull();
    },
  );

  it("goes back to where the shopper came from, or home from a page opened directly", async () => {
    mockApi();
    const user = userEvent.setup();
    const { router } = renderApp("/help");
    await user.click(banner().getByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("has no second row of categories under it", async () => {
    mockApi();
    renderApp("/products");
    await tabs();
    const header = screen.getByRole("banner");
    expect(header.nextElementSibling?.tagName).not.toBe("NAV");
  });
});

describe("what the top bar no longer holds", () => {
  it("is on the account page: notifications, messages and saved products", async () => {
    mockApi(
      as(BUYER, {
        "GET /api/v1/notifications/unread": () => json({ unread: 2 }),
        "GET /api/v1/auth/me/notifications": () => json({ items: [] }),
        "GET /api/v1/addresses": () => json([]),
      }),
    );
    renderApp("/account");
    const group = within(await screen.findByRole("group", { name: "Shopping shortcuts" }));
    expect(await group.findByRole("link", { name: "Notifications, 2 unread" })).toHaveAttribute(
      "href",
      "/notifications",
    );
    expect(group.getByRole("link", { name: "Messages" })).toHaveAttribute("href", "/messages");
    expect(group.getByRole("link", { name: "Wishlist" })).toHaveAttribute("href", "/wishlist");
  });

  it("is in the footer: the language", async () => {
    mockApi();
    renderApp("/products/no-such-item");
    const footer = within(screen.getByRole("contentinfo"));
    expect(footer.getByRole("button", { name: "नेपालीमा बदल्नुहोस्" })).toBeVisible();
  });
});
