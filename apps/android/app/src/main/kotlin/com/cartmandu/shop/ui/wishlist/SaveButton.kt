package com.cartmandu.shop.ui.wishlist

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.LocalGo
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.parts.scaledTo
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import kotlinx.coroutines.launch

/** On a photo the heart needs a ground of its own. */
@Composable
fun SaveOnPhoto(slug: String, name: String, modifier: Modifier = Modifier) = SaveButton(slug, name, modifier) { saved ->
    Box(
        Modifier.size(34.dp).background(Colours.white.copy(alpha = 0.92f), CircleShape).border(1.dp, Colours.rule, CircleShape),
        Alignment.Center,
    ) { Heart(saved, if (saved) Colours.madder else Colours.ink) }
}

private const val POP_MS = 180
private const val SMALL = 0.85f

private suspend fun Animatable<Float, *>.pop() {
    snapTo(SMALL)
    animateTo(1f, tween(POP_MS))
}

@Composable
private fun Heart(saved: Boolean, tint: Color) =
    Icon(if (saved) Icons.heartFull else Icons.heart, contentDescription = null, tint = tint, modifier = Modifier.size(21.dp))

/** Keeps a product on the wishlist. A guest signs in first, and then it is saved. */
@Composable
private fun SaveButton(slug: String, name: String, modifier: Modifier = Modifier, heart: @Composable (Boolean) -> Unit) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val go = LocalGo.current
    val notices = LocalNotices.current
    val touch = LocalHapticFeedback.current
    val finger = rememberTouch()
    val field = modifier.gives(finger).size(48.dp).clip(CircleShape)
    val shade = LocalIndication.current
    if (shop.session.user == null) {
        val words = t("wishlist.signInToSave", "name" to name)
        Box(
            field.clickable(finger, shade, role = Role.Button) { go(Route.SignIn(save = slug)) }.semantics { contentDescription = words },
            Alignment.Center,
        ) { heart(false) }
        return
    }
    val saved = shop.wishes.isSaved(slug)
    val scope = rememberCoroutineScope()
    val size = remember { Animatable(1f) }
    val words = t("wishlist.save", "name" to name)
    Box(
        field.toggleable(saved, finger, shade, role = Role.Checkbox) { on ->
            if (on) scope.launch { size.pop() }
            touch.performHapticFeedback(if (on) HapticFeedbackType.ToggleOn else HapticFeedbackType.ToggleOff)
            shop.wishes.save(slug, on) { problem ->
                val what = t(if (on) "wishlist.notSaved" else "wishlist.notRemoved", "name" to name)
                notices.say("$what\n${t(cartProblem(problem))}")
            }
        }.semantics { contentDescription = words },
        Alignment.Center,
    ) { Box(Modifier.scaledTo(size)) { heart(saved) } }
}
