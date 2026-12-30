import { describe, expect, it } from "vitest";

import { comesWith } from "./comesWith";

describe("the first download", () => {
  const files = comesWith("src/main.tsx");

  it("has the pages a shopper lands on", () => {
    for (const page of ["storefront/HomePage", "catalog/ProductPage", "cart/CartPage"]) {
      expect(files).toContain(`src/features/${page}.tsx`);
    }
  });

  it("has the words of the shop in one language; Nepali and the panels' words come later", () => {
    expect(files).toContain("src/i18n/en.json");
    expect(files.filter((file) => /i18n\/.*(ne|panels)\.json/.test(file))).toEqual([
      "src/i18n/categoryNames.ne.json",
    ]);
  });

  it("leaves out checkout, sign-in, the account, documents, help and the panels", () => {
    const later =
      /features\/(checkout\/CheckoutPage|payments|auth\/(AuthFlow|LoginPage|AccountPage)|account|orders\/\w+Page|documents|site|seller|admin|rider)/;
    expect(files.filter((file) => later.test(file))).toEqual([]);
  });

  it("leaves out the page of all categories and its icons", () => {
    expect(files.filter((file) => /categor(iesPage|yIcons|yShort|yLook)/i.test(file))).toEqual([]);
  });

  it("leaves out the checks for forms, which only those pages use", () => {
    expect(files).not.toContain("zod");
  });
});
