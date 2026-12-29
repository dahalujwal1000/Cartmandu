package com.cartmandu.shop.ui.browse

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.SearchBar
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WaitingNote
import com.cartmandu.shop.ui.parts.WholeWords
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val RAIL_SHARE = 0.4f
private const val WAITING_ROWS = 8

class CategoriesModel(shop: ShopContainer) : ViewModel() {
    val categories = Loader(viewModelScope) { shop.catalogue.categories() }.load()
}

/** The main categories on the left, the parts of the chosen one on the right. */
@Composable
fun CategoriesScreen(model: CategoriesModel, go: Go) {
    var chosen by rememberSaveable { mutableStateOf<String?>(null) }
    val arrival = rememberArrival(model.categories.state is Load.Waiting)
    Screen({ SearchBar(onSearch = { go(Route.Search()) }) }) {
        Shortcuts(go)
        when (val state = model.categories.state) {
            Load.Waiting -> Waiting()
            is Load.Failed -> FailedState(state.error, { model.categories.load() })
            is Load.Ready -> {
                val category = state.value.firstOrNull { it.slug == chosen } ?: state.value.firstOrNull() ?: return@Screen
                Row(Modifier.fillMaxSize().arriving(arrival)) {
                    Rail(state.value, category, { chosen = it.slug }, Modifier.weight(RAIL_SHARE))
                    Parts(category, go, Modifier.weight(1 - RAIL_SHARE))
                }
            }
        }
    }
}

@Composable
private fun Shortcuts(go: Go) {
    val t = LocalTexts.current
    Row(
        Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = SIDE, vertical = GAP),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Chip(t("catalog.allProducts"), { go(Route.Products()) }, icon = Icons.layers)
        Chip(t("nav.deals"), { go(Route.Deals) }, icon = Icons.tag)
    }
}

@Composable
private fun Rail(all: List<Category>, chosen: Category, onChoose: (Category) -> Unit, modifier: Modifier) {
    val t = LocalTexts.current
    LazyColumn(modifier, contentPadding = PaddingValues(bottom = LocalBottomSpace.current)) {
        items(all, key = { it.slug }) { category ->
            val on = category == chosen
            Row(
                Modifier.fillMaxWidth().background(if (on) Colours.white else Colours.cream)
                    .selectable(on, role = Role.Tab) { onChoose(category) }
                    .heightIn(min = 56.dp).height(IntrinsicSize.Min),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.width(4.dp).fillMaxHeight().background(if (on) Colours.navyAction else Colours.cream))
                Text(
                    t.categoryName(category.nameEn, category.nameNe),
                    style = Shop.type.label,
                    color = if (on) Colours.navyDeep else Colours.inkSoft,
                    autoSize = WholeWords(Shop.type.label.fontSize),
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                )
            }
        }
    }
}

@Composable
private fun Parts(category: Category, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    val name = t.categoryName(category.nameEn, category.nameNe)
    Surface(modifier.fillMaxHeight(), color = Colours.white) {
        LazyColumn(contentPadding = PaddingValues(bottom = LocalBottomSpace.current)) {
            item(key = category.slug) {
                Text(
                    name,
                    style = Shop.type.section,
                    autoSize = WholeWords(Shop.type.section.fontSize),
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 4.dp).semantics { heading() },
                )
            }
            item(key = "everything") {
                Part(t("categoryPage.everything", "name" to name), { go(Route.Products(category = category.slug)) }, strong = true)
            }
            items(category.children, key = { it.slug }) { child ->
                Part(t.categoryName(child.nameEn, child.nameNe), { go(Route.Products(category = child.slug)) })
            }
        }
    }
}

@Composable
private fun Part(text: String, onOpen: () -> Unit, strong: Boolean = false) {
    val opening = rememberOpening()
    val style = if (strong) Shop.type.label else Shop.type.lead
    Surface({ opening(onOpen) }, Modifier.opens(opening), color = Colours.white) {
        Column {
            Row(
                Modifier.heightIn(min = 54.dp).padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text,
                    style = style,
                    autoSize = WholeWords(style.fontSize),
                    color = if (strong) Colours.navyAction else Colours.ink,
                    modifier = Modifier.weight(1f),
                )
                Icon(Icons.chevron, contentDescription = null, tint = Colours.inkFaint, modifier = Modifier.size(18.dp))
            }
            HorizontalDivider(Modifier.padding(start = 16.dp), color = Colours.rule)
        }
    }
}

@Composable
private fun Waiting() {
    Column(Modifier.padding(SIDE), verticalArrangement = Arrangement.spacedBy(GAP)) {
        WaitingNote()
        repeat(WAITING_ROWS) { WaitingBox(Modifier.fillMaxWidth().height(48.dp)) }
    }
}
