import { readFileSync, statSync } from "node:fs";

import { describe, expect, it } from "vitest";

const page = readFileSync("index.html", "utf8");
const styles = readFileSync("src/styles/index.css", "utf8");
const faces = readFileSync("src/styles/fonts.css", "utf8");

const HIND_WEIGHTS = [400, 500, 600, 700];
const kilobytes = (files: string[]) =>
  files.reduce((sum, file) => sum + statSync(`src/assets/fonts/${file}.woff2`).size, 0) / 1000;

/** Whether the file is asked for when a page shows this character. */
function draws(file: string, character: string): boolean {
  const face = faces.split("@font-face").find((block) => block.includes(`${file}.woff2`))!;
  const code = character.codePointAt(0)!;
  return [...face.matchAll(/U\+([0-9A-F]+)(?:-([0-9A-F]+))?/g)].some(
    ([, from, to]) => code >= parseInt(from!, 16) && code <= parseInt(to ?? from!, 16),
  );
}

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

  it("stay light: every kilobyte competes with the photos on a slow phone", () => {
    const headings = ["cartmandu-serif-700", "cartmandu-serif-900"];
    const english = HIND_WEIGHTS.map((weight) => `hind-${weight}-latin`);
    const nepali = HIND_WEIGHTS.map((weight) => `hind-${weight}-devanagari`);

    expect(kilobytes([...headings, ...english])).toBeLessThan(80);
    expect(kilobytes(nepali)).toBeLessThan(150);
  });

  it("leave the large heading file for rare letters, which our own texts do not use", () => {
    const texts =
      readFileSync("src/i18n/en.json", "utf8") + readFileSync("src/i18n/ne.json", "utf8");
    const needed = [...new Set(texts)].filter(
      (c) => draws("merriweather-latin", c) || draws("merriweather-latin-ext", c),
    );
    expect(needed).toEqual([]);
    expect(draws("cartmandu-serif-700", "é")).toBe(false);
    expect(draws("merriweather-latin", "é")).toBe(true);
  });
});
