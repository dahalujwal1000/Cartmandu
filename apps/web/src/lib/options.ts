import type { TFunction } from "i18next";

/** A size or a colour has a name in both languages; any other option keeps the seller's word. */
export function optionName(key: string, t: TFunction): string {
  if (key === "size") return t("options.size");
  if (key === "colour") return t("options.colour");
  return key;
}

/** "Size: EU 41", as the cart, the order, the slip and the rider show it. */
export function optionText(attributes: Record<string, unknown>, t: TFunction): string {
  return Object.entries(attributes)
    .map(([key, value]) => `${optionName(key, t)}: ${String(value)}`)
    .join(" · ");
}

/** "Walking shoe, Size: EU 41": a listing in a sentence or a list of choices. */
export function nameWithOption(
  name: string,
  attributes: Record<string, unknown>,
  t: TFunction,
): string {
  return [name, optionText(attributes, t)].filter(Boolean).join(", ");
}
