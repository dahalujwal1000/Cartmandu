package com.cartmandu.shop

import java.io.File
import java.security.MessageDigest
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long

/** Files of the whole project, for tests that compare the app with the website and the server. */
object Project {
    private val root = File(checkNotNull(System.getProperty("cartmandu.project")))

    fun file(path: String): File = root.resolve(path)

    fun json(path: String): JsonObject = Json.parseToJsonElement(file(path).readText()).jsonObject
}

fun JsonElement.text(key: String): String = jsonObject.getValue(key).jsonPrimitive.content

fun JsonElement.textOrNull(key: String): String? = present(key)?.jsonPrimitive?.content

fun JsonElement.long(key: String): Long = jsonObject.getValue(key).jsonPrimitive.long

fun JsonElement.longOrNull(key: String): Long? = present(key)?.jsonPrimitive?.long

fun JsonElement.int(key: String): Int = jsonObject.getValue(key).jsonPrimitive.int

fun JsonElement.intOrNull(key: String): Int? = present(key)?.jsonPrimitive?.int

fun JsonElement.truth(key: String): Boolean = jsonObject.getValue(key).jsonPrimitive.boolean

fun JsonElement.list(key: String): JsonArray = jsonObject.getValue(key).jsonArray

fun JsonElement.part(key: String): JsonObject = jsonObject.getValue(key).jsonObject

private fun JsonElement.present(key: String) = jsonObject[key].takeUnless { it is JsonNull }

/** The phone's key store is not there in tests. */
fun testKey(words: String = "a key for tests"): SecretKey =
    SecretKeySpec(MessageDigest.getInstance("SHA-256").digest(words.toByteArray()), "AES")
