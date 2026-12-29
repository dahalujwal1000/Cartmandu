package com.cartmandu.shop.ui.questions

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.SavedStateHandle
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Page
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.Question
import com.cartmandu.shop.data.Task
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

/** What was asked about one product: first what has an answer, then the newest. */
@Stable
class QuestionList(
    scope: CoroutineScope,
    kept: SavedStateHandle,
    private val shop: ShopContainer,
    private val slug: String,
) {
    var total by mutableIntStateOf(0)
        private set

    val items = Pager(scope, kept, "questions", Question::id) { cursor ->
        val page = shop.questions.list(slug, cursor?.toInt() ?: 0)
        total = page.total
        Page(page.items, page.nextOffset?.toString())
    }.load()

    val asking = Task(scope)

    init {
        scope.launch { snapshotFlow { shop.questions.changes }.drop(1).collect { items.load(keep = true) } }
    }

    fun ask(words: String, onDone: () -> Unit) = asking.start {
        shop.questions.ask(slug, words)
        onDone()
    }
}
