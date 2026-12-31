package com.cartmandu.shop.ui.account

import android.content.Context
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val APACHE = "Apache-2.0.txt"

/** Work of others inside the app, and the file with its licence. */
private val WORKS = listOf(
    "Hind" to "OFL-hind.txt",
    "Merriweather" to "OFL-merriweather.txt",
    "Mukta" to "OFL-mukta.txt",
    "Android Jetpack, Jetpack Compose" to APACHE,
    "Kotlin, kotlinx.coroutines, kotlinx.serialization" to APACHE,
    "OkHttp, Okio" to APACHE,
    "Coil" to APACHE,
    "Tabler Icons" to "MIT-tabler.txt",
)

/** Under the GPL 2 with the Classpath Exception, which asks for no licence text in an app. */
private const val JAVA = "OpenJDK (desugar_jdk_libs): GPL 2, Classpath Exception"

/** Fonts, icons and libraries, with the licences that have to go with them. */
@Composable
fun LicencesScreen(onBack: () -> Unit) {
    val t = LocalTexts.current
    val context = LocalContext.current
    Screen({ TitleBar(t("app.licences"), onBack) }) {
        Column(
            Modifier.aboveTabs().verticalScroll(rememberScrollState()).padding(SIDE),
            Arrangement.spacedBy(GAP),
        ) {
            Text(t("app.licencesHint"), style = Shop.type.lead, color = Colours.inkSoft)
            Part(null) {
                for ((work, file) in WORKS) Work(work, file, context)
                Text(JAVA, style = Shop.type.lead)
            }
            Part(t("site.about.photosTitle")) {
                Text(t("site.about.photos"), style = Shop.type.lead)
                for (tile in LocalShop.current.shopFor.tiles) {
                    LinkRow("${t(tile.name)}: ${tile.creditName}", { openWebsite(context, tile.creditUrl) })
                }
            }
        }
    }
}

@Composable
private fun Work(work: String, file: String, context: Context) {
    var open by rememberSaveable { mutableStateOf(false) }
    LinkRow(work, { open = !open })
    if (open) {
        val words = remember(file) { context.assets.open("licences/$file").bufferedReader().use { it.readText() } }
        Text(words, style = Shop.type.small, color = Colours.inkSoft)
    }
}
