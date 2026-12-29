package com.cartmandu.shop.data

import android.util.Log
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import com.cartmandu.shop.ShopContainer
import java.io.IOException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/** How sure the app is about delivery to the buyer, the least sure first. */
enum class Terms {
    /** The shop gave no answer. */
    MISSING,

    /** The shop was asked. */
    ON_THEIR_WAY,

    /** No district is chosen. What a seller says holds near the seller only. */
    NO_DISTRICT,

    /** The shop said it just now. */
    CONFIRMED,
}

/** What delivery of these [offers] to the chosen district costs, how long it takes and whether cash is taken
 *  there. It is asked anew for every other district, on whichever page that was chosen, and an answer counts
 *  for its own district only. */
@Stable
class DeliveryTerms(scope: CoroutineScope, private val shop: ShopContainer, private val offers: () -> List<String>) {
    private data class Question(val district: String, val offers: List<String>, val round: Int)

    private class Answer(val district: String, val terms: Map<String, DeliveryEstimate>, val now: Boolean)

    private var answer by mutableStateOf<Answer?>(null)
    private var unanswered by mutableStateOf<Question?>(null)
    private var round by mutableIntStateOf(0)

    val district: String? get() = shop.prefs.district

    private val question: Question?
        get() {
            val district = district ?: return null
            return offers().distinct().ifEmpty { null }?.let { Question(district, it, round) }
        }

    private val here: Answer? get() = answer?.takeIf { it.district == district }

    init {
        scope.launch { snapshotFlow { question }.collectLatest { if (it != null) ask(it) } }
    }

    /** Also what the phone has from the last time: to look at, not to buy on. */
    operator fun get(offer: String): DeliveryEstimate? = here?.terms?.get(offer)

    /** Whether a price with delivery is right: before a district is chosen, near the seller. */
    fun known(offer: String): Boolean = district == null || get(offer) != null

    fun about(offer: String): Terms = when {
        district == null -> Terms.NO_DISTRICT
        here?.now == true && get(offer) != null -> Terms.CONFIRMED
        unanswered != null && unanswered == question -> Terms.MISSING
        else -> Terms.ON_THEIR_WAY
    }

    /** The connection is back, or the buyer wants to know once more. */
    fun again() {
        round++
    }

    private suspend fun ask(question: Question) {
        val district = question.district
        try {
            val terms = oldThenNew({ shop.catalogue.estimates(district, question.offers) }) {
                // What the shop has said since the last time is better.
                if (answer?.district != district) answer = Answer(district, it, now = false)
            }
            answer = Answer(district, terms, now = true)
            if (!terms.keys.containsAll(question.offers)) unanswered = question
        } catch (e: IOException) {
            Log.i("Delivery", "The page says that it is not known: ${e.message}")
            unanswered = question
        }
    }
}
