package com.cartmandu.shop.ui

import androidx.test.core.app.ApplicationProvider
import com.cartmandu.shop.data.GoogleConfig
import com.cartmandu.shop.data.NoGoogle
import com.cartmandu.shop.data.User
import com.cartmandu.shop.data.Vault
import com.cartmandu.shop.json
import com.cartmandu.shop.refusal
import com.cartmandu.shop.testKey
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

class SignInTest : ScreenTest() {
    private fun startSigningIn() {
        start()
        tap("Account")
        tap("Sign in")
        sees("Forgot password?")
    }

    private fun byPhone(number: String) {
        startSigningIn()
        tap("Mobile number")
        type("Mobile number", number)
    }

    private fun byEmail(password: String) {
        startSigningIn()
        type("Email address", " asha@example.com ")
        type("Password", password)
        tap("Sign in")
    }

    @Test
    fun `a new number needs a code and a name`() {
        byPhone("+977 980-000 0009")
        tap("Send code")
        sees("Resend in 0:")
        type("Enter the 6-digit code", "111111")
        sees("That code didn't match.")
        type("Enter the 6-digit code", "123456")
        sees("has no account yet")
        type("Full name", "  Bina   Shrestha ")
        tap("Create account & sign in")
        sees("Hi, Bina Shrestha")
    }

    @Test
    fun `a wrong number is not sent`() {
        byPhone("98123")
        tap("Send code")
        sees("Enter a valid 10-digit mobile number")
        assertEquals(0, fake.asked.count { it.startsWith("/auth/otp") })
    }

    @Test
    @Config(sdk = [OLDEST, USUAL])
    fun `signs in by email, is still there after a restart, and signs out`() {
        byEmail("right-words")
        sees("Hi, Asha Rai")
        openShop()
        until("the kept session") { shop.session.user?.fullName == "Asha Rai" }
        tap("Account")
        tap("Sign out")
        sees("You are signed out.")
        sees("Sign in to Cartmandu")
    }

    @Test
    fun `a wrong password says so`() {
        byEmail("wrong-words")
        sees("Email or password is incorrect.")
        assertNull(shop.session.user)
    }

    @Test
    fun `a seller is sent to the website`() {
        fake.till.role = "seller"
        byEmail("right-words")
        sees("Sellers, riders and admins sign in on the website.")
        sees("Open the website")
        assertNull(shop.session.user)
    }

    @Test
    fun `without a connection it says that`() {
        byPhone("9812345678")
        fake.server.close()
        tap("Send code")
        sees("Could not reach the server.")
    }

    @Test
    fun `a new account checks its fields first`() {
        startSigningIn()
        tap("Create an account")
        type("Email address", "asha")
        type("Password", "short")
        tap("Create account")
        sees("Enter your full name")
        sees("Enter a valid email address")
        type("Full name", "Asha Rai")
        type("Email address", "asha@example.com")
        type("Password", "a few unrelated words")
        fake.instead["/auth/register"] = { refusal(409, "email_taken") }
        tap("Create account")
        sees("An account with this email already exists.")
    }

    /** As the live shop, and an older server that doesn't say it. */
    private fun shopSendsNothing() {
        fake.instead["/site/policies"] = { MockResponse(body = "{}") }
        openShop()
    }

    @Test
    fun `where no codes are sent nobody is asked for a mobile number`() {
        shopSendsNothing()
        startSigningIn()
        sees("Email address")
        later(300)
        seesNot("Mobile number")
    }

    @Test
    fun `where no emails are sent a forgotten password is explained, and nothing opens`() {
        shopSendsNothing()
        startSigningIn()
        seesNot("a password can't be reset here")
        tap("Forgot password?")
        sees("a password can't be reset here. Create a new account")
        seesNot("opens it.")
        assertNull(shadowOf(screen.activity).nextStartedActivity)
    }

