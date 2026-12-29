package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.LocalIndication
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.R
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.ui.isTitle
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The navy bar at the top of every screen, up to the edge of the phone. */
@Composable
fun NavyBar(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(
        modifier = modifier.fillMaxWidth().background(Colours.navyShell).statusBarsPadding()
            .heightIn(min = 60.dp).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        content = content,
    )
}

/** Shopping pages: the mark or Back, the search, and one thing at the end. */
@Composable
fun SearchBar(
    onSearch: () -> Unit,
    onBack: (() -> Unit)? = null,
    query: String? = null,
    end: @Composable () -> Unit = { Spacer(Modifier.width(12.dp)) },
) {
    NavyBar {
        if (onBack != null) BackButton(onBack) else Mark()
        SearchOpener(query, onSearch, Modifier.weight(1f))
        end()
    }
}

/** Pages that have nothing to search in. */
@Composable
fun TitleBar(title: String, onBack: (() -> Unit)? = null, end: @Composable () -> Unit = {}) {
    NavyBar {
        if (onBack != null) BackButton(onBack)
        Text(
            title,
            style = Shop.type.section,
            autoSize = oneLine(Shop.type.section.fontSize),
            color = Colours.white,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).isTitle(title).padding(start = if (onBack == null) 12.dp else 4.dp).semantics { heading() },
        )
        end()
    }
}

@Composable
fun BackButton(onBack: () -> Unit) {
    RoundIcon(Icons.back, LocalTexts.current("search.back"), onBack, tint = Colours.white)
}

@Composable
private fun Mark() {
    Icon(
        painterResource(R.drawable.icon_front),
        contentDescription = LocalTexts.current("app.name"),
        tint = Color.Unspecified,
        modifier = Modifier.size(56.dp),
    )
}

/** Looks like a field and opens the search, which has the real one. */
@Composable
private fun SearchOpener(query: String?, onSearch: () -> Unit, modifier: Modifier) {
    val t = LocalTexts.current
    val hint = t("search.mobilePlaceholder")
    Row(
        modifier = modifier.padding(vertical = 8.dp).clip(Corners.small).background(Colours.white)
            .clickable(role = Role.Button, onClick = onSearch)
            .semantics { contentDescription = listOfNotNull(hint, query).joinToString(": ") }
            .heightIn(min = 44.dp).padding(horizontal = 12.dp).isTitle(query ?: hint),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.search, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(20.dp))
        Text(
            query ?: hint,
            style = Shop.type.body,
            color = if (query == null) Colours.inkSoft else Colours.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Shows the language that is on, and changes to the other one at once. */
@Composable
fun LanguageButton() {
    val t = LocalTexts.current
    val prefs = LocalShop.current.prefs
    val other = if (prefs.language == Language.EN) Language.NE else Language.EN
    val touch = rememberTouch()
    Text(
        if (prefs.language == Language.EN) "EN" else "ने",
        style = Shop.type.label,
        color = Colours.white,
        textAlign = TextAlign.Center,
        maxLines = 1,
        softWrap = false,
        modifier = Modifier.gives(touch).clip(Corners.small)
            .clickable(touch, LocalIndication.current, role = Role.Button) { prefs.language = other }
            .semantics { contentDescription = t("language.switchTo.${other.code}") }
            .padding(horizontal = 14.dp, vertical = 14.dp).widthIn(min = 24.dp),
    )
}
