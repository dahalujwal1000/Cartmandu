package com.cartmandu.shop.data

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import com.cartmandu.shop.rules.Language
import java.util.Locale
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

private const val MAX_SEARCHES = 5

/** The server takes at most 20 when it recommends. */
private const val MAX_VIEWED = 20
private const val MAX_RECENT = 10

/** The steps of so many orders, for the line on their pages. */
private const val MAX_STEPS = 20

/** What this phone remembers for its owner. Nothing here leaves it, except the products looked at,
 *  which go along when the shop is asked for recommendations and are not kept there. */
class Prefs(context: Context) {
    private val store = context.getSharedPreferences("shop", Context.MODE_PRIVATE)

    private var languageNow by mutableStateOf(savedLanguage())
    private var districtNow by mutableStateOf(store.getString(DISTRICT, null))
    private var searchesNow by mutableStateOf(list(SEARCHES))
    private var viewedNow = list(VIEWED)
    private var recentNow by mutableStateOf(store.getString(RECENT, null)?.let { shopJson.decodeFromString(GLIMPSES, it) }.orEmpty())
    private var stepsNow = store.getString(STEPS, null)?.let { Json.decodeFromString(NUMBERS, it) }.orEmpty()

    /** A phone set to Nepali starts in Nepali, any other in English like the website. */
    var language: Language
        get() = languageNow
        set(value) {
            languageNow = value
            store.edit { putString(LANGUAGE, value.code) }
        }

    /** Where to deliver, for prices with the right delivery fee. */
    var district: String?
        get() = districtNow
        set(value) {
            districtNow = value
            store.edit { putString(DISTRICT, value) }
        }

    /** Whether account and orders ask for the fingerprint (Lock.kt). */
    var lock: Boolean
        get() = store.getBoolean(LOCK, false)
        set(value) = store.edit { putBoolean(LOCK, value) }

    /** Whether the buyer wants order messages on this phone (PhoneNews.kt). */
    var phoneNews: Boolean
        get() = store.getBoolean(PHONE_NEWS, false)
        set(value) = store.edit { putBoolean(PHONE_NEWS, value) }

    /** The newest version of the app that the buyer has heard of (UpdateScreen.kt). */
    var versionSaid: Int
        get() = store.getInt(VERSION_SAID, 0)
        set(value) = store.edit { putInt(VERSION_SAID, value) }

    /** Counts the people at this phone (Session.kt). */
    var turn: Int
        get() = store.getInt(TURN, 0)
        set(value) = store.edit { putInt(TURN, value) }

    val searches: List<String> get() = searchesNow

    /** The last products looked at, newest first. */
    val viewed: List<String> get() = viewedNow

    /** The first of them with name and photo, for the home page. */
    val recent: List<Glimpse> get() = recentNow

    /** Only searches that were sent, never what was typed on the way. */
    fun searched(q: String) {
        val others = searchesNow.filterNot { it.equals(q, ignoreCase = true) }
        searchesNow = (listOf(q) + others).take(MAX_SEARCHES)
        save(SEARCHES, searchesNow)
    }

    fun forgetSearch(q: String) {
        searchesNow = searchesNow - q
        save(SEARCHES, searchesNow)
    }

    fun forgetSearches() {
        searchesNow = emptyList()
        save(SEARCHES, searchesNow)
    }

    fun looked(product: Glimpse) {
        viewedNow = (listOf(product.slug) + (viewedNow - product.slug)).take(MAX_VIEWED)
        save(VIEWED, viewedNow)
        remember((listOf(product) + recentNow.filter { it.slug != product.slug }).take(MAX_RECENT))
    }

    private fun remember(recent: List<Glimpse>) {
        recentNow = recent
        store.edit { putString(RECENT, shopJson.encodeToString(GLIMPSES, recent)) }
    }

    /** How far an order was when its page was last open. */
    fun lastStep(order: String): Int? = stepsNow[order]

    fun sawStep(order: String, step: Int) {
        if (stepsNow[order] == step) return
        stepsNow = ((stepsNow - order).entries.toList().takeLast(MAX_STEPS - 1).associate { it.toPair() }) + (order to step)
        store.edit { putString(STEPS, Json.encodeToString(NUMBERS, stepsNow)) }
    }

    fun forgetPerson() {
        forgetSearches()
        stepsNow = emptyMap()
        store.edit { remove(STEPS) }
        viewedNow = emptyList()
        save(VIEWED, viewedNow)
        remember(emptyList())
    }

    private fun savedLanguage(): Language {
        val code = store.getString(LANGUAGE, null) ?: Locale.getDefault().language
        return Language.entries.firstOrNull { it.code == code } ?: Language.EN
    }

    private fun list(key: String): List<String> =
        store.getString(key, null)?.let { Json.decodeFromString(STRINGS, it) }.orEmpty()

    private fun save(key: String, values: List<String>) =
        store.edit { putString(key, Json.encodeToString(STRINGS, values)) }

    private companion object {
        const val LANGUAGE = "language"
        const val DISTRICT = "district"
        const val LOCK = "lock"
        const val PHONE_NEWS = "phoneNews"
        const val VERSION_SAID = "versionSaid"
        const val TURN = "turn"
        const val SEARCHES = "searches"
        const val VIEWED = "viewed"
        const val RECENT = "recent"
        const val STEPS = "steps"
        val STRINGS = ListSerializer(String.serializer())
        val GLIMPSES = ListSerializer(Glimpse.serializer())
        val NUMBERS = MapSerializer(String.serializer(), Int.serializer())
    }
}
