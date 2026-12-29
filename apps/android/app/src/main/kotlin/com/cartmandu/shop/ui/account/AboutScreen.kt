package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.cartmandu.shop.BuildConfig
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.NewVersion
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.PromiseStrip
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** What somebody looks for once: how the shop works, its rules, and what this app is. */
@Composable
fun AboutScreen(go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    Screen({ TitleBar(t("app.about"), onBack) }) {
        Column(
            Modifier.aboveTabs().verticalScroll(rememberScrollState()).padding(SIDE),
            Arrangement.spacedBy(GAP),
        ) {
            if (LocalShop.current.newerApp != null) NewVersion()
            PromiseStrip()
            Text(t("app.onWebsite"), style = Shop.type.section, modifier = Modifier.semantics { heading() })
            WebsiteLinks(
                "site.help.title" to "/help",
                "site.contact.title" to "/contact",
                "site.returns.title" to "/returns-policy",
                "site.terms.title" to "/terms",
                "site.privacy.title" to "/privacy",
            )
            Links(Link(t("app.licences")) { go(Route.Licences) })
            Text(t("app.demoNote"), style = Shop.type.small, color = Colours.inkSoft)
            val version = digits(BuildConfig.VERSION_NAME, t.language)
            Text(t("app.version", "version" to version), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}
