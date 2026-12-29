import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

const BUYER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "sita@example.com",
  full_name: "Sita Buyer",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

const SELLER = {
  ...BUYER,
  full_name: "Hari Seller",
  role: "seller",
  seller_profile: { business_name: "Hamro Juta Pasal", verification_status: "pending" },
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

function accountNav() {
  return screen.getByRole("navigation", { name: "Account" });
}

describe("sign in page", () => {
  it("signs in with email, updates the header and returns to the requested page", async () => {
    const { requests } = mockApi({ "POST /api/v1/auth/login": () => json(BUYER) });
    const user = userEvent.setup();

    renderApp("/account");
    // Anonymous visitors to a protected page are sent to the sign-in page.
    expect(
      await screen.findByRole("heading", { level: 1, name: "Sign in to Cartmandu" }),
    ).toBeInTheDocument();

    await user.click(await screen.findByRole("radio", { name: "Email" }));
    await user.type(screen.getByLabelText("Email address"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByLabelText("Keep me signed in on this device"));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "My account" })).toBeInTheDocument();
    expect(within(accountNav()).getByText("Hi, Sita")).toBeInTheDocument();
    const login = requests.find((r) => r.url.endsWith("/auth/login"))!;
    expect(await login.json()).toEqual({
      email: "sita@example.com",
      password: "correct-horse-battery",
      remember: true,
    });
  });

  it("shows one generic message under the password for wrong credentials", async () => {
    const { requests } = mockApi({
      "POST /api/v1/auth/login": () => problem(401, "invalid_credentials"),
    });
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("radio", { name: "Email" }));
    await user.type(screen.getByLabelText("Email address"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
    expect(screen.getByLabelText("Password")).toHaveAttribute("aria-invalid", "true");
    const login = requests.find((r) => r.url.endsWith("/auth/login"))!;
    expect(await login.json()).toMatchObject({ remember: false });
  });

  it("keeps people signed in unless they say otherwise when the shop runs as an app", async () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query === "(display-mode: standalone)",
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    mockApi();

    renderApp("/login");
    await userEvent.setup().click(await screen.findByRole("radio", { name: "Email" }));

    expect(
      screen.getByRole("checkbox", { name: "Keep me signed in on this device" }),
    ).toBeChecked();
  });

  it("validates the email form before calling the API", async () => {
    const { requests } = mockApi();
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("radio", { name: "Email" }));
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-invalid", "true");
    expect(requests.some((r) => r.url.endsWith("/auth/login"))).toBe(false);
  });

  it("shows and hides the password", async () => {
    mockApi();
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(await screen.findByRole("radio", { name: "Email" }));
    const password = screen.getByLabelText("Password");
    await user.click(screen.getByRole("button", { name: "Show password" }));

    expect(password).toHaveAttribute("type", "text");
    expect(password).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Hide password" }));
    expect(password).toHaveAttribute("type", "password");
  });

  it("never follows ?next= off the site", async () => {
    mockApi({ "POST /api/v1/auth/login": () => json(BUYER) });
    const user = userEvent.setup();

    const { router } = renderApp("/login?next=//evil.example/steal");
    await user.click(await screen.findByRole("radio", { name: "Email" }));
    await user.type(screen.getByLabelText("Email address"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    // Home page, not the other site. React Router 7 navigates in a transition, so wait for it.
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(router.state.location.search).toBe("");
    expect(await screen.findByRole("button", { name: "Hi, Sita My account" })).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Sign in to Cartmandu" })).toBeNull(),
    );
  });
});

