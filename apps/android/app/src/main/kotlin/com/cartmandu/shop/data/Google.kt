package com.cartmandu.shop.data

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import java.io.IOException
import kotlinx.serialization.Serializable

/** The website's id at Google, for which the token is made out: the server takes no other. [android]:
 *  whether Google knows this app too. */
@Serializable
data class GoogleConfig(val clientId: String? = null, val android: Boolean = false)

@Serializable
data class GoogleSignIn(val credential: String)

@Serializable
data class GoogleSignedIn(val user: User)

/** This phone has no Google services, or they could not help. */
class NoGoogle(cause: Exception) : IOException("Google sign-in failed: ${cause.message}", cause)

/** Google's own window, in which the buyer picks one of the phone's accounts. */
interface GoogleWindow {
    /** Proof of who they are, for the server. Null when they closed the window. */
    suspend fun token(here: Context, clientId: String): String?

    /** Somebody signed out: Google must ask again. */
    suspend fun forget()
}

class PhonesGoogle(context: Context) : GoogleWindow {
    private val manager by lazy { CredentialManager.create(context) }

    // Without an account on the phone Google's window offers to add one, so that is no case of its own.
    @SuppressLint("CredentialManagerMisuse")
    override suspend fun token(here: Context, clientId: String): String? {
        val button = GetSignInWithGoogleOption.Builder(clientId).build()
        return try {
            val answer = manager.getCredential(here, GetCredentialRequest.Builder().addCredentialOption(button).build())
            GoogleIdTokenCredential.createFrom(answer.credential.data).idToken
        } catch (e: GetCredentialCancellationException) {
            Log.i("Google", "Closed: ${e.message}")
            null
        } catch (e: GetCredentialException) {
            throw NoGoogle(e)
        } catch (e: GoogleIdTokenParsingException) {
            throw NoGoogle(e)
        }
    }

    override suspend fun forget() {
        try {
            manager.clearCredentialState(ClearCredentialStateRequest())
        } catch (e: ClearCredentialException) {
            Log.i("Google", "Nothing to forget: ${e.message}") // also on a phone without Google
        }
    }
}
