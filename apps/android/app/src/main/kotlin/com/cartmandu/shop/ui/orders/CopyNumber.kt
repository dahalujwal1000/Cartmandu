package com.cartmandu.shop.ui.orders

import android.content.ClipData
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.coroutines.launch

/** Keeps an order number, to send it on or to find the order later. */
@Composable
fun rememberCopy(number: String): () -> Unit {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    val clipboard = LocalClipboard.current
    val scope = rememberCoroutineScope()
    return {
        scope.launch {
            clipboard.setClipEntry(ClipEntry(ClipData.newPlainText(number, number)))
            notices.say(t("orders.copied"))
        }
    }
}

/** An order number that can be kept with one tap. */
@Composable
fun CopyNumber(number: String) {
    val t = LocalTexts.current
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        SelectionContainer { Text(number, style = Shop.type.price) }
        WordButton(t("orders.copy"), rememberCopy(number), spoken = t("orders.copyNumber", "number" to number))
    }
}
