import { describe, expect, it } from "vitest";

import en from "../i18n/en.json";
import ne from "../i18n/ne.json";

function flattenKeys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    flattenKeys(child, prefix ? `${prefix}.${key}` : key),
  );
}

describe("translations", () => {
  it("Nepali has exactly the same keys as English", () => {
    expect(flattenKeys(ne).sort()).toEqual(flattenKeys(en).sort());
  });

  it("has no empty strings", () => {
    for (const messages of [en, ne]) {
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
