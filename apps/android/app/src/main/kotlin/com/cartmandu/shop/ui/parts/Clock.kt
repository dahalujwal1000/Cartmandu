package com.cartmandu.shop.ui.parts

import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.theme.LocalTexts
import java.time.OffsetDateTime
import java.util.Locale
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay

private const val SECOND = 1_000L
private const val MINUTE = 60 * SECOND
private const val HOUR = 60 * MINUTE
private const val DAY = 24 * HOUR

/** [words] and the time left until [end], like "Ends in 2d 03h 29m 05s". It runs only while it can be
 *  seen. Without animations it shows no seconds. [onOver] when the time is up. */
@Composable
fun Clock(words: String, end: String, style: TextStyle, color: Color, onOver: () -> Unit, modifier: Modifier = Modifier) {
    val until = remember(end) { OffsetDateTime.parse(end).toInstant().toEpochMilli() }
    var left by remember(until) { mutableLongStateOf(until - System.currentTimeMillis()) }
    var seconds by remember { mutableStateOf(true) }
    val over by rememberUpdatedState(onOver)
    WhileShown(until) {
        seconds = currentCoroutineContext()[MotionDurationScale]?.scaleFactor != 0f
        while (left > 0) {
            // Until just after the number changes.
            delay(left % (if (seconds) SECOND else MINUTE) + 1)
            left = until - System.currentTimeMillis()
        }
        over()
    }
    val t = LocalTexts.current
    // Digits of the same width: the words after them stay in their place.
    Text("$words ${timeLeft(left, seconds, t)}", modifier, color, style = style.copy(fontFeatureSettings = "tnum"))
}

fun timeLeft(ms: Long, seconds: Boolean, t: Texts): String {
    if (ms <= 0) return t("sale.refreshing")
    fun two(number: Long) = digits(String.format(Locale.ROOT, "%02d", number), t.language)
    val key = if (ms < DAY) "sale.short" else "sale.left"
    return t(
        if (seconds) key else "${key}Minutes",
        "d" to ms / DAY,
        "h" to two(ms % DAY / HOUR),
        "m" to two(ms % HOUR / MINUTE),
        "s" to two(ms % MINUTE / SECOND),
    )
}
