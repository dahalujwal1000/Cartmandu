package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

private const val KEPT = "user"
private const val BUYER = "buyer"

/** Sellers, riders and admins do their work on the website. */
class NotABuyer(val role: String) : IOException("This account is a $role's")

/** Who is signed in on this phone. When that is somebody else, or nobody, [makeWay] runs first, while
 *  the screens still show the last one, and [onChange] when they know. */
class Session(
    private val api: Api,
    private val box: TokenBox,
    private val vault: Vault,
    private val prefs: Prefs,
    private val scope: CoroutineScope,
    private val makeWay: suspend (User?) -> Unit,
    private val onChange: (User?) -> Unit,
) {
    /** One change after the other: a session can end while the phone is still looking who was here. */
    private val door = Mutex()

    /** False for the first moment, while the phone is still looking. */
    var known by mutableStateOf(false)
        private set
    var user by mutableStateOf<User?>(null)
        private set

    /** Counts the people at this phone. A screen with somebody's own things is made anew for the next one,
     *  who doesn't get what Android kept of it for the last one either. */
    var turn by mutableIntStateOf(prefs.turn)
        private set

    /** What the phone remembers counts at once; then the server is asked whether it is still so. */
    fun start() = scope.launch {
        val kept = door.withLock {
            val last = withContext(Dispatchers.IO) { vault.read(KEPT)?.let { Json.decodeFromString<User>(it) } }
            val goesOn = withContext(Dispatchers.IO) { box.now.refresh != null }
            // Without the session nothing of that person stays either.
            if (last != null) put(last.takeIf { goesOn }, other = true, nextTurn = !goesOn)
            user
        }
        known = true
        if (kept == null) return@launch
        try {
            renew(api.get(User.serializer(), "/auth/me"))
        } catch (e: IOException) {
            Log.i("Session", "Not checked: ${e.message}") // over() has run if the session has ended
        }
    }

    suspend fun signIn(email: String, password: String) =
        enter(api.send(User.serializer(), "POST", "/auth/login", EmailSignIn(email, password)))

    suspend fun register(name: String, email: String, password: String) =
        enter(api.send(User.serializer(), "POST", "/auth/register", NewAccount(email, password, name)))

    /** Seconds until the next code can be sent. */
    suspend fun sendCode(phone: String): Int =
        api.send(CodeSent.serializer(), "POST", "/auth/otp/request", CodeRequest(phone)).resendAfter

    suspend fun signIn(phone: String, code: String, name: String?) =
        enter(api.send(CodeSignedIn.serializer(), "POST", "/auth/otp/verify", CodeSignIn(phone, code, name)).user)

    /** With the proof from Google's window. */
    suspend fun signInWithGoogle(token: String) =
        enter(api.send(GoogleSignedIn.serializer(), "POST", "/auth/google", GoogleSignIn(token)).user)

    /** The same person, maybe with another name or number. The answer can come when they have already
     *  signed out: then it must not bring them back. */
    suspend fun renew(user: User) = door.withLock { if (user.id == this.user?.id) change(user) }

    /** Goes on when the screen with the button is left. */
    fun leave() {
        scope.launch { signOut() }
    }

    /** Of the account nothing stays: the phone may be in other hands next. A guest who ordered here before
     *  has their orders again, with the code for the rider. */
    suspend fun signOut() {
        end(Tokens::signedOut)
        become(null)
    }

    /** Without internet the phone forgets the session too, and the server's half runs out. */
    private suspend fun end(what: (Tokens) -> Tokens) {
        try {
            api.change(Unit.serializer(), "POST", "/auth/logout")
        } catch (e: IOException) {
            Log.i("Session", "The server was not told: ${e.message}")
        }
        withContext(Dispatchers.IO) { box.change(what) }
    }

    /** The server has ended it: a new password, or 30 days without a visit. Any thread. */
    fun over() {
        scope.launch { become(null) }
    }

    private suspend fun enter(user: User) {
        if (user.role != BUYER) {
            end(Tokens::signedOut)
            throw NotABuyer(user.role)
        }
        become(user)
    }

    private suspend fun become(next: User?) = door.withLock { change(next) }

    private suspend fun change(next: User?) {
        if (next != user) put(next, other = next?.id != user?.id)
    }

    /** [other]: than the screens show. When the app opens that can still be the one from the last time. */
    private suspend fun put(next: User?, other: Boolean, nextTurn: Boolean = other) {
        if (other) makeWay(next)
        if (nextTurn) prefs.turn = ++turn
        user = next
        withContext(Dispatchers.IO) { vault.write(KEPT, next?.let { Json.encodeToString(it) }) }
        if (other) onChange(next)
    }
}
