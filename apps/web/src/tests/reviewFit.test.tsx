import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const offer = (id: string) => ({
  id,
  seller_id: "s1",
  seller_name: "Patan Mart",
  seller_verified: true,
  ships_from_district: "Lalitpur",
  price_paisa: 200000,
  delivery_fee_paisa: 0,
  delivery_days_min: 1,
  delivery_days_max: 3,
  stock: 5,
  landed_price_paisa: 200000,
});
const SHOE = {
  id: "p1",
  slug: "shoe",
  name_en: "Leather Shoes",
  name_ne: null,
  brand: null,
  description: null,
  colour: null,
  material: null,
  category: { slug: "shoes", name_en: "Shoes", name_ne: null },
  parent_category: null,
  mrp_paisa: null,
  best_price_paisa: 200000,
  is_local_product: false,
  images: [],
  variants: ["EU 41", "EU 42"].map((size) => ({
    id: size,
    sku: size,
    attributes: { size },
    offers: [offer(size)],
  })),
  price_history: [],
  lowest_in_30_days: false,
  fit: null as null | { verdict: string; small: number; right: number; large: number },
};
const REVIEW = {
  id: "00000000-0000-4000-8000-000000000001",
  rating: 4,
  title: null,
  body: "Comfortable from the first day.",
  author_name: "Sita T.",
  verified_purchase: true,
  helpful_count: 0,
  photos: [],
  created_at: "2026-12-05T08:00:00Z",
  edited_at: null,
  status: "published",
  size: "EU 42",
  fit: "small",
};
const LIST = {
  summary: { count: 1, average: 4, stars: [0, 0, 0, 1, 0] },
  items: [REVIEW],
  total: 1,
  next_offset: null,
};
const BUYER = {
  id: "00000000-0000-4000-8000-000000000021",
  email: "maya@example.com",
  full_name: "Maya Gurung",
  role: "buyer",
  is_guest: false,
  seller_profile: null,
};

function open(product: object, more = {}) {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  const api = mockApi({
    "GET /api/v1/products/shoe": () => json(product),
    "GET /api/v1/products/shoe/reviews": () => json(LIST),
    ...more,
  });
  renderApp("/products/shoe");
  return api;
}

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("how the sizes fit", () => {
  it.each([
    [
      { verdict: "small", small: 6, right: 2, large: 1 },
      "Runs small, say 6 of 9 buyers. Between two sizes, take the larger one.",
    ],
    [{ verdict: "right", small: 1, right: 8, large: 1 }, "True to size, say 8 of 10 buyers."],
    [
      { verdict: "mixed", small: 2, right: 2, large: 1 },
      "Buyers disagree about the fit: 2 say small, 2 true to size, 1 large.",
    ],
  ])("says beside the sizes what buyers say", async (fit, text) => {
    open({ ...SHOE, fit });

    expect(await screen.findByText(text)).toBeVisible();
  });

  it("says nothing before enough buyers have said", async () => {
    open(SHOE);

    expect(await screen.findByRole("radio", { name: "42" })).toBeVisible();
    expect(screen.queryByText(/buyers/i)).toBeNull();
  });

  it("shows the size and the fit with a review", async () => {
    open(SHOE);

    expect(await screen.findByText("Size EU 42 · Small")).toBeVisible();
  });
});

describe("asking about the fit", () => {
  function asBuyer(state: object) {
    return {
      "GET /api/v1/auth/me": () => json(BUYER),
      "GET /api/v1/products/shoe/reviews/mine": () =>
        json({ can_review: false, review: null, helpful_review_ids: [], size: null, ...state }),
      "POST /api/v1/products/shoe/reviews": () => json(REVIEW, 201),
      [`PATCH /api/v1/reviews/${REVIEW.id}`]: () => json(REVIEW),
    };
  }

  /** The body of the review that was sent. */
  async function sent(requests: Request[], method: string): Promise<unknown> {
    const find = () => requests.find((r) => r.method === method && r.url.includes("/reviews"));
    await waitFor(() => expect(find()).toBeDefined());
    return find()!.json();
  }

  it("asks a buyer how their size fits and sends the answer", async () => {
    const user = userEvent.setup();
    const { requests } = open(SHOE, asBuyer({ can_review: true, size: "EU 42" }));

    await user.click(await screen.findByRole("button", { name: "Write a review" }));
    const ask = within(screen.getByRole("group", { name: /How did EU 42 fit\?/ }));
    await user.click(ask.getByRole("radio", { name: "Small" }));
    await user.click(screen.getByRole("radio", { name: "4 stars" }));
    await user.type(screen.getByLabelText("Your review"), "Comfortable from the first day.");
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(await sent(requests, "POST")).toMatchObject({ rating: 4, fit: "small" });
  });

  it("does not ask about a product without sizes, and sends nothing about it", async () => {
    const user = userEvent.setup();
    const { requests } = open(SHOE, asBuyer({ can_review: true, size: null }));

    await user.click(await screen.findByRole("button", { name: "Write a review" }));
    expect(screen.queryByRole("radio", { name: "Small" })).toBeNull();
    await user.click(screen.getByRole("radio", { name: "4 stars" }));
    await user.type(screen.getByLabelText("Your review"), "Boils a litre in four minutes.");
    await user.click(screen.getByRole("button", { name: "Post review" }));

    expect(await sent(requests, "POST")).not.toHaveProperty("fit");
  });

  it("starts from the earlier answer, which can be taken back", async () => {
    const user = userEvent.setup();
    const { requests } = open(SHOE, asBuyer({ review: REVIEW, size: "EU 42" }));

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    const small = screen.getByRole("radio", { name: "Small" });
    expect(small).toBeChecked();
    await user.click(small);
    expect(small).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await sent(requests, "PATCH")).toMatchObject({ fit: null });
  });
});
