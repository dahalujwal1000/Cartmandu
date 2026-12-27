package com.cartmandu.shop.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts

/** Without an app store nobody gets a new version by itself, so the shop can say that this one is
 *  too old. The website always works. */
@Composable
fun UpdateScreen() {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    Column(Modifier.fillMaxSize()) {
        TitleBar(t("app.name"))
        EmptyState(Icons.phone, t("app.update.title"), hint = t("app.update.hint")) {
            MainButton(t("app.website"), { openWebsite(context, shop.api.shop) })
        }
    }
}
