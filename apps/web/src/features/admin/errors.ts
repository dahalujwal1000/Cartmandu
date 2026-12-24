import { ApiError } from "../../api/client";
import { cartErrorKey } from "../cart/errors";

const ADMIN_CODES: Record<string, string> = {
  reason_required: "admin.errors.reasonRequired",
  seller_not_found: "admin.errors.sellerGone",
  not_disputed: "admin.errors.notDisputed",
  not_failed_delivery: "admin.errors.notFailed",
  cash_not_confirmed: "admin.errors.cashNotConfirmed",
  order_not_found: "admin.errors.orderGone",
  validation_error: "admin.errors.validation",
  review_not_held: "admin.reviews.errors.notHeld",
  review_not_found: "admin.reviews.errors.notFound",
  complaint_answered: "admin.complaints.already",
  coupon_code_taken: "admin.coupons.errors.taken",
  coupon_window: "admin.coupons.errors.window",
  coupon_not_found: "admin.coupons.errors.notFound",
};

/** Map an admin API error to an i18n key; shared codes fall through to the cart's. */
export function adminErrorKey(error: unknown): string {
  if (error instanceof ApiError && ADMIN_CODES[error.problem.code]) {
    return ADMIN_CODES[error.problem.code]!;
  }
  return cartErrorKey(error);
}
