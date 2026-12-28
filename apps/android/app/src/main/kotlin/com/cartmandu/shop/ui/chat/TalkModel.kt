package com.cartmandu.shop.ui.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.ChatMessage
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.StartTalk
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.ui.Route
import kotlinx.coroutines.delay

private const val SOON_MS = 5_000L

/** One conversation. [find] says which: a new one gets its number only from the server. */
class TalkModel private constructor(private val shop: ShopContainer, private val find: suspend () -> String) : ViewModel() {
    constructor(shop: ShopContainer, route: Route.Talk) : this(shop, { route.id })

    constructor(shop: ShopContainer, route: Route.NewTalk) :
        this(shop, { shop.talks.start(StartTalk(route.order, route.seller, route.product)).id })

    private var id: String? = null
    val page = Loader(viewModelScope) { shop.talks.read(id ?: find().also { id = it }) }
    val sending = Task(viewModelScope)
    val reporting = Task(viewModelScope)

    /** Looks for new messages while somebody reads, as often as the server says. */
    suspend fun follow() {
        page.lookAgain()
        while (true) {
            delay(page.value?.let { it.pollSeconds * 1000L } ?: SOON_MS)
            // After an error the page offers to try again.
            if (page.value != null) page.lookAgain()
        }
    }

    fun send(words: String, onDone: () -> Unit) {
        val talk = id ?: return
        sending.start {
            val sent = shop.talks.write(talk, words)
            change { (it + sent).distinctBy(ChatMessage::id) }
            onDone()
        }
    }

    fun report(message: ChatMessage, reason: String, onDone: () -> Unit) = reporting.start {
        shop.talks.report(message, reason)
        change { all -> all.map { if (it.id == message.id) it.copy(reported = true) else it } }
        onDone()
    }

    private fun change(how: (List<ChatMessage>) -> List<ChatMessage>) {
        page.value?.let { page.put(it.copy(messages = how(it.messages))) }
    }
}
