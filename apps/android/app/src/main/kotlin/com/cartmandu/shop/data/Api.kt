package com.cartmandu.shop.data

import java.io.IOException
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNamingStrategy
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** The server understood and said no: 404 for something that is gone, 429 for too many requests.
 *  [code] is its own word for the reason, such as "insufficient_stock". */
class Refused(val status: Int, val code: String = "") : IOException("The shop answered $status $code")

/** Fields of the server that this version of the app doesn't know are left alone. */
@OptIn(ExperimentalSerializationApi::class)
val shopJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    namingStrategy = JsonNamingStrategy.SnakeCase
}

/** The reason in an answer that says no. Something between the phone and the shop can answer too,
 *  and then there is none. */
fun problemCode(body: String): String = try {
    ((shopJson.parseToJsonElement(body) as? JsonObject)?.get("code") as? JsonPrimitive)?.contentOrNull.orEmpty()
} catch (_: SerializationException) {
    ""
}

private val JSON = "application/json".toMediaType()

/** Talks to the shop's server at [shop], an address without a slash at its end. Everything that
 *  goes wrong is an [IOException]: no connection, a refusal, or an answer that can't be read. */
class Api(private val client: OkHttpClient, val shop: String) {

    /** A photo or page of the shop can be named without the shop's address. */
    fun address(path: String): String = if (path.startsWith("/")) shop + path else path

    /** Values that are null are left out; a list is sent once for each of its values. */
    suspend fun <T> get(answer: DeserializationStrategy<T>, path: String, vararg query: Pair<String, Any?>): T =
        send(Request.Builder().url(url(path, query)).build(), answer)

    /** Changes something. A value of the [body] that is null is left out, which means "no change". */
    suspend inline fun <reified B, T> send(
        answer: DeserializationStrategy<T>,
        method: String,
        path: String,
        body: B,
        vararg headers: Pair<String, String>,
    ): T = change(answer, method, path, shopJson.encodeToString(body), headers.toMap())

    suspend fun <T> change(
        answer: DeserializationStrategy<T>,
        method: String,
        path: String,
        body: String? = null,
        headers: Map<String, String> = emptyMap(),
    ): T {
        val sent = body?.toRequestBody(JSON) ?: "".toRequestBody().takeIf { method != "DELETE" }
        val request = Request.Builder().url(url(path)).method(method, sent)
        for ((name, value) in headers) request.header(name, value)
        return send(request.build(), answer)
    }

    private fun url(path: String, query: Array<out Pair<String, Any?>> = emptyArray()): HttpUrl =
        "$shop/api/v1$path".toHttpUrl().newBuilder().apply {
            for ((name, value) in query) {
                val values = if (value is Collection<*>) value else listOfNotNull(value)
                for (one in values) addQueryParameter(name, one.toString())
            }
        }.build()

    private suspend fun <T> send(request: Request, answer: DeserializationStrategy<T>): T {
        val response = client.newCall(request).await()
        return withContext(Dispatchers.IO) {
            response.use {
                val body = it.body.string()
                if (!it.isSuccessful) throw Refused(it.code, problemCode(body))
                try {
                    // "Done, and nothing to say" (204) has no body.
                    shopJson.decodeFromString(answer, body.ifEmpty { "{}" })
                } catch (e: SerializationException) {
                    throw IOException("The shop's answer to ${request.url.encodedPath} can't be read", e)
                }
            }
        }
    }
}

/** Waits for the answer without holding a thread. Leaving the screen ends the request. */
private suspend fun Call.await(): Response = suspendCancellableCoroutine { waiting ->
    waiting.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) = waiting.resumeWithException(e)

        override fun onResponse(call: Call, response: Response) =
            waiting.resume(response) { _, late, _ -> late.close() }
    })
}
