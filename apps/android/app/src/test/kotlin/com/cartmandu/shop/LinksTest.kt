package com.cartmandu.shop

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

private const val ORDER = "/orders/6741f564-2a78-4b8c-991e-9ed70687f1bd"

/** Which links to the shop the phone offers this app for. */
@RunWith(RobolectricTestRunner::class)
class LinksTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()

    private fun opensHere(path: String): Boolean {
        val link = Intent(Intent.ACTION_VIEW, "https://${context.getString(R.string.shop_host)}$path".toUri())
            .addCategory(Intent.CATEGORY_BROWSABLE)
        return context.packageManager.queryIntentActivities(link, PackageManager.MATCH_DEFAULT_ONLY).isNotEmpty()
    }

    @Test
    fun `pages with a screen open in the app`() {
        val here = listOf(
            "/products", "/products/goldstar-032", "/c/shoes", "/sale/dashain", "/deals", "/categories", "/shops/asha-store",
            "/messages", "/messages/t-1", "/orders", ORDER, "/track", "/wishlist", "/notifications",
        )
        assertEquals(here, here.filter(::opensHere))
    }

    @Test
    fun `pages without a screen stay in the browser`() {
        val website = listOf(
            "/", "$ORDER/receipt", "$ORDER/gift-slip", "/help", "/seller/orders", "/rider", "/admin", "/reset-password",
        )
        assertEquals(emptyList<String>(), website.filter(::opensHere))
    }
}
