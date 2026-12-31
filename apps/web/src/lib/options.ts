import type { TFunction } from "i18next";

import i18n from "../i18n";
import { formatNumber } from "./money";

const AGE = /^(\d+)-(\d+) (months|years)$/;

/** A size as the reader says it: "1-2 years" is "१–२ वर्ष" in Nepali. "EU 41" and "XL" are the
 * same in both languages. Only for showing: links, filters and orders keep the stored name. */
export function sizeName(size: string, t: TFunction): string {
  const [, from, to, unit] = AGE.exec(size) ?? [];
  if (!unit) return size;
  const number = (text?: string) => formatNumber(Number(text), i18n.language);
  return t(`options.${unit}`, { from: number(from), to: number(to) });
}

/** The values of a listing's options, "EU 41": what tells its sizes apart. */
export const optionValues = (attributes: Record<string, unknown>, t: TFunction): string =>
  Object.values(attributes)
    .map((value) => sizeName(String(value), t))
    .join(" · ");

/** A size or a colour has a name in both languages; any other option keeps the seller's word. */
export function optionName(key: string, t: TFunction): string {
  if (key === "size") return t("options.size");
  if (key === "colour") return t("options.colour");
  return key;
}

/** "Size: EU 41", as the cart, the order, the slip and the rider show it. */
export function optionText(attributes: Record<string, unknown>, t: TFunction): string {
  return Object.entries(attributes)
    .map(([key, value]) => `${optionName(key, t)}: ${sizeName(String(value), t)}`)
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
