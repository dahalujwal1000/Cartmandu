package com.cartmandu.shop.texts

import com.cartmandu.shop.data.NoGoogle
import com.cartmandu.shop.data.NotABuyer
import com.cartmandu.shop.data.NotAPhoto
import com.cartmandu.shop.data.Refused
import java.io.IOException

// The server's reasons in words. The website has the same ones (cart/errors.ts,
// orders/IssueForm.tsx, reviews/errors.ts, media/PhotoPicker.tsx, account/AccountSettings.tsx,
// auth/errorMessage.ts); ErrorsTest compares them.

val CART_WORDS = mapOf(
    "insufficient_stock" to "cart.errors.stock",
    "wishlist_full" to "wishlist.full",
    "offer_unavailable" to "cart.errors.unavailable",
    "quantity_limit" to "cart.errors.quantityLimit",
    "cart_full" to "cart.errors.full",
    "cart_item_not_found" to "cart.errors.itemGone",
    "saved_item_not_found" to "cart.errors.savedGone",
    "buyers_only" to "cart.errors.buyersOnly",
    "rate_limited" to "cart.errors.rateLimited",
    "cart_not_ready" to "checkout.errors.cartNotReady",
    "address_not_found" to "checkout.errors.addressGone",
    "address_limit" to "checkout.errors.addressLimit",
    "validation_error" to "checkout.errors.validation",
    "price_changed" to "checkout.errors.priceChanged",
    "coupon_not_applicable" to "checkout.errors.couponGone",
    "deposit_method_required" to "checkout.errors.depositMethod",
    "payment_method_unavailable" to "checkout.errors.paymentUnavailable",
    "idempotency_key_reused" to "checkout.errors.alreadySent",
    "sale_sold_out" to "checkout.errors.saleSoldOut",
    "order_not_found" to "orders.errors.notFound",
    "not_at_the_door" to "orders.errors.notAtTheDoor",
    "illegal_transition" to "orders.errors.cannotCancel",
    "transition_guard_failed" to "orders.errors.cannotCancel",
)

/** For a return or a report. Other reasons have the words above. */
val ISSUE_WORDS = mapOf(
    "transition_guard_failed" to "orders.after.windowClosed",
    "issue_exists" to "orders.after.alreadySent",
    "illegal_transition" to "orders.after.notNow",
    "media_not_found" to "media.errors.gone",
)

/** For a photo that is sent ahead. */
val PHOTO_WORDS = mapOf(
    "not_an_image" to "media.errors.type",
    "image_too_large" to "media.errors.size",
    "payload_too_large" to "media.errors.size",
    "rate_limited" to "media.errors.tooMany",
    "no_photos_needed" to "media.errors.closed",
    "not_in_dispute" to "media.errors.closed",
)

/** For a review, and for marking one as helpful. */
val REVIEW_WORDS = mapOf(
    "review_not_purchased" to "reviews.errors.notPurchased",
    "review_exists" to "reviews.errors.exists",
    "review_own_vote" to "reviews.errors.ownVote",
    "review_not_found" to "reviews.errors.notFound",
    "validation_error" to "reviews.errors.validation",
    "rate_limited" to "auth.errors.rateLimited",
)

val SIGN_IN_WORDS = mapOf(
    "invalid_credentials" to "auth.errors.invalidCredentials",
    "email_taken" to "auth.errors.emailTaken",
    "rate_limited" to "auth.errors.rateLimited",
    "validation_error" to "auth.errors.validation",
    "code_invalid" to "auth.errors.codeInvalid",
    "code_attempts_exceeded" to "auth.errors.codeAttempts",
    "account_unavailable" to "auth.errors.accountUnavailable",
    "weak_password" to "auth.errors.weakPassword",
    "google_not_allowed" to "auth.errors.googleNotAllowed",
    "google_token_invalid" to "auth.errors.googleInvalid",
    "google_email_unverified" to "auth.errors.googleUnverified",
    "google_unavailable" to "auth.errors.googleUnavailable",
    "google_not_configured" to "auth.errors.googleNotConfigured",
)

/** For the account's own pages. Other reasons have the words of the cart. */
val ACCOUNT_WORDS = mapOf(
    "wrong_password" to "account.errors.wrongPassword",
    "weak_password" to "account.errors.weakPassword",
    "no_password" to "account.errors.noPassword",
)

/** The key of the text for something that went wrong with the cart or an order. */
fun cartProblem(error: IOException): String =
    if (error is Refused) CART_WORDS[error.code] ?: "cart.errors.generic" else "cart.errors.network"

fun issueProblem(error: IOException): String =
    (error as? Refused)?.let { ISSUE_WORDS[it.code] } ?: cartProblem(error)

fun photoProblem(error: IOException): String = when (error) {
    is NotAPhoto -> "media.errors.type"
    is Refused -> PHOTO_WORDS[error.code] ?: "media.errors.failed"
    else -> "media.errors.failed"
}

fun reviewProblem(error: IOException): String =
    if (error is Refused) REVIEW_WORDS[error.code] ?: "reviews.errors.generic" else "auth.errors.network"

fun accountProblem(error: IOException): String =
    (error as? Refused)?.let { ACCOUNT_WORDS[it.code] } ?: cartProblem(error)

fun signInProblem(error: IOException): String = when (error) {
    is NotABuyer -> "app.staff"
    is NoGoogle -> "auth.google.loadFailed"
    is Refused -> SIGN_IN_WORDS[error.code] ?: "auth.errors.generic"
    else -> "auth.errors.network"
}
