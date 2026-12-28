package com.cartmandu.shop.ui.questions

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Question
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SectionTitle
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** So many stand on the product's page. The others have a page of their own. */
private const val FIRST = 3

private const val SHORTEST = 5
private const val LONGEST = 500

/** A few questions about a product, those with an answer first, and a way to ask one. */
@Composable
fun Questions(list: QuestionList, product: ProductDetail, go: Go) {
    val t = LocalTexts.current
    SectionTitle(t("questions.title"))
    when (val state = list.items.state) {
        Load.Waiting -> WaitingBox(Modifier.fillMaxWidth().height(72.dp))
        is Load.Failed -> Text(t(cartProblem(state.error)), style = Shop.type.lead, color = Colours.inkSoft)
        is Load.Ready -> {
            val all = state.value
            if (all.isEmpty()) Text(t("questions.none"), style = Shop.type.lead, color = Colours.inkSoft)
            all.take(FIRST).forEachIndexed { i, question ->
                if (i > 0) HorizontalDivider(color = Colours.rule)
                QuestionItem(question)
            }
            if (all.size > FIRST) {
                val page = Route.Questions(product.slug, t.productName(product.nameEn, product.nameNe))
                LinkRow(t("questions.more"), { go(page) }, end = formatNumber(list.total.toLong(), t.language))
            }
        }
    }
    Ask(list, go)
}

@Composable
fun QuestionItem(question: Question, modifier: Modifier = Modifier) {
    val t = LocalTexts.current
    Column(modifier, Arrangement.spacedBy(5.dp)) {
        Text("${t("questions.q")} ${question.body}", style = Shop.type.label)
        val asked = formatDateTime(question.createdAt, t.language)
        Text(
            t("questions.askedBy", "name" to question.askerName, "date" to asked),
            style = Shop.type.small,
            color = Colours.inkSoft,
        )
        for (answer in question.answers) {
            Column(Modifier.fillMaxWidth().background(Colours.goldPale, Corners.small).padding(10.dp)) {
                Text(answer.body, style = Shop.type.lead)
                Text(t("questions.answeredBy", "name" to answer.authorName), style = Shop.type.smallBold)
            }
        }
        if (question.answers.isEmpty()) {
            Text(t("questions.noAnswer"), style = Shop.type.small, color = Colours.inkSoft)
        }
    }
}

/** Opens the field for a question; a visitor signs in first. */
@Composable
fun Ask(list: QuestionList, go: Go) {
    val t = LocalTexts.current
    val session = LocalShop.current.session
    var asking by rememberSaveable { mutableStateOf(false) }
    if (session.user != null) {
        QuietButton(t("questions.askLabel"), { asking = true }, Modifier.fillMaxWidth())
        if (asking) AskSheet(list) { asking = false }
    } else if (session.known) {
        WordButton(t("questions.signIn"), { go(Route.SignIn()) }, InLine)
    }
}

@Composable
private fun AskSheet(list: QuestionList, onClose: () -> Unit) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    var words by rememberSaveable { mutableStateOf("") }
    val task = list.asking
    Sheet(t("questions.askLabel"), { task.forgetError(); onClose() }) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 16.dp), Arrangement.spacedBy(10.dp)) {
            Field(t("app.yourQuestion"), words, { words = it.take(LONGEST) }, hint = t("questions.askHint"), lines = 3)
            task.error?.let {
                val often = (it as? Refused)?.code == "rate_limited"
                Note(t(if (often) "questions.tooMany" else cartProblem(it)), Tone.BAD)
            }
            MainButton(
                t("questions.ask"),
                { list.ask(words.trim()) { onClose(); notices.say(t("questions.sent")) } },
                Modifier.fillMaxWidth(),
                enabled = words.trim().length >= SHORTEST && !task.running,
            )
        }
    }
}
