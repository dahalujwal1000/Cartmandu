package com.cartmandu.shop.ui.news

import android.Manifest
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.PhoneNews
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SwitchRow
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The switch for order messages on this phone, in the notification settings. */
@Composable
fun PhoneNewsSwitch() {
    val t = LocalTexts.current
    val news = LocalShop.current.phoneNews
    if (!news.possible) return
    val turn = rememberTurn()
    Part(null) {
        SwitchRow(t("app.phoneNews.switch"), t("app.phoneNews.hint"), news.on, turn::set)
        if (turn.refused) Blocked()
    }
}

/** Asks once there is an order to hear about, and never before. */
@Composable
fun PhoneNewsOffer() {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val news = shop.phoneNews
    if (!news.possible || shop.session.user == null) return
    val turn = rememberTurn()
    Part(null) {
        Text(t(if (news.on) "app.phoneNews.on" else "app.phoneNews.offer"), style = Shop.type.body)
        if (turn.refused) {
            Blocked()
        } else if (!news.on) {
            QuietButton(t("app.phoneNews.turnOn"), { turn.set(true) }, Modifier.fillMaxWidth())
        }
    }
}

/** Turns them on or off. Android 13 and newer ask the buyer as well, the first time. */
private class Turn(private val news: PhoneNews, private val asking: MutableState<Boolean>, private val ask: (() -> Unit)?) {
    /** Not while the question is still on the screen. */
    val refused: Boolean get() = news.blocked && !asking.value

    fun set(on: Boolean) {
        news.set(on)
        if (!news.blocked || ask == null) return
        asking.value = true
        ask.invoke()
    }
}

@Composable
private fun rememberTurn(): Turn {
    val news = LocalShop.current.phoneNews
    val asking = rememberSaveable { mutableStateOf(false) }
    val ask = rememberLauncherForActivityResult(RequestPermission()) {
        news.lookAgain()
        asking.value = false
    }
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return Turn(news, asking, ask = null)
    return Turn(news, asking) { ask.launch(Manifest.permission.POST_NOTIFICATIONS) }
}

@Composable
private fun Blocked() {
    val t = LocalTexts.current
    val here = LocalContext.current
    val news = LocalShop.current.phoneNews
    // They may come back from the settings.
    WhileShown(news) { news.lookAgain() }
    Note(t("app.phoneNews.blocked"), Tone.LOOK)
    WordButton(t("app.phoneNews.settings"), { openSettings(here) }, InLine)
}

private fun openSettings(here: Context) {
    val settings = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, here.packageName)
    } else {
        Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", here.packageName, null))
    }
    here.startActivity(settings)
}
