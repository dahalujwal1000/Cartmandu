package com.cartmandu.shop.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.testKey
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The app's half of apps/api/tests/integration/test_app_session.py. */
@RunWith(RobolectricTestRunner::class)
class SessionTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private var scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val server = MockWebServer()

    /** What the server takes as right, and how it answers when it is asked for a new one. */
    @Volatile private var access = "access-1"

    @Volatile private var renewal = 200

    @Volatile private var role = "buyer"

    /** A question with "late" in its address has arrived, and gets its answer when the test says so. */
    private val asked = CountDownLatch(1)
    private val answered = CountDownLatch(1)

    @Before
    fun start() {
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = answer(request)
        }
        server.start()
    }

    @After
    fun stop() {
        scope.cancel()
        server.close()
    }

    private fun answer(request: RecordedRequest): MockResponse {
        val sent = request.headers["Authorization"]
        if (request.url.queryParameter("late") != null) {
            asked.countDown()
            answered.await(10, TimeUnit.SECONDS)
        }
        val user = """{"id": "u1", "email": "asha@example.com", "full_name": "Asha", "role": "$role"}"""
        return when (request.url.encodedPath.removePrefix("/api/v1")) {
            "/auth/login" -> tokens(user)
            "/auth/refresh" -> {
                if (renewal != 200) return MockResponse(code = renewal, body = OUT_OF_DATE)
                if (sent != "Bearer refresh-1") return MockResponse(code = 401, body = OUT_OF_DATE)
                access = "access-2"
                tokens(user)
            }
            "/auth/me" -> if (sent == "Bearer $access") MockResponse(body = user) else MockResponse(code = 401, body = OUT_OF_DATE)
            "/auth/logout" -> MockResponse(code = 204)
            "/cart" -> when (sent) {
                null -> MockResponse(body = CART)
                "Bearer $access" -> MockResponse(headers = headersOf("X-Cart-Token", ""), body = CART)
                else -> MockResponse(code = 401, body = OUT_OF_DATE)
            }
            "/cart/items" -> MockResponse(headers = headersOf("X-Cart-Token", "guest-1"), body = CART)
            else -> MockResponse(code = 404)
        }
    }

    private fun tokens(user: String) =
        MockResponse(headers = headersOf("X-Access-Token", access, "X-Refresh-Token", "refresh-1"), body = user)

    private fun shop() = ShopContainer(
        context,
        server.url("/").toString().trimEnd('/'),
        OkHttpClient(),
        Vault(context, ::testKey),
        scope,
    ).also { shop -> until { shop.session.known } }

    /** Nothing goes on in an app that is closed, not even an answer that is on its way. */
    private suspend fun closeApp() {
        scope.coroutineContext.job.cancelAndJoin()
        scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    }

    private fun until(so: () -> Boolean) = runBlocking {
        withTimeout(10_000) { while (!so()) delay(10) }
    }

    private fun requests(): List<RecordedRequest> =
        generateSequence { server.takeRequest(200, TimeUnit.MILLISECONDS) }.toList()

    @Test
    fun `is still signed in after the app was closed, and what is kept can't be read`() = runBlocking {
        shop().session.signIn("asha@example.com", "secret-words")
        closeApp()

        val again = shop()

        assertEquals("Asha", again.session.user?.fullName)
        val kept = context.getSharedPreferences("vault", Context.MODE_PRIVATE).all.values.joinToString()
        assertTrue(kept.isNotEmpty())
        for (word in listOf("access-1", "refresh-1", "asha")) assertFalse(word, word in kept)
    }

    @Test
    fun `says with every request who is asking, but not with a photo`() = runBlocking {
        val shop = shop()
        shop.session.signIn("asha@example.com", "secret-words")
        requests()

        shop.api.get(User.serializer(), "/auth/me")
        shop.http.newCall(okhttp3.Request.Builder().url("${shop.api.shop}/catalogue/a.webp").build()).execute().close()

        val sent = requests().filter { it.url.encodedPath != "/api/v1/cart" }
        assertEquals("Bearer access-1", sent[0].headers["Authorization"])
        assertEquals("header", sent[0].headers["X-Session"])
        assertNull(sent[1].headers["Authorization"])
        assertNull(sent[1].headers["X-Session"])
    }

    @Test
    fun `several requests with an old token ask for one new one`() = runBlocking {
        val shop = shop()
        shop.session.signIn("asha@example.com", "secret-words")
        until { shop.cart.state is Load.Ready }
        requests()
        access = "something newer"

        val users = List(4) { async(Dispatchers.IO) { shop.api.get(User.serializer(), "/auth/me") } }.awaitAll()

        assertEquals(4, users.size)
        assertEquals(1, requests().count { it.url.encodedPath.endsWith("/refresh") })
    }

    @Test
    fun `a session that has ended leaves a guest, not an error`() = runBlocking {
        val shop = shop()
        shop.session.signIn("asha@example.com", "secret-words")
        access = "none"
        renewal = 401

        val cart = shop.api.get(Cart.serializer(), "/cart")

        assertEquals(0, cart.itemCount)
        until { shop.session.user == null }
        assertNull(shop().session.user)
    }

    @Test
    fun `a busy server signs nobody out`() = runBlocking {
        val shop = shop()
        shop.session.signIn("asha@example.com", "secret-words")
        access = "none"
        renewal = 503

        val failed = runCatching { shop.api.get(User.serializer(), "/auth/me") }.exceptionOrNull()

        assertTrue(failed is IOException)
        assertEquals("Asha", shop.session.user?.fullName)
    }

    @Test
    fun `a wrong password is only that`() = runBlocking {
        val shop = shop()
        val before = server.dispatcher
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = MockResponse(code = 401, body = """{"code": "invalid_credentials"}""")
        }
        val failed = runCatching { shop.session.signIn("asha@example.com", "wrong") }.exceptionOrNull()
        server.dispatcher = before
        assertEquals("invalid_credentials", (failed as Refused).code)
        assertNull(shop.session.user)
    }

    @Test
    fun `signing out tells the server and leaves nothing on the phone`() = runBlocking {
        val shop = shop()
        shop.session.signIn("asha@example.com", "secret-words")
        shop.prefs.searched("jutta")
        shop.prefs.looked(Glimpse("goldstar", "goldstar"))
        requests()

        shop.session.signOut()

        assertEquals("Bearer access-1", requests().first { it.url.encodedPath.endsWith("/logout") }.headers["Authorization"])
        assertNull(shop.session.user)
        assertEquals(emptyList<Any>(), shop.prefs.searches + shop.prefs.viewed + shop.prefs.recent)
        val kept = context.getSharedPreferences("vault", Context.MODE_PRIVATE).all
        assertEquals(emptyMap<String, Any>(), kept)
    }

    @Test
    fun `signs out without internet too`() = runBlocking {
        val shop = shop()
        shop.session.signIn("asha@example.com", "secret-words")
        server.close()
        shop.session.signOut()
        assertNull(shop.session.user)
    }

    @Test
    fun `sellers, riders and admins are not signed in here`() = runBlocking {
        role = "seller"
        val shop = shop()
        val failed = runCatching { shop.session.signIn("asha@example.com", "secret-words") }.exceptionOrNull()
        assertEquals("seller", (failed as NotABuyer).role)
        assertNull(shop.session.user)
        assertTrue(requests().any { it.url.encodedPath.endsWith("/logout") })
    }

    @Test
    fun `trying a seller's account leaves the guest's cart where it was`() = runBlocking {
        val shop = shop()
        shop.cart.add("offer-1", 1)
        role = "seller"
        assertTrue(runCatching { shop.session.signIn("asha@example.com", "secret-words") }.isFailure)
        requests()

        shop.cart.add("offer-1", 1)

        val headers = requests().last().headers
        assertEquals("guest-1", headers["X-Cart-Token"])
        assertNull(headers["Authorization"])
    }

    /** Orders a guest has placed hang on the key of their cart, and so does the code for the rider. */
    private suspend fun signedInWhereAGuestWas(): ShopContainer {
        val shop = shop()
        shop.cart.add("offer-1", 1)
        shop.session.signIn("asha@example.com", "secret-words")
        until { shop.cart.state is Load.Ready }
        shop.cart.load()
        return shop
    }

    private suspend fun ShopContainer.keyOfTheNextQuestion(): String? {
        requests()
        api.get(Cart.serializer(), "/cart")
        return requests().single().headers["X-Cart-Token"]
    }

    @Test
    fun `the guest who was here before has their key again after signing out`() = runBlocking {
        signedInWhereAGuestWas()
        closeApp()
        val shop = shop()
        assertNull("not for the account", shop.keyOfTheNextQuestion())

        shop.session.signOut()

        assertNull(shop.session.user)
        until { shop.cart.state is Load.Ready }
        assertEquals("guest-1", shop.keyOfTheNextQuestion())
    }

    @Test
    fun `the guest has their key again when the session has ended by itself`() = runBlocking {
        val shop = signedInWhereAGuestWas()
        access = "none"
        renewal = 401
        shop.api.get(Cart.serializer(), "/cart")
        until { shop.session.user == null }

        assertEquals("guest-1", shop.keyOfTheNextQuestion())
    }

    @Test
    fun `the key also stays when the server leaves it with the phone`() = runBlocking {
        val shop = shop()
        shop.cart.add("offer-1", 1)
        shop.session.signIn("asha@example.com", "secret-words")

        shop.session.signOut()

        until { shop.cart.state is Load.Ready }
        assertEquals("guest-1", shop.keyOfTheNextQuestion())
    }

    @Test
    fun `an answer that comes after signing out doesn't take the key away`() = runBlocking {
        val shop = shop()
        shop.cart.add("offer-1", 1)
        shop.session.signIn("asha@example.com", "secret-words")
        val late = async(Dispatchers.IO) { shop.api.get(Cart.serializer(), "/cart", "late" to 1) }
        asked.await(10, TimeUnit.SECONDS)

        shop.session.signOut()
        answered.countDown()
        late.await()

        assertEquals("guest-1", shop.keyOfTheNextQuestion())
    }

    @Test
    fun `a guest's cart goes along until it is part of the account`() = runBlocking {
        val shop = shop()
        until { shop.cart.state is Load.Ready }
        shop.cart.add("offer-1", 1)
        requests()

        shop.session.signIn("asha@example.com", "secret-words")
        until { shop.cart.state is Load.Ready }
        shop.cart.load()

        val asked = requests().filter { it.url.encodedPath.endsWith("/cart") }
        assertEquals("guest-1", asked[0].headers["X-Cart-Token"])
        assertEquals("Bearer access-1", asked[0].headers["Authorization"])
        assertNull(asked[1].headers["X-Cart-Token"])
    }

    @Test
    fun `what was damaged or locked with another key counts as not there`() {
        val vault = Vault(context, ::testKey)
        vault.write("tokens", "value")
        assertEquals("value", vault.read("tokens"))
        assertNull(Vault(context) { testKey("another") }.read("tokens"))
        val store = context.getSharedPreferences("vault", Context.MODE_PRIVATE)
        store.edit().putString("user", store.getString("tokens", "")).commit()
        assertNull("moved to another name", vault.read("user"))
        store.edit().putString("tokens", "AAAA").commit()
        assertNull(vault.read("tokens"))
    }

    private companion object {
        const val OUT_OF_DATE = """{"code": "not_authenticated", "status": 401}"""
        const val CART = """{"groups": [], "item_count": 0, "subtotal_paisa": 0, "delivery_fee_paisa": 0,
            "total_paisa": 0, "can_checkout": false, "saved": []}"""
    }

    /** The screens draw themselves anew when the user changes. Offline they would find the old pages. */
    @Test
    fun `what was read is gone before the screens hear that somebody signed out`() {
        val vault = Vault(context, ::testKey)
        val steps = mutableListOf<String>()
        lateinit var session: Session
        session = Session(
            Api(OkHttpClient(), server.url("/").toString().trimEnd('/')),
            TokenBox(vault),
            vault,
            Prefs(context),
            scope,
            makeWay = { steps += "way for ${it?.id}, screens still show ${session.user?.id}" },
        ) { steps += "now ${session.user?.id}" }

        runBlocking {
            session.signIn("asha@example.com", "right-words")
            session.signOut()
        }

        assertEquals(
            listOf("way for u1, screens still show null", "now u1", "way for null, screens still show u1", "now null"),
            steps,
        )
    }

    @Test
    fun `a session that turns out to be over while the app opens is not shown`() {
        shop().also { runBlocking { it.session.signIn("asha@example.com", "right-words") } }
        runBlocking { closeApp() }
        val vault = Vault(context, ::testKey)
        val box = TokenBox(vault)
        lateinit var session: Session
        // Another screen has asked for something, and the server took neither of the tokens.
        val refused: suspend (User?) -> Unit = { next ->
            if (next != null) {
                box.change { Tokens() }
                session.over()
                delay(50)
            }
        }
        session = Session(Api(OkHttpClient(), server.url("/").toString().trimEnd('/')), box, vault, Prefs(context), scope, refused) {}

        runBlocking { session.start().join() }

        until { session.user == null }
        assertNull(vault.read("user"))
    }

    /** What a screen has saved is found again under the turn of its owner. */
    @Test
    fun `the same person keeps their turn when the app was closed`() = runBlocking {
        val before = shop().session.also { it.signIn("asha@example.com", "right-words") }.turn
        closeApp()
        assertEquals(before, shop().session.turn)
    }

    @Test
    fun `but nobody gets the turn that somebody else had`() = runBlocking {
        val turns = mutableListOf<Int>()
        repeat(3) {
            val session = shop().session
            turns += session.turn
            session.signIn("asha@example.com", "right-words")
            turns += session.turn
            session.signOut()
            turns += session.turn
            closeApp()
        }
        // The one who has signed out is also the guest at the next start.
        assertEquals(listOf(0, 1, 2, 2, 3, 4, 4, 5, 6), turns)
    }

    @Test
    fun `nor the one of somebody whose session ended while the app was closed`() {
        val before = shop().session.also { runBlocking { it.signIn("asha@example.com", "right-words") } }.turn
        runBlocking { closeApp() }
        TokenBox(Vault(context, ::testKey)).change { Tokens() }
        assertEquals(before + 1, shop().session.turn)
    }

    @Test
    fun `what is left of a session that is gone is cleared at the next start`() {
        shop().also {
            runBlocking { it.session.signIn("asha@example.com", "right-words") }
            it.shelf.put("/orders", "{}", it.shelf.owner)
        }
        runBlocking { closeApp() }
        val vault = Vault(context, ::testKey)
        TokenBox(vault).change { Tokens() }

        val next = shop()

        until { next.shelf.size == 0 }
        assertNull(next.session.user)
        until { vault.read("user") == null }
    }
}
