package com.cartmandu.shop.data

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.IntentSender
import android.content.pm.PackageInstaller
import android.content.pm.PackageInstaller.SessionParams
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import java.io.IOException
import java.io.InputStream

/** Android's own installer. */
class PhoneInstaller(private val context: Context) : Installer {
    private val phone get() = context.packageManager.packageInstaller

    /** Before Android 8 there is one switch for all apps, and Android itself speaks of it. */
    override val allowed: Boolean
        get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.O || context.packageManager.canRequestPackageInstalls()

    override fun install(size: Long, app: InputStream, onAnswer: (Answer) -> Unit) {
        phone.mySessions.forEach { phone.abandonSession(it.sessionId) } // what an earlier try left behind
        val id = room { phone.createSession(newVersion(size)) }
        phone.openSession(id).use { session ->
            try {
                room { session.openWrite("app", 0, size) }.use { place ->
                    app.copyTo(place)
                    session.fsync(place)
                }
                session.commit(answersTo(id, onAnswer))
            } catch (e: IOException) {
                session.abandon()
                throw e
            }
        }
    }

    private fun newVersion(size: Long) = SessionParams(SessionParams.MODE_FULL_INSTALL).apply {
        setAppPackageName(context.packageName)
        setSize(size)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // The owner has tapped the button. Whether Android asks once more is up to Android.
            setRequireUserAction(SessionParams.USER_ACTION_NOT_REQUIRED)
        }
    }

    /** Android sets the room aside before anything is written. On a phone of a company or a child it can
     *  also refuse any new app. */
    private fun <T> room(what: () -> T): T = try {
        what()
    } catch (e: IOException) {
        Log.w(TAG, "No room", e)
        throw NotInstalled(Answer.No.NO_ROOM)
    } catch (e: SecurityException) {
        Log.w(TAG, "Not on this phone", e)
        throw NotInstalled(Answer.No.UNFIT)
    }

    private fun answersTo(id: Int, onAnswer: (Answer) -> Unit): IntentSender {
        val name = "${context.packageName}.INSTALLED"
        val ear = object : BroadcastReceiver() {
            override fun onReceive(here: Context, said: Intent) {
                if (said.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, NONE) != id) return
                val answer = read(said) ?: return
                if (answer is Answer.No) context.unregisterReceiver(this)
                onAnswer(answer)
            }
        }
        ContextCompat.registerReceiver(context, ear, IntentFilter(name), ContextCompat.RECEIVER_NOT_EXPORTED)
        // Android writes its answer into it, so it can't be fixed. It only ever reaches this app.
        val open = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val letter = Intent(name).setPackage(context.packageName)
        return PendingIntent.getBroadcast(context, id, letter, PendingIntent.FLAG_UPDATE_CURRENT or open).intentSender
    }

    /** Null for a yes: Android closes the app, and the new one takes over. */
    private fun read(said: Intent): Answer? {
        val status = said.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        if (status == PackageInstaller.STATUS_SUCCESS) return null
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            val window = IntentCompat.getParcelableExtra(said, Intent.EXTRA_INTENT, Intent::class.java) ?: return Answer.No.UNFIT
            return Answer.Ask { context.startActivity(window.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }
        Log.w(TAG, "Not installed: $status ${said.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)}")
        return when (status) {
            PackageInstaller.STATUS_FAILURE_ABORTED -> Answer.No.STOPPED
            PackageInstaller.STATUS_FAILURE_STORAGE -> Answer.No.NO_ROOM
            else -> Answer.No.UNFIT
        }
    }

    private companion object {
        const val TAG = "PhoneInstaller"
        const val NONE = -1
    }
}
