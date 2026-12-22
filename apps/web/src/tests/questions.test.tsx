import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const SELLER_ID = "00000000-0000-4000-8000-000000000031";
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
const QUESTION = {
  id: "q1",
  body: "Does it switch off by itself?",
  asker_name: "Maya G.",
  created_at: "2026-12-05T08:00:00Z",
  answers: [
    {
      id: "a1",
      body: "Yes, when it boils.",
      author_role: "seller",
      author_name: "Patan Mart",
      created_at: "2026-12-05T09:00:00Z",
    },
  ],
};
const page = (items: unknown[]) => json({ items, total: items.length, next_offset: null });

function user(role: string, id = "00000000-0000-4000-8000-000000000021") {
  document.cookie = "tcn_csrf=csrf-token-123; path=/";
  return {
    "GET /api/v1/auth/me": () =>
      json({
        id,
        email: `${role}@example.com`,
        full_name: "Someone",
        role,
        is_guest: false,
        seller_profile: null,
      }),
  };
}

const BASE = {
  "GET /api/v1/products/kettle-1": () => json(PRODUCT),
  "GET /api/v1/products/kettle-1/reviews": () => json(NO_REVIEWS),
};

afterEach(() => {
  document.cookie = "tcn_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
});

describe("product questions", () => {
  it("shows questions with the shop's answer, and asks guests to sign in", async () => {
    mockApi({ ...BASE, "GET /api/v1/products/kettle-1/questions": () => page([QUESTION]) });
    renderApp("/products/kettle-1");
    const section = await screen.findByRole("region", { name: "Questions and answers" });
    expect(await within(section).findByText("Does it switch off by itself?")).toBeVisible();
    expect(within(section).getByText("Answered by Patan Mart")).toBeVisible();
    expect(within(section).getByRole("link", { name: "Sign in to ask a question" })).toBeVisible();
  });

  it("lets a buyer ask", async () => {
    const { requests } = mockApi({
      ...BASE,
      ...user("buyer"),
      "GET /api/v1/products/kettle-1/questions": () => page([]),
      "POST /api/v1/products/kettle-1/questions": () => json({ ...QUESTION, answers: [] }, 201),
    });
    const u = userEvent.setup();
    renderApp("/products/kettle-1");
    const section = await screen.findByRole("region", { name: "Questions and answers" });
    await u.type(within(section).getByLabelText("Ask about this product"), "Is it two litres?");
    await u.click(within(section).getByRole("button", { name: "Ask" }));
    expect(await within(section).findByText(/Question posted/)).toBeVisible();
    const post = requests.find((r) => r.method === "POST" && !r.url.endsWith("/viewed"));
    expect(await post!.json()).toEqual({ body: "Is it two litres?" });
  });

  it("lets a seller of the product answer, but not other sellers", async () => {
    const withOffer = {
      ...PRODUCT,
      variants: [
        {
          id: "v1",
          sku: "K-1",
          attributes: {},
          offers: [
            {
              id: "o1",
              seller_id: SELLER_ID,
              seller_slug: "patan-mart",
              seller_name: "Patan Mart",
              seller_verified: true,
              price_paisa: 200000,
              delivery_fee_paisa: 0,
              landed_price_paisa: 200000,
              stock: 3,
              cod_available: true,
              delivery_days_min: 1,
              delivery_days_max: 2,
            },
          ],
        },
      ],
    };
    const unanswered = { ...QUESTION, answers: [] };
    const { requests } = mockApi({
      ...BASE,
      ...user("seller", SELLER_ID),
      "GET /api/v1/products/kettle-1": () => json(withOffer),
      "GET /api/v1/products/kettle-1/questions": () => page([unanswered]),
      "POST /api/v1/questions/q1/answers": () => json(QUESTION, 201),
    });
    const u = userEvent.setup();
    renderApp("/products/kettle-1");
    const section = await screen.findByRole("region", { name: "Questions and answers" });
    await u.click(await within(section).findByRole("button", { name: "Answer" }));
    await u.type(within(section).getByLabelText("Your answer"), "Yes, when it boils.");
    await u.click(within(section).getByRole("button", { name: "Post answer" }));
    const post = requests.find((r) => r.method === "POST" && !r.url.endsWith("/viewed"));
    expect(await post!.json()).toEqual({ body: "Yes, when it boils." });
  });

  it("hides the answer button from sellers without an offer", async () => {
    mockApi({
      ...BASE,
      ...user("seller"),
      "GET /api/v1/products/kettle-1/questions": () => page([{ ...QUESTION, answers: [] }]),
    });
    renderApp("/products/kettle-1");
    const section = await screen.findByRole("region", { name: "Questions and answers" });
    expect(await within(section).findByText("Not answered yet.")).toBeVisible();
    expect(within(section).queryByRole("button", { name: "Answer" })).toBeNull();
  });
});
