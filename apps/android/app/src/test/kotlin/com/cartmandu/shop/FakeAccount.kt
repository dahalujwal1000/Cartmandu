package com.cartmandu.shop

import com.cartmandu.shop.data.DetailsChange
import com.cartmandu.shop.data.NewPassword
import com.cartmandu.shop.data.NewsItem
import com.cartmandu.shop.data.NewsPage
import com.cartmandu.shop.data.NewsSetting
import com.cartmandu.shop.data.NewsSettings
import com.cartmandu.shop.data.NewsSettingsChange
import com.cartmandu.shop.data.Unread
import com.cartmandu.shop.data.User
import com.cartmandu.shop.data.shopJson
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

private const val PAGE = 20

/** What is new for the [FakeShop]'s only buyer, and what they can change about their account. */
class FakeAccount {
    val news = CopyOnWriteArrayList<NewsItem>()

    /** What was sent to be changed: "PATCH /auth/me {…}". */
    val sent = CopyOnWriteArrayList<String>()

    /** After a change of the details. */
    @Volatile private var changed: User? = null

    @Volatile var settings = NewsSettings(
        listOf("order_confirmed", "order_shipped", "return_accepted", "price_drop", "question_answered")
            .map { NewsSetting(it, outsideApp = true) },
        smsUpdates = true,
        hasPhone = true,
    )

    fun tell(kind: String, at: String = "2026-12-01T04:00:00Z", change: NewsItem.() -> NewsItem = { this }) {
        val n = news.size + 1
        news += NewsItem("n$n", kind, orderId = "o$n", orderNumber = "CM-00200$n-1", createdAt = at, read = false).change()
    }

    fun answer(path: String, request: RecordedRequest): MockResponse? {
        val body = request.body?.utf8().orEmpty()
        val reading = request.method == "GET"
        if (path.startsWith("/notifications")) {
            if (request.headers["Authorization"] == null) return refusal(401, "not_authenticated")
            return when {
                reading -> newsAnswer(path, request)
                path == "/notifications/phone" -> MockResponse(code = 204).also { sent += "${request.method} $path $body" }
                else -> markRead(path)
            }
        }
        if (!path.startsWith("/auth/me") && path != "/auth/password/change") return null
        if (!reading) sent += "${request.method} $path $body"
        return when {
            path == "/auth/me/notifications" -> settings(reading, body)
            path == "/auth/password/change" -> password(shopJson.decodeFromString(body))
            reading -> changed?.let { json(it) }
            else -> details(shopJson.decodeFromString(body))
        }
    }

    private fun newsAnswer(path: String, request: RecordedRequest): MockResponse {
        val unread = news.count { !it.read }
        if (path.endsWith("/unread")) return json(Unread(unread))
        val from = request.url.queryParameter("offset")?.toInt() ?: 0
        val next = (from + PAGE).takeIf { it < news.size }
        return json(NewsPage(news.drop(from).take(PAGE), unread, next))
    }

    private fun markRead(path: String): MockResponse {
        sent += "POST $path"
        val id = path.removePrefix("/notifications/").removeSuffix("read").removeSuffix("/")
        news.replaceAll { if (id.isEmpty() || it.id == id) it.copy(read = true) else it }
        return MockResponse(code = 204)
    }

    private fun details(change: DetailsChange): MockResponse =
        json(User("u1", "asha@example.com", change.fullName, change.phone, "buyer").also { changed = it })

    private fun password(change: NewPassword): MockResponse = when {
        change.currentPassword != "right-words" -> refusal(400, "wrong_password")
        change.newPassword == "password" -> refusal(422, "weak_password")
        else -> json(User("u1", "asha@example.com", "Asha Rai", "9812345678", "buyer"))
    }

    private fun settings(reading: Boolean, body: String): MockResponse {
        if (!reading) {
            val change = shopJson.decodeFromString<NewsSettingsChange>(body)
            val now = change.items.associate { it.kind to it.outsideApp }
            settings = settings.copy(
                items = settings.items.map { it.copy(outsideApp = now[it.kind] ?: it.outsideApp) },
                smsUpdates = change.smsUpdates ?: settings.smsUpdates,
            )
        }
        return json(settings)
    }
}
