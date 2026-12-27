package com.cartmandu.shop.ui.theme

import android.content.res.Configuration
import android.content.res.Resources
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cartmandu.shop.R
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.Texts
import java.util.Locale

/** What the app says, in the chosen language. `val t = LocalTexts.current`. */
val LocalTexts = staticCompositionLocalOf<Texts> { error("No texts") }

/** Hind with real Nepali digits (scripts/android_fonts.py). */
private val Sans = FontFamily(
    Font(R.font.sans_400, FontWeight.Normal),
    Font(R.font.sans_600, FontWeight.SemiBold),
    Font(R.font.sans_700, FontWeight.Bold),
)

/** The website's headings. It has Latin letters only: Nepali headings are set in [Sans]. */
private val Serif = FontFamily(
    Font(R.font.serif_700, FontWeight.Bold),
    Font(R.font.serif_900, FontWeight.Black),
)

/** Text sizes of DESIGN.md. Nothing is smaller than 13. */
class Type(language: Language) {
    private val display = if (language == Language.NE) Sans else Serif

    private fun sans(size: Int, line: Int, weight: FontWeight = FontWeight.Normal) =
        TextStyle(fontFamily = Sans, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight, lineHeightStyle = CENTRED)

    private fun heading(size: Int, line: Int, weight: FontWeight = FontWeight.Bold) =
        TextStyle(fontFamily = display, fontSize = size.sp, lineHeight = line.sp, fontWeight = weight, lineHeightStyle = CENTRED)

    val small = sans(13, 18)
    val smallBold = sans(13, 18, FontWeight.SemiBold)
    val label = sans(15, 21, FontWeight.SemiBold)
    val lead = sans(15, 21)
    val body = sans(16, 24)
    val bodyBold = sans(16, 22, FontWeight.SemiBold)
    val price = sans(18, 24, FontWeight.Bold)
    val section = heading(20, 27)
    val title = heading(23, 31)
    val bigPrice = heading(29, 36)
    val hero = heading(25, 32, FontWeight.Black)

    private companion object {
        /** Hind sits high in its line; this puts words in the middle of buttons and chips. */
        val CENTRED = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)
    }
}

private val LocalType = staticCompositionLocalOf { Type(Language.EN) }

/** `Shop.type.title` in any screen. */
object Shop {
    val type: Type @Composable get() = LocalType.current
}

/** 8 for small things, 12 for cards and photos, 16 for sheets. */
object Corners {
    val small = RoundedCornerShape(8.dp)
    val card = RoundedCornerShape(12.dp)
    val sheet = RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp)
    val pill = RoundedCornerShape(percent = 50)
}

private val colours = lightColorScheme(
    primary = Colours.navyAction,
    onPrimary = Colours.white,
    primaryContainer = Colours.navyWash,
    onPrimaryContainer = Colours.navyDeep,
    secondary = Colours.navyDeep,
    onSecondary = Colours.white,
    secondaryContainer = Colours.navyWash,
    onSecondaryContainer = Colours.navyDeep,
    background = Colours.cream,
    onBackground = Colours.ink,
    surface = Colours.white,
    onSurface = Colours.ink,
    surfaceVariant = Colours.creamShade,
    onSurfaceVariant = Colours.inkSoft,
    surfaceContainerLow = Colours.white,
    surfaceContainer = Colours.white,
    surfaceContainerHigh = Colours.white,
    surfaceContainerHighest = Colours.creamShade,
    outline = Colours.border,
    outlineVariant = Colours.rule,
    error = Colours.madder,
    onError = Colours.white,
)

/** The website has one look, day and night, and so does the app. */
@Composable
fun ShopTheme(texts: Texts, content: @Composable () -> Unit) {
    val type = Type(texts.language)
    MaterialTheme(
        colorScheme = colours,
        // For Material's own words, like the label in a field.
        typography = Typography(
            titleLarge = type.title,
            bodyLarge = type.body,
            bodyMedium = type.lead,
            bodySmall = type.small,
            labelLarge = type.label,
            labelMedium = type.smallBold,
            labelSmall = type.smallBold,
        ),
        shapes = Shapes(small = Corners.small, medium = Corners.card, large = Corners.card),
    ) {
        CompositionLocalProvider(
            LocalTexts provides texts,
            LocalType provides type,
            LocalTextStyle provides type.body,
            LocalContentColor provides Colours.ink,
            LocalResources provides resourcesIn(texts.language),
            content = content,
        )
    }
}

/** What Material says by itself to a screen reader, such as "Close sheet", is in the phone's language.
 *  The app can be in another one. */
@Composable
private fun resourcesIn(language: Language): Resources {
    val context = LocalContext.current
    val now = LocalConfiguration.current
    return remember(context, now, language) {
        val own = Configuration(now).apply { setLocale(Locale.forLanguageTag(language.code)) }
        context.createConfigurationContext(own).resources
    }
}
