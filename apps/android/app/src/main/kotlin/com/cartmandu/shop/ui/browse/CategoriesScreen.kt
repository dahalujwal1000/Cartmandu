package com.cartmandu.shop.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WholeWords
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** A quarter of the phone, a third with large text, and on a tablet no more than its words need. */
private const val RAIL_SHARE = 0.25f
private const val RAIL_LARGE = 0.33f
private const val LARGE_TEXT = 1.5f
private val RAIL_MOST = 136.dp
private val BAR = 4.dp
private const val WAITING_ENTRIES = 7
private const val WAITING_ROWS = 3

/** The main categories on the left, what is in the chosen one on the right. */
@Composable
fun CategoriesScreen(model: CategoriesModel, go: Go) {
    var key by rememberSaveable { mutableStateOf<String?>(null) }
    val arrival = rememberArrival(model.categories.state is Load.Waiting)
    Screen({ SearchBar(onSearch = { go(Route.Search()) }) }) {
        when (val state = model.categories.state) {
            Load.Waiting -> Waiting()
            is Load.Failed -> FailedState(state.error, { model.categories.load() })
            is Load.Ready -> {
                val all = aisles(state.value)
                val chosen = all.chosen(key)
                val shelf = model.shelf(chosen)
                val other = LocalShop.current.shopFor.seeAlso[chosen.key]
                val also = state.value.firstOrNull { it.slug == other }
                LaunchedEffect(shelf) { if (shelf.state !is Load.Ready) shelf.lookAgain() }
                Row(Modifier.fillMaxSize().arriving(arrival)) {
                    Rail(all, chosen, { key = it.key }, Modifier.rail())
                    // Another category starts at its top.
                    key(chosen.key) { AisleView(chosen, shelf, also, go, Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun Modifier.rail(): Modifier {
    val text = LocalDensity.current.fontScale
    val page = LocalWindowInfo.current.containerDpSize.width
    return width(min(page * (if (text >= LARGE_TEXT) RAIL_LARGE else RAIL_SHARE), RAIL_MOST * text))
}

@Composable
private fun Rail(all: List<Aisle>, chosen: Aisle, onChoose: (Aisle) -> Unit, modifier: Modifier) {
    val t = LocalTexts.current
    LazyColumn(modifier, contentPadding = PaddingValues(bottom = LocalBottomSpace.current)) {
        items(all, key = { it.key }) { RailEntry(it.icon, it.railName(t), it == chosen) { onChoose(it) } }
    }
}

private val Aisle.icon: ImageVector
    @Composable get() = when (this) {
        Aisle.Deals -> Icons.tag
        is Aisle.Main -> LocalShop.current.categoryIcons.of(category.slug, category.slug)
        Aisle.Everything -> Icons.layers
    }

private fun Aisle.railName(t: Texts): String = when (this) {
    Aisle.Deals -> t("nav.deals")
    is Aisle.Main -> t.railName(category.nameEn, category.nameNe)
    Aisle.Everything -> t("catalog.allProducts")
}

@Composable
private fun RailEntry(icon: ImageVector, name: String, on: Boolean, onChoose: () -> Unit) {
    val style = if (on) Shop.type.smallBold else Shop.type.small
    val colour = if (on) Colours.navyAction else Colours.inkSoft
    Column(
        Modifier.fillMaxWidth().background(if (on) Colours.white else Colours.cream)
            .drawBehind { if (on) drawRect(Colours.navyAction, size = Size(BAR.toPx(), size.height)) }
            .selectable(on, role = Role.Tab, onClick = onChoose)
            .heightIn(min = 68.dp).padding(horizontal = 8.dp, vertical = 10.dp),
        Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
        Alignment.CenterHorizontally,
    ) {
        Icon(icon, contentDescription = null, tint = colour, modifier = Modifier.size(24.dp))
        Text(name, style = style, color = colour, textAlign = TextAlign.Center, autoSize = WholeWords(style.fontSize))
    }
}

/** Boxes in the shape of the page. */
@Composable
private fun Waiting() {
    Row(Modifier.fillMaxSize()) {
        Column(Modifier.rail().padding(horizontal = 14.dp, vertical = GAP), Arrangement.spacedBy(GAP)) {
            repeat(WAITING_ENTRIES) { WaitingBox(Modifier.fillMaxWidth().height(56.dp)) }
        }
        Column(Modifier.weight(1f).fillMaxHeight().background(Colours.white).padding(AISLE_SIDE), Arrangement.spacedBy(GAP)) {
            WaitingNote()
            WaitingBox(Modifier.fillMaxWidth().height(27.dp))
            repeat(WAITING_ROWS) {
                Row(horizontalArrangement = Arrangement.spacedBy(TILE_GAP)) {
                    repeat(2) { WaitingBox(Modifier.weight(1f).aspectRatio(1f), Corners.card) }
                }
            }
        }
    }
}
