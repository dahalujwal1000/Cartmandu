package com.cartmandu.shop.ui.checkout

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.CouponResult
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.OrderRequest
import com.cartmandu.shop.data.PaymentOption
import com.cartmandu.shop.data.PlacedOrder
import com.cartmandu.shop.data.Quote
import com.cartmandu.shop.data.QuoteRequest
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.User
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.TypedAddress
import com.cartmandu.shop.rules.toAddress
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

private const val FORM = "form"
private const val CASH = "cod"

/** The server has other prices now than the ones on the screen. */
private val OUT_OF_DATE = setOf("price_changed", "coupon_not_applicable", "sale_sold_out")

/** From the cart to the order: an address, its price, and one tap that orders. */
class CheckoutModel(private val shop: ShopContainer, private val kept: SavedStateHandle) : ViewModel() {
    val cart = shop.cart
    val user: User? get() = shop.session.user

    /** Stays when the phone closes the app in the background: it is a lot to type twice. */
    var form by mutableStateOf(kept.get<String>(FORM)?.let { Json.decodeFromString<TypedAddress>(it) } ?: TypedAddress())
        private set
    var saveNew by mutableStateOf(true)

    /** A saved address, or null for the one in the [form]. */
    var chosen by mutableStateOf<String?>(null)

    var addresses by mutableStateOf(book())
        private set
    private var person: String? = shop.session.user?.id

    /** The ticked part of the cart, priced for the address. While there is one, it is on the screen. */
    var quote by mutableStateOf<Quote?>(null)
        private set
    private var asked = QuoteRequest()

    /** One for every quote: a double tap, or a second try without an answer, orders once. */
    private var key = ""

    val pricing = Task(viewModelScope)

    /** What became of the code that was typed last. */
    var coupon by mutableStateOf<CouponResult?>(null)
        private set
    val checkingCode = Task(viewModelScope)

    val placing = Task(viewModelScope)
    var placed by mutableStateOf<PlacedOrder?>(null)
        private set

    init {
        addresses.load()
        fillIn()
    }

    /** Signing in on the way brings saved addresses. */
    fun personIs(user: User?) {
        if (user?.id == person) return
        person = user?.id
        backToAddress()
        chosen = null
        addresses = book().load()
        fillIn()
    }

    private fun book() = Loader(viewModelScope) {
        val list = if (shop.session.user == null) emptyList() else shop.checkout.addresses()
        chosen = (list.firstOrNull { it.isDefault } ?: list.firstOrNull())?.id
        list
    }

    fun type(next: TypedAddress) {
        form = next
        kept[FORM] = Json.encodeToString(next)
    }

    /** What the shop knows already: the buyer's name and number, and the district they chose. */
    private fun fillIn() {
        val user = shop.session.user
        type(
            form.copy(
                recipientName = form.recipientName.ifEmpty { user?.fullName.orEmpty() },
                phone = form.phone.ifEmpty { user?.phone.orEmpty() },
            ),
        )
        val district = shop.prefs.district ?: return
        if (form.district.isNotEmpty()) return
        viewModelScope.launch {
            val province = try {
                shop.catalogue.locations().provinces.firstOrNull { district in it.districts }
            } catch (_: IOException) {
                null // then the buyer chooses it in the form
            }
            if (province != null && form.district.isEmpty()) {
                type(form.copy(province = province.nameEn, district = district))
            }
        }
    }

    /** For the chosen saved address. */
    fun goOn() {
        val id = chosen ?: return
        pricing.start { show(QuoteRequest(addressId = id)) }
    }

    /** For the typed one, after a look at its fields. A buyer can keep it for the next time. */
    fun goOnWithForm() = pricing.start {
        val address = toAddress(form)
        if (user == null || !saveNew) {
            show(QuoteRequest(address = address))
            return@start
        }
        val before = addresses.value.orEmpty()
        val saved = shop.checkout.save(address.copy(isDefault = before.isEmpty()))
        addresses.put(before + saved)
        chosen = saved.id
        show(QuoteRequest(addressId = saved.id))
    }

    private suspend fun show(request: QuoteRequest) = take(shop.checkout.quote(request), request)

    private fun take(answer: Quote, request: QuoteRequest) {
        quote = answer
        asked = request
        key = UUID.randomUUID().toString()
        coupon = answer.coupon
    }

    fun backToAddress() {
        quote = null
        collecting = false
        coupon = null
        placing.forgetError()
        checkingCode.forgetError()
    }

    /** The buyer wants to collect it. Until a counter is chosen the order has to wait: it would
     *  go to the door. */
    var collecting by mutableStateOf(false)
        private set
    val counterMissing: Boolean get() = collecting && quote?.address?.pickupPoint == null

    fun collect() {
        collecting = true
    }

    fun toTheDoor() {
        collecting = false
        if (asked.pickupPointId != null) collectAt(null)
    }

    /** At the door for null. A code was for the other price: it can be typed again. */
    fun collectAt(pointId: String?) = pricing.start {
        show(asked.copy(pickupPointId = pointId, couponCode = null))
    }

    /** A code that doesn't apply changes nothing but the words under it. */
    fun useCode(code: String) = checkingCode.start {
        val request = asked.copy(couponCode = code)
        val answer = shop.checkout.quote(request)
        if (answer.coupon?.applied == true) take(answer, request) else coupon = answer.coupon
    }

    fun removeCode() = checkingCode.start { show(asked.copy(couponCode = null)) }

    val cash: PaymentOption? get() = quote?.paymentOptions?.firstOrNull { it.method == CASH }

    /** The app takes cash on delivery only. */
    val canPay: Boolean get() = cash?.let { it.available && it.depositPaisa == 0L } == true
    val canOrder: Boolean get() = canPay && !counterMissing && !pricing.running && !checkingCode.running

    fun order(gift: Boolean, message: String) {
        val total = quote?.totalPaisa ?: return
        val request = OrderRequest(
            addressId = asked.addressId,
            address = asked.address,
            couponCode = asked.couponCode,
            pickupPointId = asked.pickupPointId,
            paymentMethod = CASH,
            expectedTotalPaisa = total,
            gift = gift,
            giftMessage = message.trim().ifEmpty { null }.takeIf { gift },
        )
        placing.start {
            try {
                placed = shop.checkout.place(request, key)
                cart.load()
            } catch (e: Refused) {
                if (e.code in OUT_OF_DATE) priceAgain(dropCode = e.code == "coupon_not_applicable")
                throw e
            }
        }
    }

    /** The words say "check the new total", so it must be there. */
    private suspend fun priceAgain(dropCode: Boolean) =
        show(if (dropCode) asked.copy(couponCode = null) else asked)
}
