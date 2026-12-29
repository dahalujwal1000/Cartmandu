package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

/** Why it doesn't go on here, and right under it what does. */
@Composable
fun WayOut(why: String, vararg steps: Pair<String, () -> Unit>, modifier: Modifier = Modifier) = Column(modifier) {
    Note(why, Tone.LOOK)
    FlowRow { for ((words, go) in steps) WordButton(words, go) }
}
