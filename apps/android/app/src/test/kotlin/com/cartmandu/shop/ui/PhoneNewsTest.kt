package com.cartmandu.shop.ui

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.rules.Language
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

private const val SWITCH = "Messages on this phone"

/** Order messages that come while the app is closed. */
class PhoneNewsTest : ScreenTest() {
    private val app = ApplicationProvider.getApplicationContext<Application>()
    private val phone = shadowOf(app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
    private val news get() = shop.phoneNews
    private val shown: List<Notification> get() = phone.allNotifications

    @Before
    fun hasGoogle() {
        courier.there = true
    }

    private fun arrives(kind: String, number: String = "CM-001001-1", orderId: String? = "o1") = runBlocking {
        shop.messageArrived(mapOf("kind" to kind, "number" to number) + listOfNotNull(orderId?.let { "order_id" to it }))
    }

    private fun turnedOn() {
        signedIn()
        news.set(true)
    }

    private fun placed() = screen.runOnIdle { nav.navigate(Route.Thanks("CM-001001", listOf("CM-001001-1"))) }

    private fun title(note: Notification) = note.extras.getCharSequence(Notification.EXTRA_TITLE).toString()

    private fun words(note: Notification) = note.extras.getCharSequence(Notification.EXTRA_TEXT).toString()

    @Test
    fun `after an order the buyer can let this phone tell them`() {
        signedIn()
        start()
        placed()
        assertEquals("nothing before they said so", 0, courier.registered)
        tap("Turn on messages")
        sees("This phone now tells you when something happens to your order.")
        assertEquals(1, courier.registered)
        news.registered("phone-1")
        until("the shop knows the phone") {
            fake.account.sent.contains("""PUT /notifications/phone {"installation_id":"phone-1"}""")
        }
    }

    @Test
    fun `neither a guest nor a phone without Google's services is offered messages`() {
        start()
        placed()
        sees("CM-001001-1")
        seesNot("Turn on messages")
        courier.there = false
        openShop()
        signedIn()
        placed()
        sees("CM-001001-1")
        seesNot("Turn on messages")
    }

    @Test
    fun `the switch is in the settings, and off means off`() {
        signedIn()
        start()
        tap("Account")
        tap("Notification settings")
        val switch = screen.onNode(hasText(SWITCH) and isToggleable())
        sees(SWITCH)
        switch.assertIsOff()
        tap(SWITCH)
        switch.assertIsOn()
        tap(SWITCH)
        switch.assertIsOff()
        assertEquals(1, courier.unregistered)
        arrives("buyer.order_shipped")
        news.registered("phone-1")
        screen.waitForIdle()
        assertEquals("a late one", 0, shown.size)
        assertFalse(fake.account.sent.any { "phone-1" in it })
    }

    @Test
    @Config(sdk = [OLDEST, USUAL])
    fun `a message says what happened, and a tap opens the order`() {
        turnedOn()
        arrives("buyer.order_shipped")
        val note = shown.single()
        assertEquals("Order on its way", title(note))
        assertEquals("Order CM-001001-1 is on its way. You get your delivery code when the rider arrives.", words(note))
        val tapped = shadowOf(note.contentIntent).savedIntent
        assertEquals("${shop.api.shop}/orders/o1", tapped.dataString)
        assertEquals("com.cartmandu.shop.MainActivity", tapped.component?.className)
    }

    @Test
    fun `the next message about an order takes the place of the last`() {
        turnedOn()
        arrives("buyer.order_confirmed")
        arrives("buyer.order_shipped")
        arrives("buyer.order_confirmed", number = "CM-002002-1", orderId = "o2")
        assertEquals(setOf("Order on its way", "Order confirmed"), shown.map(::title).toSet())
        assertEquals(2, shown.size)
    }

    @Test
    fun `speaks the language of the app, and knows what to do with news it doesn't know`() {
        turnedOn()
        shop.prefs.language = Language.NE
        arrives("buyer.order_shipped")
        assertEquals("अर्डर बाटोमा छ", title(shown.single()))
        shop.prefs.language = Language.EN
        arrives("buyer.something_new")
        assertEquals("Cartmandu", title(shown.single()))
        assertEquals("Order CM-001001-1 was updated.", words(shown.single()))
    }

    @Test
    fun `news without an order opens the list`() {
        turnedOn()
        arrives("buyer.complaint_answered", number = "CC-000001", orderId = null)
        assertEquals("Cartmandu answered your complaint CC-000001.", words(shown.single()))
        assertEquals("${shop.api.shop}/notifications", shadowOf(shown.single().contentIntent).savedIntent.dataString)
    }

    @Test
    fun `what is not a message for a buyer is not shown`() {
        turnedOn()
        arrives("seller.new_order")
        runBlocking { shop.messageArrived(mapOf("kind" to "buyer.order_shipped")) }
        runBlocking { shop.messageArrived(emptyMap()) }
        assertEquals(0, shown.size)
    }

    @Test
    fun `with the lock on, the message says nothing about the order`() {
        turnedOn()
        shop.lock.set(true)
        arrives("buyer.order_shipped")
        assertEquals("Cartmandu", title(shown.single()))
        assertEquals("There is news about your order.", words(shown.single()))
    }

    @Test
    @Config(sdk = [OLDEST, USUAL])
    fun `says so when Android blocks them, and starts once they are allowed`() {
        phone.setNotificationsEnabled(false)
        shadowOf(app).grantPermissions("android.permission.POST_NOTIFICATIONS")
        signedIn()
        start()
        placed()
        tap("Turn on messages")
        sees("Android blocks messages from this app.")
        assertEquals(0, courier.registered)
        phone.setNotificationsEnabled(true)
        screen.runOnIdle { news.lookAgain() }
        sees("This phone now tells you when something happens to your order.")
        assertEquals(1, courier.registered)
    }

    @Test
    fun `does not speak of blocking while Android still asks`() {
        phone.setNotificationsEnabled(false)
        signedIn()
        start()
        placed()
        tap("Turn on messages")
        screen.waitForIdle()
        seesNot("Android blocks messages from this app.")
        sees("Should this phone tell you")
    }

    @Test
    fun `goes on when the app is opened again`() {
        turnedOn()
        openShop()
        start()
        until("registered again") { courier.registered == 2 }
        assertTrue(news.on)
    }

    @Test
    fun `signing out also works when the new version was built without Firebase`() {
        turnedOn()
        courier.there = false
        openShop()
        start()
        until("the phone knows who is there") { shop.session.known }
        runBlocking { shop.session.signOut() }
        until("signed out") { shop.session.user == null }
        assertEquals("there is nothing to end", 0, courier.unregistered)
        assertFalse(shop.prefs.phoneNews)
    }

    @Test
    fun `signing out ends them and takes the last ones away`() {
        turnedOn()
        arrives("buyer.order_shipped")
        runBlocking { shop.session.signOut() }
        until("signed out") { shop.session.user == null }
        assertEquals(1, courier.unregistered)
        assertEquals(0, shown.size)
        arrives("buyer.order_delivered")
        assertEquals(0, shown.size)
        signedIn()
        assertFalse("the next one is asked again", news.on)
    }

    @Test
    fun `a message counts at once in the open app`() {
        turnedOn()
        start()
        fake.account.tell("buyer.order_shipped")
        assertEquals(0, shop.news.unread)
        arrives("buyer.order_shipped")
        until("one new") { shop.news.unread == 1 }
    }
}
