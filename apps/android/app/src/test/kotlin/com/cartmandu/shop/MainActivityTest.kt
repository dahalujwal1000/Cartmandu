package com.cartmandu.shop

import android.content.Intent
import android.os.Bundle
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.core.net.toUri
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner

/** Nothing answers at the test build's address, so a page has only its bar here. That is enough. */
@RunWith(RobolectricTestRunner::class)
class MainActivityTest {
    @get:Rule
    val screen = createEmptyComposeRule()

    private fun productIsOpen() =
        screen.onAllNodesWithContentDescription("Back").fetchSemanticsNodes().isNotEmpty()

    @Test
    fun `a link opens its page when Android had closed the app in the background`() {
        val before = Robolectric.buildActivity(MainActivity::class.java).setup()
        screen.waitForIdle()
        val kept = Bundle()
        before.pause().saveInstanceState(kept).stop().destroy()

        val link = Intent(Intent.ACTION_VIEW, "${BuildConfig.SHOP}/products/goldstar-032".toUri())
        Robolectric.buildActivity(MainActivity::class.java).create(kept).start().newIntent(link).resume().visible()

        screen.waitUntil("the product's page", 8_000) {
            screen.waitForIdle()
            productIsOpen()
        }
    }
}
