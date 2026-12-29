package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateSetOf
import androidx.compose.runtime.setValue
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.serializer

/** One update for the buyer. [kind]: "buyer.order_shipped"; the app has the words for it. */
@Serializable
data class NewsItem(
    val id: String,
    val kind: String,
    val orderId: String? = null,
    val orderNumber: String? = null,
    val productSlug: String? = null,
    val productName: String? = null,
    val pricePaisa: Long? = null,
    val createdAt: String,
    val read: Boolean,
)

@Serializable
data class NewsPage(val items: List<NewsItem>, val unread: Int, val nextOffset: Int? = null)

@Serializable
data class Unread(val unread: Int)

/** Updates about orders and saved products, and how many of them are new. */
class NewsDesk(private val api: Api, private val scope: CoroutineScope) {
    var unread by mutableIntStateOf(0)
        private set

    /** Read on this phone. The list on the screen may be older than that. */
    private val seen = mutableStateSetOf<String>()

    /** Goes up with every question, and with everything that changes the number here, such as another
     *  person: an answer to an older question no longer counts. */
    private var turn = 0
    private var signedIn = false

    fun startOver(signedIn: Boolean) {
        turn++
        this.signedIn = signedIn
        unread = 0
        seen.clear()
        look()
    }

    /** How many are new now. Without an answer the old number stays. */
    fun look() {
        if (!signedIn) return
        scope.launch {
            try {
                count { api.get(Unread.serializer(), "/notifications/unread").unread }
            } catch (e: IOException) {
                Log.i("News", "Not counted: ${e.message}")
            }
        }
    }

    suspend fun page(cursor: String?): Page<NewsItem> {
        // How many are new is only true now.
        val mine = if (onlyKept()) null else ++turn
        val page = api.get(NewsPage.serializer(), "/notifications", "offset" to cursor)
        if (mine == turn) unread = page.unread
        return Page(page.items, page.nextOffset?.toString())
    }

    fun isRead(item: NewsItem): Boolean = item.read || item.id in seen

    /** Counts at once. When the server does not hear of it, it is new again. */
    fun read(item: NewsItem) {
        if (isRead(item)) return
        seen += item.id
        turn++
        unread = (unread - 1).coerceAtLeast(0)
        scope.launch {
            try {
                api.change(Unit.serializer(), "POST", "/notifications/${item.id}/read")
            } catch (e: IOException) {
                Log.i("News", "Still new: ${e.message}")
                seen -= item.id
                look()
            }
        }
    }

    /** [shown]: the ones on the screen; the rest comes from the server as read. */
    suspend fun readAll(shown: List<NewsItem>) {
        count {
            api.change(Unit.serializer(), "POST", "/notifications/read")
            0
        }
        seen += shown.map { it.id }
    }

    private suspend fun count(ask: suspend () -> Int) {
        val mine = ++turn
        val now = ask()
        if (mine == turn) unread = now
    }
}
