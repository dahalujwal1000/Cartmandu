package com.cartmandu.shop.ui

import android.app.KeyguardManager
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.performClick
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
