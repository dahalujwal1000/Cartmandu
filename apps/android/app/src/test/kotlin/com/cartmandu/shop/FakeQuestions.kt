package com.cartmandu.shop

import com.cartmandu.shop.data.NewQuestion
import com.cartmandu.shop.data.Question
import com.cartmandu.shop.data.QuestionAnswer
import com.cartmandu.shop.data.QuestionPage
import com.cartmandu.shop.data.shopJson
import java.util.concurrent.CopyOnWriteArrayList
import mockwebserver3.MockResponse
import mockwebserver3.RecordedRequest

private const val AT_ONCE = 5

fun question(id: String, body: String, answer: String? = null) = Question(
    id = id, body = body, askerName = "Maya G.", createdAt = "2026-12-20T06:15:00Z",
    answers = listOfNotNull(answer?.let { QuestionAnswer("a-$id", it, "Asha Store") }),
)

/** What buyers asked about the shoes. */
class FakeQuestions {
    val all = CopyOnWriteArrayList<Question>()

    fun answer(path: String, request: RecordedRequest): MockResponse? {
        if (!path.startsWith("/products/") || !path.endsWith("/questions")) return null
        if (request.method == "POST") {
            if (request.headers["Authorization"] == null) return refusal(401, "not_authenticated")
            val new = question("q-new", shopJson.decodeFromString<NewQuestion>(request.body?.utf8().orEmpty()).body)
            all.add(0, new)
            return json(new, 201)
        }
        val from = request.url.queryParameter("offset")?.toInt() ?: 0
        return json(QuestionPage(all.drop(from).take(AT_ONCE), all.size, (from + AT_ONCE).takeIf { it < all.size }))
    }
}
