package com.cartmandu.shop.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Notices
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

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

/** How to get it. */
@Composable
fun NewVersion() {
    val t = LocalTexts.current
    Tile {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(6.dp)) {
            Text(t("app.update.ready"), style = Shop.type.section, modifier = Modifier.semantics { heading() })
            Text(t("app.update.steps"), style = Shop.type.body)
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
        EmptyState(Icons.phone, t("app.update.title"), hint = t("app.update.hint")) {
            MainButton(t("app.website"), { openWebsite(context, shop.api.shop) })
        }
    }
}
