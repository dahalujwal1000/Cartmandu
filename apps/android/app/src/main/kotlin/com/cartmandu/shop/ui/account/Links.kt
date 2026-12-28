package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts

/** One line of a list that leads to another page. [end]: how many there are. */
class Link(val words: String, val icon: ImageVector? = null, val end: String? = null, val open: () -> Unit)

@Composable
fun Links(vararg links: Link) {
    Tile {
        links.forEachIndexed { i, link ->
            if (i > 0) HorizontalDivider(color = Colours.rule)
            LinkRow(link.words, link.open, Modifier.padding(horizontal = 16.dp), link.icon, link.end)
        }
    }
}

/** Pages that only the website has: the key of their words, and where they are. */
@Composable
fun WebsiteLinks(vararg pages: Pair<String, String>) {
    val t = LocalTexts.current
    val context = LocalContext.current
    val api = LocalShop.current.api
    Links(*pages.map { (words, path) -> Link(t(words)) { openWebsite(context, api.address(path)) } }.toTypedArray())
}
