package com.cartmandu.shop.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.ChatMessage
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.data.TalkPage
import com.cartmandu.shop.data.value
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.keepsNoticesOff
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val LONGEST = 1000
private const val MOST_LINES = 4

/** One conversation. [name]: the shop, as long as only that is known. */
@Composable
fun TalkScreen(model: TalkModel, name: String?, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val state = model.page.state
    OwnPage(state.value?.thread?.otherName ?: name ?: t("chat.title"), onBack, Icons.chat, t("chat.intro"), go) {
        WhileShown(model) { model.follow() }
        WhenBackOnline(model.page::refresh)
        when (state) {
            Load.Waiting -> Column(Modifier.padding(SIDE)) {
                WaitingBox(Modifier.fillMaxWidth().height(76.dp), Corners.card)
                WaitingNote()
            }
            is Load.Failed -> {
                val gone = (state.error as? Refused)?.gone == true
                if (gone) EmptyState(Icons.chat, t("app.talkGone")) else FailedState(state.error, { model.page.load() })
            }
            is Load.Ready -> Conversation(model, state.value, go)
        }
    }
}

@Composable
private fun ColumnScope.Conversation(model: TalkModel, page: TalkPage, go: Go) {
    val t = LocalTexts.current
    var reported by rememberSaveable { mutableStateOf<String?>(null) }
    val about = pageOf(page.thread)
    Column(Modifier.background(Colours.white)) {
        if (about != null) LinkRow(subjectOf(page.thread, t), { go(about) }, Modifier.padding(horizontal = SIDE))
        HorizontalDivider(color = Colours.rule)
    }
    val list = rememberLazyListState()
    KeepAtTheEnd(list, page.messages)
    LazyColumn(
        Modifier.weight(1f).fillMaxWidth(),
        list,
        PaddingValues(SIDE),
        reverseLayout = true,
        verticalArrangement = Arrangement.spacedBy(10.dp, Alignment.Bottom),
    ) {
        items(page.messages.asReversed(), key = ChatMessage::id) { message ->
            Bubble(message, newest = message === page.messages.last()) { reported = message.id }
        }
        if (page.messages.isEmpty()) {
            item(key = "none") { Text(t("chat.noMessages"), style = Shop.type.lead, color = Colours.inkSoft) }
        }
        item(key = "safety") { Note(t("chat.safety"), Tone.LOOK) }
    }
    Answer(model)
    page.messages.firstOrNull { it.id == reported }?.let { ReportSheet(model, it) { reported = null } }
}

/** New messages come into view, unless the buyer is reading further up. Their own always do. */
@Composable
private fun KeepAtTheEnd(list: LazyListState, messages: List<ChatMessage>) {
    val newest = messages.lastOrNull()
    var last by remember { mutableStateOf(newest?.id) }
    LaunchedEffect(newest?.id) {
        // The list holds on to what was the newest one before, which now stands above these.
        val new = messages.takeLastWhile { it.id != last }.size
        last = newest?.id
        if (newest != null && (newest.mine || list.firstVisibleItemIndex <= new)) list.animateScrollToItem(0)
    }
}

/** Where the buyer writes. It stays above the keyboard. */
@Composable
private fun Answer(model: TalkModel) {
    val t = LocalTexts.current
    var words by rememberSaveable { mutableStateOf("") }
    val offline = LocalShop.current.net.offline
    val send = {
        val sent = words
        // What was typed in the meantime stays.
        model.send(sent.trim()) { words = words.removePrefix(sent) }
    }
    Column(Modifier.background(Colours.white).imePadding().keepsNoticesOff().navigationBarsPadding()) {
        HorizontalDivider(color = Colours.rule)
        Column(Modifier.padding(horizontal = SIDE, vertical = 8.dp), Arrangement.spacedBy(6.dp)) {
            model.sending.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Field(
                    t("chat.yourMessage"),
                    words,
                    { words = it.take(LONGEST) },
                    Modifier.weight(1f),
                    hint = t("chat.hiddenNote"),
                    most = MOST_LINES,
                )
                MainButton(
                    t("chat.send"),
                    send,
                    Modifier.padding(top = 8.dp),
                    enabled = words.isNotBlank() && !model.sending.running && !offline,
                )
            }
        }
    }
}
