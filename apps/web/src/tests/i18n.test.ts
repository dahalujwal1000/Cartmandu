import { describe, expect, it } from "vitest";

import { readFileSync } from "node:fs";

import categories from "../i18n/categoryNames.ne.json";
import en from "../i18n/en.json";
import enPanels from "../i18n/en.panels.json";
import ne from "../i18n/ne.json";
import nePanels from "../i18n/ne.panels.json";
import { comesWith } from "./comesWith";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("translations", () => {
  it("Nepali has exactly the same keys as English", () => {
    expect(flattenKeys(ne).sort()).toEqual(flattenKeys(en).sort());
    expect(flattenKeys(nePanels).sort()).toEqual(flattenKeys(enPanels).sort());
  });

  it("has a Nepali name for every category of the catalogue", () => {
    const sold = ["products", "products_abo"].flatMap(
      (file) =>
        JSON.parse(readFileSync(`../../data/catalogue/${file}.json`, "utf-8")) as {
          subcategory: string;
        }[],
    );
    const missing = new Set(sold.map((p) => p.subcategory).filter((name) => !(name in categories)));
    expect([...missing]).toEqual([]);
  });

  it("has each text in one file: the shop's, or the panels'", () => {
    const shop = new Set(flattenKeys(en));
    expect(flattenKeys(enPanels).filter((key) => shop.has(key))).toEqual([]);
  });

  it("the shop uses no text from the panels' file, which a shopper never downloads", () => {
    const panels = flattenKeys(enPanels);
    const files = ["main.tsx", "features/checkout/pages.ts", "features/account/pages.ts"]
      .concat("features/site/pages.ts", "features/documents/PrintableDocs.tsx")
      .flatMap((start) => comesWith(`src/${start}`))
      // Its codes for the seller, the admin and the rider only answer what they do in a panel.
      .filter((file) => /\.tsx?$/.test(file) && file !== "src/features/cart/errors.ts");
    const missing = [...new Set(files)].flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(/["'`]((?:admin|seller|rider)\.[\w.]*)(\$\{)?/g)]
        .filter(([, key, more]) => panels.some((p) => (more ? p.startsWith(key!) : p === key)))
        .map(([, key]) => `${file}: ${key}`),
    );
    expect(missing).toEqual([]);
  });

  it("has no empty strings", () => {
    for (const messages of [en, ne, enPanels, nePanels]) {
      const empty = flattenKeys(messages).filter((key) => {
        const leaf = key.split(".").reduce<unknown>((node, part) => {
          return (node as Record<string, unknown>)[part];
        }, messages);
        return leaf === "";
      });
      expect(empty).toEqual([]);
    }
  });

  it("keeps project words out of what shoppers read", () => {
    const projectWords =
      /sandbox|double-entry|ledger|\bmocks?\b|escrow|make otp|test (environment|log)|merchant account|synthetic|landed|\bOTP\b|स्यान्डबक्स|एस्क्रो|कृत्रिम|मर्चेन्ट/i;
    const staff = ["admin", "seller", "rider", "auth.twoFactor"];
    const texts = (node: unknown, path = ""): string[] => {
      if (staff.includes(path)) return [];
      if (typeof node === "string") return projectWords.test(node) ? [`${path}: ${node}`] : [];
      return Object.entries(node as Record<string, unknown>).flatMap(([key, child]) =>
        texts(child, path ? `${path}.${key}` : key),
      );
    };

    expect([...texts(en), ...texts(ne)]).toEqual([]);
  });
});
