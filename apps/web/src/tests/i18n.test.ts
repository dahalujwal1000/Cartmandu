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
});
