import { ApiError } from "../../api/client";

const ERROR_KEYS: Record<string, string> = {
  review_not_purchased: "reviews.errors.notPurchased",
  review_exists: "reviews.errors.exists",
  review_own_vote: "reviews.errors.ownVote",
  review_not_found: "reviews.errors.notFound",
  validation_error: "reviews.errors.validation",
  rate_limited: "auth.errors.rateLimited",
};

/** Map a review API error to an i18n key. */
export function reviewErrorKey(error: unknown) {
  if (error instanceof ApiError) return ERROR_KEYS[error.problem.code] ?? "reviews.errors.generic";
  return "auth.errors.network";
}
