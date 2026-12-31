package com.cartmandu.shop

import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.CategoryRef
import com.cartmandu.shop.data.DealItem
import com.cartmandu.shop.data.DealPage
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.DeliveryEstimates
import com.cartmandu.shop.data.GoesWith
import com.cartmandu.shop.data.GoesWithList
import com.cartmandu.shop.data.Locations
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.Policies
import com.cartmandu.shop.data.PricePoint
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.ProductPage
import com.cartmandu.shop.data.ProductSummary
import com.cartmandu.shop.data.Province
import com.cartmandu.shop.data.Recommendation
import com.cartmandu.shop.data.Recommendations
import com.cartmandu.shop.data.SellerShop
import com.cartmandu.shop.data.ShopRecord
import com.cartmandu.shop.data.SizeGroup
import com.cartmandu.shop.data.SuggestProduct
import com.cartmandu.shop.data.Suggestions
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.data.shopJson
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import kotlinx.serialization.json.JsonPrimitive
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okio.Buffer
import okio.ByteString.Companion.decodeBase64

/** A small shop that answers like the real server, for the tests of the screens. */
class FakeShop : Dispatcher() {
    val server = MockWebServer().also { it.dispatcher = this }
    val asked = CopyOnWriteArrayList<String>()

    /** Answers instead of the usual ones, by the start of the path. */
    val instead = mutableMapOf<String, () -> MockResponse>()

    private val slow = ConcurrentHashMap<String, CountDownLatch>()

    /** The shop takes its time with [path], until the latch is opened. */
    fun hold(path: String) = CountDownLatch(1).also { slow[path] = it }

    @Volatile private var asleep: CountDownLatch? = null

    /** Nothing is answered any more, until the latch is opened. */
    fun sleep() = CountDownLatch(1).also { asleep = it }

    /** The server closes this as well. */
    override fun close() {
        slow.values.forEach { it.countDown() }
        asleep?.countDown()
    }

    val footwear = CategoryRef("mens-footwear", "Men's Footwear", "पुरुष जुत्ता")
    val shoes = summary("goldstar-032", "Goldstar 032 Shoes", "गोल्डस्टार जुत्ता", 169_000)
    val khukuri = summary("khukuri", "Khukuri", "खुकुरी", 383_000)

    /** What a list shows, and how much of it at once. */
    var shelf = listOf(shoes, khukuri)
    var pageSize = 100

    /** The sizes of children's clothes in every list. */
    var ages = emptyList<String>()

    /** The start of a list comes, what follows it doesn't. */
    @Volatile var onlyFirstPages = false
    var categories = listOf(
        Category("mens-fashion", "Men's Fashion", "पुरुष फेसन", listOf(Category("mens-footwear", "Men's Footwear", "पुरुष जुत्ता"))),
        Category("nepali-handicrafts", "Nepali Handicrafts", "नेपाली हस्तकला"),
    )

    var detail = ProductDetail(
        id = shoes.id,
        slug = shoes.slug,
        nameEn = shoes.nameEn,
        nameNe = shoes.nameNe,
        brand = "Goldstar",
        description = "Light sole\nMade for long walks",
        category = footwear,
        parentCategory = CategoryRef("mens-fashion", "Men's Fashion"),
        bestPricePaisa = 169_000,
        images = emptyList(),
        variants = listOf(
            size("41", offer("o-41-asha", "Asha Store", 159_000), offer("o-41-bina", "Bina Traders", 175_000)),
            size("42", offer("o-42-bina", "Bina Traders", 180_000)),
            size("43", offer("o-43-asha", "Asha Store", 159_000, stock = 0)),
        ),
        priceHistory = listOf(PricePoint("2026-12-01", 165_000), PricePoint("2026-12-27", 159_000)),
    )

    /** The page of the shop that sells the shoes. */
    var seller = SellerShop(
        sellerId = "asha", slug = "asha-store", name = "Asha Store", verified = true,
        panVatNumber = "301234567", vatRegistered = true, memberSince = "2026-03-02T06:00:00Z", shipsFromDistrict = "Lalitpur",
        ratingAverage = 4.5, ratingCount = 12, ordersCompleted = 48,
        record = ShopRecord(orders = 40, good = 37, late = 2, cancelled = 1, returned = 0, poorlyRated = 0), recordFrom = 10,
    )

    /** Cart, orders and accounts. */
    val till = FakeTill(this)
    val wishes = FakeWishes(this)
    val account = FakeAccount()
    val reviews = FakeReviews()
    val talks = FakeTalks()
    val questions = FakeQuestions()

    /** What goes well with the shoes. */
    var together = emptyList<GoesWith>()

