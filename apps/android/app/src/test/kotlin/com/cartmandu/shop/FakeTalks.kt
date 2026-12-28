package com.cartmandu.shop

import com.cartmandu.shop.data.ChatMessage
import com.cartmandu.shop.data.ChatReport
import com.cartmandu.shop.data.NewMessage
import com.cartmandu.shop.data.StartTalk
import com.cartmandu.shop.data.Talk
import com.cartmandu.shop.data.TalkList
import com.cartmandu.shop.data.TalkPage
import com.cartmandu.shop.data.shopJson
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

fun talk(id: String, change: Talk.() -> Talk = { this }) = Talk(
    id = id, otherName = "Asha Store", sellerId = "asha", shopSlug = "asha-store", productSlug = null, productName = null,
    orderId = null, orderNumber = null, lastMessage = null, lastMessageAt = null, unread = 0,
).change()

fun message(id: String, body: String, mine: Boolean = false, change: ChatMessage.() -> ChatMessage = { this }) =
    ChatMessage(id, mine, body, masked = false, removed = false, reported = false, createdAt = "2026-12-26T06:15:00Z").change()

/** The conversations of the [FakeShop]'s only buyer. */
class FakeTalks {
    val all = CopyOnWriteArrayList<Talk>()
    val messages = CopyOnWriteArrayList<ChatMessage>()
    val started = CopyOnWriteArrayList<StartTalk>()
    val reports = CopyOnWriteArrayList<Pair<String, String>>()

    @Volatile var pollSeconds = 15

    fun answer(path: String, request: RecordedRequest): MockResponse? {
        if (!path.startsWith("/chat/")) return null
        if (request.headers["Authorization"] == null) return refusal(401, "not_authenticated")
        val body = request.body?.utf8().orEmpty()
        val id = path.split("/")[3.coerceAtMost(path.split("/").lastIndex)]
        return when {
            path == "/chat/threads" && request.method == "POST" -> start(shopJson.decodeFromString(body))
            path == "/chat/threads" -> json(TalkList(all.toList(), all.sumOf { it.unread }))
            path.endsWith("/messages") -> json(write(shopJson.decodeFromString<NewMessage>(body)), 201)
            path.endsWith("/report") -> {
                reports += id to shopJson.decodeFromString<ChatReport>(body).reason
                // As the server does it here, instead of an empty answer.
                MockResponse(body = "null")
            }
            else -> read(id)
        }
    }

    private fun start(asked: StartTalk): MockResponse {
        started += asked
        val new = talk("t-${started.size}") {
            copy(
                orderId = asked.orderId, orderNumber = asked.orderId?.let { "CM-001001-1" },
                productSlug = asked.productSlug, productName = asked.productSlug?.let { "Goldstar 032 Shoes" },
            )
        }
        all += new
        return json(new)
    }

    private fun read(id: String): MockResponse {
        val at = all.indexOfFirst { it.id == id }
        if (at < 0) return refusal(404, "chat_thread_not_found")
        all[at] = all[at].copy(unread = 0)
        return json(TalkPage(all[at], messages.toList(), pollSeconds))
    }

    /** The shop hides telephone numbers. */
    private fun write(new: NewMessage): ChatMessage {
        val hidden = new.body.replace(Regex("""\d{10}"""), "•••")
        return message("m-${messages.size + 1}", hidden, mine = true) { copy(masked = hidden != new.body) }.also { messages += it }
    }
}
