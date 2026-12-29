package com.cartmandu.shop.ui.reviews

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Helpful
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Page
import com.cartmandu.shop.data.Pager
import com.cartmandu.shop.data.RatingSummary
import com.cartmandu.shop.data.Review
import com.cartmandu.shop.data.Task
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

val REVIEW_SORTS = listOf("helpful", "recent")

/** What buyers wrote about one product, and what the one who reads it may do. */
@OptIn(SavedStateHandleSaveableApi::class)
@Stable
class ReviewList(
    private val scope: CoroutineScope,
    kept: SavedStateHandle,
    private val shop: ShopContainer,
    private val slug: String,
) {
    var sort by kept.saveable { mutableStateOf(REVIEW_SORTS.first()) }
        private set

    /** Only reviews with so many stars; null for all of them. */
    var stars by kept.saveable { mutableStateOf<Int?>(null) }
        private set

    /** About all reviews, and how many of them have the chosen stars. */
    var summary by mutableStateOf<RatingSummary?>(null)
        private set
    var total by mutableIntStateOf(0)
        private set

    val items = Pager(scope, kept, "reviews", Review::id) { cursor ->
        val page = shop.reviews.list(slug, sort, stars, cursor?.toInt() ?: 0)
        summary = page.summary
        total = page.total
        Page(page.items, page.nextOffset?.toString())
    }.load()

    /** Null for a visitor without an account. */
    val mine = Loader(scope) { shop.session.user?.let { shop.reviews.mine(slug) } }

    private val votes = mutableStateMapOf<String, Helpful>()
    val voting = Task(scope)
    val deleting = Task(scope)

    init {
        scope.launch {
            snapshotFlow { shop.session.user?.id to shop.reviews.changes }.collect {
                votes.clear()
                mine.load()
            }
        }
        scope.launch { snapshotFlow { shop.reviews.changes }.drop(1).collect { items.load(keep = true) } }
    }

    /** Pulled down with the page around it. */
    fun refresh() {
        votes.clear()
        items.load(keep = true)
        mine.load()
    }

    fun retry() {
        items.load()
        mine.load()
    }

    fun sortBy(next: String) {
        if (next == sort) return
        sort = next
        items.change()
    }

    /** The same stars again: all of them. */
    fun only(count: Int) {
        stars = count.takeIf { it != stars }
        items.change()
    }

    fun helpful(review: Review): Helpful =
        votes[review.id] ?: Helpful(review.helpfulCount, review.id in mine.value?.helpfulReviewIds.orEmpty())

    fun vote(review: Review) {
        val next = !helpful(review).voted
        voting.start { votes[review.id] = shop.reviews.vote(review, next) }
    }

    fun delete(review: Review, onDone: () -> Unit) = deleting.start {
        shop.reviews.delete(review)
        onDone()
    }
}
