import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import icons from "../features/catalog/categoryIcons.json";
import { CategoryIcon, railName } from "../features/catalog/categoryLook";
import categoryNames from "../i18n/categoryNames.ne.json";

/** The same rule as scripts/import_catalogue.py. */
const slug = (...names: string[]) =>
  names
    .map((name) =>
      name
        .toLowerCase()
        .replaceAll("'", "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
    )
    .join("-");

const sold = ["products", "products_abo"].flatMap(
  (file) =>
    JSON.parse(readFileSync(`../../data/catalogue/${file}.json`, "utf-8")) as {
      category: string;
      subcategory: string;
    }[],
);
const mains = [...new Set(sold.map((product) => product.category))];

const drawn = (main: string, slug: string) =>
  render(<CategoryIcon slug={slug} main={main} />)
    .container.querySelector("path")
    ?.getAttribute("d");

describe("icons and short names of categories", () => {
  it("there is an icon for every category of the catalogue, and none too many", () => {
    const needed = new Set(
      sold.flatMap((product) => [
        slug(product.category),
        slug(product.category, product.subcategory),
      ]),
    );
    expect(Object.keys(icons).sort()).toEqual([...needed].sort());
  });

  it("tiles that stand side by side don't look alike", () => {
    for (const main of mains) {
      const parts = Object.entries(icons).filter(([key]) => key.startsWith(`${slug(main)}-`));
      expect(new Set(parts.map(([, path]) => path)).size).toBe(parts.length);
    }
  });

  it("a subcategory that an admin added has the icon of its main category", () => {
    const beauty = drawn("health-beauty", "health-beauty");
    expect(beauty).toBeTruthy();
    expect(drawn("health-beauty", "health-beauty-nail-care")).toBe(beauty);
    expect(drawn("health-beauty", "health-beauty-oral-care")).not.toBe(beauty);
  });

  it("a main category that an admin added has an icon too", () => {
    expect(drawn("garden", "garden")).toBeTruthy();
    expect(drawn("garden", "garden-seeds")).toBe(drawn("garden", "garden"));
  });

  it("the name in the rail is short, in both languages", () => {
    const script = readFileSync("../../scripts/import_catalogue.py", "utf-8");
    const nepali = [...script.matchAll(/^ {4}"([^"]+)": "([^"]+)",$/gm)]
      .filter(([, english]) => mains.includes(english!))
      .map(([, , name]) => name!);
    expect(nepali).toHaveLength(mains.length);
    for (const name of [...mains, ...nepali]) {
      const rail = railName(name);
      expect(rail.length, rail).toBeLessThanOrEqual(20);
      for (const word of rail.split(" ")) expect(word.length, rail).toBeLessThanOrEqual(12);
    }
  });

  it("a renamed category is called what the shop calls it", () => {
    expect(railName("Electronic Devices")).toBe("Devices");
    expect(railName("Gadgets & Gizmos")).toBe("Gadgets & Gizmos");
    expect(Object.keys(categoryNames)).not.toContain("Devices");
  });
});
