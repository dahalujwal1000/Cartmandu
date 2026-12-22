import type { OfferChange, OfferUpdate, SellerListing } from "../../api/client";
import { nprInput } from "../../lib/money";
import { offerFields } from "./schemas";

/** One form for all sizes of a product. A text is empty and a checkbox null where the sizes
 * differ; left like that, each size keeps its own. */
export interface SizesForm {
  price_paisa: string;
  delivery_fee_paisa: string;
  delivery_days_min: string;
  delivery_days_max: string;
  cod_available: boolean | null;
  is_active: boolean | null;
  stock: Record<string, string>; // by listing
}

const TEXTS = [
  "price_paisa",
  "delivery_fee_paisa",
  "delivery_days_min",
  "delivery_days_max",
] as const;
const CHECKS = ["cod_available", "is_active"] as const;
export type SizesText = (typeof TEXTS)[number];
export type SizesCheck = (typeof CHECKS)[number];
export type SizesErrors = Partial<Record<SizesText, string>> & { stock?: Record<string, string> };

/** The value that all sizes have, or null when they differ. */
function shared<K extends SizesText | SizesCheck>(items: SellerListing[], key: K) {
  const value = items[0]![key];
  return items.every((item) => item[key] === value) ? value : null;
}

const text = (value: number | null, write: (value: number) => string) =>
  value === null ? "" : write(value);

export function sizesForm(items: SellerListing[]): SizesForm {
  return {
    price_paisa: text(shared(items, "price_paisa"), nprInput),
    delivery_fee_paisa: text(shared(items, "delivery_fee_paisa"), nprInput),
    delivery_days_min: text(shared(items, "delivery_days_min"), String),
    delivery_days_max: text(shared(items, "delivery_days_max"), String),
    cod_available: shared(items, "cod_available"),
    is_active: shared(items, "is_active"),
    stock: Object.fromEntries(items.map((item) => [item.offer_id, String(item.stock)])),
  };
}

/** What has to be saved, per size: only what is different now. Or what is wrong with the form. */
export function sizeChanges(items: SellerListing[], form: SizesForm) {
  const start = sizesForm(items);
  const errors: SizesErrors = {};
  const forAll: OfferUpdate = {};
  for (const key of TEXTS) {
    if (form[key].trim() === "" && start[key] === "") continue; // differs per size, and stays so
    const parsed = offerFields[key].safeParse(form[key]);
    if (parsed.success) forAll[key] = parsed.data;
    else errors[key] = parsed.error.issues[0]!.message;
  }
  for (const key of CHECKS) {
    if (form[key] !== null) forAll[key] = form[key];
  }

  const changes: OfferChange[] = [];
  for (const item of items) {
    const stock = offerFields.stock.safeParse(form.stock[item.offer_id]);
    if (!stock.success) {
      errors.stock = { ...errors.stock, [item.offer_id]: stock.error.issues[0]!.message };
      continue;
    }
    const next = { ...forAll, stock: stock.data };
    const change = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => item[key as keyof typeof next] !== value),
    ) as OfferUpdate;
    // As on the server: the MRP rule is for a new price, and the days are checked together.
    const { price_paisa: price } = change;
    if (price != null && item.mrp_paisa !== null && price > item.mrp_paisa) {
      errors.price_paisa ??= "seller.products.validation.priceAboveMrp";
    }
    const fastest = forAll.delivery_days_min ?? item.delivery_days_min;
    const slowest = forAll.delivery_days_max ?? item.delivery_days_max;
    if (fastest > slowest) errors.delivery_days_max ??= "seller.products.validation.daysOrder";
    if (Object.keys(change).length > 0) changes.push({ offer_id: item.offer_id, ...change });
  }
  return { changes, errors, valid: Object.keys(errors).length === 0 };
}
