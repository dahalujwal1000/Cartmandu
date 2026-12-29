package com.cartmandu.shop.ui.questions

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Question
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WhenBackOnline
import com.cartmandu.shop.ui.parts.listEnd
import com.cartmandu.shop.ui.parts.rememberListPlace
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts

class QuestionsModel(shop: ShopContainer, kept: SavedStateHandle, slug: String) : ViewModel() {
    val list = QuestionList(viewModelScope, kept, shop, slug)
}

/** All questions about one product. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuestionsScreen(model: QuestionsModel, route: Route.Questions, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val pager = model.list.items
    WhenBackOnline(pager::lookAgain)
    Screen({ TitleBar(t("questions.title"), onBack) }) {
        PullToRefreshBox(pager.refreshing, { pager.load(keep = true) }, Modifier.weight(1f)) {
            LazyColumn(
                Modifier.fillMaxSize(),
                rememberListPlace(pager.whole),
                contentPadding = PaddingValues(SIDE, SIDE, SIDE, SIDE + LocalBottomSpace.current),
                verticalArrangement = Arrangement.spacedBy(GAP),
            ) {
                item(key = "product") {
                    val words = route.name?.let { t("chat.aboutProduct", "name" to it) } ?: t("catalog.aboutItem")
                    Tile { LinkRow(words, { go(Route.Product(route.slug)) }, Modifier.padding(horizontal = 14.dp)) }
                }
                item(key = "ask") { Ask(model.list, go) }
                when (val state = pager.state) {
                    Load.Waiting -> item(key = "waiting") { WaitingBox(Modifier.fillMaxWidth().height(96.dp)) }
                    is Load.Failed -> item(key = "failed") { FailedState(state.error, { pager.load() }) }
                    is Load.Ready -> {
                        if (state.value.isEmpty()) item(key = "none") { EmptyState(Icons.chat, t("questions.none")) }
                        items(state.value, key = Question::id) { Tile { QuestionItem(it, Modifier.padding(14.dp)) } }
                        listEnd(pager)
                    }
                }
            }
        }
    }
}
