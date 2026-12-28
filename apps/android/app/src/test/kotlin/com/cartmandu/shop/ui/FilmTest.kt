package com.cartmandu.shop.ui

import android.graphics.Bitmap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PixelMap
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import com.cartmandu.shop.data.ProductImage
import kotlin.math.abs
import mockwebserver3.MockResponse
import okio.Buffer
import org.junit.Assert.assertTrue
import org.robolectric.annotation.GraphicsMode

/** Looks at the app picture by picture while something moves. */
@GraphicsMode(GraphicsMode.Mode.NATIVE)
abstract class FilmTest : ScreenTest() {
    protected val field = hasSetTextAction() and hasContentDescription("Search products")

    /** What there is to [see] in each picture of the next [ms], as long as it is there. */
    protected fun <T> film(ms: Long, goOn: Boolean = true, see: () -> T?): List<T> {
        val seen = List((ms / FRAME_MS).toInt()) {
            screen.mainClock.advanceTimeByFrame()
            see()
        }
        screen.mainClock.autoAdvance = goOn
        return seen.filterNotNull()
    }

    protected fun stopTheClock() {
        screen.waitForIdle()
        screen.mainClock.autoAdvance = false
    }

    protected fun moves(what: String, seen: List<Float>) =
        assertTrue("$what in steps, not at once: $seen", seen.distinct().size > 4)

    /** Where something is drawn, also when its page is made smaller or lies partly outside. */
    protected fun place(what: SemanticsMatcher): Rect? =
        screen.onAllNodes(what).fetchSemanticsNodes().firstOrNull { it.layoutInfo.isPlaced }?.let(::place)

    protected fun place(words: String) = place(hasText(words))

    protected fun place(node: SemanticsNode): Rect {
        val it = node.layoutInfo.coordinates
        return Rect(it.localToRoot(Offset.Zero), it.localToRoot(Offset(it.size.width.toFloat(), it.size.height.toFloat())))
    }

    protected fun picture(): PixelMap = screen.onRoot().captureToImage().toPixelMap()

    /** The shoes have a red photo, on their card and on their page. */
    protected fun redPhotos() {
        val photo = Buffer().also { file ->
            Bitmap.createBitmap(200, 200, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.RED) }
                .compress(Bitmap.CompressFormat.PNG, 100, file.outputStream())
        }
        fake.instead["/a"] = { MockResponse.Builder().body(photo.clone()).addHeader("Content-Type", "image/png").build() }
        val image = ProductImage("/a.png", "/a.png", "Shoes")
        fake.detail = fake.detail.copy(images = listOf(image, image))
        fake.shelf = fake.shelf.map { if (it.slug == fake.detail.slug) it.copy(image = image) else it }
    }

    /** Where the red photo is. */
    protected fun photo(): Rect {
        val map = picture()
        val rows = (0 until map.height step 2).filter { y -> (0 until map.width step 8).any { x -> red(map[x, y]) } }
        val columns = (0 until map.width step 2).filter { x -> (0 until map.height step 8).any { y -> red(map[x, y]) } }
        if (rows.isEmpty() || columns.isEmpty()) return Rect.Zero
        return Rect(columns.first() * 1f, rows.first() * 1f, columns.last() + 1f, rows.last() + 1f)
    }

    private fun red(it: Color) = abs(it.red - 1f) + it.green + it.blue < NEAR

    protected companion object {
        const val FRAME_MS = 16L
        const val NEAR = 0.12f
    }
}
