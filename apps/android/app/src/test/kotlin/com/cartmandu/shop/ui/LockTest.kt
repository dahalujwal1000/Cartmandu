package com.cartmandu.shop.ui

import android.app.KeyguardManager
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.order
import org.junit.Assert.assertEquals
import org.junit.Test
import org.robolectric.Shadows.shadowOf

private const val SWITCH = "Fingerprint lock"

class LockTest : ScreenTest() {
    private fun phoneHasLock(so: Boolean) {
        val keyguard = ApplicationProvider.getApplicationContext<android.app.Application>().getSystemService(KeyguardManager::class.java)
        shadowOf(keyguard).setIsDeviceSecure(so)
    }

    private fun switch() = screen.onNode(hasText(SWITCH) and isToggleable())

    /** Asha closed the app with the lock on, and opens it again. */
    private fun locked() {
        phoneHasLock(true)
        fake.till.placed.inAccount = true
        fake.till.placed.all += order("1001", "PLACED", "COD_PENDING", "SHIPPED")
        signedIn()
        shop.lock.set(true)
        start()
        openShop()
        until("signed in") { shop.session.user != null }
    }

    @Test
    fun `asks before orders and account open, and once is enough`() {
        locked()
        finger.right = false
        tap("Orders")
        sees("Use the fingerprint, face or PIN of this phone")
        seesNot("CM-001001-1")
        assertEquals("it asks by itself", 1, finger.asked)

        finger.right = true
        tap("Unlock")
        sees("CM-001001-1")
        tap("Account")
        sees("Hi, Asha Rai")
        assertEquals(2, finger.asked)
    }

    @Test
    fun `shopping needs no finger`() {
        locked()
        finger.right = false
        sees("Khukuri")
        tap("Cart")
        sees("Your cart")
        assertEquals(0, finger.asked)
    }

    @Test
    fun `a link to an order is locked too, and signing out ends the lock`() {
        locked()
        finger.right = false
        follow("/orders/1001")
        sees("Use the fingerprint, face or PIN of this phone")
        seesNot("CM-001001-1")

        tap("Sign out")

        until("signed out, and no lock") { shop.session.user == null && !shop.lock.on }
        seesNot("CM-001001-1")
    }

    /** Asha was at something when Android closed the app. Whoever opens it now can only sign out. */
    private fun leftBehind(what: () -> Unit) {
        phoneHasLock(true)
        signedIn()
        shop.lock.set(true)
        what()
        finger.right = false
        closedByAndroid()
        tap("Sign out")
        until("signed out") { shop.session.user == null }
    }

    @Test
    fun `an address that was typed is not there for the next one at the phone`() {
        leftBehind {
            start("/products/goldstar-032?variant=v-41")
            tap("Buy now")
            type("Nearest landmark (optional)", "Behind the red temple")
        }
        sees("There is nothing to check out")
        signedIn()
        sees("Recipient's name")
        later(300)
        seesNot("Behind the red temple")
    }

    @Test
    fun `nor is half a review`() {
        leftBehind {
            fake.till.placed.all += order("1001", "PLACED", "COMPLETED")
            start("/orders/1001")
            reach("Goldstar 032 Shoes")
            screen.onNodeWithContentDescription("Rate this product: Goldstar 032 Shoes").performScrollTo().performClick()
            type("Your review", "Light and warm")
        }
        signedIn()
        sees("Your rating")
        later(300)
        seesNot("Light and warm")
    }

    @Test
    fun `is switched on and off only by the owner of the phone`() {
        phoneHasLock(true)
        signedIn()
        start()
        tap("Account")
        tap("Password & security")
        sees(SWITCH)
        finger.right = false
        switch().assertIsOff().performClick().assertIsOff()

        finger.right = true
        switch().performClick().assertIsOn()

        finger.right = false
        switch().performClick().assertIsOn()
    }

    @Test
    fun `a phone without a screen lock says what is missing`() {
        phoneHasLock(false)
        signedIn()
        start()
        tap("Account")
        tap("Password & security")
        sees("First set a screen lock in the settings of this phone.")
        switch().assertIsNotEnabled()
    }
}
