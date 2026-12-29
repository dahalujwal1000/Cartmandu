package com.cartmandu.shop

import com.cartmandu.shop.data.AddItem
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.AddressInput
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.CartGroup
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.ChangeItem
import com.cartmandu.shop.data.CodeSignIn
import com.cartmandu.shop.data.CodeSignedIn
import com.cartmandu.shop.data.CouponResult
import com.cartmandu.shop.data.DeliveryAddress
import com.cartmandu.shop.data.EmailSignIn
import com.cartmandu.shop.data.GoogleConfig
import com.cartmandu.shop.data.GoogleSignIn
import com.cartmandu.shop.data.GoogleSignedIn
import com.cartmandu.shop.data.OrderRequest
import com.cartmandu.shop.data.PaymentOption
import com.cartmandu.shop.data.PickupPoint
import com.cartmandu.shop.data.PickupPoints
import com.cartmandu.shop.data.PlacedOrder
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.data.QuoteRequest
import com.cartmandu.shop.data.SavedItem
import com.cartmandu.shop.data.SellersOrder
import com.cartmandu.shop.data.Shipment
import com.cartmandu.shop.data.User
import com.cartmandu.shop.data.shopJson
import com.cartmandu.shop.rules.kathmanduToday
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

private const val DISCOUNT = 10_000L

/** The till of the [FakeShop]: one cart, one buyer, and orders that are paid in cash. */
class FakeTill(private val shop: FakeShop) {
    @Volatile var items = listOf<CartItem>()

    @Volatile var saved = listOf<SavedItem>()

    @Volatile var fee = 10_000L

    /** What delivery to a district costs in the end. */
    @Volatile var feeTo: (district: String) -> Long = { fee }

    /** What collecting saves. */
    @Volatile var saving = 5_000L

    /** For an order that cash is taken for. */
    @Volatile var cash = PaymentOption("cod", available = true)

    /** What can be paid with online. */
    @Volatile var online = emptyList<PaymentOption>()

    @Volatile var role = "buyer"

    @Volatile var google = GoogleConfig()

    /** How long a change of the cart takes. */
    @Volatile var changeMs = 0L

    /** So many sellers send something: each parcel is an order with a number of its own. */
    @Volatile var parcels = 1

    /** So many answers to orders get lost on the way. */
    @Volatile var lost = 0
    val addresses = CopyOnWriteArrayList<Address>()

    /** What was changed and ordered, as it was sent. */
    val changes = CopyOnWriteArrayList<ChangeItem>()
    val orders = CopyOnWriteArrayList<Pair<String, OrderRequest>>()
    val placed = FakeOrders()
    val points = CopyOnWriteArrayList(
        listOf(PickupPoint("p1", "New Road counter", "Kathmandu", "New Road 5", "10-18", "9800000001")),
    )

    /** The price for such a request stays on the way until the latch is opened. Others pass it. */
    @Volatile var heldBack: (QuoteRequest) -> CountDownLatch? = { null }

    fun answer(path: String, request: RecordedRequest): MockResponse? {
        val body = request.body?.utf8().orEmpty()
        val id = path.split("/").getOrNull(3).orEmpty()
        return when {
            path == "/cart/items" -> add(shopJson.decodeFromString(body), guest = request.headers["Authorization"] == null)
            path.startsWith("/cart/items/") -> line(id, path, request.method, body)
            path.startsWith("/cart/saved/") -> later(id, back = path.endsWith("/move-to-cart"))
            path == "/cart" -> json(cart())
            path == "/addresses" && request.method == "POST" -> json(keep(shopJson.decodeFromString(body)), 201)
            path == "/addresses" -> json(addresses.toList())
            path.startsWith("/addresses/") -> change(path.removePrefix("/addresses/"), request.method, body)
            path == "/pickup-points" -> json(PickupPoints(points.toList(), saving))
            path == "/checkout/quote" -> shopJson.decodeFromString<QuoteRequest>(body).let {
                heldBack(it)?.await()
                json(quote(it))
            }
            path == "/checkout" -> order(request.headers["Idempotency-Key"].orEmpty(), shopJson.decodeFromString(body))
            path == "/auth/login" -> login(shopJson.decodeFromString(body))
            path == "/auth/otp/request" -> MockResponse(body = """{"resend_after": 60}""")
            path == "/auth/otp/verify" -> verify(shopJson.decodeFromString(body))
            path == "/auth/google/config" -> json(google)
            path == "/auth/google" -> withGoogle(shopJson.decodeFromString(body))
            path == "/auth/logout" -> MockResponse(code = 204)
            path == "/auth/me" -> json(user("Asha Rai"))
            else -> placed.answer(path, request, ::cart)
        }
    }

