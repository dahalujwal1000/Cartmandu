package com.cartmandu.shop

import com.cartmandu.shop.data.Helpful
import com.cartmandu.shop.data.Media
import com.cartmandu.shop.data.MyReview
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.RatingSummary
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.data.ReviewPage
import com.cartmandu.shop.data.shopJson
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

private const val STARS = 5

fun review(id: String, rating: Int, body: String, change: Review.() -> Review = { this }) = Review(
    id = id, rating = rating, title = null, body = body, authorName = "Maya G.", verifiedPurchase = true,
    helpfulCount = 0, createdAt = "2026-12-20T06:15:00Z", editedAt = null,
).change()

/** What buyers wrote about the shoes, and what the [FakeShop]'s only buyer may write. */
class FakeReviews {
    val all = CopyOnWriteArrayList<Review>()

    /** What was sent: "POST", the review it is about, and the body. */
    val sent = CopyOnWriteArrayList<Triple<String, String, JsonObject?>>()

    /** The review of the buyer who is signed in; it is one of [all] unless it is held. */
    @Volatile var mine: Review? = null

    @Volatile var bought = true

    /** An admin looks at the next one first. */
    @Volatile var holds = false
    val voted = CopyOnWriteArrayList<String>()

    fun answer(path: String, request: RecordedRequest): MockResponse? {
        val body = request.body?.utf8().orEmpty()
        val signedIn = request.headers["Authorization"] != null
        return when {
            path == "/media" -> json(Media("media-1", "/media/reviews/media-1-small.webp"), 201)
            path.endsWith("/reviews/mine") -> if (signedIn) json(state()) else refusal(401, "not_authenticated")
            path.endsWith("/reviews") && request.method == "POST" -> write(shopJson.decodeFromString(body))
            path.endsWith("/reviews") -> json(page(request.url.queryParameter("rating")?.toInt()))
            path.startsWith("/reviews/") && path.endsWith("/helpful") -> vote(path.split("/")[2], request.method == "PUT")
            path.startsWith("/reviews/") -> change(path.split("/")[2], request.method, body)
            else -> null
        }
    }

    private fun state() = MyReview(bought, mine, "EU 41", voted.toList())

    private fun page(rating: Int?): ReviewPage {
        val fit = all.filter { rating == null || it.rating == rating }
        val average = if (all.isEmpty()) null else all.map { it.rating }.average()
        return ReviewPage(RatingSummary(all.size, average, List(STARS) { i -> all.count { it.rating == i + 1 } }), fit, fit.size)
    }

    private fun write(sent: JsonObject): MockResponse {
        this.sent += Triple("POST", "", sent)
        if (mine != null) return refusal(409, "review_exists")
        val new = review("own", 1, "") { copy(status = if (holds) "held" else "published") }.with(sent)
        mine = new
        if (!holds) all.add(0, new)
        return json(new, 201)
    }

    private fun change(id: String, method: String, body: String): MockResponse {
        val old = checkNotNull(mine?.takeIf { it.id == id })
        all.remove(old)
        val changes = if (body.isEmpty()) null else shopJson.decodeFromString<JsonObject>(body)
        sent += Triple(method, id, changes)
        mine = changes?.let { old.with(it) }
        return mine?.let { all.add(0, it); json(it) } ?: MockResponse(code = 204)
    }

    private fun Review.with(sent: JsonObject) = copy(
        rating = sent.getValue("rating").jsonPrimitive.int,
        title = sent.getValue("title").jsonPrimitive.content.ifEmpty { null },
        body = sent.getValue("body").jsonPrimitive.content,
        photos = sent.getValue("photo_ids").jsonArray.map { photo(it.jsonPrimitive.content) },
    )

    private fun vote(id: String, on: Boolean): MockResponse {
        sent += Triple(if (on) "PUT" else "DELETE", "$id/helpful", null)
        if (on) voted += id else voted -= id
        val at = all.indexOfFirst { it.id == id }
        all[at] = all[at].copy(helpfulCount = all[at].helpfulCount + if (on) 1 else -1)
        return json(Helpful(all[at].helpfulCount, on))
    }

    fun photo(id: String) = ProductImage("/media/reviews/$id.webp", "/media/reviews/$id-small.webp", "", mediaId = id)
}
