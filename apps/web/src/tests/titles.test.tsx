import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const PRODUCT = {
  id: "p1",
  slug: "kettle-1",
  name_en: "Electric Kettle",
  name_ne: null,
  brand: null,
  description: null,
  colour: null,
  material: null,
  category: { slug: "home", name_en: "Home", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 200000,
  is_local_product: false,
  images: [],
  variants: [],
  price_history: [],
  lowest_in_30_days: false,
};
const NO_REVIEWS = {
  summary: { count: 0, average: null, stars: [0, 0, 0, 0, 0] },
  items: [],
  total: 0,
  next_offset: null,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("page titles", () => {
  it("names the product page after the product", async () => {
    mockApi({
      "GET /api/v1/products/kettle-1": () => json(PRODUCT),
      "GET /api/v1/products/kettle-1/reviews": () => json(NO_REVIEWS),
    });
    renderApp("/products/kettle-1");
    await waitFor(() => expect(document.title).toBe("Electric Kettle · Cartmandu"));
  });

  it("gives other pages a title from their route", async () => {
    mockApi({});
    renderApp("/help");
    await waitFor(() => expect(document.title).toBe("Help · Cartmandu"));
  });

  it.each([
    ["seller", "/seller/ads", "Ads"],
    ["seller", "/seller/analytics", "Analytics"],
    ["admin", "/admin/orders", "Orders"],
    ["admin", "/admin/pickup-points", "Pickup points"],
    ["admin", "/admin/chat-reports", "Chat reports"],
    ["admin", "/admin/complaints", "Complaints"],
    ["buyer", "/messages", "Messages"],
  ])("names the %s page %s in the browser tab", async (role, path, title) => {
    document.cookie = "tcn_csrf=csrf-token-123; path=/";
    const seller = { business_name: "Patan Mart", status: "verified" };
    mockApi({
      "GET /api/v1/auth/me": () =>
        json({
          id: "u1",
          email: `${role}@example.com`,
          full_name: "Asha",
          role,
          is_guest: false,
          seller_profile: role === "seller" ? seller : null,
        }),
    });
    renderApp(path);
    await waitFor(() => expect(document.title).toBe(`${title} · Cartmandu`));
    document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  });

  it("names search results after the query", async () => {
    mockApi({});
    renderApp("/products?q=juta");
    await waitFor(() => expect(document.title).toBe("Results for “juta” · Cartmandu"));
  });
});

describe("share button", () => {
  it("copies the product's preview link", async () => {
    mockApi({
      "GET /api/v1/products/kettle-1": () => json(PRODUCT),
      "GET /api/v1/products/kettle-1/reviews": () => json(NO_REVIEWS),
    });
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    renderApp("/products/kettle-1");
    await user.click(await screen.findByRole("button", { name: "Share Electric Kettle" }));
    expect(write).toHaveBeenCalledWith(`${window.location.origin}/api/v1/share/products/kettle-1`);
    expect(await screen.findByText("Link copied")).toBeVisible();
  });
});
