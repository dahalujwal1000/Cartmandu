package com.cartmandu.shop.texts

import com.cartmandu.shop.Project
import org.junit.Assert.assertEquals
import org.junit.Test

class ErrorsTest {
    private fun websites(file: String): Map<String, String> =
        Regex("""(\w+): "([\w.]+)"""").findAll(Project.file("apps/web/src/features/$file").readText())
            .associate { it.groupValues[1] to it.groupValues[2] }

    @Test
    fun `a refusal has the same words as on the website`() {
        val cart = websites("cart/errors.ts")
        assertEquals(CART_WORDS.mapValues { cart[it.key] }, CART_WORDS)
        val issue = Regex("""code === "(\w+)"\) return "([\w.]+)"""")
            .findAll(Project.file("apps/web/src/features/orders/IssueForm.tsx").readText())
            .associate { it.groupValues[1] to it.groupValues[2] }
        assertEquals(ISSUE_WORDS.mapValues { issue[it.key] }, ISSUE_WORDS)
        val photos = websites("media/PhotoPicker.tsx")
        assertEquals(PHOTO_WORDS.mapValues { photos[it.key] }, PHOTO_WORDS)
        val account = websites("account/AccountSettings.tsx")
        assertEquals(ACCOUNT_WORDS.mapValues { account[it.key] }, ACCOUNT_WORDS)
        val review = websites("reviews/errors.ts")
        assertEquals(REVIEW_WORDS.mapValues { review[it.key] }, REVIEW_WORDS)
        val signIn = websites("auth/errorMessage.ts")
        assertEquals(SIGN_IN_WORDS.mapValues { signIn[it.key] }, SIGN_IN_WORDS)
    }

    @Test
    fun `all of them exist in both languages`() {
        val all = listOf(CART_WORDS, ISSUE_WORDS, PHOTO_WORDS, REVIEW_WORDS, ACCOUNT_WORDS, SIGN_IN_WORDS)
        for (key in all.flatMap { it.values }) {
            for (language in com.cartmandu.shop.rules.Language.entries) assert(testTexts(language).has(key)) { key }
        }
    }
}
