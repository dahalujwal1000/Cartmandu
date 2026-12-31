import type { ProductDetail } from "../../api/client";

export type Measure = "foot" | "chest" | "bust" | "waist";
export type SizeRow = {
  variantId: string;
  size: string; // as the order shows it, "EU 41"
  label: string; // as the choice shows it, "41"
  from: number; // the body measure it fits, in cm
  to: number;
  uk?: number;
  soldOut: boolean;
};
export type SizeChart = {
  measure: Measure;
  rows: SizeRow[];
  least: number; // in cm; a smaller number was read off a tape in inches
};

type Range = Pick<SizeRow, "label" | "from" | "to" | "uk">;

const CM_PER_INCH = 2.54;

// Letter sizes by chest (men) and bust (women) in cm: EN 13402-3, as in data/data_sources.md.
const LETTERS: Record<"chest" | "bust", Record<string, [number, number]>> = {
  chest: {
    XS: [78, 86],
    S: [86, 94],
    M: [94, 102],
    L: [102, 110],
    XL: [110, 118],
    XXL: [118, 129],
    "3XL": [129, 141],
  },
  bust: {
    XS: [74, 82],
    S: [82, 90],
    M: [90, 98],
    L: [98, 107],
    XL: [107, 119],
    XXL: [119, 131],
    "3XL": [131, 143],
  },
};

/** Below this nobody's measure is in cm, so the number was read off a tape in inches. */
const LEAST_CM: Record<Measure, number> = { foot: 15, chest: 60, bust: 60, waist: 50 };

/** A baby's foot is 9 cm, and 9 inches are more than any child's. */
const LEAST_CHILDS_FOOT = 9;

const EU_SHOE = /^EU (\d{2}(?:\.5)?)$/;
const WAIST_INCHES = /^\d{2}$/;

/** Paris points: size = 3/2 x foot length + 2, so this is the longest foot a size takes. */
const footOf = (eu: number) => (eu - 2) / 1.5;
/** UK adult size = 3 x foot length in inches - 23, to the half size. */
const ukOf = (foot: number) => Math.round(((3 * foot) / CM_PER_INCH - 23) * 2) / 2;

/** Children have UK sizes of their own, which this formula doesn't give, so theirs has none. */
function shoes(sizes: string[], forChildren: boolean): Range[] | null {
  const numbers = sizes.map((size) => Number(EU_SHOE.exec(size)?.[1]));
  if (numbers.some(Number.isNaN)) return null;
  return numbers.map((eu) => {
    const to = footOf(eu);
    const range = { label: String(eu), from: footOf(eu - 1), to };
    return forChildren ? range : { ...range, uk: ukOf(to) };
  });
}

function jeans(sizes: string[]): Range[] | null {
  if (!sizes.every((size) => WAIST_INCHES.test(size))) return null;
  const inches = sizes.map(Number);
  const gaps = inches.slice(1).map((size, i) => Math.abs(size - inches[i]!));
  const half = Math.min(2, ...gaps) / 2;
  return inches.map((size) => ({
    label: String(size),
    from: (size - half) * CM_PER_INCH,
    to: (size + half) * CM_PER_INCH,
  }));
}

function clothes(sizes: string[], measure: "chest" | "bust"): Range[] | null {
  const ranges = sizes.map((size) => LETTERS[measure][size]);
  if (ranges.some((range) => !range)) return null;
  return ranges.map((range, i) => ({ label: sizes[i]!, from: range![0], to: range![1] }));
}

/** Clothes for men or women. Only there is a plain number, such as 32, the waist in inches. */
export function isGarment({
  category,
  parent_category,
}: Pick<ProductDetail, "category" | "parent_category">): boolean {
  const parent = parent_category?.slug ?? "";
  return ["mens-fashion", "womens-fashion"].includes(parent) && !/footwear/.test(category.slug);
}

/** What each size of this product fits; null if its sizes are not ones with a known measure. */
export function sizeChart(product: ProductDetail): SizeChart | null {
  const { variants, parent_category } = product;
  const sizes = variants.map((variant) => variant.attributes.size);
  if (!sizes.every((size) => typeof size === "string") || sizes.length === 0) return null;
  const forChildren = parent_category?.slug === "kids-fashion";
  const letters =
    parent_category?.slug === "mens-fashion"
      ? "chest"
      : parent_category?.slug === "womens-fashion"
        ? "bust"
        : null;

  const charts: [Measure, Range[] | null][] = [
    ["foot", shoes(sizes, forChildren)],
    ["waist", isGarment(product) ? jeans(sizes) : null],
    ...(letters ? [[letters, clothes(sizes, letters)] as [Measure, Range[] | null]] : []),
  ];
  const [measure, ranges] = charts.find(([, found]) => found) ?? [];
  if (!measure || !ranges) return null;
  const rows = ranges.map((range, i) => ({
    ...range,
    variantId: variants[i]!.id,
    size: sizes[i]!,
    soldOut: !variants[i]!.offers.some((offer) => offer.stock > 0),
  }));
  const least = measure === "foot" && forChildren ? LEAST_CHILDS_FOOT : LEAST_CM[measure];
  return { measure, rows: rows.sort((a, b) => a.to - b.to), least };
}

/** The size for this measure, or that every size here is larger or smaller than needed. */
export function sizeFor({ measure, rows }: SizeChart, cm: number): SizeRow | "smaller" | "larger" {
  if (cm < rows[0]!.from) return "smaller";
  // A foot may fill its size. A chest on the border between two sizes takes the larger one.
  const fits = (row: SizeRow) => (measure === "foot" ? cm <= row.to : cm < row.to);
  return rows.find(fits) ?? "larger";
}

/** A measure as people type it: cm or inches, a comma or a point, English or Nepali digits. */
export function inCentimetres({ least }: SizeChart, text: string) {
  const plain = text
    .trim()
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - "०".charCodeAt(0)))
    .replace(",", ".");
  if (!/^\d{1,3}(\.\d{0,2})?$/.test(plain)) return null;
  const value = Number(plain);
  if (value === 0) return null;
  const inches = value < least ? value : null;
  return { cm: inches ? Math.round(inches * CM_PER_INCH * 10) / 10 : value, inches };
}
