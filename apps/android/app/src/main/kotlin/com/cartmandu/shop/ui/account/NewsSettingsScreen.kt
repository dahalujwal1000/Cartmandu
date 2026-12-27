package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.NewsSettings
import com.cartmandu.shop.data.NewsSwitches
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.news.PhoneNewsSwitch
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.FormColumn
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.SwitchRow
import com.cartmandu.shop.ui.parts.TickRow
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private val GROUPS = listOf("orders", "returns", "shopping")
private val SHOPPING = setOf("price_drop", "back_in_stock", "question_answered")
private const val PRICE = "price_drop"

/** The website's groups (account/AccountSettings.tsx). */
private fun groupOf(kind: String): String = when {
    kind.startsWith("return_") || kind.startsWith("dispute_") || kind == "order_disputed" || kind == "order_refunded" -> "returns"
    kind in SHOPPING -> "shopping"
    else -> "orders"
}

class NewsSettingsModel(shop: ShopContainer) : ViewModel() {
    val switches = NewsSwitches(shop.account, shop.scope).also { it.answer.load() }
}

/** Which updates also come by email or text. */
@Composable
fun NewsSettingsScreen(model: NewsSettingsModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val switches = model.switches
    OwnPage(t("app.newsSettings"), onBack, Icons.bell, t("account.notifications.intro"), go) { user ->
        FormColumn {
            Text(t("account.notifications.intro"), style = Shop.type.lead, color = Colours.inkSoft)
            PhoneNewsSwitch()
            when (val state = switches.answer.state) {
                Load.Waiting -> repeat(2) { WaitingBox(Modifier.fillMaxWidth().height(84.dp), Corners.card) }
                is Load.Failed -> FailedState(state.error, { switches.answer.load() })
                is Load.Ready -> {
                    val now = switches.now ?: state.value
                    switches.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
                    Summary(now, switches, byEmail = user.email != null, go)
                    Single(now, switches)
                }
            }
        }
    }
}

/** One switch for all that belongs together. */
@Composable
private fun Summary(now: NewsSettings, switches: NewsSwitches, byEmail: Boolean, go: Go) {
    val t = LocalTexts.current

    @Composable
    fun row(kinds: List<String>, title: String, hint: String) {
        if (kinds.isEmpty()) return
        val on = now.items.filter { it.kind in kinds }.all { it.outsideApp }
        SwitchRow(t(title), t(hint), on, { switches.set(kinds, it) })
    }
    Part(null) {
        // Without an email address the texts are all there is.
        if (byEmail) {
            SwitchRow(
                t("account.notifications.sms"),
                if (now.hasPhone) t("account.notifications.smsHint") else null,
                now.hasPhone && now.smsUpdates,
                switches::setTexts,
                enabled = now.hasPhone,
            )
            if (!now.hasPhone) WordButton(t("account.notifications.smsNoPhone"), { go(Route.Details) }, InLine)
            HorizontalDivider(color = Colours.rule)
        }
        val orders = now.items.map { it.kind }.filter { groupOf(it) == "orders" }
        row(orders, if (byEmail) "account.notifications.orderEmail" else "account.notifications.sms", "account.notifications.orderHint")
        HorizontalDivider(color = Colours.rule)
        row(now.items.map { it.kind }.filter { it == PRICE }, "account.notifications.price", "account.notifications.priceHint")
    }
}

@Composable
private fun Single(now: NewsSettings, switches: NewsSwitches) {
    val t = LocalTexts.current
    var open by rememberSaveable { mutableStateOf(false) }
    if (!open) {
        WordButton(t("account.notifications.manage"), { open = true }, InLine)
        return
    }
    for (group in GROUPS) {
        val items = now.items.filter { groupOf(it.kind) == group }
        if (items.isEmpty()) continue
        Part(t("account.notifications.groups.$group")) {
            for (item in items) {
                val key = "account.notifications.kinds.${item.kind}"
                TickRow(if (t.has(key)) t(key) else item.kind, item.outsideApp, { switches.set(listOf(item.kind), it) })
            }
        }
    }
}
