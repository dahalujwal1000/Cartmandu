package com.cartmandu.shop.ui

import com.cartmandu.shop.BuildConfig
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Test

private const val THERE_IS_ONE = "There is a new version of this app."

/** Without an app store nobody gets a new version by itself, so the shop says when there is one. */
class NewVersionTest : ScreenTest() {
    private fun newestIs(version: Int) {
        fake.instead["/site/policies"] = { MockResponse(body = """{"app_newest_version": $version}""") }
        openShop() // the shop is asked when the app opens
    }

    @Test
    fun `it is said once, and leads to how to get it`() {
        newestIs(BuildConfig.VERSION_CODE + 1)
        start()
        sees(THERE_IS_ONE)
        tap("How to get it")
        sees("Ask whoever gave you this app for the newest file")
        openShop()
        sees("Popular right now")
        later(500)
        assertEquals(emptyList<String>(), texts(THERE_IS_ONE))
    }

    @Test
    fun `the account keeps saying it`() {
        newestIs(BuildConfig.VERSION_CODE + 1)
        start()
        sees(THERE_IS_ONE)
        openShop()
        tap("Account")
        sees("New version")
        tap("Help and about this app")
        sees("Ask whoever gave you this app for the newest file")
    }

    @Test
    fun `and says it again for the one after that`() {
        newestIs(BuildConfig.VERSION_CODE + 1)
        start()
        sees(THERE_IS_ONE)
        newestIs(BuildConfig.VERSION_CODE + 2)
        sees(THERE_IS_ONE)
    }

    @Test
    fun `whoever has the newest one hears nothing of it`() {
        newestIs(BuildConfig.VERSION_CODE)
        start()
        sees("Popular right now")
        later(500)
        assertEquals(emptyList<String>(), texts(THERE_IS_ONE))
        tap("Account")
        sees("Help and about this app")
        assertEquals(emptyList<String>(), texts("New version"))
    }
}