    private fun cart(): Cart {
        val ticked = items.filter { it.selected }
        val groups = items.groupBy { it.offerId.substringAfterLast("-") }.map { (seller, lines) ->
            val going = lines.filter { it.selected }
            val name = seller.replaceFirstChar(Char::uppercase)
            CartGroup(seller, name, true, "Lalitpur", lines, going.sumOf { it.lineTotalPaisa }, if (going.isEmpty()) 0 else fee)
        }
        val sum = ticked.sumOf { it.lineTotalPaisa }
        val fees = groups.sumOf { it.deliveryFeePaisa }
        val ready = ticked.isNotEmpty() && ticked.none { it.issue != null }
        return Cart(groups, items.size, sum, fees, sum + fees, ready, saved)
    }

    private fun add(wanted: AddItem, guest: Boolean): MockResponse {
        shop.together.firstOrNull { it.offerId == wanted.offerId }?.let {
            val new = CartItem(
                id = "line-${it.offerId}", offerId = it.offerId, productSlug = it.product.slug, nameEn = it.product.nameEn,
                nameNe = it.product.nameNe, variantAttributes = emptyMap(), unitPricePaisa = it.pricePaisa, quantity = wanted.quantity,
                lineTotalPaisa = it.pricePaisa * wanted.quantity, maxQuantity = 5, codAvailable = true,
            )
            items = items + new
            return json(cart())
        }
        val variant = shop.detail.variants.first { v -> v.offers.any { it.id == wanted.offerId } }
        val offer = variant.offers.first { it.id == wanted.offerId }
        val before = items.firstOrNull { it.offerId == offer.id }
        val quantity = if (wanted.buyNow) wanted.quantity else wanted.quantity + (before?.quantity ?: 0)
        val line = CartItem(
            id = "line-${offer.id}", offerId = offer.id, productSlug = shop.detail.slug, nameEn = shop.detail.nameEn,
            nameNe = shop.detail.nameNe, variantAttributes = variant.attributes, unitPricePaisa = offer.pricePaisa,
            quantity = quantity, lineTotalPaisa = offer.pricePaisa * quantity, maxQuantity = offer.stock,
            codAvailable = offer.codAvailable,
        )
        val others = items.filter { it.offerId != offer.id }
        items = (if (wanted.buyNow) others.map { it.copy(selected = false) } else others) + line
        // The first thing in the cart gives a guest a cart of their own.
        return if (!guest) json(cart()) else json(cart()).newBuilder().addHeader("X-Cart-Token", "guest-1").build()
    }

    private fun line(id: String, path: String, method: String, body: String): MockResponse {
        val item = items.firstOrNull { it.id == id } ?: return refusal(404, "cart_item_not_found")
        when {
            path.endsWith("/save") -> {
                items = items - item
                saved = saved + SavedItem(
                    "saved-$id", item.productSlug, item.nameEn, item.nameNe, null, item.variantAttributes,
                    item.unitPricePaisa, item.quantity, available = true,
                )
            }
            method == "DELETE" -> items = items - item
            else -> {
                val change = shopJson.decodeFromString<ChangeItem>(body)
                changes += change
                val quantity = change.quantity ?: item.quantity
                val next = item.copy(
                    quantity = quantity,
                    lineTotalPaisa = item.unitPricePaisa * quantity,
                    selected = change.selected ?: item.selected,
                )
                items = items.map { if (it == item) next else it }
                Thread.sleep(changeMs)
            }
        }
        return json(cart())
    }

    private fun later(id: String, back: Boolean): MockResponse {
        saved = saved.filter { it.id != id }
        if (back) add(AddItem(id.removePrefix("saved-line-"), 1), guest = false)
        return json(cart())
    }

