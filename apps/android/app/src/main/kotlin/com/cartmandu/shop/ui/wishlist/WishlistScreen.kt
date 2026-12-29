package com.cartmandu.shop.ui.wishlist

import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.WishlistItem
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.CardPage
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP_MS
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.ProductCard
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.TickRow
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.parts.rememberGridPlace
import com.cartmandu.shop.ui.parts.waitingCards
import com.cartmandu.shop.ui.parts.wide
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

@Composable
fun WishlistScreen(model: WishlistModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val arrival = rememberArrival(model.wishes.state is Load.Waiting)
    OwnPage(t("wishlist.title"), onBack, Icons.heart, t("app.wishlistInAccount"), go) {
        WhileShown(model) { model.follow() }
        val place = rememberGridPlace(model.wishes.state is Load.Ready)
        CardPage(model.wishes.refreshing, model::refresh, Modifier.weight(1f), place, model.wishes::lookAgain) {
            when (val state = model.wishes.state) {
                Load.Waiting -> waitingCards()
                is Load.Failed -> wide("failed") { FailedState(state.error, model.wishes::load) }
                is Load.Ready -> {
                    val rows = model.rows
                    if (rows.isEmpty()) wide("empty") { Empty(go) }
                    items(rows, key = { it.product.slug }, contentType = { "card" }) {
                        Saved(it, model, go, Modifier.animateItem(null, tween(GAP_MS), null).arriving(arrival))
                    }
                    if (rows.isNotEmpty()) {
                        wide("intro") { Text(t("wishlist.intro"), style = Shop.type.small, color = Colours.inkSoft) }
                    }
                }
            }
        }
    }
}

@Composable
private fun Empty(go: Go) {
    val t = LocalTexts.current
    EmptyState(Icons.heart, t("wishlist.empty")) {
        MainButton(t("catalog.allProducts"), { go(Route.Products()) }, Modifier.fillMaxWidth())
    }
}

@Composable
private fun Saved(item: WishlistItem, model: WishlistModel, go: Go, modifier: Modifier) {
    val t = LocalTexts.current
    val product = item.product
    val name = t.productName(product.nameEn, product.nameNe)
    val open = { go(Route.Product(product.slug)) }
    val saved = model.wishes.isSaved(product.slug)
    val now = product.bestPricePaisa
    val then = item.priceAtAddPaisa
    val cheaper = now != null && then != null && now < then
    ProductCard(
        product,
        modifier,
        note = if (cheaper) t("wishlist.droppedFrom", "price" to formatNpr(then, t.language)) else null,
        faded = !saved,
    ) {
        val task = model.task(product.slug)
        when {
            !saved -> QuietButton(
                t("cart.undo"),
                { model.wishes.save(product.slug, saved = true) {} },
                Modifier.fillMaxWidth().semantics { contentDescription = t("wishlist.undoNamed", "name" to name) },
            )

            !product.inStock -> TickRow(
                t("wishlist.stockAlert"),
                item.wantsStockAlert,
                { model.tellWhenBack(product, it) },
                style = Shop.type.lead,
            )

            model.isInCart(product.slug) -> QuietButton(t("cart.view"), { go(Route.CartNow) }, Modifier.fillMaxWidth())

            else -> QuietButton(
                t(if (task.running) "cart.adding" else "cart.add"),
                { model.add(product, onChoose = open) },
                Modifier.fillMaxWidth().semantics { contentDescription = t("cart.addNamed", "name" to name) },
                enabled = !task.running && !LocalShop.current.net.offline,
            )
        }
        task.error?.let { Text(t(cartProblem(it)), style = Shop.type.small, color = Colours.madder) }
    }
}
