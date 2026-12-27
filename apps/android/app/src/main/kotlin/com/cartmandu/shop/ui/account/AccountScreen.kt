package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.BuildConfig
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Session
import com.cartmandu.shop.data.User
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.PromiseStrip
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** For the first look only: what this tab will hold, and where it is until then. */
@Composable
fun ComesNext(title: String, icon: ImageVector, page: String) {
    val t = LocalTexts.current
    Column(Modifier.fillMaxSize()) {
        TitleBar(title)
        Column(Modifier.verticalScroll(rememberScrollState()).padding(bottom = LocalBottomSpace.current)) { NextNote(icon, page) }
    }
}

@Composable
private fun NextNote(icon: ImageVector, page: String) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    EmptyState(icon, t("app.firstLook.title"), hint = t("app.firstLook.hint")) {
        QuietButton(t("app.website"), { openWebsite(context, shop.api.address(page)) })
    }
}

@Composable
fun AccountScreen(go: Go) {
    val t = LocalTexts.current
    val session = LocalShop.current.session
    Column(Modifier.fillMaxSize()) {
        TitleBar(t("auth.menu.label"))
        Column(
            Modifier.verticalScroll(rememberScrollState())
                .padding(start = SIDE, end = SIDE, top = SIDE, bottom = SIDE + LocalBottomSpace.current),
            verticalArrangement = Arrangement.spacedBy(GAP),
        ) {
            // Until the phone has looked, it says neither.
            val user = session.user
            if (user != null) {
                Person(user, session)
            } else if (session.known) {
                Visitor(go)
            }
            Text(t("language.label"), style = Shop.type.section)
            Languages()
            PromiseStrip()
            Text(t("app.demoNote"), style = Shop.type.small, color = Colours.inkSoft)
            val version = digits(BuildConfig.VERSION_NAME, t.language)
            Text(t("app.version", "version" to version), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

@Composable
private fun Person(user: User, session: Session) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    Tile {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(2.dp)) {
            Text(t("auth.menu.hi", "name" to user.fullName), style = Shop.type.section)
            for (contact in listOfNotNull(user.email, user.phone)) Text(contact, style = Shop.type.lead, color = Colours.inkSoft)
        }
        HorizontalDivider(color = Colours.rule)
        WordButton(
            t("auth.logout"),
            { session.leave(); notices.say(t("app.signedOut")) },
            Modifier.padding(horizontal = 8.dp),
        )
    }
}

@Composable
private fun Visitor(go: Go) {
    val t = LocalTexts.current
    Tile {
        Column(Modifier.padding(16.dp), Arrangement.spacedBy(10.dp)) {
            Text(t("auth.panel.title"), style = Shop.type.section)
            Text(t("auth.panel.subtitle"), style = Shop.type.lead, color = Colours.inkSoft)
            MainButton(t("auth.login.submit"), { go(Route.SignIn) }, Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun Languages() {
    val t = LocalTexts.current
    val prefs = LocalShop.current.prefs
    Tile(Modifier.selectableGroup()) {
        Language.entries.forEachIndexed { i, language ->
            if (i > 0) HorizontalDivider(color = Colours.rule)
            val on = language == prefs.language
            Row(
                Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton) { prefs.language = language }
                    .heightIn(min = 52.dp).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    t("language.${language.code}"),
                    style = if (on) Shop.type.bodyBold else Shop.type.body,
                    modifier = Modifier.weight(1f),
                )
                if (on) Icon(Icons.check, contentDescription = null, tint = Colours.navyAction)
            }
        }
    }
}
