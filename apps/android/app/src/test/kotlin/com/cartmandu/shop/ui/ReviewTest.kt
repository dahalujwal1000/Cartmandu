package com.cartmandu.shop.ui

import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import com.cartmandu.shop.data.ProductImage
import com.cartmandu.shop.data.SellerReply
import com.cartmandu.shop.order
import com.cartmandu.shop.refusal
import com.cartmandu.shop.review
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private const val SHOES = "/products/goldstar-032"

/** Reading what others wrote, and writing one's own. */
class ReviewTest : ScreenTest() {
    override val picksPhotos = true
    private val reviews get() = fake.reviews

    private fun openReviews() {
        start(SHOES)
        scrollTo("Customer reviews")
    }

    private fun named(name: String) = screen.onNodeWithContentDescription(name)

    private fun startWriting() {
        fake.till.placed.all += order("1001", "PLACED", "COMPLETED")
        signedIn()
        start("/orders/1001")
        reach("Goldstar 032 Shoes")
        named("Rate this product: Goldstar 032 Shoes").performScrollTo().performClick()
        sees("Your rating")
        sees("Goldstar 032 Shoes")
    }

    private fun stars(count: Int) = named(if (count == 1) "1 star" else "$count stars").performScrollTo().performClick()

    @Test
    fun `an order that has come leads to the review, with stars, fit and photos`() {
        startWriting()
        stars(4)
        tap("True to size")
        type("Headline (optional)", " Good shoes ")
        type("Your review", "  Light and warm, I walk a lot in them. ")
        photos.pick("shoe.jpg")
        tap("Add photos")
        until("the photo sent") { "/media?purpose=review" in fake.asked }
        tap("Post review")
        sees("Your review is on the product's page. Thank you!")
        sees("Order CM-001001-1")
        assertEquals(
            """{"rating":4,"title":"Good shoes","body":"Light and warm, I walk a lot in them.","photo_ids":["media-1"],"fit":"right"}""",
            reviews.sent.single().third.toString(),
        )
    }

    @Test
    fun `without stars or with too few words nothing is sent`() {
        startWriting()
        tap("Post review")
        sees("Choose 1 to 5 stars.")
        sees("Write 10 to 2,000 characters.")
        stars(5)
        type("Your review", "Good")
        tap("Post review")
        seesNot("Choose 1 to 5 stars.")
        later(200)
        assertTrue(reviews.sent.isEmpty())
    }

    @Test
    fun `a refusal is said in words, and what was typed stays`() {
        startWriting()
        fake.instead["$SHOES/reviews"] = { refusal(409, "review_exists") }
        stars(5)
        type("Your review", "Light and warm, I walk a lot in them.")
        tap("Post review")
        sees("You have already reviewed this product. Edit your review instead.")
        sees("Light and warm, I walk a lot in them.")
    }

    @Test
    fun `a review that is looked at first says so`() {
        reviews.holds = true
        startWriting()
        stars(1)
        type("Your review", "Call me on 9812345678 for better ones.")
        tap("Post review")
        sees("Our automatic check has held this review for a person to look at.")
    }

    @Test
    fun `one's own review can be changed, and keeps its photo`() {
        val own = review("own", 3, "Fine for the price, I think.") {
            copy(title = "Fine", fit = "small", size = "EU 41", photos = listOf(reviews.photo("old-1")))
        }
        reviews.mine = own
        reviews.all += own
        signedIn()
        openReviews()
        scrollTo("Your review")
        tap("Edit")
        sees("Edit your review")
        stars(5)
        tap("Small") // tapped again it is taken back
        type("Headline (optional)", "")
        tap("Save changes")
        sees("Customer reviews")
        assertEquals(
            """{"rating":5,"title":"","body":"Fine for the price, I think.","photo_ids":["old-1"],"fit":null}""",
            reviews.sent.single().third.toString(),
        )
        until("the new stars") { fake.asked.count { it.startsWith("$SHOES/reviews?") } == 2 }
    }

    @Test
    fun `its photos stay as the buyer left them when Android closes the app`() {
        reviews.mine = review("own", 3, "Fine for the price, I think.") { copy(photos = listOf(reviews.photo("old-1"))) }
        reviews.all += checkNotNull(reviews.mine)
        signedIn()
        openReviews()
        scrollTo("Your review")
        tap("Edit")
        sees("Edit your review")
        named("Remove photo 1").performScrollTo().performClick()
        photos.pick("shoe.jpg")
        tap("Add photos")
        until("the photo sent") { "/media?purpose=review" in fake.asked }
        sees("Add photos")
        closedByAndroid()
        tap("Save changes")
        sees("Customer reviews")
        assertEquals("""["media-1"]""", reviews.sent.single().third?.get("photo_ids").toString())
    }

    @Test
    fun `one's own review can be deleted, after a question`() {
        val own = review("own", 3, "Fine for the price, I think.")
        reviews.mine = own
        reviews.all += own
        signedIn()
        openReviews()
        scrollTo("Your review")
        tap("Delete")
        sees("Delete your review? This cannot be undone.")
        tap("Yes, delete")
        seesNot("Fine for the price, I think.")
        assertEquals("DELETE" to "own", reviews.sent.single().let { it.first to it.second })
        scrollTo("Write a review")
    }

    @Test
    fun `who hasn't bought it can't write, and a visitor is asked to sign in`() {
        openReviews()
        scrollTo("Bought this? Sign in to write a review.")
        reviews.bought = false
        signedIn()
        scrollTo("Only shoppers who received this product in a completed order can review it.")
    }

    @Test
    fun `marks a review as helpful and takes it back, but not one's own`() {
        val own = review("own", 5, "Mine is the best one here.")
        reviews.mine = own
        reviews.all += listOf(own, review("r1", 4, "Warm in winter, light in summer.") { copy(helpfulCount = 2) })
        signedIn()
        openReviews()
        scrollTo("Warm in winter")
        scrollTo("2 people found this helpful")
        assertEquals(1, texts("Helpful").size)
        tap("Helpful")
        sees("3 people found this helpful")
        tap("Marked helpful")
        sees("2 people found this helpful")
        assertEquals(listOf("PUT", "DELETE"), reviews.sent.map { it.first })
    }

    @Test
    fun `sorts them, and shows those with some number of stars`() {
        reviews.all += listOf(review("r1", 5, "Warm in winter."), review("r2", 2, "Too small for me."))
        openReviews()
        scrollTo("Too small for me.")
        tap("2 stars (1)")
        sees("1 review with 2 stars.")
        seesNot("Warm in winter.")
        tap("2 stars (1)")
        sees("Warm in winter.")
        tap("Most helpful")
        tap("Most recent")
        until("the new order") { "$SHOES/reviews?sort=recent&limit=10&offset=0" in fake.asked }
    }

    @Test
    fun `says everything that belongs to a review, and shows its photos large`() {
        reviews.all += review("r1", 4, "Warm in winter.") {
            copy(
                title = "Good", size = "EU 41", fit = "large", editedAt = "2026-12-21T06:15:00Z",
                photos = listOf(ProductImage("/media/a.webp", "/media/a-small.webp", ""), reviews.photo("b")),
                sellerReply = SellerReply("Thank you!", "2026-12-22T06:15:00Z", "Asha Store"),
            )
        }
        openReviews()
        scrollTo("Warm in winter.")
        scrollTo("Size EU 41 · Large")
        sees("20 Dec 2026 (edited)")
        scrollTo("Reply from Asha Store")
        named("Buyer's photo 2").performClick()
        named("Close photos").assertExists()
    }
}