    /** Delivery of an offer to a district. Far from the road it takes long, costs more and nobody takes cash. */
    @Volatile var terms: (district: String, offer: String) -> DeliveryEstimate = { district, offer ->
        if (district in FAR) DeliveryEstimate(offer, 5, 8, 35_000, false) else DeliveryEstimate(offer, 1, 2, 5_000, true)
    }

    /** What delivery to such a district is like stays on the way until the latch is opened. */
    @Volatile var heldTerms: (district: String) -> CountDownLatch? = { null }

    override fun dispatch(request: RecordedRequest): MockResponse {
        val path = request.url.encodedPath.removePrefix("/api/v1")
        asked += path + request.url.query?.let { "?$it" }.orEmpty()
        asleep?.await()
        slow[path]?.await()
        instead.entries.firstOrNull { path.startsWith(it.key) }?.let { return it.value() }
        val people = wishes.answer(path, request) ?: reviews.answer(path, request) ?: account.answer(path, request)
        val words = people ?: talks.answer(path, request) ?: questions.answer(path, request)
        (words ?: till.answer(path, request))?.let { return it }
        return when {
            // A shop that can send codes and emails, as on a developer's computer.
            path == "/site/policies" -> json(Policies(phoneSignIn = true, passwordReset = true))
            path.startsWith("/media/") -> MockResponse.Builder().body(Buffer().write(DOT)).build()
            path == "/categories" -> json(categories)
            path == "/products" -> page(request.url.queryParameter("cursor")?.toInt() ?: 0)
            path == "/search/suggest" -> json(
                Suggestions("shoe", listOf(footwear), listOf(SuggestProduct(shoes.slug, shoes.nameEn, shoes.nameNe, 169_000))),
            )
            path == "/shops/${seller.slug}" -> json(seller)
            path == "/products/${shoes.slug}" -> json(detail)
            path.startsWith("/products/") && path.endsWith("/recommendations") -> json(
                Recommendations(listOf(Recommendation(khukuri, "chosen_together"))),
            )
            path == "/products/${shoes.slug}/together" -> json(GoesWithList(together))
            path == "/recommendations" -> json(Recommendations(listOf(Recommendation(khukuri, "popular"))))
            path == "/deals" -> json(DealPage(listOf(DealItem(khukuri, "o-k", "Asha Store", 380_000, 3_000, 450_000, 15))))
            path == "/sales/current" -> MockResponse(body = "[]")
            path == "/locations" -> json(
                Locations(listOf(Province("Bagmati", "बागमती", listOf("Kathmandu", "Lalitpur")), Province("Karnali", "कर्णाली", FAR))),
            )
            path == "/delivery/estimate" -> {
                val district = checkNotNull(request.url.queryParameter("district"))
                val offers = request.url.queryParameterValues("offer_id").filterNotNull()
                heldTerms(district)?.await()
                val answer = DeliveryEstimates(offers.map { terms(district, it) })
                if (offers.size > MOST_OFFERS) refusal(422, "validation_error") else json(answer)
            }
            else -> MockResponse(code = 404, body = "{}")
        }
    }

    fun page(from: Int): MockResponse {
        if (from > 0 && onlyFirstPages) return MockResponse(code = 503)
        val next = (from + pageSize).takeIf { it < shelf.size }?.toString()
        val sizes = listOf(SizeGroup("shoes", listOf("EU 41", "EU 42")))
        return json(ProductPage(shelf.drop(from).take(pageSize), next, sizes = sizes, ages = ages))
    }

    fun summary(slug: String, nameEn: String, nameNe: String, price: Long) = ProductSummary(
        id = "id-$slug", slug = slug, nameEn = nameEn, nameNe = nameNe, category = footwear,
        bestPricePaisa = price, offerCount = 2, inStock = true, codAvailable = true,
    )

    private fun size(name: String, vararg offers: Offer) =
        Variant("v-$name", "SKU-$name", mapOf("size" to JsonPrimitive("EU $name")), offers.toList())

    private fun offer(id: String, seller: String, price: Long, stock: Int = 5) = Offer(
        id = id, sellerId = id.substringAfterLast("-"), sellerSlug = seller.lowercase().replace(' ', '-'), sellerName = seller,
        pricePaisa = price, deliveryFeePaisa = 10_000, stock = stock,
        deliveryDaysMin = 2, deliveryDaysMax = 4, codAvailable = true,
    )
}

private val FAR = listOf("Dolpa", "Humla")

/** The real server answers about no more of them at once. */
private const val MOST_OFFERS = 100

/** The smallest photo there is. */
private val DOT = checkNotNull(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==".decodeBase64(),
)

inline fun <reified T> json(answer: T, code: Int = 200) = MockResponse(code = code, body = shopJson.encodeToString(answer))

fun refusal(status: Int, code: String) = MockResponse(code = status, body = """{"status": $status, "code": "$code"}""")
