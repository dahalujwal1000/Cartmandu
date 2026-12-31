import type { TFunction } from "i18next";

import type { Offer, ProductDetail } from "../../api/client";
import { optionName, optionValues } from "../../lib/options";
import { cheapestFirst } from "./offers";

export type Variant = ProductDetail["variants"][number];

/** Whether the buyer has something to choose, such as a size. The shop never does it for them. */
export function hasChoice(variants: Variant[]): boolean {
  return variants.some((variant) => Object.keys(variant.attributes).length > 0);
}

/** The size a buyer searched for, if a seller has it in stock. */
export function inSize(variants: Variant[], size: string | null): Variant | undefined {
  return variants.find((v) => v.attributes.size === size && v.offers.some((o) => o.stock > 0));
}

/** What a shop sells of a product, and which of its sizes it does not. */
export function soldBy(variants: Variant[], sellerId: string) {
  const own = variants.filter((v) => v.offers.some((offer) => offer.seller_id === sellerId));
  return { own, others: variants.filter((v) => !own.includes(v)) };
}

/** A seller's own listings with this name, the hidden ones too. */
export const listingLink = (nameEn: string) => `/seller/products?q=${encodeURIComponent(nameEn)}`;

/** One offer per seller, the best of their sizes: what can be compared before one is chosen. */
export function onePerSeller(offers: Offer[]): Offer[] {
  const best = new Map<string, Offer>();
  for (const offer of cheapestFirst(offers)) {
    if (!best.has(offer.seller_id)) best.set(offer.seller_id, offer);
  }
  return [...best.values()];
}

const EU_SIZE = /^EU (?=\d)/;
const WAIST_SIZE = /^\d{2}$/;

/** The heading above the choices, and what each one says. What all sizes have in common, such as
 * "EU", moves into the heading. Plain numbers are the waist on a garment, and only there. */
export function describeChoices(variants: Variant[], garment: boolean, t: TFunction) {
  const keys = [...new Set(variants.flatMap((variant) => Object.keys(variant.attributes)))];
  const labels = variants.map((variant) => optionValues(variant.attributes, t));
  if (keys.length !== 1) return { heading: t("options.other"), labels };
  if (keys[0] === "size" && labels.every((label) => EU_SIZE.test(label))) {
    return { heading: t("options.sizeEu"), labels: labels.map((l) => l.replace(EU_SIZE, "")) };
  }
  if (garment && keys[0] === "size" && labels.every((label) => WAIST_SIZE.test(label))) {
    return { heading: t("options.sizeWaist"), labels };
  }
  return { heading: optionName(keys[0]!, t), labels };
}
