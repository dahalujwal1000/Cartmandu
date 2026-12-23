import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import i18n from "../i18n";
import { productName } from "../lib/productName";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

const PHONE = {
  id: "p1",
  slug: "galaxy-a15",
  name_en: "Samsung Galaxy A15 (6GB/128GB)",
  name_ne: "सामसुङ ग्यालेक्सी A15 मोबाइल (6GB/128GB)",
  brand: "Samsung",
  description: null,
  colour: null,
  material: null,
  category: { slug: "mobiles", name_en: "Mobiles", name_ne: null },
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

const openPhone = (product: Record<string, unknown> = PHONE) => {
  mockApi({
    "GET /api/v1/products/galaxy-a15": () => json(product),
    "GET /api/v1/products/galaxy-a15/reviews": () => json(NO_REVIEWS),
  });
  renderApp("/products/galaxy-a15");
};

afterEach(async () => void (await i18n.changeLanguage("en")));

describe("a product's name", () => {
  it("is the full Nepali name alone, for a reader of Nepali", () => {
    expect(productName(PHONE, "ne")).toBe(PHONE.name_ne);
    expect(productName(PHONE, "en")).toBe(PHONE.name_en);
  });

  it("gets the English name beside it when the Nepali one is only a kind of product", () => {
    for (const kind of ["मोबाइल", "भान्साका सामान", "कप / गिलास"])
      expect(productName({ ...PHONE, name_ne: kind }, "ne")).toBe(`${kind} · ${PHONE.name_en}`);
  });

  it("is the English one when there is no Nepali name", () => {
    for (const none of [null, undefined, " "])
      expect(productName({ ...PHONE, name_ne: none }, "ne")).toBe(PHONE.name_en);
  });

  it("shows the exact English model under the Nepali name on the product page", async () => {
    await i18n.changeLanguage("ne");
    openPhone();

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(PHONE.name_ne);
    const model = screen.getByText(PHONE.name_en);
    expect(model).toHaveAttribute("lang", "en");
  });

  it.each([
    ["in English", "en", PHONE.name_ne],
    ["when the heading has it already", "ne", "मोबाइल"],
  ])("is on the product page once %s", async (_, language, name_ne) => {
    await i18n.changeLanguage(language);
    openPhone({ ...PHONE, name_ne });

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(PHONE.name_en);
    expect(screen.queryByText(PHONE.name_en, { selector: "p" })).toBeNull();
  });
});
