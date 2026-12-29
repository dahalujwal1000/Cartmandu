package com.cartmandu.shop.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Talk
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.OpenRow
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberListPlace
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.coroutines.delay

private const val LOOK_EVERY_MS = 60_000L
private const val WAITING_ROWS = 4

class TalksModel(shop: ShopContainer) : ViewModel() {
    val talks = Loader(viewModelScope) { shop.talks.list() }

    suspend fun follow() {
        while (true) {
            talks.lookAgain()
            delay(LOOK_EVERY_MS)
        }
    }
}

/** The buyer's conversations with shops, the newest first. */
@Composable
fun TalksScreen(model: TalksModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    OwnPage(t("chat.title"), onBack, Icons.chat, t("chat.intro"), go) {
        WhileShown(model) { model.follow() }
        Talks(model.talks, go)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Talks(talks: Loader<List<Talk>>, go: Go) {
    val t = LocalTexts.current
    val arrival = rememberArrival(talks.state is Load.Waiting)
    WhenBackOnline(talks::refresh)
    PullToRefreshBox(talks.refreshing, talks::refresh, Modifier.fillMaxSize()) {
        LazyColumn(
            Modifier.fillMaxSize(),
            rememberListPlace(talks.state is Load.Ready),
            contentPadding = PaddingValues(SIDE, SIDE, SIDE, SIDE + LocalBottomSpace.current),
            verticalArrangement = Arrangement.spacedBy(GAP),
        ) {
            when (val state = talks.state) {
                Load.Waiting -> item(key = "waiting") { Waiting() }
                is Load.Failed -> item(key = "failed") { FailedState(state.error, { talks.load() }) }
                is Load.Ready -> if (state.value.isEmpty()) {
                    item(key = "empty") { EmptyState(Icons.chat, t("chat.empty")) }
                } else {
                    items(state.value, key = Talk::id) { Entry(it, go, Modifier.arriving(arrival)) }
                }
            }
        }
    }
}

@Composable
private fun Waiting() {
    Column(verticalArrangement = Arrangement.spacedBy(GAP)) {
        repeat(WAITING_ROWS) { WaitingBox(Modifier.fillMaxWidth().height(96.dp), Corners.card) }
        WaitingNote()
    }
}

@Composable
private fun Entry(talk: Talk, go: Go, modifier: Modifier) = Tile(modifier) {
    OpenRow({ go(Route.Talk(talk.id)) }) { About(talk) }
}

@Composable
private fun ColumnScope.About(talk: Talk) {
    val t = LocalTexts.current
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(talk.otherName, Modifier.weight(1f), style = Shop.type.label)
        if (talk.unread > 0) {
            Text(
                t("chat.unread", "count" to talk.unread),
                Modifier.background(Colours.navyAction, Corners.pill).padding(horizontal = 8.dp, vertical = 1.dp),
                style = Shop.type.smallBold,
                color = Colours.white,
            )
        }
    }
    Text(subjectOf(talk, t), style = Shop.type.small, color = Colours.inkSoft)
    talk.lastMessage?.let {
        val style = if (talk.unread > 0) Shop.type.label else Shop.type.lead
        Text(it, style = style, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    talk.lastMessageAt?.let { Text(formatDateTime(it, t.language), style = Shop.type.small, color = Colours.inkSoft) }
}
