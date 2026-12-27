package com.cartmandu.shop.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import androidx.core.net.toUri

/** Opens a page of the shop in the phone's browser. Without naming the browser, the phone would
 *  hand a link to the shop straight back to this app. */
fun openWebsite(context: Context, address: String) {
    val page = address.toUri()
    val browser = Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_BROWSER)
        .setData(page).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    try {
        context.startActivity(browser)
    } catch (_: ActivityNotFoundException) {
        openAnywhere(context, Intent(Intent.ACTION_VIEW, page))
    }
}

/** The phone's own list of apps to send a link with. */
fun shareLink(context: Context, name: String, address: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain")
        .putExtra(Intent.EXTRA_SUBJECT, name).putExtra(Intent.EXTRA_TEXT, address)
    openAnywhere(context, Intent.createChooser(send, name))
}

/** A phone without a browser has nothing to open; then the tap does nothing. */
private fun openAnywhere(context: Context, intent: Intent) {
    try {
        context.startActivity(intent)
    } catch (_: ActivityNotFoundException) {
        return
    }
}
