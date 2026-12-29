package com.cartmandu.shop.data

import java.io.IOException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

private const val KEPT = "tokens"
private const val NOT_SIGNED_IN = 401
private const val PROBLEM_BYTES = 4_096L

/** What this phone shows the server: the session, and the [cart] of somebody without an account. What a
 *  guest has ordered hangs on that key too. [guest] keeps it while somebody is signed in and the server has
 *  no more use for it. */
@Serializable
data class Tokens(
    val access: String? = null,
    val refresh: String? = null,
    val cart: String? = null,
    val guest: String? = null,
) {
    /** What stays when the session ends: the phone is the guest's again, with what they ordered. */
    fun signedOut() = Tokens(cart = cart ?: guest)

    /** The guest's cart is now part of the account's. When the server's word for it comes after signing out,
     *  the key is the guest's again and stays. */
    fun withoutCart() = if (refresh == null) this else copy(cart = null, guest = cart ?: guest)
}

/** Keeps the tokens in the [vault]. Reading it takes a moment, so ask on a background thread. */
class TokenBox(private val vault: Vault) {
    private var held: Tokens? = null

    @get:Synchronized
    val now: Tokens
        get() = held ?: (vault.read(KEPT)?.let { Json.decodeFromString<Tokens>(it) } ?: Tokens()).also { held = it }

    @Synchronized
    fun change(with: (Tokens) -> Tokens) {
        val next = with(now)
        if (next == held) return
        held = next
        vault.write(KEPT, if (next == Tokens()) null else Json.encodeToString(next))
    }
}

/**
 * Says with every request who is asking, in headers (ADR 0051), and keeps the tokens that come
 * back. After half an hour the server no longer takes the access token: then a new one is asked
 * for once and the request goes out again. When that is refused too, the session is over
 * ([onOver]) and the request goes out as a guest's.
 */
class Pass(private val box: TokenBox, private val shop: String, private val onOver: () -> Unit) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val access = box.now.access
        val answer = ask(chain, chain.request(), access)
        if (access == null || !isOutOfDate(answer)) return answer
        answer.close()
        return ask(chain, chain.request(), renewed(chain, access))
    }

    private fun ask(chain: Interceptor.Chain, request: Request, token: String?): Response {
        val before = box.now
        val marked = request.newBuilder().header("X-Session", "header")
        token?.let { marked.header("Authorization", "Bearer $it") }
        before.cart?.let { marked.header("X-Cart-Token", it) }
        return chain.proceed(marked.build()).also { keep(it, before) }
    }

    /** Not when the session has changed since the question: somebody who signed out stays signed out. */
    private fun keep(answer: Response, before: Tokens) {
        val access = answer.header("X-Access-Token")
        val refresh = answer.header("X-Refresh-Token")
        if (access != null && refresh != null) {
            box.change { if (it.refresh == before.refresh) it.copy(access = access, refresh = refresh) else it }
        }
        val cart = answer.header("X-Cart-Token") ?: return
        box.change { if (cart.isEmpty()) it.withoutCart() else it.copy(cart = cart) }
    }

    /** Wrong passwords answer with 401 as well. Only this one means that the token is too old. */
    private fun isOutOfDate(answer: Response) =
        answer.code == NOT_SIGNED_IN && problemCode(answer.peekBody(PROBLEM_BYTES).string()) == "not_authenticated"

    /** Several requests can find out at the same time; the first one renews for all. */
    @Synchronized
    private fun renewed(chain: Interceptor.Chain, old: String): String? {
        val now = box.now
        if (now.access != old) return now.access
        val request = Request.Builder().url("$shop/api/v1/auth/refresh").post("".toRequestBody()).build()
        val answer = ask(chain, request, now.refresh)
        answer.use {
            if (it.isSuccessful) return box.now.access
            // A busy server is no reason to sign somebody out.
            if (it.code != NOT_SIGNED_IN) throw IOException("The session could not be renewed: ${it.code}")
        }
        box.change(Tokens::signedOut)
        onOver()
        return null
    }
}