    private fun keep(it: AddressInput): Address = Address(
        "a${addresses.size + 1}", it.recipientName, it.phone, it.province, it.district, it.municipality, it.ward,
        it.tole, it.landmark, it.isDefault == true, emptyList(),
    ).also(addresses::add)

    private fun change(id: String, method: String, body: String): MockResponse {
        val at = addresses.indexOfFirst { it.id == id }
        if (method == "DELETE") {
            addresses.removeAt(at)
            return MockResponse(code = 204)
        }
        val next = shopJson.decodeFromString<AddressInput>(body)
        if (next.isDefault == true) addresses.replaceAll { it.copy(isDefault = false) }
        keep(next).also(addresses::remove).let { addresses[at] = it.copy(id = id) }
        return json(addresses[at])
    }

    private fun quote(asked: QuoteRequest): Quote {
        val kept = addresses.firstOrNull { it.id == asked.addressId }
        val typed = asked.address ?: kept!!.let {
            AddressInput(it.recipientName, it.phone, it.province, it.district, it.municipality, it.ward, it.tole, it.landmark)
        }
        val point = points.firstOrNull { it.id == asked.pickupPointId }
        val delivery = if (point == null) feeTo(typed.district) else (feeTo(point.district) - saving).coerceAtLeast(0)
        val ticked = items.filter { it.selected }
        val sum = ticked.sumOf { it.lineTotalPaisa }
        val coupon = asked.couponCode?.let {
            if (it == "DASHAIN") CouponResult(it, true, null, DISCOUNT) else CouponResult(it, false, "expired")
        }
        val off = if (coupon?.applied == true) DISCOUNT else 0
        val refused = ticked.any { !it.codAvailable }
        return Quote(
            DeliveryAddress(
                typed.recipientName, typed.phone, typed.district, typed.municipality, typed.ward, typed.tole,
                typed.landmark, emptyList(), point,
            ),
            listOf(Shipment("asha", "Asha Store", "Lalitpur", ticked, delivery, inDays(1), inDays(3), codAvailable = !refused)),
            sum, delivery, off, sum + delivery - off, listOf(cashIn(point?.district ?: typed.district, refused)) + online, coupon,
        )
    }

    /** Nobody takes it where the road is bad. */
    private fun cashIn(district: String, refused: Boolean) = when {
        !shop.terms(district, "").codAvailable -> PaymentOption("cod", false, "cod_not_in_area")
        refused -> PaymentOption("cod", false, "cod_not_offered")
        else -> cash
    }

    private fun order(key: String, asked: OrderRequest): MockResponse {
        orders += key to asked
        val total = quote(QuoteRequest(asked.addressId, asked.address, asked.couponCode, asked.pickupPointId)).totalPaisa
        if (total != asked.expectedTotalPaisa) return refusal(409, "price_changed")
        if (lost-- > 0) return MockResponse(code = 502)
        items = items.filter { !it.selected }
        return json(
            PlacedOrder("CM-001001", "cod", total, (1..parcels).map { SellersOrder("o$it", "CM-001001-$it", "Asha Store", total) }),
            201,
        )
    }

    private fun login(asked: EmailSignIn) =
        if (asked.password == "right-words") signedIn(json(user("Asha Rai"))) else refusal(401, "invalid_credentials")

    /** 9800000009 is new to the shop. */
    private fun verify(asked: CodeSignIn): MockResponse {
        if (asked.code != "123456") return refusal(400, "code_invalid")
        val name = if (asked.phone == "9800000009") asked.fullName else "Asha Rai"
        return if (name == null) refusal(422, "name_required") else signedIn(json(CodeSignedIn(user(name))))
    }

    private fun withGoogle(asked: GoogleSignIn) =
        if ("Asha" in asked.credential) signedIn(json(GoogleSignedIn(user("Asha Rai")))) else refusal(401, "google_token_invalid")

    private fun user(name: String) = User("u1", "asha@example.com", name, "9812345678", role)

    private fun signedIn(answer: MockResponse) =
        answer.newBuilder().addHeader("X-Access-Token", "access-1").addHeader("X-Refresh-Token", "refresh-1").build()
}

private fun inDays(days: Long) = kathmanduToday().plusDays(days).toString()
