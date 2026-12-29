package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.Shop

private val PADDING = PaddingValues(horizontal = 16.dp, vertical = 10.dp)

/** The one thing to do on a screen: navy. */
@Composable
fun MainButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val touch = rememberTouch()
    Button(
        onClick = onClick,
        modifier = modifier.gives(touch).heightIn(min = 48.dp),
        enabled = enabled,
        interactionSource = touch,
        shape = Corners.small,
        contentPadding = PADDING,
        colors = ButtonDefaults.buttonColors(
            containerColor = Colours.navyAction,
            contentColor = Colours.white,
            disabledContainerColor = Colours.creamShade,
            disabledContentColor = Colours.inkSoft,
        ),
    ) { ButtonText(text) }
}

@Composable
private fun ButtonText(words: String) {
    val style = Shop.type.label
    Text(words, style = style, autoSize = WholeWords(style.fontSize), textAlign = TextAlign.Center)
}

/** Everything else that can be done: white with a line. */
@Composable
fun QuietButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    picture: Painter? = null,
) {
    val touch = rememberTouch()
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.gives(touch).heightIn(min = 48.dp),
        enabled = enabled,
        interactionSource = touch,
        shape = Corners.small,
        contentPadding = PADDING,
        border = BorderStroke(1.dp, if (enabled) Colours.border else Colours.rule),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = Colours.white,
            contentColor = Colours.ink,
        ),
    ) {
        picture?.let { Image(it, contentDescription = null, Modifier.padding(end = 10.dp).size(20.dp)) }
        ButtonText(text)
    }
}

/** Buttons side by side, equally high also when the words of one need two lines. Each takes the modifier. */
@Composable
fun ButtonRow(modifier: Modifier = Modifier, buttons: @Composable RowScope.(Modifier) -> Unit) {
    Row(modifier.height(IntrinsicSize.Max), Arrangement.spacedBy(12.dp)) { buttons(Modifier.fillMaxHeight()) }
}

/** A small icon in a finger-sized field. [name] is what a screen reader says. */
@Composable
fun RoundIcon(
    icon: ImageVector,
    name: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tint: Color = Colours.ink,
    enabled: Boolean = true,
) {
    val touch = rememberTouch()
    IconButton(onClick, modifier.gives(touch).size(48.dp), enabled, interactionSource = touch) {
        Icon(
            icon,
            contentDescription = name,
            tint = if (enabled) tint else Colours.border.copy(alpha = 0.5f),
            modifier = Modifier.size(24.dp),
        )
    }
}

private val WORD_SIDE = 8.dp

/** Brings the words of a [WordButton] in line with the text above it. */
val InLine = Modifier.offset(x = -WORD_SIDE)

/** A small thing to do beside others: only words. [spoken] says more to a screen reader. */
@Composable
fun WordButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    spoken: String? = null,
    enabled: Boolean = true,
    icon: ImageVector? = null,
) {
    val touch = rememberTouch()
    TextButton(
        onClick,
        modifier.gives(touch).heightIn(min = 48.dp).semantics { if (spoken != null) contentDescription = spoken },
        enabled = enabled,
        interactionSource = touch,
        contentPadding = PaddingValues(horizontal = WORD_SIDE),
    ) {
        icon?.let { Icon(it, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(18.dp)) }
        Text(text, style = Shop.type.label)
    }
}

/** Leads to another page, as one line of a list. [end]: how many there are. */
@Composable
fun LinkRow(words: String, onClick: () -> Unit, modifier: Modifier = Modifier, icon: ImageVector? = null, end: String? = null) {
    val opening = rememberOpening()
    Row(
        modifier.opens(opening).fillMaxWidth().clickable(role = Role.Button) { opening(onClick) }.heightIn(min = 52.dp),
        Arrangement.spacedBy(12.dp),
        Alignment.CenterVertically,
    ) {
        icon?.let { Icon(it, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(22.dp)) }
        Text(words, style = Shop.type.label, color = Colours.navyAction, modifier = Modifier.weight(1f))
        end?.let { Text(it, style = Shop.type.lead, color = Colours.inkSoft) }
        Icon(Icons.chevron, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(20.dp))
    }
}

/** A choice in a row that scrolls sideways. Without [selected] it leads somewhere else. */
@Composable
fun Chip(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    selected: Boolean? = null,
    content: @Composable RowScope.() -> Unit,
) {
    val on = selected == true
    val touch = rememberTouch()
    Surface(
        onClick = onClick,
        modifier = modifier.gives(touch).semantics {
            role = Role.Button
            if (selected != null) this.selected = selected
        },
        shape = Corners.pill,
        color = if (on) Colours.navyDeep else Colours.white,
        contentColor = if (on) Colours.white else Colours.ink,
        border = if (on) null else BorderStroke(1.dp, Colours.rule),
        interactionSource = touch,
    ) {
        Row(
            modifier = Modifier.defaultMinSize(minWidth = 52.dp, minHeight = 40.dp).padding(horizontal = 14.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            content = content,
        )
    }
}

@Composable
fun Chip(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, selected: Boolean? = null, icon: ImageVector? = null) {
    Chip(onClick, modifier, selected) {
        if (icon != null) Icon(icon, contentDescription = null, modifier = Modifier.size(18.dp))
        Text(text, style = Shop.type.label, maxLines = 1)
    }
}
