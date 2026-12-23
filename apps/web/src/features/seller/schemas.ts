import { z } from "zod";

import { parseNpr } from "../../lib/money";

// Mirrors the API's limits (catalog service and sellers schemas). Messages are i18n keys.
const MAX_PRICE_PAISA = 100_000_000;
const MAX_FEE_PAISA = 1_000_000;
const MAX_STOCK = 100_000;
const MAX_DAYS = 30;
const SKU = /^[A-Za-z0-9][A-Za-z0-9._-]{1,59}$/;
const MAX_BASE_SKU = 40; // as on the server: room for the size behind it
const V = "seller.products.validation";

function money(message: string, min: number, max: number) {
  return z.string().transform((text, ctx) => {
    const paisa = parseNpr(text);
    if (paisa === null || paisa < min || paisa > max) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return paisa;
  });
}

function optionalMoney(message: string, min: number, max: number) {
  return z.string().transform((text, ctx) => {
    if (text.trim() === "") return null;
    const paisa = parseNpr(text);
    if (paisa === null || paisa < min || paisa > max) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return paisa;
  });
}

/** Text that may be left out: null when it is. */
function optionalText(message: string | undefined, max: number) {
  return z
    .string()
    .trim()
    .max(max, message)
    .transform((text) => text || null);
}

function whole(message: string, min: number, max: number) {
  return z.string().transform((text, ctx) => {
    const value = text.trim().replace(/,/g, "");
    if (!/^\d{1,7}$/.test(value) || Number(value) < min || Number(value) > max) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return Number(value);
  });
}

export const quantitySchema = whole(`${V}.stock`, 0, MAX_STOCK);
/** The rules for each part of an offer, also used one at a time when sizes are edited together. */
export const offerFields = {
  price_paisa: money(`${V}.price`, 1, MAX_PRICE_PAISA),
  stock: quantitySchema,
  delivery_fee_paisa: money(`${V}.fee`, 0, MAX_FEE_PAISA),
  delivery_days_min: whole(`${V}.days`, 0, MAX_DAYS),
  delivery_days_max: whole(`${V}.days`, 0, MAX_DAYS),
  cod_available: z.boolean(),
};

function daysInOrder(
  value: { delivery_days_min: number; delivery_days_max: number },
  ctx: z.RefinementCtx,
) {
  if (value.delivery_days_min > value.delivery_days_max) {
    ctx.addIssue({ code: "custom", path: ["delivery_days_max"], message: `${V}.daysOrder` });
  }
}

/** Editing an offer. The MRP rule needs the listing, so the editor checks it after parsing. */
export const offerEditSchema = z
  .object({ ...offerFields, is_active: z.boolean() })
  .superRefine(daysInOrder);

const offer = z.object(offerFields);
/** An offer for a product that the shop has. The form knows its MRP and checks it after parsing. */
export const offerSchema = offer.superRefine(daysInOrder);
export const sizedOfferSchema = offer.omit({ stock: true }).superRefine(daysInOrder);

const newListing = z.object({
  name_en: z.string().trim().min(2, `${V}.name`).max(200, `${V}.name`),
  name_ne: optionalText(`${V}.nameLong`, 200),
  brand: optionalText(`${V}.brandLong`, 80),
  description: optionalText(undefined, 4000), // the field itself takes no more
  category: z.string().min(1, `${V}.category`),
  sku: z
    .string()
    .trim()
    .refine((value) => value === "" || SKU.test(value), `${V}.sku`)
    .transform((value) => value || null),
  mrp_paisa: optionalMoney(`${V}.mrp`, 1, MAX_PRICE_PAISA),
  ...offerFields,
});

function pricesInOrder(
  value: { mrp_paisa: number | null; price_paisa: number },
  ctx: z.RefinementCtx,
) {
  if (value.mrp_paisa !== null && value.price_paisa > value.mrp_paisa) {
    ctx.addIssue({ code: "custom", path: ["price_paisa"], message: `${V}.priceAboveMrp` });
  }
}

/** What a seller may correct afterwards in a product they added. */
export const detailsSchema = newListing.pick({
  name_en: true,
  name_ne: true,
  brand: true,
  description: true,
  mrp_paisa: true,
});

export const newListingSchema = newListing.superRefine(daysInOrder).superRefine(pricesInOrder);

/** With sizes each one has its own stock, and its own SKU that starts with this one. */
export const sizedListingSchema = newListing
  .omit({ stock: true })
  .superRefine(daysInOrder)
  .superRefine(pricesInOrder)
  .refine(({ sku }) => (sku?.length ?? 0) <= MAX_BASE_SKU, {
    path: ["sku"],
    message: `${V}.skuSized`,
  });

export type DetailsForm = z.input<typeof detailsSchema>;
export type OfferForm = z.input<typeof offerSchema>;
export type OfferEditForm = z.input<typeof offerEditSchema>;
export type NewListingForm = z.input<typeof newListingSchema>;
