package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.serializer

/** What the shop sends to a phone. It goes through Google, so it says only what happened to which order. */
data class PhoneMessage(val kind: String, val number: String, val orderId: String?) {
    companion object {
        /** Null: not a message for a buyer. */
        fun of(data: Map<String, String>): PhoneMessage? {
            val kind = data["kind"]?.takeIf { it.startsWith("buyer.") } ?: return null
            return PhoneMessage(kind, data["number"] ?: return null, data["order_id"])
        }
    }
}

@Serializable
data class PhoneRegistration(val installationId: String)

/** The service that wakes the app when the shop has a message for this phone (Firebase.kt). */
interface Courier {
    /** Whether it can work here at all. */
    val there: Boolean

    /** Its name for this phone goes to [PhoneNews.registered], every time. */
    fun register()

    fun unregister()
}

/** The phone's own list of notifications (ui/news/PhoneNotes.kt). */
interface NoteBoard {
    /** Whether Android lets this app show any. */
    val allowed: Boolean

    /** [secret]: without saying which order. */
    fun show(message: PhoneMessage, secret: Boolean)

    fun clear()
}

/** Order messages on this phone, also while the app is closed (ADR 0051). They are off until the
 *  buyer turns them on, and off again when that buyer signs out. */
class PhoneNews(
    private val courier: Courier,
    private val board: NoteBoard,
    private val prefs: Prefs,
    private val api: Api,
    private val scope: CoroutineScope,
) {
    private var wanted by mutableStateOf(prefs.phoneNews)
    private var allowed by mutableStateOf(board.allowed)
    private var signedIn = false

    val possible: Boolean get() = courier.there
    val on: Boolean get() = possible && wanted && allowed

    /** The buyer wants them, and Android doesn't. */
    val blocked: Boolean get() = possible && wanted && !allowed

    fun startOver(signedIn: Boolean) {
        this.signedIn = signedIn
        if (signedIn) return register()
        set(false)
        board.clear()
    }

    fun set(on: Boolean) {
        val before = this.on
        if (possible && wanted && !on) courier.unregister()
        wanted = on
        prefs.phoneNews = on
        allowed = board.allowed
        if (!before) register()
    }

    /** The buyer can have changed what Android allows. */
    fun lookAgain() = set(wanted)

    /** At every start too: that is how the shop hears of a new name for this phone. */
    private fun register() {
        if (signedIn && on) courier.register()
    }

    fun registered(name: String) {
        if (!signedIn || !on) return
        scope.launch {
            try {
                api.send(Unit.serializer(), "PUT", "/notifications/phone", PhoneRegistration(name))
            } catch (e: IOException) {
                Log.i("PhoneNews", "The shop doesn't know this phone yet: ${e.message}") // the next start tries again
            }
        }
    }

    /** [secret]: account and orders are locked, so the phone's list must not tell either. */
    fun arrived(message: PhoneMessage, secret: Boolean) {
        if (signedIn && on) board.show(message, secret)
    }
}
