import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** A form that is not accepted takes you to its first wrong field. On a phone that can be far above
 * the button, and then a tap seemed to do nothing. */

const SELLER = {
  id: "u1",
  email: "sa@example.com",
  full_name: "Sita Shrestha",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const CATEGORIES = [
  { slug: "home-kitchen", name_en: "Kitchen", name_ne: null, product_count: 3, children: [] },
];

function newProduct(routes: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/categories": () => json(CATEGORIES),
    ...routes,
  });
  renderApp("/seller/products/new");
  return userEvent.setup();
}

async function fillAllButTheName(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(await screen.findByLabelText("Category"), "Kitchen");
  await user.type(screen.getByLabelText("Price (Rs)"), "450");
  await user.type(screen.getByLabelText("Stock"), "12");
}

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("a form that is not accepted", () => {
  it("goes to the first wrong field, however long the form is", async () => {
    const user = newProduct();
    await fillAllButTheName(user);

    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    await waitFor(() => expect(screen.getByLabelText("Name in English")).toHaveFocus());
  });

  it("goes to the field that the shop refused", async () => {
    const user = newProduct({ "POST /api/v1/seller/products": () => problem(409, "sku_taken") });
    await user.type(await screen.findByLabelText("Name in English"), "Lokta notebook");
    await fillAllButTheName(user);
    await user.type(screen.getByLabelText("SKU (optional)"), "K-1");

    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    await waitFor(() => expect(screen.getByLabelText("SKU (optional)")).toHaveFocus());
  });

  it("does not move the page when that field is in view", async () => {
    const user = newProduct();
    await fillAllButTheName(user);
    const name = screen.getByLabelText("Name in English");
    const scroll = vi.fn();
    name.scrollIntoView = scroll;
    vi.spyOn(name, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 300, 200, 44));

    await user.click(screen.getByRole("button", { name: "Put on sale" }));

    await waitFor(() => expect(name).toHaveFocus());
    expect(scroll).not.toHaveBeenCalled();
  });

  it("works the same outside the seller panel", async () => {
    mockApi({});
    const user = userEvent.setup();
    renderApp("/register");

    await user.type(await screen.findByLabelText("Full name"), "Ram Thapa");
    await user.type(screen.getByLabelText("Password"), "a-good-password-1");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    await waitFor(() => expect(screen.getByLabelText("Email")).toHaveFocus());
  });
});
