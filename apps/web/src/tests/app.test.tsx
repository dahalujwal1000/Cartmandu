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
      "Your money waits until it reaches you.",
    );
    // One search, in the sticky header, on every page including home.
    expect(within(screen.getByRole("banner")).getAllByRole("search")).toHaveLength(1);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Online"));
  });

  it("shows an error status when the API is unreachable", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));

    renderApp("/");

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Service unavailable"),
    );
  });

  it("keeps search, a language toggle, and one cart link in the mobile homepage header", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(width < 64rem)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      mockApi();
      renderApp("/");
      const header = within(screen.getByRole("banner"));
      await header.findByRole("link", { name: /^Cart,/ });
      expect(header.getAllByRole("link", { name: /^Cart,/ })).toHaveLength(1);
      expect(header.getByRole("search")).toBeInTheDocument();
      expect(header.getByRole("button", { name: "EN, नेपालीमा बदल्नुहोस्" })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["/login", "/register"])(
    "keeps the phone header focused on account access at %s",
    async (path) => {
      vi.stubGlobal("matchMedia", (query: string) => ({
        matches: query.includes("width <"),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      try {
        mockApi();
        renderApp(path);
        const header = within(screen.getByRole("banner"));
        expect(await header.findByRole("link", { name: "Home" })).toHaveAttribute("href", "/");
        expect(header.getByRole("button", { name: "EN, नेपालीमा बदल्नुहोस्" })).toBeVisible();
        expect(header.queryByRole("search")).toBeNull();
        expect(screen.queryByRole("navigation", { name: "Categories" })).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );

  it("switches the interface to Nepali", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/");
    // The visible code comes first, then the action in the target language.
    await user.click(screen.getByRole("button", { name: "EN, नेपालीमा बदल्नुहोस्" }));

    expect(
      within(screen.getByRole("banner")).getByRole("link", { name: "कार्टमाण्डु" }),
    ).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "सामान तपाईंकहाँ नपुगेसम्म पैसा सुरक्षित।",
    );
    expect(document.documentElement.lang).toBe("ne");
    expect(screen.getByRole("button", { name: "NE, Switch to English" })).toHaveAttribute(
      "lang",
      "en",
    );
  });
});

describe("home hero", () => {
  const category = (slug: string, name: string) => ({
    slug,
    name_en: name,
    name_ne: null,
    children: [],
  });

  it("shows three linked catalogue photos on desktop and omits the showcase on phones", async () => {
    let desktop = true;
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: desktop && query === "(width >= 48rem)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      const slugs = [
        "amazon-basics-volume-limited-wired-over-ear-headphones-for-kids-with-two-ports-for-sharing",
        "solimo-25-ltrs-green-casual-backpack",
        "symbol-mens-red-sneakers",
      ];
      mockApi(
        Object.fromEntries(
          slugs.map((slug, i) => [
            "GET /api/v1/products/" + slug,
            () =>
              json({
                slug,
                name_en: i === 1 ? "Solimo 25 L backpack" : slug,
                images: [{ source: "abo", thumb: slug + ".webp" }],
                variants: [{ offers: [{ stock: 1 }] }],
              }),
          ]),
        ),
      );
      const view = renderApp("/");
      const image = await screen.findByRole("img", { name: "Solimo 25 L backpack" });
      expect(image.closest("a")).toHaveAttribute(
        "href",
        "/products/solimo-25-ltrs-green-casual-backpack",
      );
      await waitFor(() => expect(document.querySelectorAll(".showcase a")).toHaveLength(3));
      view.unmount();
      desktop = false;
      renderApp("/");
      expect(document.querySelector(".showcase")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("links each category tile to a real list and skips categories that do not exist", async () => {
    mockApi({
      "GET /api/v1/categories": () =>
        json([
          category("electronic-devices", "Electronic Devices"),
          category("nepali-handicrafts", "Nepali Handicrafts"),
        ]),
    });
    renderApp("/");
    const tiles = await screen.findByRole("navigation", { name: "Shop by category" });
    await waitFor(() => expect(within(tiles).getAllByRole("link")).toHaveLength(2));
    // Tiles open the category's own page (N10).
    expect(within(tiles).getByRole("link", { name: "Electronic Devices" })).toHaveAttribute(
      "href",
      "/c/electronic-devices",
    );
  });

  it("explains protection on demand from the hero and footer without a sample order", async () => {
    mockApi();
    const user = userEvent.setup();
    renderApp("/");
    expect(screen.queryByText("Not a real order")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("link", { name: "Start shopping" })).toHaveAttribute(
      "href",
      "/products",
    );
    const trigger = screen.getByRole("button", { name: "How it works" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "How Cartmandu protects your purchase" });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(3);
    expect(within(dialog).getByText(/Only share your delivery code/)).toBeVisible();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "How Cartmandu works" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("hero order card", () => {
    const BUYER = {
      id: "00000000-0000-4000-8000-000000000001",
      email: "sita@example.com",
      full_name: "Sita Buyer",
      role: "buyer",
      is_guest: false,
      seller_profile: null,
    };
    const order = (status: string, payment_method = "esewa") => ({
      id: "11111111-1111-4111-8111-111111111111",
      number: "CM-001006-1",
      checkout_id: "22222222-2222-4222-8222-222222222222",
      placed_at: "2026-12-10T08:00:00Z",
      status,
      payment_method,
      seller_id: "33333333-3333-4333-8333-333333333333",
      seller_name: "Kathmandu Gadget Hub",
      item_count: 1,
      total_paisa: 349_900,
      first_item: {
        id: "44444444-4444-4444-8444-444444444444",
        product_slug: "earbuds",
        name_en: "Wireless Earbuds",
        name_ne: null,
        image: null,
        variant_attributes: {},
        unit_price_paisa: 349_900,
        quantity: 1,
        line_total_paisa: 349_900,
      },
    });
    const signedIn = (orders: unknown[]) => {
      document.cookie = "tcn_csrf=t; path=/";
      return mockApi({
        "GET /api/v1/auth/me": () => json(BUYER),
        "GET /api/v1/orders": () => json({ items: orders, next_cursor: null }),
      });
    };
    afterEach(() => {
      document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    });

    it.each(["SHIPPED", "PAYMENT_PENDING", "DELIVERED_AWAITING_OTP"])(
      "keeps shopping visible for %s and links to tracking without requesting cash",
      async (status) => {
        signedIn([{ ...order(status, "cod"), deposit_paisa: 20000 }]);
        renderApp("/");
        const tracking = await screen.findByRole("link", { name: "Track order" });
        expect(tracking).toHaveAttribute("href", "/orders/11111111-1111-4111-8111-111111111111");
        expect(screen.getByRole("link", { name: "Start shopping" })).toBeVisible();
        expect(screen.queryByText(/3,499/)).toBeNull();
        expect(screen.queryByRole("region", { name: /Your order CM/ })).toBeNull();
      },
    );

    it("omits the order card when no order is on its way", async () => {
      const { requests } = signedIn([order("COMPLETED")]);
      renderApp("/");
      await waitFor(() =>
        expect(requests.some((r) => new URL(r.url).pathname === "/api/v1/orders")).toBe(true),
      );
      expect(screen.queryByRole("region", { name: /Your order CM/ })).toBeNull();
      expect(screen.queryByText("Not a real order")).toBeNull();
      expect(screen.getByRole("button", { name: "How it works" })).toBeVisible();
    });
  });

  it("searches from the header with its labelled button", async () => {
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

  it("lets phone users expand and collapse footer links", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("width <"),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      mockApi();
      renderApp("/products");
      const user = userEvent.setup();
      const footer = within(footerNav());
      const button = footer.getByRole("button", { name: "Help and policies" });
      expect(button).toHaveAttribute("aria-expanded", "false");
      await user.click(button);
      expect(footer.getByRole("link", { name: "Terms of use" })).toHaveAttribute("href", "/terms");
      await user.click(button);
      expect(footer.queryByRole("link", { name: "Terms of use" })).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("shows version diagnostics only for administrators", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    try {
      mockApi({ "GET /api/v1/auth/me": () => json({ ...BUYER, role: "admin" }) });
      renderApp("/products");
      await waitFor(() =>
        expect(within(screen.getByRole("contentinfo")).getByRole("status")).toHaveTextContent(
          "API online (v0.1.0)",
        ),
      );
    } finally {
      document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    }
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
    expect(footer).not.toHaveTextContent("v0.1.0");
    expect(within(footer).getByRole("status")).toBeInTheDocument();
    document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });
});
