package com.cartmandu.shop.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.RememberObserver
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.unit.toSize
import java.util.UUID

/** Something that opens a page when it is tapped. The page grows out of it, and goes back into it. */
class Opening(private val ticket: String, private val pages: Pages?) : RememberObserver {
    var place: LayoutCoordinates? = null

    /** Whatever page [open] opens is the one. */
    operator fun invoke(open: () -> Unit) {
        pages?.tapped = ticket
        open()
        pages?.tapped = null
    }

    fun placeIn(ground: LayoutCoordinates): Rect? {
        val here = place?.takeIf { it.isAttached } ?: return null
        return Rect(ground.localPositionOf(here, Offset.Zero), here.size.toSize())
    }

    override fun onRemembered() {
        pages?.openings[ticket] = this
    }

    override fun onForgotten() {
        if (pages?.openings[ticket] === this) pages.openings.remove(ticket)
    }

    override fun onAbandoned() = Unit
}

/** The same thing can be on a page twice, so its name is not enough. In a sheet, which is a window of its
 *  own, nothing grows. */
@Composable
fun rememberOpening(): Opening {
    val pages = LocalPage.current?.pages
    val ticket = rememberSaveable { UUID.randomUUID().toString() }
    return remember(ticket, pages) { Opening(ticket, pages) }
}

/** The page grows out of this. */
fun Modifier.opens(opening: Opening): Modifier = onPlaced { opening.place = it }

/** The photo at the top of a page. It looks like the one on the card, so it stays while the words change. */
@Composable
fun Modifier.staysWhileGrowing(): Modifier {
    val page = LocalPage.current ?: return this
    return onPlaced { page.photo = it }
}

/** Whether the page has come to its place. What takes long to build waits for that: in the middle of
 *  the way it would stop the movement. A page that comes back is there at once. */
@Composable
fun hasArrived(): Boolean {
    var arrived by rememberSaveable { mutableStateOf(false) }
    if (!arrived && LocalPage.current?.arrived != false) arrived = true
    return arrived
}
