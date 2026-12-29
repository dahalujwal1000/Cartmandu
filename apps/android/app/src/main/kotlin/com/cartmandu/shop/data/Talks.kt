package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.serializer

/** A conversation with a shop: about an order, about a product, or else about the shop itself. */
@Serializable
data class Talk(
    val id: String,
    val otherName: String,
    val sellerId: String,
    val shopSlug: String?,
    val productSlug: String?,
    val productName: String?,
    val orderId: String?,
    val orderNumber: String?,
    val lastMessage: String?,
    val lastMessageAt: String?,
    val unread: Int,
)

@Serializable
data class TalkList(val items: List<Talk>, val unreadTotal: Int)

/** [masked]: the shop has hidden telephone numbers, addresses or links in it. [removed]: by an admin. */
@Serializable
data class ChatMessage(
    val id: String,
    val mine: Boolean,
    val body: String,
    val masked: Boolean,
    val removed: Boolean,
    val reported: Boolean,
    val createdAt: String,
)

/** The newest message comes last. An open page asks again after [pollSeconds]. */
@Serializable
data class TalkPage(val thread: Talk, val messages: List<ChatMessage>, val pollSeconds: Int)

/** Either an order, or a seller, whom one can ask about a product. */
@Serializable
data class StartTalk(val orderId: String? = null, val sellerId: String? = null, val productSlug: String? = null)

@Serializable
data class NewMessage(val body: String)

@Serializable
data class ChatReport(val reason: String)

/** Messages between the buyer and the shops, and how many of them are new. */
class TalkDesk(private val api: Api, private val scope: CoroutineScope) {
    var unread by mutableIntStateOf(0)
        private set

    /** Goes up with every question and with another person: an answer to an older question no longer counts. */
    private var turn = 0
    private var signedIn = false

    fun startOver(signedIn: Boolean) {
        turn++
        this.signedIn = signedIn
        unread = 0
        look()
    }

    /** How many are new now. Without an answer the old number stays. */
    fun look() {
        if (!signedIn) return
        scope.launch {
            try {
                list()
            } catch (e: IOException) {
                Log.i("Talks", "Not counted: ${e.message}")
            }
        }
    }

    suspend fun list(): List<Talk> {
        // How many are new is only true now.
        val mine = if (onlyKept()) null else ++turn
        val list = api.get(TalkList.serializer(), "/chat/threads")
        if (mine == turn) unread = list.unreadTotal
        return list.items
    }

    /** There is one conversation about each thing: the second time it is the same one. */
    suspend fun start(about: StartTalk): Talk = api.send(Talk.serializer(), "POST", "/chat/threads", about)

    /** Whoever reads it has read it: the server counts its messages as old from then on. */
    suspend fun read(id: String): TalkPage = api.get(TalkPage.serializer(), "/chat/threads/$id")

    suspend fun write(id: String, words: String): ChatMessage =
        api.send(ChatMessage.serializer(), "POST", "/chat/threads/$id/messages", NewMessage(words))

    suspend fun report(message: ChatMessage, reason: String) =
        api.send(Unit.serializer(), "POST", "/chat/messages/${message.id}/report", ChatReport(reason))
}
