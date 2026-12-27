package com.cartmandu.shop.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class LockTest {
    private val prefs = Prefs(ApplicationProvider.getApplicationContext<Context>())
    private var now = 0L
    private var phoneHasLock = true
    private val lock = lock()

    private fun lock() = Lock(prefs, { phoneHasLock }) { now }

    private fun away(seconds: Long) {
        lock.left()
        now += TimeUnit.SECONDS.toMillis(seconds)
        lock.back()
    }

    @Test
    fun `is off until it is wanted, and then closed at every start`() {
        assertFalse(lock.closed)

        lock.set(true)
        assertFalse("whoever switches it on is there already", lock.closed)

        assertTrue(lock().closed)
    }

    @Test
    fun `stays open for a short look at another app, and closes after a minute`() {
        lock.set(true)

        away(seconds = 50)
        assertFalse(lock.closed)

        away(seconds = 70)
        assertTrue(lock.closed)

        lock.open()
        assertFalse(lock.closed)
    }

    @Test
    fun `a phone without a screen lock has nothing to ask for`() {
        lock.set(true)
        phoneHasLock = false

        assertFalse(lock().on)
        away(seconds = 70)
        assertFalse(lock.closed)
        assertFalse(lock.on)
    }
}
