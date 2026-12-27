package com.cartmandu.shop.data

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import com.cartmandu.shop.CartmanduApp
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking

/** Google's free Firebase service. Its settings are not in this repository: app/build.gradle.kts puts
 *  them into the app when they are on the computer that builds it (docs/android.md). */
class Firebase(private val context: Context) : Courier {
    override val there: Boolean by lazy {
        FirebaseApp.getApps(context).isNotEmpty() &&
            GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
    }

    override fun register() {
        FirebaseMessaging.getInstance().register()
            .addOnFailureListener { Log.i("Firebase", "Not registered: ${it.message}") } // the next start tries again
    }

    /** Should it fail, PhoneNews still shows nothing any more. */
    override fun unregister() {
        FirebaseMessaging.getInstance().unregister()
            .addOnFailureListener { Log.i("Firebase", "Still registered: ${it.message}") }
    }
}

/** Android starts this, and with it the app, when a message comes. It has a few seconds. */
@SuppressLint("MissingFirebaseInstanceTokenRefresh") // onRegistered takes the place of onNewToken (AndroidManifest.xml)
class FirebaseMail : FirebaseMessagingService() {
    private val shop get() = (application as CartmanduApp).shop

    override fun onRegistered(installationId: String) = runBlocking(Dispatchers.Main) { shop.phoneNews.registered(installationId) }

    override fun onMessageReceived(message: RemoteMessage) = runBlocking(Dispatchers.Main) { shop.messageArrived(message.data) }
}
