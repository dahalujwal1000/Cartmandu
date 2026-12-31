import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { json, mockApi, problem } from "./mockApi";
import { renderApp } from "./renderApp";

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
  vi.restoreAllMocks();
});

const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};
const category = (slug: string, name_en: string, children: object[] = []) => ({
  id: slug,
  slug,
  name_en,
  name_ne: null,
  children,
});
const CATEGORIES = [
  category("mens-fashion", "Men", [
    category("mens-fashion-footwear", "Footwear"),
    category("mens-fashion-clothing", "Clothing"),
  ]),
  category("kids-fashion", "Kids", [
    category("kids-fashion-girls-clothes", "Girls' Clothes"),
    category("kids-fashion-baby-clothes", "Baby Clothes"),
  ]),
  category("home", "Home", [category("home-kitchen", "Kitchen")]),
];
const BOOT = {
  offer_id: "b1",
  product_slug: "boot",
  name_en: "Trek boot",
  name_ne: null,
  brand: null,
  sku: "BOOT",
  variant_attributes: {},
  category_slug: "mens-fashion-footwear",
  image: null,
  mrp_paisa: null,
  price_paisa: 350000,
  delivery_fee_paisa: 0,
  stock: 8,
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
const BOOT_41 = {
  ...BOOT,
  offer_id: "b41",
  sku: "BOOT-EU41",
  variant_attributes: { size: "EU 41" },
};
const BOOT_42 = { ...BOOT_41, offer_id: "b42", variant_attributes: { size: "EU 42" } };

function seller(items: object[] = [], routes: Parameters<typeof mockApi>[0] = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const counts = { all: items.length, low_stock: 0, hidden: 0 };
  return mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/categories": () => json(CATEGORIES),
    "GET /api/v1/seller/dashboard": () => json({ orders: {}, listings: counts, low_stock: [] }),
    "GET /api/v1/seller/products": () =>
      json({ items, total: items.length, counts, next_offset: null }),
    ...routes,
  });
}

type User = ReturnType<typeof userEvent.setup>;

async function startProduct(user: User, inCategory: string) {
  renderApp("/seller/products/new");
  await user.type(await screen.findByLabelText("Name in English"), "Trek boot");
  await screen.findByRole("option", { name: inCategory });
  await user.selectOptions(screen.getByLabelText("Category"), inCategory);
  await user.type(screen.getByLabelText("Price (Rs)"), "3500");
}

const comesInSizes = () => screen.getByRole("checkbox", { name: "It comes in sizes" });
const size = (name: string) => screen.getByRole("checkbox", { name });
const stockOf = (name: string) =>
  within(screen.getByRole("group", { name: "Stock per size" })).getByLabelText(name);
const putOnSale = () => screen.getByRole("button", { name: "Put on sale" });

async function posted(requests: Request[], path: string) {
  await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
  const post = requests.find((r) => r.method === "POST" && r.url.endsWith(path))!;
  return (await post.json()) as Record<string, unknown>;
}

