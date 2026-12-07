import { ApiError } from "../../api/client";

const KNOWN_CODES: Record<string, string> = {
  insufficient_stock: "cart.errors.stock",
  offer_unavailable: "cart.errors.unavailable",
  quantity_limit: "cart.errors.quantityLimit",
  cart_full: "cart.errors.full",
  cart_item_not_found: "cart.errors.itemGone",
  buyers_only: "cart.errors.buyersOnly",
  rate_limited: "cart.errors.rateLimited",
  cart_not_ready: "checkout.errors.cartNotReady",
  address_not_found: "checkout.errors.addressGone",
  address_limit: "checkout.errors.addressLimit",
  validation_error: "checkout.errors.validation",
};

/** Map a cart or checkout API error to an i18n key. */
export function cartErrorKey(error: unknown): string {
  if (error instanceof ApiError) return KNOWN_CODES[error.problem.code] ?? "cart.errors.generic";
  return "cart.errors.network";
}
