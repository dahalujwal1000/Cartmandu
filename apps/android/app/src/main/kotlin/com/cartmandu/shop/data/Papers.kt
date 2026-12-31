package com.cartmandu.shop.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonPrimitive

// What the server says for the papers of an order (docs/api/openapi.json, ADR 0052).

/** What was bought and paid. [vatIncludedPaisa] only where the seller is registered for VAT. */
@Serializable
data class Receipt(
    val number: String,
    val placedAt: String,
    val paymentMethod: String,
    val sellerName: String,
    val sellerPan: String,
    val shipsFromDistrict: String,
    val buyerName: String,
    val deliverTo: String,
    val pickupPoint: String?,
    val items: List<OrderItem>,
    val subtotalPaisa: Long,
    val deliveryFeePaisa: Long,
    val discountPaisa: Long,
    val totalPaisa: Long,
    val vatIncludedPaisa: Long?,
)

/** For the parcel of a present: the server sends no price, so none can show. */
@Serializable
data class GiftSlip(
    val number: String,
    val sellerName: String,
    val recipientName: String,
    val giftMessage: String?,
    val items: List<GiftSlipItem>,
)

@Serializable
data class GiftSlipItem(
    val nameEn: String,
    val nameNe: String?,
    val variantAttributes: Map<String, JsonPrimitive>,
    val quantity: Int,
)
