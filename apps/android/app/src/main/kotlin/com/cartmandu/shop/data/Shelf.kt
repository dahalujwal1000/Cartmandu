package com.cartmandu.shop.data

import android.util.Base64
import android.util.Log
import java.io.File
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.concurrent.TimeUnit
import javax.crypto.SecretKey
import javax.crypto.spec.SecretKeySpec
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

private const val KEPT = "shelf"
private const val KEY_BYTES = 32
private const val NAME_LENGTH = 32
private const val MOST_BYTES = 10L * 1024 * 1024
private val KEEP_MS = TimeUnit.DAYS.toMillis(7)

/** The phone knows better, or it is worth nothing tomorrow. */
private val NOT_KEPT = setOf("/auth/me", DOOR, "/search/suggest")

/** Whoever changes something in one of these gets back all of it, as it is now. */
private val COMES_BACK_WHOLE = setOf("cart", "wishlist")

/** Asked with POST, and nothing is changed by it. */
private val ONLY_QUESTIONS = setOf("/checkout/quote", "/orders/lookup")

/**
 * What the shop has answered, to read it again without internet: for a week, and only for the person
 * who was there. The files are encrypted, and their key lies in the [vault]. For somebody else the key
 * is thrown away first, so that nothing can be read even when a file should stay behind.
 *
 * A page is a path with its question, such as "/orders?active_first=true".
 */
class Shelf(
    private val folder: File,
    private val vault: Vault,
    private val most: Long = MOST_BYTES,
    private val now: () -> Long = System::currentTimeMillis,
) {
    @Serializable
    private data class Label(val person: String?, val key: String)

    private var person: String? = null
    private var label: Label? = null
    private val seal = Seal(::key)

    /** Counts the people. An answer that was asked for by the last one is not kept for the next. */
    @Volatile
    var owner = 0
        private set

    val size: Int get() = folder.list().orEmpty().size

    @Synchronized
    fun belongsTo(person: String?) {
        this.person = person
        label = label ?: kept()
        if (label != null && label?.person == person) return
        owner++
        label = null
        vault.write(KEPT, null)
        folder.deleteRecursively()
    }

    @Synchronized
    fun put(page: String, body: String, owner: Int) {
        if (owner != this.owner || page.substringBefore('?') in NOT_KEPT) return
        val file = file(page)
        try {
            folder.mkdirs()
            file.writeBytes(seal.close(file.name, body.toByteArray()))
            file.setLastModified(now())
            makeRoom()
        } catch (e: IOException) {
            Log.w("Shelf", "Not kept", e) // a full phone: it is only for later
        } catch (e: GeneralSecurityException) {
            Log.w("Shelf", "Not kept", e)
        }
    }

    @Synchronized
    fun find(page: String): String? {
        val file = file(page)
        if (!file.exists()) return null
        if (now() - file.lastModified() !in 0..KEEP_MS) {
            file.delete()
            return null
        }
        return try {
            String(seal.open(file.name, file.readBytes()))
        } catch (e: IOException) {
            Log.w("Shelf", "Not readable", e)
            null
        } catch (e: GeneralSecurityException) {
            Log.w("Shelf", "Not readable", e)
            null
        }
    }

    /** The server has changed something at [path] and [said] so: what was kept about it is no longer true. */
    @Synchronized
    fun changed(path: String, said: String, owner: Int) {
        val wrong = when {
            path in ONLY_QUESTIONS -> return
            path == "/checkout" || path.endsWith("/buy-again") -> listOf("orders", "cart")
            else -> listOf(about(path))
        }
        folder.listFiles().orEmpty().filter { it.name.substringBeforeLast('-') in wrong }.forEach(File::delete)
        if (about(path) in COMES_BACK_WHOLE) put("/${about(path)}", said, owner)
    }

    private fun about(page: String) = page.removePrefix("/").substringBefore('?').substringBefore('/')

    private fun file(page: String): File {
        val hash = MessageDigest.getInstance("SHA-256").digest(page.toByteArray())
        val name = hash.joinToString("") { "%02x".format(it) }.take(NAME_LENGTH)
        return folder.resolve("${about(page)}-$name")
    }

    private fun makeRoom() {
        val files = folder.listFiles().orEmpty().sortedBy(File::lastModified)
        var size = files.sumOf(File::length)
        for (file in files) {
            if (size <= most) return
            size -= file.length()
            file.delete()
        }
    }

    private fun kept(): Label? = vault.read(KEPT)?.let { Json.decodeFromString<Label>(it) }

    /** Made when there is something to keep. */
    private fun label(): Label = label ?: (kept() ?: made()).also { label = it }

    private fun made(): Label {
        val key = ByteArray(KEY_BYTES).also(SecureRandom()::nextBytes)
        return Label(person, Base64.encodeToString(key, Base64.NO_WRAP)).also { vault.write(KEPT, Json.encodeToString(it)) }
    }

    private fun key(): SecretKey = SecretKeySpec(Base64.decode(label().key, Base64.NO_WRAP), "AES")
}
