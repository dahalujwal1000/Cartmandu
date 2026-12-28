package com.cartmandu.shop.ui.news

import com.cartmandu.shop.Project
import com.cartmandu.shop.data.NewsItem
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.testTexts
import com.cartmandu.shop.ui.Route
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NewsWordsTest {
    private fun item(kind: String) = NewsItem(
        "n1", kind, orderId = "o1", orderNumber = "CM-001001-1", createdAt = "2026-12-01T04:00:00Z", read = false,
    )

    private fun aboutProduct(kind: String) =
        item(kind).copy(orderId = null, orderNumber = null, productSlug = "khukuri", productName = "Khukuri")

    @Test
    fun `every kind for buyers looks like on the website`() {
        val website = Regex(""""(buyer\.\w+)": look\("\w+", "(\w+)"\)""")
            .findAll(Project.file("apps/web/src/features/notifications/kinds.ts").readText())
            .associate { it.groupValues[1] to it.groupValues[2] }
        assertEquals(website, LOOKS.mapValues { it.value.tone.name.lowercase() })
    }

    @Test
    fun `every kind has its words, and an unknown one a general line`() {
        for (language in Language.entries) {
            for (kind in LOOKS.keys) assert(testTexts(language).has("notifications.kinds.$kind")) { kind }
        }
        assertEquals("Order CM-001001-1 was updated.", newsWords(item("buyer.something_new"), testTexts(Language.EN)))
        assertEquals(
            "Khukuri is now Rs. 3,800, cheaper than before.",
            newsWords(aboutProduct("buyer.price_drop").copy(pricePaisa = 380_000), testTexts(Language.EN)),
        )
    }

    @Test
    fun `leads to what it is about`() {
        assertEquals(Place.InApp(Route.Order("o1")), whereTo(item("buyer.order_shipped")))
        assertEquals(Place.InApp(Route.Product("khukuri")), whereTo(aboutProduct("buyer.back_in_stock")))
        val answered = aboutProduct("buyer.question_answered")
        assertEquals(Place.InApp(Route.Questions("khukuri", answered.productName)), whereTo(answered))
        assertEquals(Place.Website("/complaints"), whereTo(item("buyer.complaint_answered").copy(orderId = null)))
        assertNull(whereTo(item("buyer.order_confirmed").copy(orderId = null)))
    }
}
