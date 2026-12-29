package com.cartmandu.shop.ui.parts

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Refused
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException
import kotlinx.coroutines.delay

private const val BREATH_MS = 900
private const val SLOW_AFTER_MS = 4_000L
private const val TOO_MANY_REQUESTS = 429

/** A grey box in the shape of what is coming. */
@Composable
fun WaitingBox(modifier: Modifier = Modifier, shape: Shape = Corners.small) {
    val breath by rememberInfiniteTransition(label = "waiting").animateFloat(
        initialValue = 1f,
        targetValue = 0.45f,
        animationSpec = infiniteRepeatable(tween(BREATH_MS, easing = LinearEasing), RepeatMode.Reverse),
        label = "breath",
    )
    // Read while drawing only, so that nothing is laid out again for it.
    Box(modifier.graphicsLayer { alpha = breath }.clip(shape).background(Colours.creamShade))
}

/** A grey line, as high as a line of words in this [style]. */
@Composable
fun WaitingLine(style: TextStyle, width: Dp) {
    Box(Modifier.width(width)) {
        Text("", Modifier.clearAndSetSemantics {}, style = style)
        WaitingBox(Modifier.matchParentSize().padding(vertical = 3.dp))
    }
}

/** Tells a screen reader that something is loading, and everybody when it takes long: the shop's
 *  server sleeps when nobody visits. */
@Composable
fun WaitingNote(modifier: Modifier = Modifier) = After(SLOW_AFTER_MS) {
    Text(
        LocalTexts.current("app.wakingUp"),
        style = Shop.type.lead,
        color = Colours.inkSoft,
        textAlign = TextAlign.Center,
        modifier = modifier.fillMaxWidth().padding(16.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** Shows its [content] only when the wait gets longer than this. */
@Composable
fun After(ms: Long, content: @Composable () -> Unit) {
    var slow by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        delay(ms)
        slow = true
    }
    if (slow) content()
}

/** A whole screen or section with nothing in it: what is the matter, and one thing to do. */
@Composable
fun EmptyState(
    icon: ImageVector,
    title: String,
    modifier: Modifier = Modifier,
    hint: String? = null,
    action: (@Composable () -> Unit)? = null,
) {
    Column(
        modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 40.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(64.dp).background(Colours.navyWash, CircleShape), Alignment.Center) {
            Icon(icon, contentDescription = null, tint = Colours.navyAction, modifier = Modifier.size(28.dp))
        }
        Text(title, style = Shop.type.section, textAlign = TextAlign.Center, modifier = Modifier.semantics { heading() })
        if (hint != null) {
            Text(hint, style = Shop.type.lead, color = Colours.inkSoft, textAlign = TextAlign.Center)
        }
        action?.invoke()
    }
}

/** Something did not load. The words say what the buyer can do about it. */
@Composable
fun FailedState(error: IOException, onRetry: () -> Unit, modifier: Modifier = Modifier) {
    val t = LocalTexts.current
    WhenBackOnline(onRetry)
    EmptyState(
        icon = Icons.globe,
        title = t("common.loadFailed.title"),
        hint = whyFailed(error, t),
        modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
        action = { MainButton(t("catalog.retry"), onRetry) },
    )
}

fun whyFailed(error: IOException, t: Texts): String = when {
    error !is Refused -> t("cart.errors.network")
    error.status == TOO_MANY_REQUESTS -> t("cart.errors.rateLimited")
    else -> t("cart.errors.generic")
}