describe("a new product that comes in sizes", () => {
  it("asks a shoe for its sizes, with a stock for each", async () => {
    const { requests } = seller([], {
      "POST /api/v1/seller/products": () => json(BOOT_41, 201),
    });
    const user = userEvent.setup();
    await startProduct(user, "Footwear");

    expect(comesInSizes()).toBeChecked();
    expect(screen.queryByLabelText("Stock")).toBeNull();
    await user.click(size("EU 42"));
    await user.click(size("EU 41"));
    await user.click(size("EU 44"));
    await user.click(size("EU 44")); // changed their mind
    expect(size("EU 41")).toBeChecked();
    expect(size("EU 44")).not.toBeChecked();
    await user.type(stockOf("EU 41"), "3");
    await user.type(stockOf("EU 42"), "0");
    await user.click(putOnSale());

    const body = await posted(requests, "/seller/products");
    expect(body.sizes).toEqual([
      { size: "EU 41", stock: 3 },
      { size: "EU 42", stock: 0 },
    ]);
    expect(body).not.toHaveProperty("stock");
    expect(body.price_paisa).toBe(350000);
  });

  it("offers letters and waist sizes for clothes", async () => {
    seller();
    const user = userEvent.setup();
    await startProduct(user, "Clothing");

    expect(size("XL")).toBeVisible();
    expect(size("32")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "EU 41" })).toBeNull();
  });

  it("offers ages for children's clothes, and small shoe sizes", async () => {
    seller();
    const user = userEvent.setup();
    await startProduct(user, "Baby Clothes");
    expect(comesInSizes()).toBeChecked();
    expect(size("3-6 months")).toBeVisible();

    await user.selectOptions(screen.getByLabelText("Category"), "Girls' Clothes");
    expect(size("2-3 years")).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "XL" })).toBeNull();
  });

  it("names the system of a shoe size that is left after another category is chosen", async () => {
    seller();
    const user = userEvent.setup();
    await startProduct(user, "Footwear");
    await user.click(size("EU 41"));
    expect(size("EU 41").parentElement).toHaveTextContent(/^41$/);

    await user.selectOptions(screen.getByLabelText("Category"), "Clothing");

    expect(size("EU 41")).toBeChecked();
    expect(size("EU 41").parentElement).toHaveTextContent(/^EU 41$/);
  });

  it("has one stock for a product that comes in one size", async () => {
    seller();
    const user = userEvent.setup();
    await startProduct(user, "Kitchen");

    expect(comesInSizes()).not.toBeChecked();
    expect(screen.getByLabelText("Stock")).toBeVisible();
    await user.click(comesInSizes());
    expect(screen.queryByLabelText("Stock")).toBeNull();
    await user.click(comesInSizes());
    expect(screen.getByLabelText("Stock")).toBeVisible();
  });

  it("takes a size in the seller's own words", async () => {
    const { requests } = seller([], {
      "POST /api/v1/seller/products": () => json(BOOT, 201),
    });
    const user = userEvent.setup();
    await startProduct(user, "Kitchen");
    await user.click(comesInSizes());

    await user.type(screen.getByLabelText("A size in your own words"), " 1  L {Enter}");
    await user.type(screen.getByLabelText("A size in your own words"), "500 ml");
    await user.click(screen.getByRole("button", { name: "Add" }));
    await user.type(screen.getByLabelText("A size in your own words"), "1 l{Enter}"); // there already
    expect(screen.getByLabelText("A size in your own words")).toHaveValue("");
    expect(size("1 L")).toBeChecked();
    await user.type(stockOf("1 L"), "5");
    await user.type(stockOf("500 ml"), "6");
    await user.click(putOnSale());

    const body = await posted(requests, "/seller/products");
    expect(body.sizes).toEqual([
      { size: "1 L", stock: 5 },
      { size: "500 ml", stock: 6 },
    ]);
  });

  it("asks for a size, and for the stock of every size", async () => {
    const { requests } = seller();
    const user = userEvent.setup();
    await startProduct(user, "Footwear");

    await user.click(putOnSale());
    expect(screen.getByText("Choose at least one size.")).toBeVisible();
    await user.click(size("EU 41"));
    await user.click(size("EU 42"));
    await user.type(stockOf("EU 41"), "3");
    await user.click(putOnSale());

    expect(stockOf("EU 41")).not.toHaveAttribute("aria-invalid");
    expect(stockOf("EU 42")).toHaveAttribute("aria-invalid", "true");
    expect(stockOf("EU 42")).toHaveAccessibleDescription(/^Enter a whole number from 0/);
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });

  it("keeps the sizes of an unfinished product in this tab", async () => {
    seller();
    const user = userEvent.setup();
    await startProduct(user, "Footwear");
    await user.click(size("EU 41"));
    await user.type(stockOf("EU 41"), "3");

    const saved = Object.values({ ...sessionStorage }).join("");
    expect(saved).toContain('"sizes":[{"size":"EU 41","stock":"3"}]');
  });
});

describe("more sizes for a product that is on sale", () => {
  it("adds a size the product does not have yet", async () => {
    const { requests } = seller([BOOT_41, BOOT_42], {
      "POST /api/v1/seller/offers/b41/sizes": () => json([], 201),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");

    await user.click(await screen.findByRole("button", { name: "Add sizes to Trek boot" }));
    expect(screen.getByRole("group", { name: "Sizes to add" })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: "EU 41" })).toBeNull();
    await user.click(size("EU 43"));
    await user.type(stockOf("EU 43"), "5");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(await posted(requests, "/offers/b41/sizes")).toEqual({
      sizes: [{ size: "EU 43", stock: 5 }],
    });
  });

  it("divides a product without sizes, after saying what happens to its stock", async () => {
    const { requests } = seller([BOOT], {
      "POST /api/v1/seller/offers/b1/sizes": () => json([], 201),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");

    await user.click(await screen.findByRole("button", { name: "Edit Trek boot" }));
    await user.click(screen.getByRole("button", { name: "Divide it into sizes" }));
    expect(screen.getByText(/replace the 8 you have in stock now/)).toBeVisible();
    await user.click(size("EU 41"));
    await user.type(stockOf("EU 41"), "8");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await posted(requests, "/offers/b1/sizes")).toEqual({
      sizes: [{ size: "EU 41", stock: 8 }],
    });
  });

  it("explains why a product that another shop sells too can't be divided", async () => {
    seller([BOOT], {
      "POST /api/v1/seller/offers/b1/sizes": () => problem(409, "product_shared"),
    });
    const user = userEvent.setup();
    renderApp("/seller/products");
    await user.click(await screen.findByRole("button", { name: "Edit Trek boot" }));
    await user.click(screen.getByRole("button", { name: "Divide it into sizes" }));
    await user.click(size("EU 41"));
    await user.type(stockOf("EU 41"), "8");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/Another shop sells this product/);
  });

  it("leaves products from the catalogue as they are", async () => {
    seller([
      { ...BOOT_41, can_add_sizes: false },
      { ...BOOT_42, can_add_sizes: false },
    ]);
    renderApp("/seller/products");

    await screen.findByRole("button", { name: "Edit all sizes of Trek boot" });
    expect(screen.queryByRole("button", { name: /^Add sizes/ })).toBeNull();
  });
});
