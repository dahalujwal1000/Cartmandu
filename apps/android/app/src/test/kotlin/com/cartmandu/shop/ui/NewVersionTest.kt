package com.cartmandu.shop.ui

import android.app.Activity
import android.content.Intent
import android.provider.Settings
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onNodeWithText
import com.cartmandu.shop.BuildConfig
import com.cartmandu.shop.data.Answer
import com.cartmandu.shop.data.Answer.No
import com.cartmandu.shop.ui.theme.Colours
import java.util.concurrent.TimeUnit
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val THERE_IS_ONE = "There is a new version of this app."
private const val NOW = "Update now"
private const val NEXT = BuildConfig.VERSION_CODE + 1
private const val FILE = "/downloads/cartmandu-$NEXT.apk"
private const val APP = "application/vnd.android.package-archive"

/** Without an app store nobody gets a new version by itself. So the shop says when there is one, and
 *  the app brings it. */
class NewVersionTest : ScreenTest() {
    private fun newestIs(version: Int, oldest: Int = 1) {
        fake.instead["/site/policies"] = {
            MockResponse(body = """{"app_newest_version": $version, "app_oldest_version": $oldest}""")
        }
        openShop() // the shop is asked when the app opens
    }

    private fun theShopHasIt() {
        fake.instead[FILE] = { MockResponse.Builder().addHeader("Content-Type", APP).body("the new app").build() }
    }

    private fun aboutTheApp() {
        newestIs(NEXT)
        start()
        tap("Account")
        tap("Help and about this app")
        sees(NOW)
    }

    @Test
    fun `it is said once, and leads to the button`() {
        newestIs(NEXT)
        start()
        sees(THERE_IS_ONE)
        tap("Update")
        sees(NOW)
        openShop()
        sees("Popular right now")
        later(500)
        assertEquals(emptyList<String>(), texts(THERE_IS_ONE))
    }

    @Test
    fun `the account keeps saying it`() {
        newestIs(NEXT)
        start()
        sees(THERE_IS_ONE)
        openShop()
        tap("Account")
        sees("New version")
        tap("Help and about this app")
        sees(NOW)
    }

    @Test
    fun `and says it again for the one after that`() {
        newestIs(NEXT)
        start()
        sees(THERE_IS_ONE)
        newestIs(NEXT + 1)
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

    @Test
    fun `one tap brings it from the shop and hands it to the phone`() {
        theShopHasIt()
        aboutTheApp()
        sees("The app closes for a moment")
        tap(NOW)
        sees("The phone is installing it.")
        assertEquals("the new app" to 11L, installer.given)
        assertEquals("nobody can start it a second time", emptyList<String>(), texts(NOW))
    }

    @Test
    fun `it says how much has come`() {
        fake.instead[FILE] = {
            MockResponse.Builder().addHeader("Content-Type", APP).body("x".repeat(100))
                .throttleBody(50, 30, TimeUnit.SECONDS).build()
        }
        aboutTheApp()
        tap(NOW)
        sees("Downloading: 50%")
        assertNull(installer.given)
    }

    @Test
    fun `when the internet breaks off it says so, and the next try works`() {
        fake.instead[FILE] = {
            MockResponse.Builder().addHeader("Content-Type", APP).body("the new app")
                .onResponseBody(SocketEffect.CloseSocket()).build()
        }
        aboutTheApp()
        tap(NOW)
        sees("Check your connection.")
        assertNull("half an app is no app", installer.given)
        theShopHasIt()
        tap("Try again")
        sees("The phone is installing it.")
        assertEquals("the new app" to 11L, installer.given)
    }

    @Test
    fun `a page in place of the app never gets to the phone`() {
        // The sign-in page of a Wi-Fi network, for example.
        fake.instead[FILE] = { MockResponse.Builder().addHeader("Content-Type", "text/html").body("<html>").build() }
        aboutTheApp()
        tap(NOW)
        tap("Try again")
        sees("Try again")
        assertNull(installer.given)
    }

    @Test
    fun `the first time the owner has to allow it, and then it goes on by itself`() {
        theShopHasIt()
        installer.allowed = false
        aboutTheApp()
        sees("Allow from this source")
        tap(NOW)
        val settings = shadowOf(screen.activity).nextStartedActivityForResult.intent
        assertEquals(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, settings.action)
        assertEquals("package:${screen.activity.packageName}", settings.dataString)
        assertNull(installer.given)
        installer.allowed = true
        comesBackFrom(settings)
        sees("The phone is installing it.")
    }

    @Test
    fun `whoever doesn't allow it still has the button`() {
        installer.allowed = false
        aboutTheApp()
        tap(NOW)
        comesBackFrom(shadowOf(screen.activity).nextStartedActivityForResult.intent)
        sees(NOW)
        assertNull(installer.given)
    }

    private fun comesBackFrom(settings: Intent) = screen.runOnUiThread {
        shadowOf(screen.activity).receiveResult(settings, Activity.RESULT_CANCELED, null)
    }

    @Test
    fun `when Android asks the owner, its window opens, and again if they went away from it`() {
        theShopHasIt()
        aboutTheApp()
        tap(NOW)
        sees("The phone is installing it.")
        var opened = 0
        screen.runOnUiThread { installer.says(Answer.Ask { opened++ }) }
        assertEquals(1, opened)
        tap("Install")
        assertEquals(2, opened)
    }

    @Test
    fun `whoever says no can go on with the old one, and change their mind`() {
        theShopHasIt()
        aboutTheApp()
        tap(NOW)
        sees("The phone is installing it.")
        screen.runOnUiThread { installer.says(No.STOPPED) }
        sees("The update was not installed.")
        tap("Try again")
        sees("The phone is installing it.")
    }

    @Test
    fun `a phone that doesn't take it leads to the website`() {
        theShopHasIt()
        aboutTheApp()
        tap(NOW)
        sees("The phone is installing it.")
        screen.runOnUiThread { installer.says(No.UNFIT) }
        sees("The phone didn't accept the update.")
        tap("Get it from the website")
        val page = shadowOf(screen.activity).nextStartedActivity
        assertEquals("${shop.api.shop}/app", page.dataString)
    }

    @Test
    fun `a full phone says that it is full`() {
        theShopHasIt()
        aboutTheApp()
        tap(NOW)
        sees("The phone is installing it.")
        screen.runOnUiThread { installer.says(No.NO_ROOM) }
        sees("not enough room")
    }

    @Test
    fun `a version that no longer works with the shop can update itself too`() {
        theShopHasIt()
        newestIs(NEXT, oldest = NEXT)
        start()
        sees("This app is too old")
        sees("Open the website")
        tap(NOW)
        sees("The phone is installing it.")
        assertEquals("the new app" to 11L, installer.given)
    }

    @Test
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun `the page of a version that is too old is as light as the others`() {
        newestIs(NEXT, oldest = NEXT)
        start()
        val title = screen.onNodeWithText("This app is too old").captureToImage().toPixelMap()
        assertEquals(Colours.cream, title[0, 0])
    }

    @Test
    @Config(sdk = [OLDEST])
    fun `also on the oldest Android`() {
        theShopHasIt()
        aboutTheApp()
        tap(NOW)
        sees("The phone is installing it.")
        assertEquals("the new app" to 11L, installer.given)
    }
}
