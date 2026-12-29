package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.FilterInputStream
import java.io.IOException
import java.io.InputStream
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request

private const val APP = "vnd.android.package-archive"
private const val GONE = 404
private const val ALL = 100

/** How far an update is. */
sealed interface Step {
    data object Ready : Step

    data class Coming(val percent: Int) : Step

    data object Installing : Step

    /** Android asks the owner. [open] shows its question again, if they went away from it. */
    class Asked(val open: () -> Unit) : Step

    class Failed(val why: IOException) : Step
}

/** Brings a new version of this app from the [shop] to the phone's [installer] (ADR 0053). Android takes
 *  only an app with the same name, the same key and a higher number, so nobody can slip in another one. */
class Updater(
    private val http: OkHttpClient,
    private val shop: String,
    private val installer: Installer,
    private val scope: CoroutineScope,
) {
    var step by mutableStateOf<Step>(Step.Ready)
        private set

    val allowed: Boolean get() = installer.allowed

    /** A second tap while it runs does nothing. */
    fun start(version: Int) {
        if (step is Step.Coming || step == Step.Installing) return
        step = Step.Coming(0)
        scope.launch {
            try {
                withContext(Dispatchers.IO) { bring(version) }
            } catch (e: IOException) {
                step = Step.Failed(e)
            }
        }
    }

    private fun bring(version: Int) {
        // Packed on the way, it would come without its size.
        val request = Request.Builder().url("$shop/downloads/cartmandu-$version.apk")
            .header("Accept-Encoding", "identity").build()
        http.newCall(request).execute().use { answer ->
            if (!answer.isSuccessful) throw Refused(answer.code)
            // Something between the phone and the shop can answer too, such as a Wi-Fi's sign-in page.
            if (answer.body.contentType()?.subtype != APP) throw Refused(GONE)
            val size = answer.body.contentLength()
            installer.install(size, Counted(answer.body.byteStream(), size), ::heard)
        }
    }

    private fun heard(answer: Answer) {
        when (answer) {
            is Answer.Ask -> {
                step = Step.Asked(answer.open)
                answer.open()
            }
            is Answer.No -> step = Step.Failed(NotInstalled(answer))
        }
    }

    /** Says how much has come. */
    private inner class Counted(from: InputStream, private val size: Long) : FilterInputStream(from) {
        private var come = 0L

        override fun read(into: ByteArray, at: Int, most: Int): Int {
            val count = super.read(into, at, most)
            come += count.coerceAtLeast(0)
            step = if (count < 0) Step.Installing else Step.Coming((come * ALL / size.coerceAtLeast(come)).toInt())
            return count
        }
    }
}
