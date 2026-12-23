import { ApiError } from "../../api/client";
import { cartErrorKey } from "../cart/errors";

const SELLER_CODES: Record<string, string> = {
  seller_not_verified: "seller.errors.notVerified",
  offer_not_found: "seller.errors.offerGone",
  product_not_found: "catalog.productNotFound",
  already_selling: "seller.errors.alreadySelling",
  price_above_mrp: "seller.errors.priceAboveMrp",
  delivery_days_invalid: "seller.errors.deliveryDays",
  sku_taken: "seller.errors.skuTaken",
  category_not_found: "seller.errors.categoryGone",
  not_csv: "seller.errors.notCsv",
  file_too_large: "seller.errors.fileTooLarge",
  validation_error: "seller.errors.validation",
  media_not_found: "media.errors.gone",
  photos_not_yours: "media.errors.notYours",
  details_not_yours: "seller.errors.detailsNotYours",
  name_is_fixed: "seller.details.nameFixed",
  mrp_below_price: "seller.errors.mrpBelowPrice",
  sizes_not_yours: "seller.errors.sizesNotYours",
  size_taken: "seller.errors.sizeTaken",
  too_many_sizes: "seller.errors.tooManySizes",
  product_shared: "seller.errors.productShared",
  not_a_document: "seller.errors.notDocument",
  document_too_large: "seller.errors.documentTooLarge",
  ad_product_not_yours: "seller.errors.adNotYours",
  ad_product_out_of_stock: "seller.errors.adOutOfStock",
  analytics_window: "seller.errors.analyticsWindow",
};

/** Map a seller panel API error to an i18n key; shared codes fall through to the cart's. */
export function sellerErrorKey(error: unknown): string {
  if (error instanceof ApiError && SELLER_CODES[error.problem.code]) {
    return SELLER_CODES[error.problem.code]!;
  }
  return cartErrorKey(error);
}