describe("register", () => {
  it("asks sellers for business details and validates the PAN", async () => {
    const { requests } = mockApi();
    const user = userEvent.setup();

    renderApp("/register");
    expect(screen.queryByLabelText("Business name")).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("Seller"));
    await user.type(screen.getByLabelText("Full name"), "Hari Seller");
    await user.type(screen.getByLabelText("Email"), "hari@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(screen.getByLabelText("Business name"), "Hamro Juta Pasal");
    await user.type(screen.getByLabelText("PAN / VAT number"), "12AB");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByText("PAN / VAT number must be 9 digits")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Full name")).toHaveValue("Hari Seller");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Business name")).toHaveValue("Hamro Juta Pasal");
    expect(requests.some((r) => r.url.endsWith("/auth/register"))).toBe(false);
  });

  it("opens with the seller form chosen when linked from Sell on Cartmandu", () => {
    mockApi();

    renderApp("/register?as=seller");

    expect(screen.getByLabelText("Seller")).toBeChecked();
    expect(screen.queryByLabelText("Business name")).toBeNull();
    expect(screen.getByRole("button", { name: "Continue" })).toBeVisible();
  });

  it("registers a seller and shows the pending verification notice", async () => {
    const { requests } = mockApi({ "POST /api/v1/auth/register": () => json(SELLER, 201) });
    const user = userEvent.setup();

    renderApp("/register");
    await user.click(screen.getByLabelText("Seller"));
    await user.type(screen.getByLabelText("Full name"), "Hari Seller");
    await user.type(screen.getByLabelText("Email"), "hari@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(screen.getByLabelText("Business name"), "Hamro Juta Pasal");
    await user.type(screen.getByLabelText("PAN / VAT number"), "123456789");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText(/waiting for verification/)).toBeInTheDocument();
    const sent = await requests.find((r) => r.url.endsWith("/auth/register"))!.json();
    expect(sent).toMatchObject({ role: "seller", pan_vat_number: "123456789" });
  });

  it("does not send business fields for buyers", async () => {
    const { requests } = mockApi({ "POST /api/v1/auth/register": () => json(BUYER, 201) });
    const user = userEvent.setup();

    renderApp("/register");
    await user.type(screen.getByLabelText("Full name"), "Sita Buyer");
    await user.type(screen.getByLabelText("Email"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await screen.findByRole("heading", { name: "My account" });
    const sent = await requests.find((r) => r.url.endsWith("/auth/register"))!.json();
    expect(sent).not.toHaveProperty("business_name");
    expect(sent).not.toHaveProperty("pan_vat_number");
  });

  it("explains when the email is already registered", async () => {
    mockApi({ "POST /api/v1/auth/register": () => problem(409, "email_taken") });
    const user = userEvent.setup();

    renderApp("/register");
    await user.type(screen.getByLabelText("Full name"), "Sita Buyer");
    await user.type(screen.getByLabelText("Email"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("already exists");
  });

  it("explains how to pick a stronger password", async () => {
    mockApi({ "POST /api/v1/auth/register": () => problem(400, "weak_password") });
    const user = userEvent.setup();

    renderApp("/register");
    await user.type(screen.getByLabelText("Full name"), "Sita Buyer");
    await user.type(screen.getByLabelText("Email"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "Password123!");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("too easy to guess");
  });
});

describe("session", () => {
  it("does not call the API for visitors without a session cookie", async () => {
    const { requests } = mockApi();

    renderApp("/");
    await screen.findByRole("link", { name: "Create account" });

    // The storefront loads products for everyone; auth endpoints must stay untouched.
    const paths = requests.map((r) => new URL(r.url).pathname);
    expect(paths).toContain("/api/v1/health");
    expect(paths.filter((path) => path.startsWith("/api/v1/auth/"))).toEqual([]);
  });

  it("silently refreshes an expired access token", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({ "POST /api/v1/auth/refresh": () => json(BUYER) });

    renderApp("/account");

    expect(await screen.findByRole("heading", { name: "My account" })).toBeInTheDocument();
  });

  it("forgets the last person's picks and viewing history on sign out", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    window.localStorage.setItem("cartmandu.recentlyViewed", JSON.stringify(["kettle"]));
    window.localStorage.setItem("cartmandu.recentSearches", JSON.stringify(["tea"]));
    let signedIn = true;
    const product = (n: number) => ({
      id: `p${n}`,
      slug: `product-${n}`,
      name_en: `Product ${n}`,
      name_ne: null,
      brand: null,
      category: { slug: "kitchen", name_en: "Kitchen", name_ne: null },
      best_price_paisa: 100_000,
      mrp_paisa: null,
      offer_count: 1,
      in_stock: true,
      cod_available: true,
      image: null,
    });
    const recs = (reason: string, from: number) => ({
      items: [0, 1, 2].map((i) => ({ product: product(from + i), reason })),
      fallback: reason === "popular",
      model_version: null,
    });
    mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "POST /api/v1/auth/logout": () => {
        signedIn = false;
        return json(null, 204);
      },
      "GET /api/v1/recommendations": () =>
        json(signedIn ? recs("similar", 1) : recs("popular", 10)),
    });
    const user = userEvent.setup();

    const { queryClient } = renderApp("/");
    queryClient.setQueryData(["chat", "thread", "test"], {});
    queryClient.setQueryData(["reviews", "test", "mine"], {});
    expect(await screen.findByRole("heading", { name: "Picked for you" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Product 1" })).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: /Hi, Sita/ }));
    await user.click(screen.getByRole("button", { name: "Sign out" }));

    expect(await screen.findByRole("heading", { name: "Popular right now" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Product 10" })).toBeInTheDocument();
    expect(queryClient.getQueryData(["chat", "thread", "test"])).toBeUndefined();
    expect(queryClient.getQueryData(["reviews", "test", "mine"])).toBeUndefined();
    expect(screen.queryByRole("link", { name: "Product 1" })).toBeNull();
    expect(window.localStorage.getItem("cartmandu.recentlyViewed")).toBeNull();
    expect(window.localStorage.getItem("cartmandu.recentSearches")).toBeNull();
  });

  it("opens buyer shortcuts and restores focus on Escape", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    mockApi({ "GET /api/v1/auth/me": () => json(BUYER) });
    const user = userEvent.setup();
    renderApp("/");
    const button = await screen.findByRole("button", { name: /Hi, Sita/ });
    await user.click(button);
    for (const route of ["/account", "/orders", "/wishlist", "/messages"]) {
      expect(accountNav().querySelector(`a[href="${route}"]`)).toBeVisible();
    }
    await user.keyboard("{Escape}");
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.click(button);
    await user.click(document.body);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });
  it("sends the CSRF cookie as a header on sign out", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "POST /api/v1/auth/logout": () => json(null, 204),
    });
    const user = userEvent.setup();

    renderApp("/");
    await user.click(await screen.findByRole("button", { name: /Hi, Sita/ }));
    await user.click(await screen.findByRole("button", { name: "Sign out" }));

    await waitFor(() =>
      expect(within(accountNav()).getByRole("link", { name: "Sign in" })).toBeInTheDocument(),
    );
    const logout = requests.find((r) => r.url.endsWith("/auth/logout"))!;
    expect(logout.headers.get("X-CSRF-Token")).toBe("csrf-token-123");
    const me = requests.find((r) => r.url.endsWith("/auth/me"))!;
    expect(me.headers.get("X-CSRF-Token")).toBeNull(); // safe methods carry no token
  });
});
