package com.cartmandu.shop.ui

import android.app.Application
import android.content.Context
import android.os.Looper
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.setContent
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.SoftwareKeyboardController
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ComposeUiTestConfig
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToIndexAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.core.net.toUri
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.navigation.NavHostController
import androidx.navigation.compose.rememberNavController
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.FakeShop
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Courier
import com.cartmandu.shop.data.GoogleWindow
import com.cartmandu.shop.data.Vault
import com.cartmandu.shop.testKey
import com.cartmandu.shop.ui.parts.LocalAsk
import com.cartmandu.shop.ui.theme.ShopTheme
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.SocketEffect
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

/** Whoever holds the phone: their finger is the [right] one, or not. */
class FakeFinger {
    var right = true
    var asked = 0

    fun ask(words: String, onRight: () -> Unit) {
        check(words.isNotEmpty())
        asked++
        if (right) onRight()
    }
}

/** Google's window, in which the buyer picks an account. */
class FakeGoogle : GoogleWindow {
    var answer: () -> String? = { "a token from Google for Asha" }
    var forgotten = 0

    override suspend fun token(here: Context, clientId: String): String? {
        assertEquals("client-1", clientId)
        return answer()
    }

    override suspend fun forget() {
        forgotten++
    }
}

/** Brings messages to a phone. Most phones in these tests have no such service. */
class FakeCourier : Courier {
    override var there = false
    var registered = 0
    var unregistered = 0

    override fun register() {
        registered++
    }

    override fun unregister() {
        unregistered++
    }
}

/** The phone's print window: what it was given, or a phone without one. */
class FakePrinter : Printer {
    var there = true
    val printed = mutableListOf<Pair<String, String>>()

    override fun print(context: Context, name: String, page: String): Boolean {
        if (there) printed += name to page
        return there
    }
}

/** Counts how often the phone made itself felt. */
class FakeTouch : HapticFeedback {
    val felt = mutableListOf<HapticFeedbackType>()

    override fun performHapticFeedback(hapticFeedbackType: HapticFeedbackType) {
        felt += hapticFeedbackType
    }
}

/** Counts how often the app put the keyboard away. */
class FakeKeyboard : SoftwareKeyboardController {
    var hidden = 0

    override fun show() = Unit

    override fun hide() {
        hidden++
    }
}

/** The app from its start until it is closed. What its screens know by then goes with it. */
private class Life(val shop: ShopContainer, val number: Int) : ViewModelStoreOwner {
    override val viewModelStore = ViewModelStore()
}

/** The oldest Android that the app works on, 7.0. For the few tests that matter there as well. */
const val OLDEST = 24

/** The one that all tests use (robolectric.properties). */
const val USUAL = 34

/** The whole app in front of a small shop: what a buyer taps, and what is on the screen then. */
@RunWith(RobolectricTestRunner::class)
@Config(qualifiers = "w412dp-h915dp-xhdpi")
abstract class ScreenTest {
    /** 0 when the phone is set to "Remove animations". */
    protected var animations = 1f

    @get:Rule
    val screen = createAndroidComposeRule<ComponentActivity>(
        ComposeUiTestConfig(
            effectContext = object : MotionDurationScale {
                override val scaleFactor get() = animations
            },
        ),
    )
    protected val fake = FakeShop()
    private val life = mutableStateOf<Life?>(null)
    protected val shop: ShopContainer get() = checkNotNull(life.value).shop
    protected lateinit var nav: NavHostController
    protected lateinit var pages: Pages
    protected val finger = FakeFinger()
    protected val google = FakeGoogle()
    protected val courier = FakeCourier()
    protected val printer = FakePrinter()
    protected val touch = FakeTouch()
    protected val keyboard = FakeKeyboard()
    protected val photos = FakePhotos()
    protected val installer = FakeInstaller()

    /** The tests that pick photos do without Android's other questions, such as for messages. */
    protected open val picksPhotos = false

    @Before
    fun open() {
        ApplicationProvider.getApplicationContext<Application>().registerActivityLifecycleCallbacks(AsBytes)
        fake.server.start()
        openShop()
    }

    @After
    fun close() = fake.server.close()

    /** Also a second time, like an app that was closed, and is opened anew. */
    protected fun openShop() = open((life.value?.number ?: 0) + 1)

    private fun open(number: Int) {
        life.value?.viewModelStore?.clear()
        val context = ApplicationProvider.getApplicationContext<Context>()
        val address = fake.server.url("/").toString().trimEnd('/')
        val shop = ShopContainer(
            context, address, OkHttpClient(), Vault(context, ::testKey),
            google = google, courier = courier, phonePhotos = photos, installer = installer,
        )
        life.value = Life(shop, number)
    }

