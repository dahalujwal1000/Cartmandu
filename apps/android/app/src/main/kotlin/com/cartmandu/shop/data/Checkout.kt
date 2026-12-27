package com.cartmandu.shop.data

import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.serializer

/** Addresses, prices for an address, and placing the order. */
class Checkout(private val api: Api) {
    suspend fun addresses(): List<Address> = api.get(ListSerializer(Address.serializer()), "/addresses")

    /** A new one, or with an [id] another text for that one. */
    suspend fun save(address: AddressInput, id: String? = null): Address = if (id == null) {
        api.send(Address.serializer(), "POST", "/addresses", address)
    } else {
        api.send(Address.serializer(), "PUT", "/addresses/$id", address)
    }

    suspend fun delete(address: Address) = api.change(Unit.serializer(), "DELETE", "/addresses/${address.id}")

    /** The buyer's district comes first. */
    suspend fun pickupPoints(district: String): PickupPoints =
        api.get(PickupPoints.serializer(), "/pickup-points", "district" to district)

    suspend fun quote(request: QuoteRequest): Quote =
        api.send(Quote.serializer(), "POST", "/checkout/quote", request)

    /** The same [key] again gives the same order, not a second one: after a double tap, or when the
     *  answer got lost on the way. */
    suspend fun place(order: OrderRequest, key: String): PlacedOrder =
        api.send(PlacedOrder.serializer(), "POST", "/checkout", order, "Idempotency-Key" to key)
}
