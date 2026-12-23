import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

const DAY = 86_400_000;
const EVENT = {
  id: "e1",
  slug: "dashain-sale",
  name_en: "Dashain Sale",
  name_ne: null,
  theme: "classic",
  starts_at: new Date(Date.now() - DAY).toISOString(),
  ends_at: new Date(Date.now() + DAY).toISOString(),
  status: "running",
};
const SELLER = {
  id: "s1",
  email: "sa@example.com",
  full_name: "Sita Seller",
  role: "seller",
  is_guest: false,
  seller_profile: { business_name: "Patan Mart", verification_status: "verified" },
};

const boot = (size: string, price = 350_000, stock = 4) => ({
  offer_id: `b${size}`,
  product_slug: "boot",
  name_en: "Trek boot",
  name_ne: null,
  brand: null,
  sku: `BOOT-EU${size}`,
  variant_attributes: { size: `EU ${size}` },
  category_slug: "mens-fashion-footwear",
  image: null,
  mrp_paisa: null,
  price_paisa: price,
  delivery_fee_paisa: 0,
  stock,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 4,
  is_active: true,
  low_stock: false,
  updated_at: "2026-12-08T06:00:00Z",
  photos: [],
  can_edit_photos: false,
  can_add_sizes: false,
});
const BOOTS = [boot("41"), boot("42"), boot("43", 360_000)];
const LAMP = {
  ...boot("0", 120_000),
  offer_id: "l1",
  product_slug: "lamp",
  name_en: "Brass lamp",
  variant_attributes: {},
};

const inSale = (size: string, sold: number, price = 300_000) => ({
  offer_id: `b${size}`,
  product_slug: "boot",
  product_name: "Trek boot",
  variant_attributes: { size: `EU ${size}` },
  sale_price_paisa: price,
  regular_price_paisa: 350_000,
  delivery_fee_paisa: 0,
  unit_cap: 5,
  units_sold: sold,
});

/** The first page has only the boots; the lamp is found by searching. */
function seller(offers: object[] = [], joined: object[] = []) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return mockApi({
    "GET /api/v1/auth/me": () => json(SELLER),
    "GET /api/v1/seller/dashboard": () => json({ restock_alerts: 0 }),
    "GET /api/v1/seller/sales": () => json([{ event: EVENT, offers }]),
    "GET /api/v1/seller/products": (request) => {
      const items = new URL(request.url).searchParams.get("q") === "lamp" ? [LAMP] : BOOTS;
      const counts = { all: 4, low_stock: 0, hidden: 0 };
      return json({ items, total: items.length, counts, next_offset: null });
    },
    "POST /api/v1/seller/sales/e1/offers": () => json(joined, 201),
  });
}

async function openForm() {
  const user = userEvent.setup();
  renderApp("/seller/sales");
  const sale = within(await screen.findByRole("region", { name: "Dashain Sale" }));
  await user.click(sale.getByRole("button", { name: "Add a product" }));
  return { user, sale };
}

async function sent(requests: Request[]) {
  await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
  return requests.find((r) => r.method === "POST")!.json();
}

