package com.cartmandu.shop.ui.parts

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.InteractionSource
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.MotionDurationScale
import androidx.compose.ui.graphics.drawscope.ContentDrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.node.DrawModifierNode
import androidx.compose.ui.node.ModifierNodeElement
import androidx.compose.ui.platform.InspectorInfo
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

private const val PRESS_MS = 120
private const val PRESSED = 0.97f

@Composable
fun rememberTouch(): MutableInteractionSource = remember { MutableInteractionSource() }

/** What is pressed gives a little, like the website's buttons (DESIGN.md). It stands before the
 *  ground of the button, so that all of it gives, and gets the same [touch] as its click. */
fun Modifier.gives(touch: InteractionSource): Modifier = this then Gives(touch)

private data class Gives(private val touch: InteractionSource) : ModifierNodeElement<GivingNode>() {
    override fun create() = GivingNode(touch)

    override fun update(node: GivingNode) = node.follow(touch)

    override fun InspectorInfo.inspectableProperties() {
        name = "gives"
    }
}

fun Modifier.scaledTo(share: Animatable<Float, *>): Modifier = graphicsLayer {
    scaleX = share.value
    scaleY = share.value
}

/** Only drawn differently: nothing is laid out again, and a card at rest costs nothing. */
private class GivingNode(private var touch: InteractionSource) : Modifier.Node(), DrawModifierNode {
    private val share = Animatable(1f)
    private var following: Job? = null
    private var moving: Job? = null

    override fun onAttach() = follow(touch)

    fun follow(next: InteractionSource) {
        touch = next
        following?.cancel()
        following = coroutineScope.launch {
            next.interactions.collect {
                when (it) {
                    is PressInteraction.Press -> press()
                    is PressInteraction.Release, is PressInteraction.Cancel -> letGo()
                }
            }
        }
    }

    private fun press() {
        // Without animations the shade alone says it.
        if (coroutineScope.coroutineContext[MotionDurationScale]?.scaleFactor == 0f) return
        moving?.cancel()
        moving = coroutineScope.launch { share.animateTo(PRESSED, tween(PRESS_MS)) }
    }

    /** A quick tap is over before it can be seen, so the way down is finished first. */
    private fun letGo() {
        val down = moving ?: return
        moving = coroutineScope.launch {
            down.join()
            share.animateTo(1f, tween(PRESS_MS))
        }
    }

    override fun ContentDrawScope.draw() {
        val now = share.value
        if (now == 1f) drawContent() else scale(now) { this@draw.drawContent() }
    }
}
