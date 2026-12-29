package com.cartmandu.shop.ui.parts

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridScope
import androidx.compose.foundation.lazy.grid.LazyGridState
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.value
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** Two columns from 360 dp on, as on the website; more on wide screens. */
private val CARD_LEAST = 152.dp
private val CARD_IN_ROW = 160.dp
val SIDE = 16.dp
val GAP = 12.dp

/** Ask for more when this many cards are still below the screen. */
private const val BEFORE_THE_END = 6
private const val WAITING_CARDS = 6

/** The way back to the top is long after this many cards. */
private const val FAR = 12
private const val FADE_MS = 150

/** The height of the bar with the tabs, which lies over the lists. */
val LocalBottomSpace = compositionLocalOf { 0.dp }

/** For a page that scrolls as a whole: it ends where the tabs begin. Whatever the phone or a screen
 *  reader scrolls into view is then really in view, and not under them. */
@Composable
fun Modifier.aboveTabs(): Modifier {
    val tabs = LocalBottomSpace.current
    return padding(bottom = tabs).consumeWindowInsets(PaddingValues(bottom = tabs))
}

/** Says when the buyer taps the tab they are in already: the page goes back to its top. */
val LocalToTop = staticCompositionLocalOf<Flow<Unit>> { emptyFlow() }

/** A page of cards that can be pulled down to load again. [lookAgain]: the same without a sign of it, for
 *  the moment when the internet is back. The buyer may be far down in the list, and stays there. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CardPage(
    refreshing: Boolean,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    state: LazyGridState = rememberLazyGridState(),
    lookAgain: () -> Unit = onRefresh,
    top: Dp = SIDE,
    content: LazyGridScope.() -> Unit,
) {
    val toTop = LocalToTop.current
    LaunchedEffect(toTop, state) { toTop.collect { state.toTop() } }
    WhenBackOnline(lookAgain)
    PullToRefreshBox(refreshing, onRefresh, modifier.fillMaxSize()) {
        LazyVerticalGrid(
            columns = GridCells.Adaptive(CARD_LEAST),
            state = state,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(SIDE, top, SIDE, SIDE + LocalBottomSpace.current),
            horizontalArrangement = Arrangement.spacedBy(GAP),
            verticalArrangement = Arrangement.spacedBy(GAP),
            content = content,
        )
        ToTop(state, Modifier.align(Alignment.BottomEnd).padding(end = SIDE, bottom = SIDE + LocalBottomSpace.current))
    }
}

/** From far away it doesn't run past everything in between. */
private suspend fun LazyGridState.toTop() {
    if (firstVisibleItemIndex > FAR) scrollToItem(FAR)
    animateScrollToItem(0)
}

@Composable
private fun ToTop(state: LazyGridState, modifier: Modifier) {
    val far by remember(state) { derivedStateOf { state.firstVisibleItemIndex > FAR } }
    val scope = rememberCoroutineScope()
    AnimatedVisibility(far, modifier, enter = fadeIn(tween(FADE_MS)), exit = fadeOut(tween(FADE_MS))) {
        RoundIcon(
            Icons.arrowUp,
            LocalTexts.current("app.toTop"),
            { scope.launch { state.toTop() } },
            Modifier.shadow(2.dp, CircleShape).background(Colours.white, CircleShape).border(1.dp, Colours.rule, CircleShape),
            tint = Colours.navyAction,
        )
    }
}

/** Something as wide as the page, between the cards. */
fun LazyGridScope.wide(key: String, content: @Composable () -> Unit) {
    item(key = key, span = { GridItemSpan(maxLineSpan) }, contentType = key) { content() }
}

fun LazyGridScope.waitingCards() {
    wide("waiting-note") { WaitingNote() }
    items(WAITING_CARDS, contentType = { "waiting" }) { WaitingCard() }
}

/** The end of a list that goes on: a wheel, or a button when it did not load. */
fun LazyGridScope.listEnd(pager: Pager<*>) {
    if (!pager.hasMore) return
    wide("list-end") { ListEnd(pager) }
}

/** In a list of rows the next page is asked for when the end comes in sight. */
fun LazyListScope.listEnd(pager: Pager<*>) {
    if (!pager.hasMore) return
    item(key = "list-end") {
        LaunchedEffect(pager.turns) { pager.more() }
        ListEnd(pager)
    }
}

@Composable
private fun ListEnd(pager: Pager<*>) {
    Box(Modifier.fillMaxWidth().padding(16.dp), Alignment.Center) {
        if (pager.moreFailed) {
            QuietButton(LocalTexts.current("catalog.retry"), onClick = pager::more)
        } else {
            CircularProgressIndicator(color = Colours.navyAction)
        }
    }
}

/** Loads the next page a little before the buyer gets there. */
@Composable
fun LoadMore(state: LazyGridState, pager: Pager<*>) {
    // Once after every page: only then the list has its new length, and its end is near or far.
    LaunchedEffect(state, pager, pager.turns) {
        snapshotFlow { state.isNearItsEnd }.first { it }
        pager.more()
    }
}

private val LazyGridState.isNearItsEnd: Boolean
    get() = (layoutInfo.visibleItemsInfo.maxOfOrNull { it.index } ?: 0) >= layoutInfo.totalItemsCount - BEFORE_THE_END

/** Another filter or order shows its list from the top. A page that only comes back keeps its place. */
@Composable
fun FromTheTop(state: LazyGridState, pager: Pager<*>) {
    LaunchedEffect(state, pager) {
        snapshotFlow { pager.outdated }.drop(1).collect { old -> if (!old) state.requestScrollToItem(0) }
    }
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: () -> Unit = {}) {
    Row(modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, style = Shop.type.section, modifier = Modifier.weight(1f).semantics { heading() })
        if (action != null) {
            TextButton(onAction, contentPadding = PaddingValues(horizontal = 8.dp)) {
                Text(action, style = Shop.type.label, color = Colours.navyAction)
            }
        }
    }
}

/** A heading and cards to swipe sideways. It reaches to both edges of the phone, although the page
 *  around it keeps a margin. */
@Composable
fun <T> SwipeRow(
    title: String,
    items: List<T>,
    key: (T) -> Any,
    modifier: Modifier = Modifier,
    action: String? = null,
    onAction: () -> Unit = {},
    width: Dp = CARD_IN_ROW,
    card: @Composable (T, Modifier) -> Unit,
) {
    Column(modifier) {
        SectionTitle(title, action = action, onAction = onAction)
        LazyRow(
            modifier = Modifier.outOfMargin(SIDE),
            contentPadding = PaddingValues(horizontal = SIDE, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(GAP),
        ) {
            items(items, key = key) { card(it, Modifier.width(width)) }
        }
    }
}
