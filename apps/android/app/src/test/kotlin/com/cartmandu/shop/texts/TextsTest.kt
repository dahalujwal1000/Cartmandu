package com.cartmandu.shop.texts

import com.cartmandu.shop.Project
import com.cartmandu.shop.rules.Language
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private const val WEB = "apps/web/src/i18n"
private const val APP = "apps/android/app/src/main/texts"

fun testTexts(language: Language): Texts {
    fun words(code: String) = readWords(
        Project.file("$WEB/$code.json").readText(),
        Project.file("$APP/app.$code.json").readText(),
    )
    return Texts(language, words(language.code), words(Language.EN.code))
}

class TextsTest {
    private val en = testTexts(Language.EN)
    private val ne = testTexts(Language.NE)

    @Test
    fun `says a text of the website in both languages`() {
        assertEquals("Add to cart", en("cart.add"))
        assertEquals("कार्टमा राख्नुहोस्", ne("cart.add"))
    }

    @Test
    fun `fills in names and writes numbers in the reader's digits`() {
        assertEquals("Compare 3 sellers", en("catalog.compareSellers", "count" to 3))
        assertTrue(ne("catalog.compareSellers", "count" to 3).contains("३"))
        assertEquals("Results for “12”", en("search.resultsFor", "q" to "12"))
        // A text that is already written stays as it is, also its digits.
        assertTrue(ne("search.resultsFor", "q" to "G10").contains("G10"))
        assertEquals(
            "True to size, say 7 of 9 buyers.",
            en("sizeGuide.fit.right", "said" to 7, "all" to 9),
        )
    }

    @Test
    fun `chooses the words for none, one and many`() {
        assertEquals("1 seller", en("catalog.sellers", "count" to 1))
        assertEquals("0 sellers", en("catalog.sellers", "count" to 0))
        assertEquals("1,200 sellers", en("catalog.sellers", "count" to 1200))
    }

    @Test
    fun `shows English when Nepali has no words, and the key when nobody has`() {
        val texts = Texts(Language.NE, emptyMap(), mapOf("a.b" to "Hello {{name}}"))
        assertEquals("Hello Asha", texts("a.b", "name" to "Asha"))
        assertEquals("a.c", texts("a.c"))
    }

    @Test
    fun `the rail has short names, and says a new or renamed category as the shop does`() {
        val short = mapOf("Electronic Devices" to "Devices", "पुरुष फेसन" to "पुरुष")
        val names = Texts(Language.NE, emptyMap(), emptyMap(), shortNames = short)
        assertEquals("पुरुष", names.railName("Men's Fashion", "पुरुष फेसन"))
        assertEquals("Devices", Texts(Language.EN, emptyMap(), emptyMap(), shortNames = short).railName("Electronic Devices", "उपकरण"))
        assertEquals("घर", names.railName("Home & Lifestyle", "घर"))
    }

    @Test
    fun `leaves no gap in any text of the shop`() {
        for (texts in listOf(en, ne)) {
            for (key in texts.keys) {
                val gaps = Regex("\\{\\{\\s*(\\w+)").findAll(texts(key)).map { it.groupValues[1] }
                val filled = texts(key, *gaps.map { it to "x" }.toList().toTypedArray())
                assertTrue("$key: $filled", "{{" !in filled)
            }
        }
    }

    @Test
    fun `the app's own texts exist in both languages and repeat none of the website's`() {
        fun words(path: String) = readWords(Project.file(path).readText()).keys
        val own = words("$APP/app.en.json")
        assertEquals(own, words("$APP/app.ne.json"))
        assertEquals(emptySet<String>(), own intersect words("$WEB/en.json"))
    }

    /** A wrong key would show "cart.ad" to a buyer, and no compiler notices it. */
    @Test
    fun `every text that a screen asks for exists`() {
        val sources = Project.file("apps/android/app/src/main/kotlin").walk().filter { it.extension == "kt" }
        // Also the ones that are kept in a list first, like the messages for errors.
        val parts = en.keys.map { it.substringBefore(".") }.toSet()
        val asked = sources.flatMap { file ->
            Regex(""""(\w+(?:\.\w+)+)"""").findAll(file.readText()).map { it.groupValues[1] }
        }.filter { it.substringBefore(".") in parts }.toSet()
        assertTrue("found only ${asked.size}", asked.size > 200)
        // "checkout.nothing" is the first half of a key: a screen adds ".title" and ".hint".
        val missing = asked.filter { key ->
            en.keys.none { it == key || it == "${key}_other" || it.startsWith("$key.") }
        }
        assertEquals(emptyList<String>(), missing)
    }
}
