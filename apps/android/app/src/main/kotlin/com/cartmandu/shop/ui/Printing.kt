package com.cartmandu.shop.ui

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.util.AndroidRuntimeException
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.staticCompositionLocalOf

/** Hands a page to Android's print window, which also saves it as a PDF. False where a phone can't. */
fun interface Printer {
    fun print(context: Context, name: String, page: String): Boolean
}

/** Only for tests, which put their own here. Otherwise every screen that prints has a [PhonePrinter]. */
val LocalPrinter = staticCompositionLocalOf<Printer?> { null }

/** Belongs to one screen and goes with it, because the page it draws holds on to that screen. */
class PhonePrinter : Printer {
    /** Android draws the page after this call has ended, so something has to hold on to it until then. */
    private var drawing: WebView? = null

    override fun print(context: Context, name: String, page: String): Boolean {
        val manager = context.getSystemService(PrintManager::class.java) ?: return false
        val view = try {
            WebView(context)
        } catch (_: AndroidRuntimeException) {
            return false // no WebView on this phone, or it is being updated: the screen says so
        }
        // It only draws what it is given: no scripts (Android's default), no files, no internet.
        view.settings.blockNetworkLoads = true
        view.settings.allowFileAccess = false
        view.webViewClient = object : WebViewClient() {
            override fun onPageFinished(done: WebView, url: String?) {
                if (drawing !== done) return
                drawing = null
                val paper = PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build()
                manager.print(name, done.createPrintDocumentAdapter(name), paper)
            }
        }
        drawing = view
        view.loadDataWithBaseURL(null, page, "text/html", "utf-8", null)
        return true
    }
}
