package com.cartmandu.shop.ui

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Answer.No
import com.cartmandu.shop.data.NotInstalled
import com.cartmandu.shop.data.Step
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.Notices
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.whyFailed
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException

private const val ALL = 100f

/** Without an app store nobody gets a new version by itself, so the shop says when there is one: once,
 *  and from then on only in the account. */
@Composable
fun SayNewVersion(notices: Notices, onMore: () -> Unit) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val newer = shop.newerApp
    LaunchedEffect(newer) {
        if (newer == null || newer <= shop.prefs.versionSaid) return@LaunchedEffect
        shop.prefs.versionSaid = newer
        notices.say(t("app.update.ready"), t("app.update.how"), onMore)
    }
}

/** There is a new version, and the button that brings it. */
@Composable
fun NewVersion(version: Int) {
    val t = LocalTexts.current
    Tile {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(6.dp)) {
            Text(t("app.update.ready"), style = Shop.type.section, modifier = Modifier.semantics { heading() })
            GetUpdate(version)
        }
    }
}

/** This version no longer works with the shop. The website always does. */
@Composable
fun UpdateScreen() {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    Screen({ TitleBar(t("app.name")) }) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            EmptyState(Icons.phone, t("app.update.title"), hint = t("app.update.hint")) {
                shop.newerApp?.let { NewVersion(it) }
                QuietButton(t("app.website"), { openWebsite(context, shop.api.shop) })
            }
        }
    }
}

@Composable
private fun GetUpdate(version: Int) {
    val t = LocalTexts.current
    val updater = LocalShop.current.updater
    val update = rememberUpdate(version)
    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
        when (val step = updater.step) {
            Step.Ready -> {
                Text(t("app.update.steps"), style = Shop.type.body)
                if (!updater.allowed) Text(t("app.update.allow"), style = Shop.type.body)
                MainButton(t("app.update.now"), update)
            }
            is Step.Coming -> {
                Text(t("app.update.coming", "percent" to step.percent), style = Shop.type.body)
                LinearProgressIndicator(
                    progress = { step.percent / ALL },
                    modifier = Modifier.fillMaxWidth(),
                    color = Colours.navyAction,
                    trackColor = Colours.creamShade,
                )
            }
            Step.Installing -> Note(t("app.update.installing"), Tone.LOOK)
            is Step.Asked -> {
                Note(t("app.update.asked"), Tone.LOOK)
                MainButton(t("app.update.install"), step.open)
            }
            is Step.Failed -> DidNotWork(step.why, update)
        }
    }
}

/** Starts it, the first time by way of the phone's settings, where the owner has to allow it. On some
 *  phones that closes the app; Android then hands the answer to the next one. */
@Composable
private fun rememberUpdate(version: Int): () -> Unit {
    val updater = LocalShop.current.updater
    val here = LocalContext.current
    val settings = rememberLauncherForActivityResult(StartActivityForResult()) {
        if (updater.allowed) updater.start(version)
    }
    return {
        if (updater.allowed || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            updater.start(version)
        } else {
            val app = Uri.fromParts("package", here.packageName, null)
            settings.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, app))
        }
    }
}

/** The old version goes on working, so there is no hurry. */
@Composable
private fun DidNotWork(why: IOException, onRetry: () -> Unit) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val words = when ((why as? NotInstalled)?.why) {
        No.STOPPED -> t("app.update.stopped")
        No.NO_ROOM -> t("app.update.noRoom")
        No.UNFIT -> t("app.update.unfit")
        null -> whyFailed(why, t)
    }
    Note(words, Tone.BAD)
    MainButton(t("catalog.retry"), onRetry)
    QuietButton(t("app.update.fromWebsite"), { openWebsite(context, "${shop.api.shop}/app") })
}
