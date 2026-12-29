package com.cartmandu.shop.ui.search

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Category
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.SuggestProduct
import com.cartmandu.shop.data.Suggestions
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.parts.BackButton
import com.cartmandu.shop.ui.parts.NavyBar
import com.cartmandu.shop.ui.parts.Photo
import com.cartmandu.shop.ui.parts.RoundIcon
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import java.io.IOException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch

/** Suggestions come once the typing pauses, not for every letter. */
private const val PAUSE_MS = 220L
private const val LEAST_LETTERS = 2

@OptIn(SavedStateHandleSaveableApi::class)
class SearchModel(private val shop: ShopContainer, kept: SavedStateHandle, start: String?) : ViewModel() {
    val typed: TextFieldState by kept.saveable(saver = TextFieldState.Saver) { TextFieldState(start.orEmpty()) }
    val q: String get() = typed.text.trim().toString()

    var suggestions by mutableStateOf<Suggestions?>(null)
        private set

    /** Searching still works without suggestions. */
    var failed by mutableStateOf(false)
        private set

    val categories = Loader(viewModelScope) { shop.catalogue.categories() }.load()
    val recent: List<String> get() = shop.prefs.searches

    init {
        // A new letter ends the wait for the one before.
        viewModelScope.launch { snapshotFlow { q }.collectLatest(::suggest) }
    }

    private suspend fun suggest(q: String) {
        if (q.length < LEAST_LETTERS) {
            suggestions = null
            return
        }
        delay(PAUSE_MS)
        try {
            suggestions = shop.catalogue.suggestions(q)
            failed = false
        } catch (_: IOException) {
            suggestions = null
            failed = true
        }
    }

    /** Remembers the search, and says whether there is one. */
    fun submit(q: String): Boolean {
        if (q.isBlank()) return false
        shop.prefs.searched(q.trim())
        return true
    }

    fun forget() = shop.prefs.forgetSearches()

    fun forget(q: String) = shop.prefs.forgetSearch(q)
}

@Composable
fun SearchScreen(model: SearchModel, onGo: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val keyboard = LocalSoftwareKeyboardController.current
    // It would stay over the next page until that one is in its place.
    val go: Go = { route ->
        keyboard?.hide()
        onGo(route)
    }
    val q = model.q
    fun search(text: String) {
        if (model.submit(text)) go(Route.Products(q = text.trim()))
    }
    Screen({
        NavyBar {
            BackButton(onBack)
            SearchField(model, { search(q) }, Modifier.weight(1f).padding(end = 12.dp))
        }
    }, ground = Colours.white) {
        LazyColumn(Modifier.fillMaxSize().imePadding().navigationBarsPadding()) {
            if (q.length < LEAST_LETTERS) {
                recent(model, ::search)
                categories(model.categories.state.value.orEmpty(), go)
                return@LazyColumn
            }
            item(key = "submit") { Line(t("search.searchFor", "q" to q), Icons.search, { search(q) }) }
            if (model.failed) item(key = "failed") { Note(t("search.unavailable")) }
            val found = model.suggestions ?: return@LazyColumn
            items(found.categories, key = { "category-${it.slug}" }) { category ->
                val name = t.categoryName(category.nameEn, category.nameNe)
                Line(name, Icons.layers, { go(Route.Products(category = category.slug)) })
            }
            items(found.products, key = { "product-${it.slug}" }) { Suggestion(it, go) }
            if (found.categories.isEmpty() && found.products.isEmpty()) {
                item(key = "none") { Note(t("search.noSuggestions")) }
            }
        }
    }
}

private fun LazyListScope.recent(model: SearchModel, onSearch: (String) -> Unit) {
    if (model.recent.isEmpty()) return
    item(key = "recent") {
        val t = LocalTexts.current
        Row(verticalAlignment = Alignment.CenterVertically) {
            Heading(t("search.recent"), Modifier.weight(1f))
            TextButton(model::forget, Modifier.semantics { contentDescription = t("search.clearRecent") }) {
                Text(t("catalog.clear"), style = Shop.type.label, color = Colours.navyAction)
            }
        }
    }
    items(model.recent, key = { "recent-$it" }) { Line(it, Icons.clock, { onSearch(it) }, onForget = { model.forget(it) }) }
}

