package com.cartmandu.shop.data

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import androidx.core.content.edit
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.ProviderException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private const val KEY_STORE = "AndroidKeyStore"
private const val KEY_NAME = "cartmandu.vault"
private const val CIPHER = "AES/GCM/NoPadding"
private const val KEY_BITS = 256
private const val TAG_BITS = 128
private const val NONCE_BYTES = 12

/** What only the owner of this phone may read: the session and their name. It is encrypted with a
 *  key that stays in the phone's key store, so a copy of the file is worth nothing elsewhere.
 *  What can't be opened any more counts as not there: the buyer signs in again. */
class Vault(context: Context, key: () -> SecretKey = ::phoneKey) {
    private val store = context.getSharedPreferences("vault", Context.MODE_PRIVATE)
    private val seal = Seal(key)

    fun read(name: String): String? {
        val kept = store.getString(name, null) ?: return null
        return trying("read") { String(seal.open(name, Base64.decode(kept, Base64.NO_WRAP))) }
    }

    /** Null removes it. */
    fun write(name: String, value: String?) {
        val closed = value?.let { trying("write") { Base64.encodeToString(seal.close(name, it.toByteArray()), Base64.NO_WRAP) } }
        store.edit { putString(name, closed) }
    }

    /** Some phones lose their key store or answer with an error of their own. */
    private fun trying(what: String, step: () -> String): String? = try {
        step()
    } catch (e: GeneralSecurityException) {
        Log.w("Vault", "Could not $what", e)
        null
    } catch (e: ProviderException) {
        Log.w("Vault", "Could not $what", e)
        null
    }
}

/** Encrypts with a [key], and binds what it closes to its [name][close]: under another one it does not
 *  open. */
class Seal(private val key: () -> SecretKey) {
    fun close(name: String, value: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        cipher.updateAAD(name.toByteArray())
        return cipher.iv + cipher.doFinal(value)
    }

    fun open(name: String, kept: ByteArray): ByteArray {
        if (kept.size <= NONCE_BYTES) throw GeneralSecurityException("Too short")
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(TAG_BITS, kept, 0, NONCE_BYTES))
        cipher.updateAAD(name.toByteArray())
        return cipher.doFinal(kept, NONCE_BYTES, kept.size - NONCE_BYTES)
    }
}

private fun phoneKey(): SecretKey {
    val keys = KeyStore.getInstance(KEY_STORE).apply { load(null) }
    (keys.getKey(KEY_NAME, null) as? SecretKey)?.let { return it }
    val made = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEY_STORE)
    made.init(
        KeyGenParameterSpec.Builder(KEY_NAME, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(KEY_BITS)
            .build(),
    )
    return made.generateKey()
}
