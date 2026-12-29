package com.cartmandu.shop.ui.checkout

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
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
import com.cartmandu.shop.rules.feePaisa
import com.cartmandu.shop.rules.parcels
import com.cartmandu.shop.rules.toAddress
import java.io.IOException
import java.util.UUID
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

private const val FORM = "form"

/** What the way to this page says: see Route.Checkout. */
private const val COLLECT = "collect"
private const val CASH = "cod"
private const val NEW_ADDRESS = "new"

/** The server has other prices now than the ones on the screen. */
private val OUT_OF_DATE = setOf("price_changed", "coupon_not_applicable", "sale_sold_out")

/** From the cart to the order: an address, its price, and one tap that orders. */
@OptIn(SavedStateHandleSaveableApi::class)
class CheckoutModel(private val shop: ShopContainer, private val kept: SavedStateHandle) : ViewModel() {
    val cart = shop.cart
    val user: User? get() = shop.session.user

    /** What the cart says that delivery costs; null while it doesn't know that for the chosen district. */
    val feeInCart: Long?
        get() {
            val cart = cart.state.value ?: return null
            return if (shop.prefs.district == null) cart.deliveryFeePaisa else parcels(cart, shop.cartDelivery::get)?.feePaisa
        }

    /** Stays when the phone closes the app in the background: it is a lot to type twice. */
    var form by mutableStateOf(kept.get<String>(FORM)?.let { Json.decodeFromString<TypedAddress>(it) } ?: TypedAddress())
        private set
    var saveNew by kept.saveable { mutableStateOf(true) }

    var addresses by mutableStateOf(book())
        private set

    /** The saved address that was tapped, or [NEW_ADDRESS] for the one in the [form]. */
    private var tapped by kept.saveable { mutableStateOf<String?>(null) }

    /** Where it goes: a saved address, or null for the one in the [form]. Before a tap it is the usual one. */
    val chosen: String?
        get() {
            if (tapped == NEW_ADDRESS) return null
            val saved = addresses.value.orEmpty()
            return (saved.firstOrNull { it.id == tapped } ?: saved.firstOrNull { it.isDefault } ?: saved.firstOrNull())?.id
        }

    /** Whose address and choice it is; null for a guest's. */
    private var person by kept.saveable { mutableStateOf(user?.id) }

    /** The ticked part of the cart, priced for the address. While there is one, it is on the screen. */
    var quote by mutableStateOf<Quote?>(null)
        private set

    /** What the [quote] is for, and what the buyer has chosen since. An order goes to where its price is for,
     *  so it waits while the two differ: the new price is on its way then, or it didn't come. */
    private var priced by mutableStateOf(QuoteRequest())
    private var wanted by mutableStateOf(QuoteRequest())
    val unpriced: Boolean get() = quote != null && wanted != priced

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

    /** The buyer wants to collect it, and still does after a change of the address. Until a counter is chosen
     *  the order has to wait: it would go to the door. */
    var collecting by kept.saveable { mutableStateOf(kept.get<Boolean>(COLLECT) == true) }
        private set

    /** The counter that was tapped last; null for the door. */
    val counter: String? get() = wanted.pickupPointId
    val counterMissing: Boolean get() = collecting && counter == null

    init {
        if (person == user?.id) begin() else personIs(user)
    }

    private fun begin() {
        addresses = book().load()
        fillIn()
    }

    /** Signing in on the way brings saved addresses, and what a guest has typed stays. What somebody
     *  with an account has typed is not for the next one at this phone. */
    fun personIs(user: User?) {
        if (user?.id == person) return
        if (person != null) {
            keep(TypedAddress())
            saveNew = true
            collecting = false
        }
        person = user?.id
        tapped = null
        backToAddress()
        begin()
    }

    private fun book() = Loader(viewModelScope, keptFirst = false) {
        if (shop.session.user == null) emptyList() else shop.checkout.addresses()
    }

