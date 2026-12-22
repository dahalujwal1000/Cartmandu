import { z } from "zod";

import { parseNpr } from "../../lib/money";

// Mirrors the API's limits (catalog service and sellers schemas). Messages are i18n keys.
const MAX_PRICE_PAISA = 100_000_000;
const MAX_FEE_PAISA = 1_000_000;
const MAX_STOCK = 100_000;
const MAX_DAYS = 30;
const SKU = /^[A-Za-z0-9][A-Za-z0-9._-]{1,59}$/;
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

export const newListingSchema = z
  .object({
    name_en: z.string().trim().min(2, `${V}.name`).max(200, `${V}.name`),
    name_ne: z.string().trim().max(200, `${V}.name`),
    brand: z.string().trim().max(80),
    description: z.string().trim().max(4000),
    category: z.string().min(1, `${V}.category`),
    sku: z
      .string()
      .trim()
      .refine((value) => value === "" || SKU.test(value), `${V}.sku`),
    mrp_paisa: optionalMoney(`${V}.mrp`, 1, MAX_PRICE_PAISA),
    ...offerFields,
  })
  .superRefine((value, ctx) => {
    daysInOrder(value, ctx);
    if (value.mrp_paisa !== null && value.price_paisa > value.mrp_paisa) {
      ctx.addIssue({ code: "custom", path: ["price_paisa"], message: `${V}.priceAboveMrp` });
    }
  });

export type OfferEditForm = z.input<typeof offerEditSchema>;
export type NewListingForm = z.input<typeof newListingSchema>;
