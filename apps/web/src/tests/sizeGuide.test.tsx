import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { inCentimetres, sizeChart, sizeFor } from "../features/catalog/sizeChart";
import i18n from "../i18n";
import { json, mockApi } from "./mockApi";
import { renderApp } from "./renderApp";

afterEach(async () => {
  await i18n.changeLanguage("en");
});

const offer = (id: string, stock: number) => ({
  id,
  seller_id: "patan",
  seller_name: "Patan Mart",
  seller_slug: null,
  seller_verified: true,
  price_paisa: 250000,
  delivery_fee_paisa: 0,
  landed_price_paisa: 250000,
  stock,
  cod_available: true,
  delivery_days_min: 2,
  delivery_days_max: 3,
});

/** A product with these sizes; a size in `soldOut` has no stock. */
function wear(sizes: string[], parent: string | null = "mens-fashion", soldOut: string[] = []) {
  const shoe = sizes.some((size) => /^(EU|UK) |^1\d$/.test(size));
  return {
    id: "p1",
    slug: "shoe",
    name_en: "Running Shoe",
    name_ne: null,
    brand: null,
    description: null,
    colour: null,
    material: null,
    category: { slug: `${parent}-${shoe ? "footwear" : "clothing"}`, name_en: "", name_ne: null },
    parent_category: parent && { slug: parent, name_en: "Fashion", name_ne: null },
    mrp_paisa: null,
    best_price_paisa: 250000,
    is_local_product: false,
    rating_average: null,
    rating_count: 0,
    images: [],
    variants: sizes.map((size) => ({
      id: `v-${size}`,
      sku: `SKU-${size}`,
      attributes: size ? { size } : {},
      offers: [offer(`o-${size}`, soldOut.includes(size) ? 0 : 5)],
    })),
    price_history: [],
    lowest_in_30_days: false,
  };
}

const guideOf = (...args: Parameters<typeof wear>) => {
  const guide = sizeChart(wear(...args) as unknown as Parameters<typeof sizeChart>[0]);
  if (!guide) throw new Error("no guide");
  return guide;
};

describe("the figures in the size guide", () => {
  it("works out the foot length and the UK size of EU shoes", () => {
    const guide = guideOf(["EU 36", "EU 39", "EU 41", "EU 44"]);

    expect(guide.measure).toBe("foot");
    expect(guide.rows.map((row) => [row.label, row.to.toFixed(1), row.uk])).toEqual([
      ["36", "22.7", 4],
      ["39", "24.7", 6],
      ["41", "26.0", 7.5],
      ["44", "28.0", 10],
    ]);
  });

  it("takes the chest for men and the bust for women", () => {
    const men = guideOf(["S", "M", "XXL"], "mens-fashion");
    const women = guideOf(["S", "M", "XL"], "womens-fashion");

    expect(men.measure).toBe("chest");
    expect(men.rows.map((row) => [row.from, row.to])).toEqual([
      [86, 94],
      [94, 102],
      [118, 129],
    ]);
    expect(women.measure).toBe("bust");
    expect(women.rows.map((row) => [row.from, row.to])).toEqual([
      [82, 90],
      [90, 98],
      [107, 119],
    ]);
  });

  it("gives the waist of jeans in centimetres, halfway to the sizes beside it", () => {
    const guide = guideOf(["28", "30", "32"]);

    expect(guide.measure).toBe("waist");
    expect(guide.rows.map((row) => [Math.round(row.from), Math.round(row.to)])).toEqual([
      [69, 74],
      [74, 79],
      [79, 84],
    ]);
  });

  it.each([
    ["a size in the seller's own words", ["Free size"], "mens-fashion"],
    ["letters on something that is not for men or women", ["S", "M"], "sports"],
    ["a product without options", [""], "mens-fashion"],
    ["the inches of a bicycle wheel", ["26", "28"], "sports-outdoor"],
    ["shoes with only a UK number", ["10", "11"], "mens-fashion"],
  ])("has nothing to say about %s", (_, sizes, parent) => {
    const product = wear(sizes, parent) as unknown as Parameters<typeof sizeChart>[0];

    expect(sizeChart(product)).toBeNull();
  });
});

