package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject

private const val REVIEWS_AT_ONCE = 10
const val PUBLISHED = "published"
const val HELD = "held"

/** [stars]: how many reviews gave 1, 2, 3, 4 and 5 stars. */
@Serializable
data class RatingSummary(val count: Int, val average: Double? = null, val stars: List<Int>)

@Serializable
data class SellerReply(val body: String, val repliedAt: String, val shopName: String)

/** [status]: only its writer sees one that is "held", until an admin has looked at it, or "hidden".
 *  [size] is what they received, and [fit] how it fits: small, right or large. */
@Serializable
data class Review(
    val id: String,
    val rating: Int,
    val title: String? = null,
    val body: String,
    val authorName: String,
    val verifiedPurchase: Boolean = false,
    val helpfulCount: Int,
    val photos: List<ProductImage> = emptyList(),
    val createdAt: String,
    val editedAt: String? = null,
    val status: String = PUBLISHED,
    val sellerReply: SellerReply? = null,
    val size: String? = null,
    val fit: String? = null,
)

@Serializable
data class ReviewPage(
    val summary: RatingSummary,
    val items: List<Review>,
    val total: Int,
    val nextOffset: Int? = null,
)

/** What the buyer may do with a product: whether they got it, what they wrote, and the reviews that
 *  helped them. [size] is null when there is no fit to ask about. */
@Serializable
data class MyReview(
    val canReview: Boolean,
    val review: Review?,
    val size: String? = null,
    val helpfulReviewIds: List<String>,
)

@Serializable
data class Helpful(val helpfulCount: Int, val voted: Boolean)

/** An empty [title] is none. */
@Serializable
data class ReviewInput(
    val rating: Int,
    val title: String,
    val body: String,
    val photoIds: List<String>,
    val fit: String? = null,
)

/** What buyers write about products. */
class ReviewDesk(private val api: Api) {
    /** Goes up when this buyer has written, changed or deleted one, for the pages that show it. */
    var changes by mutableIntStateOf(0)
        private set

    suspend fun list(slug: String, sort: String, stars: Int?, offset: Int): ReviewPage = api.get(
        ReviewPage.serializer(),
        "/products/$slug/reviews",
        "sort" to sort,
        "rating" to stars,
        "limit" to REVIEWS_AT_ONCE,
        "offset" to offset,
    )

    suspend fun mine(slug: String): MyReview = api.get(MyReview.serializer(), "/products/$slug/reviews/mine")

    /** [old]: the review that this one takes the place of. [sized]: whether there was a fit to ask about. */
    suspend fun send(slug: String, old: Review?, new: ReviewInput, sized: Boolean): Review {
        val (method, path) = if (old == null) "POST" to "/products/$slug/reviews" else "PATCH" to "/reviews/${old.id}"
        return api.change(Review.serializer(), method, path, words(new, sized)).also { changes++ }
    }

    suspend fun delete(review: Review) {
        api.change(Unit.serializer(), "DELETE", "/reviews/${review.id}")
        changes++
    }

    suspend fun vote(review: Review, helpful: Boolean): Helpful =
        api.change(Helpful.serializer(), if (helpful) "PUT" else "DELETE", "/reviews/${review.id}/helpful")

    /** Nothing said about the fit must be sent too, or an old answer would stay. */
    private fun words(review: ReviewInput, sized: Boolean): String {
        val all = shopJson.encodeToJsonElement(review).jsonObject
        return JsonObject(if (sized && review.fit == null) all + ("fit" to JsonNull) else all).toString()
    }
}
