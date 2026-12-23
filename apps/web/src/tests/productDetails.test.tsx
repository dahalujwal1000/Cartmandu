import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

/** A seller corrects the product they added. */

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const SELLER = {
  id: "u1",
  email: "sa@example.com",
  full_name: "Sita Shrestha",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const NOTEBOOK = {
  offer_id: "of1",
  product_slug: "lokta-notbook",
  name_en: "Lokta notbook",
  name_ne: null,
  brand: "Himali",
  sku: "K-1",
  variant_attributes: {},
  category_slug: "home",
  image: null,
  mrp_paisa: 50000,
  price_paisa: 45000,
  delivery_fee_paisa: 0,
  stock: 12,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 4,
  is_active: true,
  low_stock: false,
  updated_at: "2026-12-08T06:00:00Z",
  photos: [],
  can_edit_photos: true,
  can_add_sizes: true,
};
const PRODUCT = {
  id: "p1",
  slug: "lokta-notbook",
  name_en: "Lokta notbook",
  name_ne: null,
  brand: "Himali",
  description: "Handmade paper",
  category: { slug: "home", name_en: "Home", name_ne: null },
  parent_category: null,
  mrp_paisa: 50000,
  best_price_paisa: 45000,
  is_local_product: false,
  images: [],
  variants: [],
  price_history: [],
  lowest_in_30_days: false,
  rating_count: 0,
};

function products(routes: Parameters<typeof mockApi>[0] = {}, listing: object = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/products": () =>
      json({
        items: [{ ...NOTEBOOK, ...listing }],
        total: 1,
        counts: { all: 1, low_stock: 0, hidden: 0 },
        next_offset: null,
      }),
    "GET /api/v1/products/lokta-notbook": () => json(PRODUCT),
    ...routes,
  });
}
const DETAILS = "PATCH /api/v1/seller/offers/of1/details";

describe("the details of a product that the seller added", () => {
  it("can be corrected, and only what changed is sent", async () => {
    const { requests } = products({ [DETAILS]: () => json(NOTEBOOK) });
    const user = userEvent.setup();
    renderApp("/seller/products");

    await user.click(await screen.findByRole("button", { name: /^Details/ }));
    const name = await screen.findByLabelText("Name in English");
    expect(name).toHaveValue("Lokta notbook");
    expect(screen.getByLabelText("Description (optional)")).toHaveValue("Handmade paper");
    expect(screen.getByLabelText("MRP (Rs, optional)")).toHaveValue("500");
    await user.clear(name);
    await user.type(name, "Lokta notebook");
    await user.type(screen.getByLabelText("Name in Nepali (optional)"), "लोक्ता कापी");
    await user.clear(screen.getByLabelText("Brand (optional)"));
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved.")).toBeVisible();
    const sent = requests.find((r) => r.method === "PATCH")!;
    expect(await sent.json()).toEqual({
      name_en: "Lokta notebook",
      name_ne: "लोक्ता कापी",
      brand: null,
    });
  });

  it("keep the English name once buyers have reviewed the product", async () => {
    products({
      "GET /api/v1/products/lokta-notbook": () => json({ ...PRODUCT, rating_count: 3 }),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");

    await user.click(await screen.findByRole("button", { name: /^Details/ }));

    const name = await screen.findByLabelText("Name in English");
    expect(name).toBeDisabled();
    expect(name).toHaveAccessibleDescription(/Buyers have reviewed this product/);
    expect(screen.getByLabelText("Name in Nepali (optional)")).toBeEnabled();
  });

  it("say why the shop refused them", async () => {
    products({ [DETAILS]: () => problem(400, "mrp_below_price") });
    const user = userEvent.setup();
    renderApp("/seller/products");

    await user.click(await screen.findByRole("button", { name: /^Details/ }));
    const mrp = await screen.findByLabelText("MRP (Rs, optional)");
    await user.clear(mrp);
    await user.type(mrp, "400");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The MRP can't be lower than a price this product is sold at.",
    );
  });

  it("are not offered for a product that another shop added", async () => {
    products({}, { can_edit_photos: false, can_add_sizes: false });
    renderApp("/seller/products");

    const row = (await screen.findByRole("heading", { name: "Lokta notbook" })).closest("li")!;
    expect(within(row).getByRole("button", { name: /^Edit/ })).toBeVisible();
    await waitFor(() =>
      expect(within(row).queryByRole("button", { name: /^Details/ })).not.toBeInTheDocument(),
    );
  });
});