describe("the size for a measure", () => {
  const shoes = () => guideOf(["EU 40", "EU 41", "EU 42"]);

  it.each([
    [25, "40"],
    [25.4, "41"], // between two sizes: the larger one
    [26, "41"], // fills it exactly
    [24.6, "smaller"],
    [26.8, "larger"],
  ])("a foot of %s cm: %s", (cm, expected) => {
    const found = sizeFor(shoes(), cm);

    expect(typeof found === "string" ? found : found.label).toBe(expected);
  });

  it("takes the larger one on the border between two clothes sizes", () => {
    const found = sizeFor(guideOf(["M", "L"]), 102);

    expect(found).toMatchObject({ label: "L" });
  });

  it.each([
    ["26", 26],
    ["26,5", 26.5],
    ["२६.५", 26.5],
    ["10", 25.4], // no foot is 10 cm long: these are inches
    ["", null],
    ["abc", null],
    ["-4", null],
  ])("reads %s as %s cm", (text, cm) => {
    expect(inCentimetres(shoes(), text)?.cm ?? null).toBe(cm);
  });
});

describe("the size guide on the product page", () => {
  const open = async (product: object) => {
    mockApi({ "GET /api/v1/products/shoe": () => json(product) });
    renderApp("/products/shoe");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Size guide" }));
    return { user, dialog: within(await screen.findByRole("dialog", { name: "Size guide" })) };
  };

  it("names the size for a measured foot, and chooses it", async () => {
    const { user, dialog } = await open(wear(["EU 40", "EU 41", "EU 42"]));

    await user.type(dialog.getByRole("textbox", { name: /foot/i }), "25.8");

    expect(dialog.getByRole("status")).toHaveTextContent("Take EU 41.");
    await user.click(dialog.getByRole("button", { name: "Choose EU 41" }));

    expect(screen.getByRole("radio", { name: "41" })).toBeChecked();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows no UK size for children's shoes, which count differently", async () => {
    const { dialog } = await open(wear(["EU 24", "EU 26"], "kids-fashion"));

    expect(dialog.getByRole("row", { name: "24 14.7" })).toBeVisible();
    expect(dialog.queryByRole("columnheader", { name: "UK" })).toBeNull();
  });

  it("says what inches are in centimetres", async () => {
    const { user, dialog } = await open(wear(["M", "L"]));

    await user.type(dialog.getByRole("textbox", { name: /chest/i }), "38");

    expect(dialog.getByRole("status")).toHaveTextContent("Take M.");
    expect(dialog.getByRole("status")).toHaveTextContent("38 inches are 96.5 cm");
  });

  it("does not offer a size that is sold out", async () => {
    const { user, dialog } = await open(wear(["EU 40", "EU 41"], "mens-fashion", ["EU 41"]));

    await user.type(dialog.getByRole("textbox", { name: /foot/i }), "26");

    expect(dialog.getByRole("status")).toHaveTextContent("EU 41 would fit, but it is sold out.");
    expect(dialog.queryByRole("button", { name: /Choose/ })).toBeNull();
  });

  it.each([
    ["21", "Even the smallest size here would be too large."],
    ["30", "Even the largest size here would be too small."],
  ])("says when no size here fits a foot of %s cm", async (cm, answer) => {
    const { user, dialog } = await open(wear(["EU 40", "EU 41"]));

    await user.type(dialog.getByRole("textbox", { name: /foot/i }), cm);

    expect(dialog.getByRole("status")).toHaveTextContent(answer);
  });

  it("speaks Nepali", async () => {
    await i18n.changeLanguage("ne");
    mockApi({ "GET /api/v1/products/shoe": () => json(wear(["EU 40", "EU 41"])) });
    renderApp("/products/shoe");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("button", { name: "साइज गाइड" }));
    await user.type(await screen.findByRole("textbox", { name: /खुट्टा/ }), "२५.८");

    expect(screen.getByRole("status", { name: "" })).toHaveTextContent("EU 41 लिनुहोस्।");
  });

  it("is not there for a product without sizes", async () => {
    mockApi({ "GET /api/v1/products/shoe": () => json(wear([""])) });
    renderApp("/products/shoe");

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Running Shoe");
    expect(screen.queryByRole("button", { name: "Size guide" })).toBeNull();
  });
});