private fun LazyListScope.categories(all: List<Category>, go: Go) {
    if (all.isEmpty()) return
    item(key = "categories") { Heading(LocalTexts.current("catalog.shopByCategory")) }
    items(all, key = { it.slug }) { category ->
        val name = LocalTexts.current.categoryName(category.nameEn, category.nameNe)
        Line(name, null, { go(Route.Products(category = category.slug)) })
    }
}

/** The field is ready to type in as soon as the screen is there. */
@Composable
private fun SearchField(model: SearchModel, onSubmit: () -> Unit, modifier: Modifier) {
    val t = LocalTexts.current
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    Row(
        modifier.padding(vertical = 8.dp).clip(Corners.small).background(Colours.white).heightIn(min = 44.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BasicTextField(
            state = model.typed,
            modifier = Modifier.weight(1f).padding(start = 12.dp, end = 8.dp).focusRequester(focus)
                .semantics { contentDescription = t("search.label") },
            textStyle = Shop.type.body.copy(color = Colours.ink),
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            onKeyboardAction = { onSubmit() },
            lineLimits = TextFieldLineLimits.SingleLine,
            cursorBrush = SolidColor(Colours.navyAction),
            decorator = { field ->
                Box(contentAlignment = Alignment.CenterStart) {
                    if (model.typed.text.isEmpty()) Placeholder()
                    field()
                }
            },
        )
        if (model.typed.text.isNotEmpty()) {
            RoundIcon(Icons.cross, t("search.clearInput"), { model.typed.clearText() }, Modifier.size(44.dp))
        }
        RoundIcon(
            Icons.search,
            t("search.submit"),
            onSubmit,
            Modifier.background(Colours.gold).size(48.dp, 44.dp),
            tint = Colours.navyShell,
            enabled = model.q.isNotEmpty(),
        )
    }
}

@Composable
private fun Placeholder() {
    Text(
        LocalTexts.current("search.placeholder"),
        style = Shop.type.body,
        color = Colours.inkSoft,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis,
    )
}

@Composable
private fun Heading(text: String, modifier: Modifier = Modifier) {
    Text(text, style = Shop.type.section, modifier = modifier.padding(start = 16.dp, top = 16.dp, bottom = 8.dp).semantics { heading() })
}

@Composable
private fun Note(text: String) {
    Text(text, Modifier.padding(16.dp), style = Shop.type.lead, color = Colours.inkSoft)
}

@Composable
private fun Line(text: String, icon: ImageVector?, onOpen: () -> Unit, onForget: (() -> Unit)? = null) {
    val opening = rememberOpening()
    Column(Modifier.opens(opening).clickable { opening(onOpen) }) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(start = 16.dp, end = if (onForget == null) 16.dp else 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (icon != null) Icon(icon, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(20.dp))
            Text(text, Modifier.weight(1f).padding(vertical = 6.dp), style = Shop.type.body, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (onForget != null) {
                RoundIcon(Icons.cross, LocalTexts.current("app.forgetSearch", "q" to text), onForget, tint = Colours.inkSoft)
            }
            if (icon == null) Icon(Icons.chevron, contentDescription = null, tint = Colours.inkFaint, modifier = Modifier.size(18.dp))
        }
        HorizontalDivider(Modifier.padding(start = 16.dp), color = Colours.rule)
    }
}

@Composable
private fun Suggestion(product: SuggestProduct, go: Go) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val opening = rememberOpening()
    val open = {
        shop.glimpse = Glimpse(product)
        opening { go(Route.Product(product.slug)) }
    }
    Column(Modifier.opens(opening).clickable(onClick = open)) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Photo(product.image, Modifier.size(52.dp).clip(Corners.small))
            Column(Modifier.weight(1f)) {
                Text(t.productName(product.nameEn, product.nameNe), style = Shop.type.lead, maxLines = 2, overflow = TextOverflow.Ellipsis)
                product.bestPricePaisa?.let { Text(formatNpr(it, t.language), style = Shop.type.label) }
            }
        }
        HorizontalDivider(Modifier.padding(start = 80.dp), color = Colours.rule)
    }
}
