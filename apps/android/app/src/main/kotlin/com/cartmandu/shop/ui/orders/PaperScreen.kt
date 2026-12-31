package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.LocalPrinter
import com.cartmandu.shop.ui.PhonePrinter
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** [ask]: what the server says; it is put into words on the screen, in the language of the moment. */
class PaperModel(ask: suspend () -> (Texts) -> Paper) : ViewModel() {
    val paper = Loader(viewModelScope) { ask() }.load()
}

/** The receipt or the gift slip of an order, to look at, print or keep as a PDF. */
@Composable
fun PaperScreen(model: PaperModel, title: String, onBack: () -> Unit) {
    val t = LocalTexts.current
    Screen({ TitleBar(title, onBack) }) {
        when (val state = model.paper.state) {
            Load.Waiting -> Column(Modifier.padding(SIDE), Arrangement.spacedBy(GAP)) {
                WaitingBox(Modifier.fillMaxWidth().height(320.dp), Corners.card)
                WaitingNote()
            }
            is Load.Failed -> if ((state.error as? Refused)?.code == "order_not_found") {
                EmptyState(Icons.box, t("orders.errors.notFound"))
            } else {
                FailedState(state.error, { model.paper.load() })
            }
            is Load.Ready -> {
                val paper = remember(state.value, t) { state.value(t) }
                Column(
                    Modifier.weight(1f).aboveTabs().verticalScroll(rememberScrollState()).padding(SIDE),
                    Arrangement.spacedBy(GAP),
                ) {
                    PrintButton(paper)
                    Sheet(paper)
                }
            }
        }
    }
}

@Composable
private fun PrintButton(paper: Paper) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val printer = LocalPrinter.current ?: remember { PhonePrinter() }
    val notices = LocalNotices.current
    MainButton(
        t("docs.print"),
        { if (!printer.print(context, paper.name, paperPage(paper))) notices.say(t("app.noPrint")) },
        Modifier.fillMaxWidth(),
    )
    Text(t("docs.pdfHint"), style = Shop.type.small, color = Colours.inkSoft)
}

@Composable
private fun Sheet(paper: Paper) = Part(null) {
    Text(paper.title, style = Shop.type.section, modifier = Modifier.semantics { heading() })
    Text(paper.under, style = Shop.type.lead, color = Colours.inkSoft)
    for (part in paper.people) {
        Column {
            Text(part.title, style = Shop.type.small, color = Colours.inkSoft)
            for (line in part.lines) Text(line, style = Shop.type.body)
        }
    }
    if (paper.message != null) Text(paper.message, style = Shop.type.section)
    HorizontalDivider(color = Colours.rule)
    Text(paper.itemsTitle, style = Shop.type.small, color = Colours.inkSoft)
    for (item in paper.items) Item(item)
    if (paper.total != null) {
        HorizontalDivider(color = Colours.rule)
        for (sum in paper.sums) Sum(sum)
        Sum(paper.total, Shop.type.bodyBold)
        if (paper.vat != null) Sum(paper.vat, colour = Colours.inkSoft)
    }
    HorizontalDivider(color = Colours.rule)
    Text(paper.foot, style = Shop.type.small, color = Colours.inkSoft)
}

@Composable
private fun Item(item: PaperItem) = Row(
    Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
    Arrangement.spacedBy(12.dp),
) {
    Column(Modifier.weight(1f)) {
        Text(item.name, style = Shop.type.body)
        if (item.options.isNotEmpty()) Text(item.options, style = Shop.type.label)
        if (item.amount != null) Text(item.count, style = Shop.type.lead, color = Colours.inkSoft)
    }
    Text(item.amount ?: item.count, style = Shop.type.label)
}

@Composable
private fun Sum(sum: Pair<String, String>, style: TextStyle = Shop.type.lead, colour: Color = Colours.ink) = Row(
    Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
    Arrangement.spacedBy(12.dp),
) {
    Text(sum.first, style = style, color = colour, modifier = Modifier.weight(1f))
    Text(sum.second, style = style, color = colour)
}
