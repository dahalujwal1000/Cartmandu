import { ApiError } from "../../api/client";

const KNOWN_CODES: Record<string, string> = {
  insufficient_stock: "cart.errors.stock",
  offer_unavailable: "cart.errors.unavailable",
  quantity_limit: "cart.errors.quantityLimit",
  cart_full: "cart.errors.full",
  wishlist_full: "wishlist.full",
  cart_item_not_found: "cart.errors.itemGone",
  saved_item_not_found: "cart.errors.savedGone",
  buyers_only: "cart.errors.buyersOnly",
  rate_limited: "cart.errors.rateLimited",
  cart_not_ready: "checkout.errors.cartNotReady",
  address_not_found: "checkout.errors.addressGone",
  address_limit: "checkout.errors.addressLimit",
  validation_error: "checkout.errors.validation",
  price_changed: "checkout.errors.priceChanged",
  coupon_not_applicable: "checkout.errors.couponGone",
  deposit_method_required: "checkout.errors.depositMethod",
  payment_method_unavailable: "checkout.errors.paymentUnavailable",
  payment_gateway_unavailable: "checkout.errors.gatewayDown",
  payment_not_open: "orders.errors.notPayable",
  order_not_found: "orders.errors.notFound",
  delivery_task_not_found: "rider.errors.notFound",
  delivery_not_active: "rider.errors.notActive",
  delivery_not_arrived: "rider.errors.notArrived",
  otp_incorrect: "rider.errors.incorrect",
  otp_expired: "rider.errors.expired",
  otp_locked: "rider.errors.locked",
  cod_cash_required: "rider.errors.cash",
  no_rider_available: "seller.errors.noRider",
  handover_exceeds_cash: "admin.riderCash.errors.exceeds",
  rider_not_found: "admin.riderCash.errors.notFound",
  idempotency_key_reused: "checkout.errors.alreadySent",
  synonym_exists: "admin.searches.exists",
  sale_not_found: "sale.notFound",
  category_not_found: "categoryPage.notFound",
  category_in_use: "admin.categories.errors.inUse",
  category_slug_taken: "admin.categories.errors.taken",
  category_parent_invalid: "admin.categories.errors.parent",
  category_reorder_invalid: "admin.categories.errors.reorder",
  sale_closed: "seller.sales.errors.closed",
  sale_price_too_high: "seller.sales.errors.tooHigh",
  already_in_sale: "seller.sales.errors.already",
  sale_sold_out: "checkout.errors.saleSoldOut",
  illegal_transition: "orders.errors.cannotCancel",
  transition_guard_failed: "orders.errors.cannotCancel",
};

/** Map a cart or checkout API error to an i18n key. */
export function cartErrorKey(error: unknown): string {
  if (error instanceof ApiError) return KNOWN_CODES[error.problem.code] ?? "cart.errors.generic";
  return "cart.errors.network";
}
