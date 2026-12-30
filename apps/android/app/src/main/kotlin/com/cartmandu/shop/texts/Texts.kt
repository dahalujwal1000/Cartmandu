package com.cartmandu.shop.texts

import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.productName
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** Reads files of texts into one flat list: "cart.add" to "Add to cart". */
fun readWords(vararg files: String): Map<String, String> = buildMap {
    fun add(prefix: String, part: JsonObject) {
        for ((key, value) in part) {
            if (value is JsonObject) {
                add("$prefix$key.", value)
            } else {
                put(prefix + key, value.jsonPrimitive.content)
            }
        }
    }
    for (file in files) add("", Json.parseToJsonElement(file).jsonObject)
}

/**
 * What the app says, in one language. The words are the website's own (`apps/web/src/i18n`), packed
 * into the app by the build, and a few of the app's own (`src/main/texts`).
 *
 * `t("catalog.sellers", "count" to 3)` fills in `{{count}}` and chooses between `sellers_one` and
 * `sellers_other`, as i18next does on the website. A number is written in the reader's digits.
 */
class Texts(
    val language: Language,
    private val words: Map<String, String>,
    private val english: Map<String, String>,
    private val categories: Map<String, String> = emptyMap(),
    private val districts: Map<String, String> = emptyMap(),
    private val shortNames: Map<String, String> = emptyMap(),
) {
    val keys: Set<String> get() = words.keys

    operator fun invoke(key: String, vararg values: Pair<String, Any>): String {
        val count = values.firstOrNull { it.first == "count" }?.second as? Number
        val text = find(words, key, count) ?: find(english, key, count) ?: return key
        return fill(text, values)
    }

    /** Words about how an order is handed over: "key" speaks of the rider at the door, "key_pickup" of the
     *  counter where the buyer collects it (ADR 0035). [pickup] is null when the server doesn't say which it
     *  is, and "key_any" fits both. Where there is no such text, "key" already does. */
    fun handover(pickup: Boolean?, key: String, vararg values: Pair<String, Any>): String {
        val own = key + when (pickup) {
            true -> "_pickup"
            false -> ""
            null -> "_any"
        }
        return invoke(if (has(own)) own else key, *values)
    }

    /** Whether there are words for this key, for reasons and states that come from the server. */
    fun has(key: String): Boolean = key in words || key in english

    fun productName(nameEn: String, nameNe: String?): String = productName(nameEn, nameNe, language)

    /** Many subcategories have no Nepali name on the server; the website keeps a list of its own. */
    fun categoryName(nameEn: String, nameNe: String?): String {
        if (language != Language.NE) return nameEn
        return nameNe?.trim()?.ifEmpty { null } ?: categories[nameEn] ?: nameEn
    }

    /** The name under an icon, where there is little room. By the full name, so that a category that an
     *  admin renames is called what it is called now. */
    fun railName(nameEn: String, nameNe: String?): String = categoryName(nameEn, nameNe).let { shortNames[it] ?: it }

    /** The shop knows a district by its English name. A text with `{{district}}` says it like this by itself. */
    fun district(name: String): String = if (language == Language.NE) nepaliDistrict(name) else name

    fun nepaliDistrict(name: String): String = districts[name] ?: name

    private fun find(from: Map<String, String>, key: String, count: Number?): String? {
        if (count == null) return from[key]
        val form = if (count.toLong() == 1L) "one" else "other"
        return (if (count.toLong() == 0L) from["${key}_zero"] else null) ?: from["${key}_$form"] ?: from[key]
    }

    private fun fill(text: String, values: Array<out Pair<String, Any>>): String {
        var at = text.indexOf("{{")
        if (at < 0) return text
        var done = 0
        return buildString {
            while (at >= 0) {
                val end = text.indexOf("}}", at)
                if (end < 0) break
                // "{{said, number}}": the part after the comma is for i18next; numbers are numbers here.
                val name = text.substring(at + 2, end).substringBefore(',').trim()
                append(text, done, at)
                append(values.firstOrNull { it.first == name }?.let(::write) ?: text.substring(at, end + 2))
                done = end + 2
                at = text.indexOf("{{", done)
            }
            append(text, done, text.length)
        }
    }

    private fun write(named: Pair<String, Any>): String {
        val (name, value) = named
        return when {
            value is Int -> formatNumber(value.toLong(), language)
            value is Long -> formatNumber(value, language)
            name == "district" -> district(value.toString())
            else -> value.toString()
        }
    }
}
