package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.PhotoPicker
import com.cartmandu.shop.ui.parts.PhotoTray
import com.cartmandu.shop.ui.parts.RadioRow
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException

/** "Something else" says nothing alone: the server wants a few words with it. */
private const val OTHER = "other"
private const val FEW_WORDS = 10

/** The field for a few words of one's own, and how many letters the server takes. */
data class NoteField(val label: String, val most: Int)

/** What went wrong with an order: one of the [reasons], words of one's own, and photos as [proof]. */
@Composable
fun ProblemSheet(
    title: String,
    reasons: List<String>,
    note: NoteField,
    hint: String? = null,
    send: String,
    task: Task,
    problem: (IOException) -> String,
    onSend: (reason: String, note: String) -> Unit,
    onClose: () -> Unit,
    proof: PhotoTray? = null,
) {
    val t = LocalTexts.current
    var reason by rememberSaveable { mutableStateOf<String?>(null) }
    var words by rememberSaveable { mutableStateOf("") }
    var asked by rememberSaveable { mutableStateOf(false) }
    val tooShort = reason == OTHER && words.trim().length < FEW_WORDS
    Sheet(title, onClose) {
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).imePadding()
                .padding(start = 20.dp, end = 20.dp, bottom = 16.dp),
            Arrangement.spacedBy(10.dp),
        ) {
            Text(t("orders.after.reasonLabel"), style = Shop.type.label)
            Column(Modifier.selectableGroup()) {
                for (one in reasons) RadioRow(t("orders.after.reason.$one"), reason == one, { reason = one })
            }
            if (asked && reason == null) Note(t("orders.after.reasonNeeded"), Tone.BAD)
            Field(
                note.label,
                words,
                { words = it.take(note.most) },
                error = if (asked && tooShort) t("orders.after.detailsNeeded") else null,
                lines = 3,
            )
            if (proof != null) PhotoPicker(proof, t("orders.after.photosLabel"), t("orders.after.photosNote"))
            if (hint != null) Text(hint, style = Shop.type.lead, color = Colours.inkSoft)
            task.error?.let { Note(t(problem(it)), Tone.BAD) }
            MainButton(
                send,
                {
                    asked = true
                    reason?.takeIf { !tooShort }?.let { onSend(it, words.trim()) }
                },
                Modifier.fillMaxWidth(),
                enabled = !task.running && proof?.sending == null,
            )
        }
    }
}
