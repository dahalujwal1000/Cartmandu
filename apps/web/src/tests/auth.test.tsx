import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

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

describe("sign in", () => {
  it("signs in, updates the header and returns to the requested page", async () => {
    mockApi({ "POST /api/v1/auth/login": () => json(BUYER) });
    const user = userEvent.setup();

    renderApp("/account");
    // Anonymous visitors to a protected page are sent to sign in.
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "My account" })).toBeInTheDocument();
    expect(within(accountNav()).getByText("Sita Buyer")).toBeInTheDocument();
  });

  it("shows a generic message for wrong credentials", async () => {
    mockApi({ "POST /api/v1/auth/login": () => problem(401, "invalid_credentials") });
    const user = userEvent.setup();

    renderApp("/login");
    await user.type(screen.getByLabelText("Email"), "sita@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect.");
  });

  it("validates the form before calling the API", async () => {
    const { requests } = mockApi();
    const user = userEvent.setup();

    renderApp("/login");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
    expect(requests.some((r) => r.url.endsWith("/auth/login"))).toBe(false);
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
    await user.type(screen.getByLabelText("Business name"), "Hamro Juta Pasal");
    await user.type(screen.getByLabelText("PAN / VAT number"), "12AB");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(screen.getByText("PAN / VAT number must be 9 digits")).toBeInTheDocument();
    expect(requests.some((r) => r.url.endsWith("/auth/register"))).toBe(false);
  });

  it("opens with the seller form chosen when linked from Sell on Cartmandu", () => {
    mockApi();

    renderApp("/register?as=seller");

    expect(screen.getByLabelText("Seller")).toBeChecked();
    expect(screen.getByLabelText("Business name")).toBeInTheDocument();
  });

  it("registers a seller and shows the pending verification notice", async () => {
    const { requests } = mockApi({ "POST /api/v1/auth/register": () => json(SELLER, 201) });
    const user = userEvent.setup();

    renderApp("/register");
    await user.click(screen.getByLabelText("Seller"));
    await user.type(screen.getByLabelText("Full name"), "Hari Seller");
    await user.type(screen.getByLabelText("Email"), "hari@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-horse-battery");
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

  it("sends the CSRF cookie as a header on sign out", async () => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const { requests } = mockApi({
      "GET /api/v1/auth/me": () => json(BUYER),
      "POST /api/v1/auth/logout": () => json(null, 204),
    });
    const user = userEvent.setup();

    renderApp("/");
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
