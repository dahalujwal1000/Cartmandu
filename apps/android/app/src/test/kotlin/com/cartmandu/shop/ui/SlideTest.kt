package com.cartmandu.shop.ui

import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onRoot
import com.cartmandu.shop.ui.theme.Colours
import org.junit.Assert.assertEquals
import org.junit.Test
import org.robolectric.annotation.GraphicsMode

/** Pages lie on top of each other while one slides over the other. */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class SlideTest : ScreenTest() {
    @Test
    fun `the page below doesn't shine through`() {
        start()
        sees("Khukuri")
        screen.mainClock.autoAdvance = false
        screen.runOnUiThread { nav.navigate(Route.Track) }
        screen.mainClock.advanceTimeBy(IN_THE_MIDDLE_MS)
        val picture = screen.onRoot().captureToImage().toPixelMap()
        // The new page covers the right side by now. Its form ends in the middle, and below it is nothing.
        val colours = (picture.height / 2 until picture.height * 9 / 10 step 2).flatMap { y ->
            (picture.width * 4 / 10 until picture.width step 2).map { x -> picture[x, y] }
        }
        assertEquals(setOf(Colours.cream), colours.toSet())
    }

    private companion object {
        const val IN_THE_MIDDLE_MS = 130L
    }
}
