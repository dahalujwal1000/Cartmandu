import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { rememberViewed } from "../features/recommendations/api";
import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

beforeEach(() => window.localStorage.clear());
afterEach(async () => {
  await i18n.changeLanguage("en");
});

const FOOTWEAR = { slug: "mens-fashion-footwear", name_en: "Footwear", name_ne: "जुत्ता" };

function suggestion(n: number, reason: string) {
  return {
    product: {
      id: `p${n}`,
      slug: `item-${n}`,
      name_en: `Item ${n}`,
      name_ne: null,
      brand: "Goldstar",
      category: FOOTWEAR,
      best_price_paisa: 250000,
      mrp_paisa: null,
      offer_count: 1,
      in_stock: true,
      cod_available: true,
      image: null,
    },
    reason,
    because: null,
  };
}

const list = (...items: ReturnType<typeof suggestion>[]) => ({
  items,
  fallback: true,
  model_version: null,
});

describe("an empty cart", () => {
  it("shows what sells well to someone new", async () => {
    mockApi({
      "GET /api/v1/recommendations": () =>
        json(list(suggestion(1, "popular"), suggestion(2, "popular"))),
    });

    renderApp("/cart");

    const row = await screen.findByRole("region", { name: "Popular right now" });
    expect(await within(row).findByText("Item 1")).toBeInTheDocument();
    expect(within(row).getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Your cart is empty.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Today's deals" })).toHaveAttribute("href", "/deals");
  });

  it("starts from what the shopper looked at before, and says a reason only where it differs", async () => {
    rememberViewed("item-9");
    const { requests } = mockApi({
      "GET /api/v1/recommendations": () =>
        json(
          list(
            suggestion(1, "more_in_category"),
            suggestion(2, "popular"),
            suggestion(3, "popular"),
          ),
        ),
    });

    renderApp("/cart");

    const row = await screen.findByRole("region", { name: "Picked for you" });
    expect(await within(row).findByText("More in Footwear")).toBeInTheDocument();
    expect(within(row).queryByText("Popular on Cartmandu")).not.toBeInTheDocument();
    const asked = requests.find((r) => r.url.includes("/recommendations"))!;
    expect(new URL(asked.url).searchParams.getAll("seen")).toEqual(["item-9"]);
  });

  it("is still a complete page when there are no suggestions", async () => {
    const { requests } = mockApi({
      "GET /api/v1/recommendations": () => json({ code: "internal_error", title: "Error" }, 500),
    });

    renderApp("/cart");

    expect(await screen.findByText("Your cart is empty.")).toBeInTheDocument();
    await waitFor(() =>
      expect(requests.some((r) => r.url.includes("/recommendations"))).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: /Popular|Picked/ })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
