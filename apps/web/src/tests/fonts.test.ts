import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const page = readFileSync("index.html", "utf8");
const styles = readFileSync("src/styles/index.css", "utf8");

/** The families of a font token, in the order the browser tries them. */
const families = (token: string) =>
  (new RegExp(`${token}:([^;]+);`).exec(styles)?.[1] ?? "")
    .split(",")
    .map((name) => name.trim().replaceAll('"', ""));

describe("fonts", () => {
  it("come from our own site, so no other server holds up the first text", () => {
    expect(page).not.toMatch(/googleapis|gstatic/);
    // Preloading them made the first text half a second later on a slow phone: they compete with
    // the code, and the fallback already has the same widths.
    expect(page).not.toMatch(/rel="preload"/);
  });

  it("draw Nepali digits with a font that has them", () => {
    // Hind draws ०–९ as 0–9, so the digits font has to come before it.
    for (const token of ["--font-sans", "--font-display"]) {
      const order = families(token);
      expect(order).toContain("Nepali Digits");
      expect(order.indexOf("Nepali Digits")).toBeLessThan(order.indexOf("Hind"));
    }
  });
});
