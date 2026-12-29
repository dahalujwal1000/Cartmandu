package com.cartmandu.shop.ui

import com.cartmandu.shop.data.Address

/** The way to the last look at an order, for all tests that begin there. */
abstract class TillTest : ScreenTest() {
    protected fun home(id: String, name: String, default: Boolean) = Address(
        id, name, "9812345678", "Bagmati", "Kathmandu", "Kathmandu", 4, "Baluwatar", "Blue gate", default, emptyList(),
    )

    protected fun buyNow() {
        start("/products/goldstar-032?variant=v-41")
        tap("Buy now")
        sees("1. Delivery address")
    }

    protected fun typeAddress(district: String = "Kathmandu") {
        type("Recipient's name", "Sita Rai")
        type("Mobile number", "+977 981-234 5678")
        reach("Choose district")
        tap("Choose district")
        tap(district)
        type("Municipality / Rural municipality", "Kathmandu Metropolitan City")
        type("Nearest landmark (optional)", "Opposite Bhatbhateni")
    }

    protected fun lastLook() {
        buyNow()
        typeAddress()
        tap("Continue")
        sees("Place order")
    }

    protected fun collectAt(counter: String) {
        reach("Collect from a pickup point")
        tap("Collect from a pickup point")
        reach(counter)
        tap(counter)
    }
}
