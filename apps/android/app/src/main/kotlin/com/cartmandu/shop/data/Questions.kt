package com.cartmandu.shop.data

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import kotlinx.serialization.Serializable

@Serializable
data class QuestionAnswer(val id: String, val body: String, val authorName: String)

@Serializable
data class Question(
    val id: String,
    val body: String,
    val askerName: String,
    val createdAt: String,
    val answers: List<QuestionAnswer>,
)

@Serializable
data class QuestionPage(val items: List<Question>, val total: Int, val nextOffset: Int? = null)

@Serializable
data class NewQuestion(val body: String)

/** What buyers ask about products. Those who sell it can answer, and Cartmandu. */
class QuestionDesk(private val api: Api) {
    /** Goes up when this buyer has asked something, for the pages that show it. */
    var changes by mutableIntStateOf(0)
        private set

    suspend fun list(slug: String, offset: Int): QuestionPage =
        api.get(QuestionPage.serializer(), "/products/$slug/questions", "offset" to offset)

    suspend fun ask(slug: String, words: String) {
        api.send(Question.serializer(), "POST", "/products/$slug/questions", NewQuestion(words))
        changes++
    }
}