    @Test
    fun `Google is named as a way in, where it is one`() {
        shopSendsNothing()
        shopHas(GoogleConfig("client-1", android = true))
        startSigningIn()
        tap("Forgot password?")
        sees("If your account uses a Google address, \"Continue with Google\" opens it.")
    }

    @Test
    fun `where emails are sent it says that the website opens, on the page for a new link`() {
        startSigningIn()
        tap("Forgot password? Reset it on the website")
        val page = shadowOf(screen.activity).nextStartedActivity.data
        assertEquals("/login?forgot=1", "${page?.path}?${page?.query}")
    }

    @Test
    fun `while the shop doesn't answer nobody is told that it sends no emails`() {
        fake.instead["/site/policies"] = { MockResponse(code = 503) }
        openShop()
        startSigningIn()
        until("the shop was asked") { "/site/policies" in fake.asked }
        tap("Forgot password? Reset it on the website")
        seesNot("a password can't be reset here")
        assertEquals("/login", shadowOf(screen.activity).nextStartedActivity.data?.path)
    }

    @Test
    fun `a version that the shop no longer knows asks for the next one`() {
        fake.instead["/site/policies"] = { MockResponse(body = """{"app_oldest_version": 999}""") }
        openShop()
        start()
        sees("This app is too old")
        sees("Open the website")
    }

    /** The app asks for it when it is opened. */
    private fun shopHas(config: GoogleConfig) {
        fake.till.google = config
        fake.asked.clear()
        openShop()
    }

    private fun withGoogle() {
        shopHas(GoogleConfig("client-1", android = true))
        startSigningIn()
        tap("Continue with Google")
    }

    @Test
    fun `signs in with Google, which asks again after signing out`() {
        withGoogle()
        sees("Hi, Asha Rai")
        tap("Sign out")
        until("Google was told") { google.forgotten == 1 }
    }

    @Test
    fun `has no button for Google before the shop has set it up for the app`() {
        shopHas(GoogleConfig("client-1", android = false))
        startSigningIn()
        until("the shop was asked") { "/auth/google/config" in fake.asked }
        seesNot("Continue with Google")
    }

    @Test
    fun `closing Google's window changes nothing`() {
        google.answer = { null }
        withGoogle()
        sees("Forgot password?")
        seesNot("Google sign-in could not")
        assertNull(shop.session.user)
    }

    @Test
    fun `a phone without Google, or a wrong token, says to use the email`() {
        google.answer = { throw NoGoogle(IllegalStateException("no Play services")) }
        withGoogle()
        sees("Google sign-in could not load. Use your email instead")
        google.answer = { "a token for somebody else" }
        tap("Continue with Google")
        sees("Google sign-in could not be confirmed.")
    }

    /** The same person, with new keys as after a change of the password. */
    private fun slowly() = json(User("u1", "asha@example.com", "Asha Rai", "9812345678", "buyer")).newBuilder()
        .addHeader("X-Access-Token", "late").addHeader("X-Refresh-Token", "late")
        .headersDelay(1, TimeUnit.SECONDS).build()

    private fun keptKeys() = Vault(ApplicationProvider.getApplicationContext(), ::testKey).read("tokens")

    @Test
    fun `who signs out while the shop still looks them up stays signed out`() {
        signedIn()
        fake.instead["/auth/me"] = ::slowly
        openShop()
        start()
        until("the kept session") { shop.session.user != null }
        runBlocking { shop.session.signOut() }
        later(1_500)
        assertNull(shop.session.user)
    }

    @Test
    fun `who signs out while their new name is being saved stays signed out`() {
        signedIn()
        start()
        fake.instead["/auth/me"] = ::slowly
        shop.scope.launch { shop.account.saveDetails("Asha Rai", "9812345678") }
        until("sent") { fake.asked.last() == "/auth/me" }
        runBlocking { shop.session.signOut() }
        later(1_500)
        assertNull(shop.session.user)
        assertNull(keptKeys())
    }
}
