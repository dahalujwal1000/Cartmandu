package com.cartmandu.shop.ui.account

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.PASSWORD_LENGTH
import com.cartmandu.shop.rules.isMobile
import com.cartmandu.shop.rules.plainPhone
import com.cartmandu.shop.rules.wholeName
import com.cartmandu.shop.texts.signInProblem
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

const val CODE_LENGTH = 6
private const val SECOND_MS = 1_000L
private const val PHONE_LENGTH = 10
private val EMAIL = Regex("[^\\s@]+@[^\\s@]+\\.[^\\s@]+")

enum class Way { PHONE, EMAIL, REGISTER }

/** The steps with a mobile number: the number, the code, and a name when the number is new. */
enum class PhoneStep { NUMBER, CODE, NAME }

enum class Box { PHONE, CODE, EMAIL, PASSWORD, NAME }

/** Signing in, or a new account. The session itself is in data/Session.kt. When Android closes the app while
 *  the buyer looks up the code, everything that they typed is still there, except the code and the password. */
@OptIn(SavedStateHandleSaveableApi::class)
class SignInModel(shop: ShopContainer, kept: SavedStateHandle) : ViewModel() {
    private val session = shop.session
    private val google = shop.google
    val task = Task(viewModelScope)

    /** Email first: in this demo no SMS is sent, so a code never reaches a phone. */
    var way by kept.saveable { mutableStateOf(Way.EMAIL) }
        private set
    var step by kept.saveable { mutableStateOf(PhoneStep.NUMBER) }
        private set
    var phone by kept.saveable { mutableStateOf("") }
        private set
    var code by mutableStateOf("")
        private set
    var email by kept.saveable { mutableStateOf("") }
        private set
    var password by mutableStateOf("")
        private set
    var name by kept.saveable { mutableStateOf("") }
        private set

    /** The key of the text under a field that is not right. */
    var wrong by mutableStateOf<Map<Box, String>>(emptyMap())
        private set

    /** Seconds until another code can be asked for. */
    var wait by mutableIntStateOf(0)
        private set
    private var clock: Job? = null

    init {
        // The name goes out together with the code, which has to be typed once more.
        if (step == PhoneStep.NAME) step = PhoneStep.CODE
    }

    fun go(next: Way) {
        way = next
        wrong = emptyMap()
        step = PhoneStep.NUMBER
    }

    fun type(box: Box, text: String) {
        when (box) {
            Box.PHONE -> phone = plainPhone(text).filter(Char::isDigit).take(PHONE_LENGTH)
            Box.CODE -> code = text.filter(Char::isDigit).take(CODE_LENGTH)
            Box.EMAIL -> email = text
            Box.PASSWORD -> if (text == password) return else password = text
            Box.NAME -> name = text
        }
        wrong = wrong - box
        // The sixth digit is the last thing to do.
        if (box == Box.CODE && code.length == CODE_LENGTH) enterCode()
    }

    fun sendCode() {
        if (!isMobile(phone)) {
            wrong = mapOf(Box.PHONE to "auth.panel.phoneError")
            return
        }
        val place = if (step == PhoneStep.NUMBER) Box.PHONE else Box.CODE
        trying(place, unknown = "auth.panel.sendFailed") {
            countDown(session.sendCode(phone))
            code = ""
            step = PhoneStep.CODE
        }
    }

    private fun countDown(seconds: Int) {
        wait = seconds
        clock?.cancel()
        clock = viewModelScope.launch {
            while (wait > 0) {
                delay(SECOND_MS)
                wait--
            }
        }
    }

    fun enterCode() {
        if (code.length < CODE_LENGTH) {
            wrong = mapOf(Box.CODE to "auth.panel.otpIncomplete")
            return
        }
        verify(null)
    }

    fun enterName() {
        val whole = nameOrWrong() ?: return
        verify(whole)
    }

    private fun verify(fullName: String?) = task.start {
        try {
            session.signIn(phone, code, fullName)
        } catch (e: Refused) {
            if (e.code == "name_required") {
                step = PhoneStep.NAME
                return@start
            }
            step = PhoneStep.CODE
            code = ""
            wrong = mapOf(Box.CODE to if (e.code == "code_invalid") "auth.panel.otpError" else signInProblem(e))
        }
    }

    fun otherNumber() {
        step = PhoneStep.NUMBER
        wrong = emptyMap()
    }

    fun enterPassword() {
        wrong = buildMap {
            if (!EMAIL.matches(email.trim())) put(Box.EMAIL, "auth.panel.emailError")
            if (password.isEmpty()) put(Box.PASSWORD, "auth.panel.passwordRequired")
        }
        if (wrong.isEmpty()) trying(Box.PASSWORD) { session.signIn(email.trim(), password) }
    }

    /** [here]: the window over which Google opens its own. */
    fun withGoogle(here: Context, clientId: String) {
        wrong = emptyMap()
        task.start { google.token(here, clientId)?.let { session.signInWithGoogle(it) } }
    }

    fun register() {
        val whole = nameOrWrong()
        wrong = buildMap {
            if (whole == null) put(Box.NAME, "auth.validation.fullName")
            if (!EMAIL.matches(email.trim())) put(Box.EMAIL, "auth.validation.email")
            if (password.length !in PASSWORD_LENGTH) put(Box.PASSWORD, "auth.validation.passwordLength")
        }
        if (whole == null || wrong.isNotEmpty()) return
        trying(Box.PASSWORD) {
            try {
                session.register(whole, email.trim(), password)
            } catch (e: Refused) {
                if (e.code != "email_taken") throw e
                wrong = mapOf(Box.EMAIL to signInProblem(e))
            }
        }
    }

    private fun nameOrWrong(): String? =
        wholeName(name).also { if (it == null) wrong = mapOf(Box.NAME to "auth.validation.fullName") }

    /** A refusal is said under the field at [place]. Everything else stays with the [task]. */
    private fun trying(place: Box, unknown: String = "auth.errors.generic", what: suspend () -> Unit) = task.start {
        try {
            what()
        } catch (e: Refused) {
            // An account that needs a second step is an admin's.
            val words = if (e.code.startsWith("two_factor")) "app.staff" else signInProblem(e)
            wrong = mapOf(place to if (words == "auth.errors.generic") unknown else words)
        }
    }
}
