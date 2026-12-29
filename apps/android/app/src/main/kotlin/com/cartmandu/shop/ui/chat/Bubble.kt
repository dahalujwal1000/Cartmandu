package com.cartmandu.shop.ui.chat

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.ChatMessage
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Room on the other side, which says whose it is. */
private val OTHER_SIDE = 48.dp
private const val SHORTEST_REASON = 3
private const val LONGEST_REASON = 300

/** One message: the buyer's on the right, the shop's on the left. A screen reader reads out the
 *  [newest] when it comes in. */
@Composable
fun Bubble(message: ChatMessage, newest: Boolean, onReport: () -> Unit) {
    val t = LocalTexts.current
    val mine = message.mine
    val soft = if (mine) Colours.navyWashLine else Colours.inkSoft
    val side = if (mine) Modifier.padding(start = OTHER_SIDE) else Modifier.padding(end = OTHER_SIDE)
    Box(Modifier.fillMaxWidth().then(side), if (mine) Alignment.CenterEnd else Alignment.CenterStart) {
        Column(
            Modifier.background(if (mine) Colours.navyAction else Colours.white, Corners.card)
                .padding(horizontal = 14.dp, vertical = 10.dp)
                .semantics { if (newest && !mine) liveRegion = LiveRegionMode.Polite },
            Arrangement.spacedBy(3.dp),
        ) {
            if (message.removed) {
                Text(t("chat.removed"), style = Shop.type.lead, color = soft)
            } else {
                Text(message.body, style = Shop.type.body, color = if (mine) Colours.white else Colours.ink)
                if (message.masked) Text(t("chat.maskedNote"), style = Shop.type.small, color = soft)
            }
            val time = formatDateTime(message.createdAt, t.language)
            val others = !mine && !message.removed
            if (others && !message.reported) {
                TimeAndReport(time, onReport)
            } else {
                Text(time, style = Shop.type.small, color = soft)
                if (others) Text(t("chat.reported"), style = Shop.type.small, color = soft)
            }
        }
    }
}

/** Reporting is seldom needed and stands under every message of a shop, so it is small. */
@Composable
private fun TimeAndReport(time: String, onReport: () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(16.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        Text(time, style = Shop.type.small, color = Colours.inkSoft)
        Text(
            LocalTexts.current("chat.report"),
            Modifier.clickable(role = Role.Button, onClick = onReport).heightIn(min = 48.dp).wrapContentHeight(),
            style = Shop.type.small,
            color = Colours.inkSoft,
            textDecoration = TextDecoration.Underline,
        )
    }
}

/** Tells Cartmandu what is wrong with a message. */
@Composable
fun ReportSheet(model: TalkModel, message: ChatMessage, onClose: () -> Unit) {
    val t = LocalTexts.current
    var reason by rememberSaveable { mutableStateOf("") }
    val task = model.reporting
    Sheet(t("chat.report"), onClose) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 16.dp), Arrangement.spacedBy(10.dp)) {
            Text(message.body, style = Shop.type.lead, color = Colours.inkSoft, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Field(t("chat.reportReason"), reason, { reason = it.take(LONGEST_REASON) }, lines = 3)
            task.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
            MainButton(
                t("chat.sendReport"),
                { model.report(message, reason.trim(), onClose) },
                Modifier.fillMaxWidth(),
                enabled = reason.trim().length >= SHORTEST_REASON && !task.running,
            )
        }
    }
}
