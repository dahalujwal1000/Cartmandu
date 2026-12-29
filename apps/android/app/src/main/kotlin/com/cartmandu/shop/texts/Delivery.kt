package com.cartmandu.shop.texts

import com.cartmandu.shop.rules.formatNpr

fun daysWords(min: Int, max: Int, t: Texts): String = t("catalog.deliveryDays", "min" to min, "max" to max)

fun feeWords(paisa: Long, t: Texts): String =
    if (paisa > 0) t("catalog.deliveryFee", "fee" to formatNpr(paisa, t.language)) else t("catalog.freeDelivery")

fun cashWords(taken: Boolean, t: Texts): String = t(if (taken) "catalog.cod" else "delivery.noCod")
