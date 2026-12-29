package com.cartmandu.shop.ui.orders

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.TrackedOrder
import com.cartmandu.shop.rules.NumberIs
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.orderNumberIs
import com.cartmandu.shop.rules.threadOf
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.account.WebsiteLinks
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.ItemRow
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OptionWords
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException

private const val MOST_LETTERS = 40

@OptIn(SavedStateHandleSaveableApi::class)
class TrackModel(private val shop: ShopContainer, kept: SavedStateHandle) : ViewModel() {
    var number by kept.saveable { mutableStateOf("") }
    var phone by kept.saveable { mutableStateOf("") }
    val finding = Task(viewModelScope)
    var found by mutableStateOf<TrackedOrder?>(null)
        private set

    /** Stays when Android closes the app. The order doesn't: it is asked for again, as it is by then. */
    private var hasFound by kept.saveable { mutableStateOf(false) }

    init {
        if (hasFound) find()
    }

    fun find() = finding.start {
        found = shop.orders.find(number.trim(), phone.trim())
        hasFound = true
    }

    fun another() {
        found = null
        hasFound = false
        number = ""
        phone = ""
    }
}

/** What is wrong with a number, so that a slip is not one of the few guesses the server allows. */
private fun numberProblem(number: String): String? = when {
    number.isBlank() -> "track.numberMissing"
    else -> when (orderNumberIs(number)) {
        NumberIs.WHOLE -> null
        NumberIs.HALF -> "track.numberHalf"
        NumberIs.NONE -> "track.numberWrong"
    }
}

/** An order that was placed without an account, by its number and the mobile number of the address. */
@Composable
fun TrackScreen(model: TrackModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val found = model.found
    BackHandler(enabled = found != null, onBack = model::another)
    Screen({
        TitleBar(
            if (found == null) t("track.title") else t("orders.number", "number" to found.number),
            if (found == null) onBack else model::another,
        )
    }) {
        Column(
            Modifier.weight(1f).aboveTabs().imePadding().verticalScroll(rememberScrollState()).padding(SIDE),
            Arrangement.spacedBy(GAP),
        ) {
            if (found == null) Ask(model, go) else Found(model, found, go)
        }
    }
}

@Composable
private fun Ask(model: TrackModel, go: Go) {
    val t = LocalTexts.current
    val focus = LocalFocusManager.current
    var asked by rememberSaveable { mutableStateOf(false) }
    val task = model.finding
    val wrongNumber = numberProblem(model.number)
    fun find() {
        asked = true
        if (wrongNumber != null || model.phone.isBlank()) return
        focus.clearFocus()
        model.find()
    }
    Text(t("track.intro"), style = Shop.type.body)
    Field(
        t("track.number"),
        model.number,
        { model.number = it.take(MOST_LETTERS) },
        error = if (asked) wrongNumber?.let { t(it) } else null,
        hint = t("track.numberHint"),
    )
    Field(
        t("track.phone"),
        model.phone,
        { model.phone = it.take(MOST_LETTERS) },
        error = if (asked && model.phone.isBlank()) t("track.phoneMissing") else null,
        hint = t("track.phoneHint"),
        keyboard = keys(KeyboardType.Phone, done = true),
        onDone = ::find,
    )
    task.error?.let { NotFound(it, go) }
    MainButton(t(if (task.running) "track.finding" else "track.find"), ::find, Modifier.fillMaxWidth(), enabled = !task.running)
}

@Composable
private fun NotFound(error: IOException, go: Go) {
    val t = LocalTexts.current
    val missing = (error as? Refused)?.code == "order_not_found"
    Note(t(if (missing) "track.notFound" else cartProblem(error)), Tone.BAD)
    if (!missing || LocalShop.current.session.user != null) return
    Text(t("track.account"), style = Shop.type.lead)
    QuietButton(t("auth.login.submit"), { go(Route.SignIn()) }, Modifier.fillMaxWidth())
}

/** Only to look at: whoever knows both numbers is not proven to be the buyer (ADR 0046). */
@Composable
private fun Found(model: TrackModel, order: TrackedOrder, go: Go) {
    val t = LocalTexts.current
    PlacedLine(order.status, order.pickup, order.placedAt, order.sellerName)
    if (order.status !in OrderStatus.CLOSED) {
        Part(title = null) {
            Thread(threadOf(order.status, order.events.map { it.status }, order.paymentMethod), order.number, order.pickup)
            if (order.status in OrderStatus.ON_ITS_WAY) {
                val left = order.status == OrderStatus.SHIPPED
                Arrival(Arriving(order.earliestDate, order.latestDate, order.pickup, order.expectedNow, left))
            }
            if (order.status == OrderStatus.AT_DOOR) Text(t("track.code"), style = Shop.type.label)
        }
    }
    Part(t("orders.items")) {
        order.items.forEachIndexed { i, item ->
            if (i > 0) HorizontalDivider(color = Colours.rule)
            ItemRow(Glimpse(item.productSlug, item.nameEn, item.nameNe, item.image), { go(Route.Product(item.productSlug)) }) {
                OptionWords(item.variantAttributes)
                Text("× ${formatNumber(item.quantity.toLong(), t.language)}", style = Shop.type.lead, color = Colours.inkSoft)
            }
        }
    }
    History(order.events.map { Happened(it.status, it.at) }, order.pickup)
    Text("${t("track.onlyLook")} ${t("track.lost")}", style = Shop.type.lead, color = Colours.inkSoft)
    WebsiteLinks("complaints.title" to "/complaints?order=${order.number}")
    QuietButton(t("track.link"), model::another, Modifier.fillMaxWidth())
}
