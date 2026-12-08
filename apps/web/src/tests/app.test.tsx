import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("home page", () => {
  it("shows the placeholder storefront and an online API status", async () => {
    mockApi();

    renderApp("/");

    // The brand lives in the header's logo; the page heading states the promise.
    expect(
      within(screen.getByRole("banner")).getByRole("link", { name: "Cartmandu" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Sellers get paid only when it reaches you.",
    );
    // The search lives in the page on home, so the header does not repeat it.
    expect(screen.getAllByRole("search")).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("API online (v0.1.0)"),
    );
  });

  it("shows an error status when the API is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    renderApp("/");

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("API unreachable"));
  });

  it("switches the interface to Nepali", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/");
    // The toggle names the language it switches to, written in that language.
    await user.click(screen.getByRole("button", { name: "नेपाली" }));

    expect(
      within(screen.getByRole("banner")).getByRole("link", { name: "कार्टमाण्डु" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "सामान तपाईंकहाँ पुगेपछि मात्र विक्रेताले पैसा पाउँछन्।",
    );
    expect(document.documentElement.lang).toBe("ne");
    expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("lang", "en");
  });
});

describe("home hero", () => {
  const category = (slug: string, name: string) => ({
    slug,
    name_en: name,
    name_ne: null,
    children: [],
  });

  it("links each starting point to a real list and skips categories that do not exist", async () => {
    mockApi({
      "GET /api/v1/categories": () =>
        json([
          category("electronic-devices", "Electronic Devices"),
          category("home-lifestyle", "Home & Lifestyle"),
        ]),
    });

    renderApp("/");

    const starters = within(screen.getByRole("list", { name: "Places to start" }));
    expect(await starters.findByRole("link", { name: "Electronics" })).toHaveAttribute(
      "href",
      "/products?category=electronic-devices",
    );
    expect(starters.getByRole("link", { name: "Shoes" })).toHaveAttribute(
      "href",
      "/products?q=shoes",
    );
    expect(starters.getByRole("link", { name: "Home & kitchen" })).toHaveAttribute(
      "href",
      "/products?category=home-lifestyle",
    );
    // No groceries category in this catalogue, so no chip that would lead to a 404.
    expect(starters.queryByRole("link", { name: "Groceries" })).not.toBeInTheDocument();
    expect(starters.getByRole("link", { name: "Browse all" })).toHaveAttribute("href", "/products");
  });

  it("explains the three steps and reads the example code digit by digit", () => {
    mockApi();

    renderApp("/");

    const how = screen.getByRole("complementary", { name: "How every order works" });
    expect(
      within(how)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual([
      "1You orderChoose how to pay at checkout.",
      "2The rider reaches your doorKeep your code until the parcel is in your hands.",
      "3You give the 6-digit codeOnly then is the seller paid.",
    ]);
    // It shows how every order goes, so no step is announced as the current one.
    expect(
      within(how)
        .getAllByRole("listitem")
        .some((li) => li.hasAttribute("aria-current")),
    ).toBe(false);
    expect(
      within(how).getByRole("img", { name: "Example delivery code: 4 8 2 0 1 7" }),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: "Why shop on Cartmandu" })).getAllByRole("listitem"),
    ).toHaveLength(3);
  });

  it("on phones, moves the promises below New arrivals so products come sooner", () => {
    // A phone-width window: the 640px query does not match.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    mockApi();

    renderApp("/");

    const hero = screen.getByRole("region", { name: "Sellers get paid only when it reaches you." });
    expect(
      within(hero).queryByRole("list", { name: "Why shop on Cartmandu" }),
    ).not.toBeInTheDocument();
    const promises = screen.getByRole("region", { name: "Why shop on Cartmandu" });
    expect(within(promises).getAllByRole("listitem")).toHaveLength(3);
    const newArrivals = screen.getByRole("heading", { level: 2, name: "New arrivals" });
    expect(
      newArrivals.compareDocumentPosition(promises) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("searches from the hero with its labelled button", async () => {
    mockApi({
      "GET /api/v1/products": () => json({ items: [], next_cursor: null, match: "all" }),
    });
    const user = userEvent.setup();

    renderApp("/");
    await user.type(screen.getByRole("combobox", { name: "Search products" }), "juta");
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Results for “juta”" }),
    ).toBeInTheDocument();
  });
});

describe("routing", () => {
  it("shows a not-found page for unknown paths", () => {
    mockApi();

    renderApp("/nowhere");

    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();
  });
});

describe("footer", () => {
  const BUYER = {
    id: "00000000-0000-4000-8000-000000000001",
    email: "sita@example.com",
    full_name: "Sita Buyer",
    role: "buyer",
    is_guest: false,
    seller_profile: null,
  };
  const CATEGORIES = [
    {
      id: "00000000-0000-4000-8000-0000000000c1",
      slug: "electronic-devices",
      name_en: "Electronic Devices",
      name_ne: "इलेक्ट्रोनिक उपकरण",
    },
    {
      id: "00000000-0000-4000-8000-0000000000c2",
      slug: "mens-fashion",
      name_en: "Men's Fashion",
      name_ne: "पुरुष फेसन",
    },
  ];

  function footerNav() {
    return within(screen.getByRole("contentinfo")).getByRole("navigation", {
      name: "More of Cartmandu",
    });
  }

  it("offers visitors the shop, sign-in and selling, and states the demo's limits", async () => {
    mockApi({ "GET /api/v1/categories": () => json(CATEGORIES) });

    renderApp("/products");

    const nav = footerNav();
    expect(await within(nav).findByRole("link", { name: "Men's Fashion" })).toHaveAttribute(
      "href",
      "/products?category=mens-fashion",
    );
    // Categories the catalogue lacks are left out rather than linking to an empty page.
    expect(within(nav).queryByRole("link", { name: /Groceries/ })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(within(nav).getByRole("link", { name: "Sell on Cartmandu" })).toHaveAttribute(
      "href",
      "/register?as=seller",
    );
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("No real money moves");
    // Photo credits live under each product photo, so the footer stays short.
    expect(within(footer).queryByRole("link", { name: "CC BY 4.0" })).not.toBeInTheDocument();
  });

  it("shows a signed-in shopper their account instead of sign-in and selling", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({ "GET /api/v1/auth/me": () => json(BUYER) });

    renderApp("/products");

    const nav = footerNav();
    expect(await within(nav).findByRole("link", { name: "My account" })).toHaveAttribute(
      "href",
      "/account",
    );
    expect(within(nav).queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Sell on Cartmandu" })).not.toBeInTheDocument();
    document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("gives riders and sellers one line: the demo note and the API status", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({ "GET /api/v1/auth/me": () => json({ ...BUYER, role: "rider" }) });

    renderApp("/products");

    await waitFor(() =>
      expect(
        within(screen.getByRole("contentinfo")).queryByRole("navigation"),
      ).not.toBeInTheDocument(),
    );
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("No real money moves");
    // No second logo and no shopper's promise ("after you confirm delivery") for a rider.
    expect(within(footer).queryByRole("link")).not.toBeInTheDocument();
    expect(footer).not.toHaveTextContent("confirm delivery");
    expect(within(footer).getByRole("status")).toBeInTheDocument();
    document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });
});
