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
import okhttp3.Call
import okhttp3.Callback
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response

/** The server understood and said no: 404 for something that is gone, 429 for too many requests. */
class Refused(val status: Int) : IOException("The shop answered $status")

/** Fields of the server that this version of the app doesn't know are left alone. */
@OptIn(ExperimentalSerializationApi::class)
val shopJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    namingStrategy = JsonNamingStrategy.SnakeCase
}

/** Talks to the shop's server at [shop], an address without a slash at its end. Everything that
 *  goes wrong is an [IOException]: no connection, a refusal, or an answer that can't be read. */
class Api(private val client: OkHttpClient, val shop: String) {

    /** A photo or page of the shop can be named without the shop's address. */
    fun address(path: String): String = if (path.startsWith("/")) shop + path else path

    /** Values that are null are left out; a list is sent once for each of its values. */
    suspend fun <T> get(answer: DeserializationStrategy<T>, path: String, vararg query: Pair<String, Any?>): T {
        val url = "$shop/api/v1$path".toHttpUrl().newBuilder().apply {
            for ((name, value) in query) {
                val values = if (value is Collection<*>) value else listOfNotNull(value)
                for (one in values) addQueryParameter(name, one.toString())
            }
        }.build()
        return send(Request.Builder().url(url).build(), answer)
    }

    private suspend fun <T> send(request: Request, answer: DeserializationStrategy<T>): T {
        val response = client.newCall(request).await()
        return withContext(Dispatchers.IO) {
            response.use {
                if (!it.isSuccessful) throw Refused(it.code)
                try {
                    shopJson.decodeFromString(answer, it.body.string())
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
