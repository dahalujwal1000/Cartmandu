export type SizeGroup = { name: "eu" | "letters" | "waist" | "age"; sizes: string[] };

const steps = (from: number, to: number, step: number) =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
const eu = (from: number, to: number): SizeGroup => ({
  name: "eu",
  sizes: steps(from, to, 1).map((size) => `EU ${size}`),
});
const waist = (from: number, to: number): SizeGroup => ({
  name: "waist",
  sizes: steps(from, to, 2).map(String),
});
const letters: SizeGroup = { name: "letters", sizes: ["XS", "S", "M", "L", "XL", "XXL", "3XL"] };

const years: SizeGroup = {
  name: "age",
  sizes: steps(1, 12, 1).map((age) => `${age}-${age + 1} years`),
};
const months: SizeGroup = {
  name: "age",
  sizes: ["0-3", "3-6", "6-9", "9-12", "12-18", "18-24"].map((age) => `${age} months`),
};

/** What a shop in these categories usually has; anything else is typed in. */
const USUAL: Record<string, SizeGroup[]> = {
  "mens-fashion-footwear": [eu(38, 46)],
  "mens-fashion-clothing": [letters, waist(28, 40)],
  "womens-fashion-bags-footwear": [eu(35, 42)],
  "womens-fashion-western-wear": [letters, waist(24, 36)],
  "womens-fashion-ethnic-wear": [letters],
  "kids-fashion-girls-clothes": [years],
  "kids-fashion-boys-clothes": [years],
  "kids-fashion-baby-clothes": [months],
  "kids-fashion-footwear": [eu(17, 38)],
};

/** Nearly everything here comes in sizes. (Bags and saris share their category with things that
 * do, so there the seller says it.) */
const SIZED = new Set([
  "mens-fashion-footwear",
  "mens-fashion-clothing",
  "womens-fashion-western-wear",
  "kids-fashion-girls-clothes",
  "kids-fashion-boys-clothes",
  "kids-fashion-baby-clothes",
  "kids-fashion-footwear",
]);

export const usualSizes = (category: string): SizeGroup[] => USUAL[category] ?? [];
export const comesInSizes = (category: string): boolean => SIZED.has(category);

/** On the key: the group's heading already says that it is an EU size. */
export const shortSize = (size: string): string => size.replace(/^EU /, "");
