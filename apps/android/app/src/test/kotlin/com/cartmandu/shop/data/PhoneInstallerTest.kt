package com.cartmandu.shop.data

import android.app.Application
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Looper
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.data.Answer.No
import java.io.IOException
import java.io.InputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** What Android says about an app that it was handed, in this app's own words. */
@RunWith(RobolectricTestRunner::class)
class PhoneInstallerTest {
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val android = context.packageManager.packageInstaller
    private val phone = PhoneInstaller(context)
    private val answers = mutableListOf<Answer>()
    private val begun = mutableListOf<Int>()

    private fun hand(app: InputStream = "the new app".byteInputStream()) {
        android.registerSessionCallback(
            object : PackageInstaller.SessionCallback() {
                override fun onCreated(id: Int) {
                    begun += id
                }

                override fun onBadgingChanged(id: Int) = Unit

                override fun onActiveChanged(id: Int, active: Boolean) = Unit

                override fun onProgressChanged(id: Int, progress: Float) = Unit

                override fun onFinished(id: Int, success: Boolean) = Unit
            },
        )
        phone.install(11, app) { answers += it }
        shadowOf(Looper.getMainLooper()).idle()
    }

    private fun says(status: Int, about: Int = begun.last(), window: Intent? = null) {
        val answer = Intent("${context.packageName}.INSTALLED").setPackage(context.packageName)
            .putExtra(PackageInstaller.EXTRA_SESSION_ID, about)
            .putExtra(PackageInstaller.EXTRA_STATUS, status)
        window?.let { answer.putExtra(Intent.EXTRA_INTENT, it) }
        context.sendBroadcast(answer)
        shadowOf(Looper.getMainLooper()).idle()
    }

    @Test
    fun `its reasons for a no become ours`() {
        val reasons = mapOf(
            PackageInstaller.STATUS_FAILURE_ABORTED to No.STOPPED,
            PackageInstaller.STATUS_FAILURE_STORAGE to No.NO_ROOM,
            PackageInstaller.STATUS_FAILURE_CONFLICT to No.UNFIT,
            PackageInstaller.STATUS_FAILURE_INVALID to No.UNFIT,
            PackageInstaller.STATUS_FAILURE_BLOCKED to No.UNFIT,
            PackageInstaller.STATUS_FAILURE to No.UNFIT,
        )
        for (status in reasons.keys) {
            hand()
            says(status)
        }
        assertEquals(reasons.values.toList(), answers)
    }

    @Test
    fun `its question opens in its own window`() {
        hand()
        says(PackageInstaller.STATUS_PENDING_USER_ACTION, window = Intent("android's question"))
        (answers.single() as Answer.Ask).open()
        assertEquals("android's question", shadowOf(context).nextStartedActivity.action)
        // The owner's no still arrives after that.
        says(PackageInstaller.STATUS_FAILURE_ABORTED)
        assertEquals(No.STOPPED, answers.last())
    }

    @Test
    fun `a yes needs no words, and an answer about an older try is none`() {
        hand()
        says(PackageInstaller.STATUS_SUCCESS)
        says(PackageInstaller.STATUS_FAILURE, about = begun.last() + 1)
        assertEquals(emptyList<Answer>(), answers)
    }

    @Test
    fun `half an app is taken back, and what an earlier try left behind goes away`() {
        val breaksOff = object : InputStream() {
            override fun read(): Int = throw IOException("cut off")
        }
        val why = assertThrows(IOException::class.java) { hand(breaksOff) }
        assertEquals("cut off", why.message)
        assertEquals(emptyList<Int>(), android.mySessions.map { it.sessionId })

        val left = android.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL))
        hand()
        assertFalse(left in android.mySessions.map { it.sessionId })
    }

    @Test
    fun `the owner allows it in the settings`() {
        shadowOf(context.packageManager).setCanRequestPackageInstalls(false)
        assertFalse(phone.allowed)
        shadowOf(context.packageManager).setCanRequestPackageInstalls(true)
        assertTrue(phone.allowed)
    }

    @Test
    @Config(sdk = [24])
    fun `the oldest Android has one switch for all apps, and asks itself`() {
        assertTrue(phone.allowed)
        // A real phone gives an app its own permission by itself.
        shadowOf(context).grantPermissions("${context.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION")
        hand()
        says(PackageInstaller.STATUS_FAILURE_ABORTED)
        assertEquals(listOf<Answer>(No.STOPPED), answers)
    }
}
