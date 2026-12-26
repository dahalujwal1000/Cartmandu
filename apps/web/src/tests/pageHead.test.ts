import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const page = new DOMParser().parseFromString(readFileSync("index.html", "utf8"), "text/html");
const content = (selector: string) => page.querySelector(selector)?.getAttribute("content") ?? "";

describe("what a search result or a shared link says", () => {
  const texts = [
    page.title,
    content('meta[name="description"]'),
    content('meta[property="og:title"]'),
    content('meta[property="og:description"]'),
  ];

  it("speaks to a shopper, not about the project's parts", () => {
    for (const text of texts) {
      expect(text).not.toBe("");
      expect(text).not.toMatch(/FYP|Final Year|sandbox|escrow|OTP|\bML\b|Romanized|multi-seller/i);
    }
  });

  it("fits where it is shown and says no real money is used", () => {
    expect(page.title.length).toBeLessThanOrEqual(60);
    expect(texts[1]!.length).toBeLessThanOrEqual(160);
    expect(texts[1]).toMatch(/no real money/i);
  });
});

describe("the page on a phone", () => {
  const viewport = content('meta[name="viewport"]');

  it("may use the whole screen, so the bars know where its rounded edges are", () => {
    // Without this every env(safe-area-inset-*) in the styles is 0.
    expect(viewport).toContain("viewport-fit=cover");
    expect(viewport).toContain("width=device-width");
  });

  it("can always be zoomed", () => {
    expect(viewport).not.toMatch(/user-scalable|maximum-scale|minimum-scale/);
  });
});
