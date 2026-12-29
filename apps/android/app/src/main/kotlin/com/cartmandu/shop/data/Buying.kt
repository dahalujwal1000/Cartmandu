package com.cartmandu.shop.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonPrimitive

// What the server says about the cart, addresses and checkout (docs/api/openapi.json).

/** Rules of the shop. An older server doesn't name the oldest app that it still works with, nor whether its
 *  codes for signing in by phone and its links for a new password reach anybody. Then they don't. */
@Serializable
data class Policies(
    val appOldestVersion: Int = 0,
    val appNewestVersion: Int = 0,
    val phoneSignIn: Boolean = false,
    val passwordReset: Boolean = false,
)

/** [issue]: unavailable, out_of_stock or exceeds_stock. Only lines that are [selected] are bought. */
@Serializable
data class CartItem(
    val id: String,
    val offerId: String,
    val productSlug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val image: ProductImage? = null,
    val variantAttributes: Map<String, JsonPrimitive>,
    val unitPricePaisa: Long,
    val quantity: Int,
    val lineTotalPaisa: Long,
    val maxQuantity: Int,
    val codAvailable: Boolean,
    val issue: String? = null,
    val selected: Boolean = true,
)

@Serializable
data class CartGroup(
    val sellerId: String,
    val sellerName: String,
    val sellerVerified: Boolean,
    val shipsFromDistrict: String? = null,
    val items: List<CartItem>,
    val subtotalPaisa: Long,
    val deliveryFeePaisa: Long,
)

/** Out of the cart, but not forgotten. */
@Serializable
data class SavedItem(
    val id: String,
    val productSlug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val image: ProductImage? = null,
    val variantAttributes: Map<String, JsonPrimitive>,
    val unitPricePaisa: Long,
    val quantity: Int,
    val available: Boolean,
)

@Serializable
data class Cart(
    val groups: List<CartGroup> = emptyList(),
    val itemCount: Int = 0,
    val subtotalPaisa: Long = 0,
    val deliveryFeePaisa: Long = 0,
    val totalPaisa: Long = 0,
    val canCheckout: Boolean = false,
    val saved: List<SavedItem> = emptyList(),
) {
    val items: List<CartItem> get() = groups.flatMap { it.items }
}

@Serializable
data class AddItem(val offerId: String, val quantity: Int, val buyNow: Boolean = false)

@Serializable
data class ChangeItem(val quantity: Int? = null, val selected: Boolean? = null)

/** An address as it is sent, after the rules of rules/AddressRules.kt. */
@Serializable
data class AddressInput(
    val recipientName: String,
    val phone: String,
    val province: String,
    val district: String,
    val municipality: String,
    val ward: Int? = null,
    val tole: String? = null,
    val landmark: String? = null,
    val isDefault: Boolean? = null,
)

/** [qualityFlags]: missing_ward, missing_tole, missing_landmark or short_landmark. */
@Serializable
data class Address(
    val id: String,
    val recipientName: String,
    val phone: String,
    val province: String,
    val district: String,
    val municipality: String,
    val ward: Int? = null,
    val tole: String? = null,
    val landmark: String? = null,
    val isDefault: Boolean,
    val qualityFlags: List<String>,
)

@Serializable
data class PickupPoint(
    val id: String,
    val name: String,
    val district: String,
    val address: String,
    val openingHours: String,
    val phone: String,
)

@Serializable
data class PickupPoints(val items: List<PickupPoint>, val discountPaisa: Long)

/** Where an order goes, as it was when it was placed. */
@Serializable
data class DeliveryAddress(
    val recipientName: String,
    val phone: String,
    val district: String,
    val municipality: String,
    val ward: Int? = null,
    val tole: String? = null,
    val landmark: String? = null,
    val qualityFlags: List<String>,
    val pickupPoint: PickupPoint? = null,
)

@Serializable
data class Shipment(
    val sellerId: String,
    val sellerName: String,
    val shipsFromDistrict: String,
    val items: List<CartItem>,
    val deliveryFeePaisa: Long,
    val earliestDate: String,
    val latestDate: String,
    val codAvailable: Boolean = true,
)

/** [reason] says why it is not available. A deposit must be paid online before the order counts. */
@Serializable
data class PaymentOption(
    val method: String,
    val available: Boolean,
    val reason: String? = null,
    val depositPaisa: Long = 0,
    val depositReasons: List<String> = emptyList(),
)

@Serializable
data class CouponResult(
    val code: String,
    val applied: Boolean,
    val reason: String? = null,
    val discountPaisa: Long = 0,
    val minOrderPaisa: Long? = null,
)

/** The ticked part of the cart, priced for one address. */
@Serializable
data class Quote(
    val address: DeliveryAddress,
    val shipments: List<Shipment>,
    val subtotalPaisa: Long,
    val deliveryFeePaisa: Long,
    val discountPaisa: Long = 0,
    val totalPaisa: Long,
    val paymentOptions: List<PaymentOption>,
    val coupon: CouponResult? = null,
)

/** Either a saved address or a typed one. */
@Serializable
data class QuoteRequest(
    val addressId: String? = null,
    val address: AddressInput? = null,
    val couponCode: String? = null,
    val pickupPointId: String? = null,
)

/** The total that the buyer saw goes along: the server refuses when it is no longer right. */
@Serializable
data class OrderRequest(
    val addressId: String?,
    val address: AddressInput?,
    val couponCode: String?,
    val pickupPointId: String?,
    val paymentMethod: String,
    val expectedTotalPaisa: Long,
    val gift: Boolean,
    val giftMessage: String?,
)

/** [orders] has one for every seller. */
@Serializable
data class PlacedOrder(val number: String, val paymentMethod: String, val totalPaisa: Long, val orders: List<SellersOrder>)

@Serializable
data class SellersOrder(val id: String, val number: String, val sellerName: String, val totalPaisa: Long)