    /** Android has closed the app in the background, to save memory. Now the buyer is back in it: the
     *  screens start anew, with no more than what they gave the phone to keep. */
    protected fun closedByAndroid() {
        screen.waitForIdle()
        screen.activityRule.scenario.recreate()
        open(checkNotNull(life.value).number)
        draw()
    }

    /** Asha Rai is signed in already when the app opens. */
    protected fun signedIn() {
        // First the phone has to look who was here before.
        while (!shop.session.known) shadowOf(Looper.getMainLooper()).idleFor(LOOK_MS, TimeUnit.MILLISECONDS)
        runBlocking { shop.session.signIn("asha@example.com", "right-words") }
    }

    protected fun start(link: String? = null) {
        draw()
        if (link != null) follow(link)
    }

    /** Only here: what a screen has saved is found again by the place in the code that drew it. */
    private fun draw() {
        screen.activity.setContent { App() }
        screen.waitForIdle()
    }

    @Composable
    private fun App() {
        val life = checkNotNull(life.value)
        key(life.number) {
            val language = shop.prefs.language
            CompositionLocalProvider(
                LocalShop provides shop,
                LocalViewModelStoreOwner provides life,
                LocalAsk provides finger::ask,
                LocalHapticFeedback provides touch,
                LocalPrinter provides printer,
                LocalSoftwareKeyboardController provides keyboard,
                LocalActivityResultRegistryOwner provides if (picksPhotos) photos else LocalActivityResultRegistryOwner.current!!,
            ) {
                ShopTheme(remember(language) { shop.texts(language) }) {
                    nav = rememberNavController()
                    pages = rememberPages()
                    AppFrame(remember { Channel() }, nav, pages)
                }
            }
        }
    }

    protected fun follow(link: String) = screen.runOnIdle { openLink(nav, "${shop.api.shop}$link".toUri()) }

    /** The app was closed, and is opened with a link. */
    protected fun reopen(link: String) {
        openShop()
        follow(link)
    }

    /** The shop can't be reached any more, like in a lift. */
    protected fun cutOff() {
        fake.instead["/"] = { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }
    }

    /** The same, and the app knows it. An answer that was on its way before the cut says for a moment that
     *  the shop is there, which is right. So this waits until [what] shows, and doesn't look only once. */
    protected fun cutOffUntil(what: String, so: () -> Boolean) {
        cutOff()
        until(what) {
            if (!shop.net.offline) shop.net.lost()
            so()
        }
    }

    protected fun until(what: String, so: () -> Boolean) = screen.waitUntil(what, WAIT_MS) {
        screen.waitForIdle() // the app does its work on the same thread as this test
        so()
    }

    /** For what must not happen: an answer that is on its way has come by then. */
    protected fun later(ms: Long) {
        val then = System.currentTimeMillis() + ms
        until("$ms ms later") { System.currentTimeMillis() >= then }
    }

    protected fun sees(text: String) = until("\"$text\" on the screen") {
        screen.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
    }

    protected fun seesNot(text: String) = until("no \"$text\" on the screen") {
        screen.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isEmpty()
    }

    /** Everything on the screen that has [part] in it, from top to bottom. */
    protected fun texts(part: String): List<String> =
        screen.onAllNodesWithText(part, substring = true).fetchSemanticsNodes().map {
            it.config[SemanticsProperties.Text].joinToString(" ")
        }

    protected fun tap(text: String) {
        // A page's title can have the same words as its button, and a grey button still waits for something.
        val button = hasText(text) and hasClickAction() and isEnabled()
        until("\"$text\" to tap") { screen.onAllNodes(button).fetchSemanticsNodes().isNotEmpty() }
        inView(screen.onAllNodes(button).onFirst()).performClick()
    }

    private fun inView(node: SemanticsNodeInteraction) = if (node.isDisplayed()) node else node.performScrollTo()

    /** In a page that scrolls as a whole, not as a list. */
    protected fun reach(text: String) {
        sees(text)
        screen.onAllNodesWithText(text, substring = true).onFirst().performScrollTo()
    }

    protected fun type(field: String, words: String) {
        sees(field)
        inView(screen.onNode(hasText(field) and hasSetTextAction())).performTextReplacement(words)
    }

    /** In a list. What is looked for may still be on its way from the server. */
    protected fun scrollTo(text: String) = until("\"$text\" in the list") {
        try {
            screen.onAllNodes(hasScrollToIndexAction()).onFirst().performScrollToNode(hasText(text, substring = true))
            true
        } catch (_: AssertionError) {
            false
        }
    }

    private companion object {
        const val WAIT_MS = 8_000L
        const val LOOK_MS = 10L
    }
}
