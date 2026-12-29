import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

/** Nobody reads the seller's own days, fee or cash under the name of another district. */

afterEach(() => window.localStorage.clear());

const OFFER = {
  id: "o1",
  seller_id: "s1",
  seller_name: "Patan Mart",
  seller_verified: false,
  price_paisa: 120_000,
  delivery_fee_paisa: 5_000,
  landed_price_paisa: 125_000,
  stock: 4,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
};
const PRODUCT = {
  id: "p1",
  slug: "star-lamp",
  name_en: "Star Lamp",
  name_ne: null,
  brand: null,
  description: null,
  category: { slug: "home-lifestyle", name_en: "Home & Lifestyle", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 125_000,
  is_local_product: false,
  images: [],
  price_history: [],
  lowest_in_30_days: false,
  variants: [
    {
      id: "v1",
      sku: "S1",
      attributes: {},
      offers: [OFFER, { ...OFFER, id: "o2", seller_id: "s2", seller_name: "Hill Shop" }],
    },
  ],
};

async function open(estimate: () => Response | Promise<Response>, district = "Dolpa") {
  if (district) window.localStorage.setItem("cartmandu.deliveryDistrict", district);
  mockApi({
    "GET /api/v1/products/star-lamp": () => json(PRODUCT),
    "GET /api/v1/delivery/estimate": estimate,
  });
  renderApp("/products/star-lamp");
  await screen.findByRole("heading", { level: 1 });
  return within(screen.getByRole("article"));
}

const nothingOfTheSeller = (page: ReturnType<typeof within>) => {
  expect(page.queryByText(/2–3 days/)).not.toBeInTheDocument();
  expect(page.queryByText(/^Cash on delivery|· Cash on delivery/)).not.toBeInTheDocument();
  expect(page.queryByText(/Rs\. 50/)).not.toBeInTheDocument();
};

describe("delivery to the chosen district", () => {
  it("is being checked until the shop answers", async () => {
    let answer: (response: Response) => void = () => undefined;
    const page = await open(() => new Promise<Response>((resolve) => (answer = resolve)));
    // The buy box and both sellers.
    expect(page.getAllByText(/Checking days, fee and cash on delivery/)).toHaveLength(3);
    expect(page.getByText("Rs. 1,200 item + delivery to Dolpa, not known yet")).toBeVisible();
    nothingOfTheSeller(page);
    const far = { zone: "remote", days_min: 6, days_max: 9, fee_paisa: 30_000 };
    const estimates = ["o1", "o2"].map((offer_id) => ({ offer_id, ...far, cod_available: false }));
    answer(json({ district: "Dolpa", estimates }));
    await waitFor(() => expect(page.getAllByText(/No cash on delivery/)).toHaveLength(3));
    expect(page.queryByText(/Checking days/)).not.toBeInTheDocument();
  });

  it("says that it is not known when the shop can't answer", async () => {
    const page = await open(() => json({ status: 500, code: "internal_error" }, 500));
    const words = /Days, fee and cash on delivery are not known yet/;
    await waitFor(() => expect(page.getAllByText(words)).toHaveLength(3), { timeout: 4000 });
    nothingOfTheSeller(page);
  });

  it("is the seller's own only as long as no district is chosen", async () => {
    const page = await open(() => json({}), "");
    expect(page.getAllByText(/2–3 days near the seller · Cash on delivery/)).toHaveLength(3);
  });
});
