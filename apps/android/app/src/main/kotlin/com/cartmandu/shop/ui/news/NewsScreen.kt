package com.cartmandu.shop.ui.news

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.NewsItem
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.formatTime
import com.cartmandu.shop.rules.kathmanduDay
import com.cartmandu.shop.rules.kathmanduToday
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.listEnd
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberListPlace
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.time.LocalDate

private const val WAITING_ROWS = 4

class NewsModel(shop: ShopContainer, kept: SavedStateHandle) : ViewModel() {
    val news = shop.news
    val list = Pager(viewModelScope, kept, "news", NewsItem::id) { news.page(it) }
    val marking = Task(viewModelScope)

    fun markAll() = marking.start { news.readAll(list.state.value.orEmpty()) }
}

/** What happened to the buyer's orders and saved products, the newest first. */
@Composable
fun NewsScreen(model: NewsModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    OwnPage(t("notifications.title"), onBack, Icons.bell, t("notifications.intro"), go) {
        WhileShown(model) { model.list.lookAgain() }
        News(model, go)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun News(model: NewsModel, go: Go) {
    val t = LocalTexts.current
    val list = model.list
    val arrival = rememberArrival(list.state is Load.Waiting)
    WhenBackOnline(list::lookAgain)
    PullToRefreshBox(list.refreshing, { list.load(keep = true) }, Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            rememberListPlace(list.whole),
            contentPadding = PaddingValues(SIDE, SIDE, SIDE, SIDE + LocalBottomSpace.current),
            verticalArrangement = Arrangement.spacedBy(GAP),
        ) {
            when (val state = list.state) {
                Load.Waiting -> item(key = "waiting") { Waiting() }
                is Load.Failed -> item(key = "failed") { FailedState(state.error, { list.load() }) }
                is Load.Ready -> {
                    if (state.value.isEmpty()) item(key = "empty") { EmptyState(Icons.bell, t("notifications.empty")) }
                    val days = state.value.groupBy { kathmanduDay(it.createdAt) }.toList()
                    itemsIndexed(days, key = { _, it -> it.first.toString() }) { i, (day, news) ->
                        Column(verticalArrangement = Arrangement.spacedBy(GAP)) {
                            // Not a row of its own: it comes later than the others, and would move the place in the list.
                            if (i == 0 && model.news.unread > 0) MarkAll(model)
                            Day(day, news, model, go, Modifier.arriving(arrival))
                        }
                    }
                    listEnd(list)
                }
            }
        }
    }
}

@Composable
private fun Waiting() {
    Column(verticalArrangement = Arrangement.spacedBy(GAP)) {
        repeat(WAITING_ROWS) { WaitingBox(Modifier.fillMaxWidth().height(76.dp), Corners.card) }
        WaitingNote()
    }
}

@Composable
private fun MarkAll(model: NewsModel) {
    val t = LocalTexts.current
    Column {
        model.marking.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
        WordButton(t("notifications.markAll"), model::markAll, InLine, enabled = !model.marking.running)
    }
}

@Composable
private fun Day(day: LocalDate, news: List<NewsItem>, model: NewsModel, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    Column(modifier, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val words = remember(day, t) { dayWords(day, t) }
        Text(words, style = Shop.type.label, color = Colours.inkSoft, modifier = Modifier.semantics { heading() })
        Tile {
            news.forEachIndexed { i, item ->
                if (i > 0) HorizontalDivider(color = Colours.rule)
                Row(item, model, go)
            }
        }
    }
}

private fun dayWords(day: LocalDate, t: Texts): String {
    val today = kathmanduToday()
    return when (day) {
        today -> t("common.today")
        today.minusDays(1) -> t("common.yesterday")
        else -> formatDay(day.toString(), t.language, bs = true)
    }
}

@Composable
private fun Row(item: NewsItem, model: NewsModel, go: Go) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val new = !model.news.isRead(item)
    val place = whereTo(item)
    val opening = rememberOpening()
    val open = {
        model.news.read(item)
        when (place) {
            is Place.InApp -> opening { go(place.route) }
            is Place.Website -> openWebsite(context, shop.api.address(place.path))
            null -> Unit
        }
    }
    val look = lookOf(item)
    Row(
        Modifier.opens(opening).fillMaxWidth().clickable(role = Role.Button, onClick = open)
            .semantics { if (new) stateDescription = t("notifications.unread").trimEnd(':') }
            .padding(14.dp),
        Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(38.dp).background(look.tone.ground, Corners.small), Alignment.Center) {
            Icon(look.icon(), contentDescription = null, tint = look.tone.ink, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f)) {
            Text(newsWords(item, t), style = if (new) Shop.type.label else Shop.type.lead)
            Text(formatTime(item.createdAt, t.language), style = Shop.type.small, color = Colours.inkSoft)
        }
        if (new) Box(Modifier.padding(top = 8.dp).size(10.dp).background(Colours.navyAction, CircleShape))
    }
}