    /** One of the saved addresses, or null for a new one. A price that is on its way is for another one. */
    fun choose(address: Address?) {
        tapped = address?.id ?: NEW_ADDRESS
        wanted = QuoteRequest()
    }

    /** The buyer changes the address: a price that is on its way is for the old one. */
    fun type(next: TypedAddress) {
        keep(next)
        wanted = QuoteRequest()
    }

    private fun keep(next: TypedAddress) {
        form = next
        kept[FORM] = Json.encodeToString(next)
    }

    /** What the shop knows already: the buyer's name and number, and the district they chose. */
    private fun fillIn() {
        val user = shop.session.user
        keep(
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
                keep(form.copy(province = province.nameEn, district = district))
            }
        }
    }

    /** For the chosen saved address. */
    fun goOn() {
        val id = chosen ?: return
        pricing.start { price(QuoteRequest(addressId = id)) }
    }

    /** For the typed one, after a look at its fields. A buyer can keep it for the next time. */
    fun goOnWithForm() = pricing.start {
        val address = toAddress(form)
        if (user == null || !saveNew) {
            price(QuoteRequest(address = address))
            return@start
        }
        val before = addresses.value.orEmpty()
        val saved = shop.checkout.save(address.copy(isDefault = before.isEmpty()))
        addresses.put(before + saved)
        choose(saved)
        price(QuoteRequest(addressId = saved.id))
    }

    /** An answer counts only while the buyer still wants just that. */
    private suspend fun price(request: QuoteRequest) {
        wanted = request
        val answer = shop.checkout.quote(request)
        if (wanted == request) take(answer, request)
    }

    private fun take(answer: Quote, request: QuoteRequest) {
        quote = answer
        priced = request
        wanted = request
        key = UUID.randomUUID().toString()
        coupon = answer.coupon
    }

    fun backToAddress() {
        quote = null
        wanted = QuoteRequest()
        coupon = null
        placing.forgetError()
        checkingCode.forgetError()
    }

    fun collect() {
        collecting = true
    }

    fun toTheDoor() {
        collecting = false
        if (counter != null) collectAt(null)
    }

    /** At the door for null. A code was for the other price: it can be typed again. */
    fun collectAt(pointId: String?) = change(wanted.copy(pickupPointId = pointId, couponCode = null))

    fun removeCode() = change(wanted.copy(couponCode = null))

    /** The last change once more, when its price didn't come. */
    fun tryAgain() {
        if (unpriced) change(wanted)
    }

    /** Back to what the price on the screen is for needs no question. */
    private fun change(request: QuoteRequest) = pricing.start {
        placing.forgetError()
        if (request == priced) wanted = request else price(request)
    }

    /** A code that doesn't apply changes nothing but the words under it. */
    fun useCode(code: String) = checkingCode.start {
        val before = wanted
        val request = before.copy(couponCode = code)
        val answer = shop.checkout.quote(request)
        if (wanted != before) return@start // it goes to another place by now
        if (answer.coupon?.applied == true) take(answer, request) else coupon = answer.coupon
    }

    val cash: PaymentOption? get() = quote?.paymentOptions?.firstOrNull { it.method == CASH }

    /** The app takes cash on delivery only. */
    val canPay: Boolean get() = cash?.let { it.available && it.depositPaisa == 0L } == true

    /** The price of the last choice is on its way, or the order is: the next choice has to wait. */
    val busy: Boolean get() = pricing.running || placing.running
    val canOrder: Boolean
        get() = placed == null && canPay && !counterMissing && !unpriced && !busy && !checkingCode.running

    fun order(gift: Boolean, message: String) {
        if (!canOrder) return
        val total = quote?.totalPaisa ?: return
        val request = OrderRequest(
            addressId = priced.addressId,
            address = priced.address,
            couponCode = priced.couponCode,
            pickupPointId = priced.pickupPointId,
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
        price(if (dropCode) priced.copy(couponCode = null) else priced)
}