describe("a product with sizes in a sale", () => {
  it("joins in all its sizes at once, below the lowest of their prices", async () => {
    const { requests } = seller([], [inSale("41", 0), inSale("42", 0), inSale("43", 0)]);
    const { user, sale } = await openForm();

    const row = await sale.findByRole("button", { name: /^Trek boot/ });
    expect(row).toHaveTextContent("12 in stock");
    expect(row).toHaveTextContent("3 sizes");
    expect(row).toHaveTextContent("from Rs. 3,500");
    await user.click(row);
    expect(sale.getByLabelText("Sizes")).toHaveDisplayValue("All sizes");
    expect(sale.getByLabelText("Sale price (Rs.)")).toHaveAccessibleDescription(
      "Rs. 3,325 or less: at least 5% below Rs. 3,500.",
    );
    await user.type(sale.getByLabelText("Sale price (Rs.)"), "3000");
    await user.type(sale.getByLabelText("Units per size"), "5");
    await user.click(sale.getByRole("button", { name: "Join the sale" }));

    expect(await sent(requests)).toEqual({
      offer_id: "b41",
      sale_price_paisa: 300_000,
      unit_cap: 5,
      all_sizes: true,
    });
    expect(
      await sale.findByText("Trek boot joins Dashain Sale at Rs. 3,000 in 3 sizes."),
    ).toBeVisible();
  });

  it("joins in one size when the seller picks it", async () => {
    const { requests } = seller([], [inSale("43", 0)]);
    const { user, sale } = await openForm();
    await user.click(await sale.findByRole("button", { name: /^Trek boot/ }));

    await user.selectOptions(sale.getByLabelText("Sizes"), "EU 43");
    expect(sale.getByLabelText("Sale price (Rs.)")).toHaveAccessibleDescription(
      "Rs. 3,420 or less: at least 5% below Rs. 3,600.",
    );
    await user.type(sale.getByLabelText("Sale price (Rs.)"), "3400");
    await user.type(sale.getByLabelText("Units at this price"), "2");
    await user.click(sale.getByRole("button", { name: "Join the sale" }));

    expect(await sent(requests)).toEqual({
      offer_id: "b43",
      sale_price_paisa: 340_000,
      unit_cap: 2,
      all_sizes: false,
    });
  });

  it("offers only the sizes that are not in the sale yet", async () => {
    seller([inSale("41", 0)]);
    const { user, sale } = await openForm();
    await user.click(await sale.findByRole("button", { name: /^Trek boot/ }));

    const choices = within(sale.getByLabelText("Sizes")).getAllByRole("option");
    expect(choices.map((o) => o.textContent)).toEqual(["All other sizes", "EU 42", "EU 43"]);
  });

  it("is one line with what each size sold, and a line of its own per price", async () => {
    seller([inSale("41", 2), inSale("42", 0), inSale("43", 1, 310_000)]);
    renderApp("/seller/sales");
    const sale = within(await screen.findByRole("region", { name: "Dashain Sale" }));

    const [first, second] = sale.getAllByRole("listitem");
    expect(first).toHaveTextContent(
      "Trek boot at Rs. 3,000: 2 of 10 sold in 2 sizes (EU 41 2 of 5, EU 42 0 of 5)",
    );
    expect(second).toHaveTextContent("Trek boot, Size: EU 43 at Rs. 3,100 (1 of 5 sold)");
    expect(first!.querySelector("a")).toHaveAttribute("href", "/products/boot");
  });
});

describe("the products a seller can put in a sale", () => {
  it("finds one that is not on the first page", async () => {
    const { requests } = seller();
    const { user, sale } = await openForm();
    await sale.findByRole("button", { name: /^Trek boot/ });

    await user.type(sale.getByRole("searchbox", { name: "Find one of your products" }), "lamp");

    expect(await sale.findByRole("button", { name: /^Brass lamp/ })).toBeVisible();
    expect(sale.queryByRole("button", { name: /^Trek boot/ })).toBeNull();
    expect(requests.some((r) => r.url.includes("q=lamp"))).toBe(true);
  });

  it("can be changed after choosing one", async () => {
    seller();
    const { user, sale } = await openForm();
    await user.click(await sale.findByRole("button", { name: /^Trek boot/ }));

    await user.click(sale.getByRole("button", { name: "Choose another product" }));

    expect(await sale.findByRole("button", { name: /^Trek boot/ })).toBeVisible();
    expect(sale.queryByLabelText("Sale price (Rs.)")).toBeNull();
  });

  it("asks for a whole number of units", async () => {
    const { requests } = seller();
    const { user, sale } = await openForm();
    await user.click(await sale.findByRole("button", { name: /^Trek boot/ }));
    await user.type(sale.getByLabelText("Sale price (Rs.)"), "3000");
    await user.type(sale.getByLabelText("Units per size"), "0");

    await user.click(sale.getByRole("button", { name: "Join the sale" }));

    expect(sale.getByLabelText("Units per size")).toHaveAccessibleDescription(
      "Units must be a whole number from 1 to 10,000.",
    );
    expect(requests.some((r) => r.method === "POST")).toBe(false);
  });
});
