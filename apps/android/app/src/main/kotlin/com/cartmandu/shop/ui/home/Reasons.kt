package com.cartmandu.shop.ui.home

import com.cartmandu.shop.data.Recommendation
import com.cartmandu.shop.texts.Texts

private val FOR_EVERYBODY = setOf("popular", "new_arrival")

/** Chosen for this shopper, or only what sells well and what is new? */
fun isPersonal(items: List<Recommendation>): Boolean = items.any { it.reason !in FOR_EVERYBODY }

/** Why a product is shown. On the page of the product [here] its own name would say nothing. */
fun reason(item: Recommendation, t: Texts, here: String? = null): String {
    val because = item.because
    return when (item.reason) {
        "chosen_together", "similar" ->
            if (because == null || because.slug == here) {
                t("recommend.short.${item.reason}")
            } else {
                t("recommend.reasons.${item.reason}", "name" to t.productName(because.nameEn, because.nameNe))
            }
        "more_in_category" -> {
            val category = item.product.category
            t("recommend.reasons.more_in_category", "category" to t.categoryName(category.nameEn, category.nameNe))
        }
        else -> t("recommend.reasons.${item.reason}")
    }
}

/** A reason worth showing is one that differs from card to card (DESIGN.md 3.5). */
fun onlyDifferent(notes: List<String>): List<String?> = notes.map { note -> note.takeIf { notes.count(note::equals) == 1 } }
