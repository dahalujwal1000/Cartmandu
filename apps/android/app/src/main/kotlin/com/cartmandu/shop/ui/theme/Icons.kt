package com.cartmandu.shop.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** The website's small line icons (apps/web/src/components/icons.tsx): one stroke, a grid of 24. */
object Icons {
    val home by icon("M3 10l9-7 9 7v11h-7v-7h-4v7H3z")
    val layers by icon("m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5")
    val cart by icon(
        "M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2M8.25 19.5a1.25 1.25 0 1 0 2.5 0 " +
            "1.25 1.25 0 1 0-2.5 0M15.75 19.5a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0",
    )
    val box by icon("M21 8 12 3 3 8m18 0v8l-9 5m9-13-9 5m0 8-9-5V8m9 13v-8M3 8l9 5")
    val person by icon("M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0")
    val search by icon("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4.5 4.5")
    val back by icon("M20 12H4m6-6-6 6 6 6")
    val chevron by icon("m9 6 6 6-6 6")
    val cross by icon("M6 6l12 12M18 6 6 18")
    val plus by icon("M12 5v14M5 12h14")
    val minus by icon("M5 12h14")
    val check by icon("m5 12.5 4.5 4.5L19 7.5")
    val heart by icon(
        "M20.8 5.8a5.4 5.4 0 0 0-7.6 0L12 7l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 22l8.8-8.6a5.4 5.4 0 0 0 0-7.6Z",
    )
    val heartFull = filled(
        "M20.8 5.8a5.4 5.4 0 0 0-7.6 0L12 7l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6L12 22l8.8-8.6a5.4 5.4 0 0 0 0-7.6Z",
        grid = 24f,
    )
    val share by icon("M12 15V3m-4 4 4-4 4 4M5 12v9h14v-9")
    val tag by icon("M3 12V4h8l10 10-8 8L3 12Zm5-4h.01")
    val shield by icon("M12 3 4.5 6v5.5c0 4.5 3.2 8.3 7.5 9.5 4.3-1.2 7.5-5 7.5-9.5V6L12 3Zm-3 9 2 2 4-4")
    val pin by icon("M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z")
    val ruler by icon("M3 17 17 3l4 4L7 21zM14 6l2 2m-5 1 2 2m-5 1 2 2m-5 1 2 2")
    val globe by icon("M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 5-6 15 0 20 6-5 6-15 0-20")
    val clock by icon("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v4.5l3 2")
    val filter by icon("M4 7h9m4 0h3M4 17h3m4 0h9M15 4.5v5M9 14.5v5")
    val photo by icon(
        "M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" +
            "M7 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0M21 16l-5-5-9 9",
    )
    val phone by icon("M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm3 17h2")
    val shirt by icon("M8 3 3 6l2 5 2-1v11h10V10l2 1 2-5-5-3a4 4 0 0 1-8 0Z")
    val sofa by icon("M5 11V7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4M3 11a2 2 0 0 1 4 0v3h10v-3a2 2 0 0 1 4 0v7H3zM6 18v2m12-2v2")
    val arrowUp by icon("M12 19V5m0 0-5 5m5-5 5 5")
    val arrowDown by icon("M12 5v14m0 0 5-5m-5 5-5-5")
    val bell by icon("M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3zM10 20a2.5 2.5 0 0 0 4 0")
    val undo by icon("M9 4 3 10l6 6M3 10h12a6 6 0 0 1 6 6v4")
    val lock by icon("M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3")
    val scooter by icon(
        "M3 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0m14 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 18h10M15 6h2l2.5 10M4 14h6l3 4",
    )
    val money by icon("M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 10v4M17.5 10v4")
    val megaphone by icon("M4 10v4h3l7 4V6L7 10H4Zm14-1a4 4 0 0 1 0 6M7 14l1 5h3l-1-4")
    val chat by icon("M4 5h16v11H9l-5 4V5Z")
    val thumb by icon(
        "M7 10v11H3.5V10zM7 10l4.2-7.8a2.1 2.1 0 0 1 4 1.5l-.8 5.8h5a2.1 2.1 0 0 1 2 2.7l-2 6.6a2.1 2.1 0 0 1-2 1.5H7",
    )
    val star = filled(
        "M10 1.8l2.5 5.2 5.7.8-4.1 4 1 5.6L10 14.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z",
        grid = 20f,
    )

    private fun icon(path: String) = lazy(LazyThreadSafetyMode.NONE) { lineIcon(path) }

    private fun filled(path: String, grid: Float) =
        ImageVector.Builder(defaultWidth = 20.dp, defaultHeight = 20.dp, viewportWidth = grid, viewportHeight = grid)
            .addPath(pathData = addPathNodes(path), fill = SolidColor(Color.Black))
            .build()
}

fun lineIcon(path: String): ImageVector =
    ImageVector.Builder(defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f)
        .addPath(
            pathData = addPathNodes(path),
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.75f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        )
        .build()
