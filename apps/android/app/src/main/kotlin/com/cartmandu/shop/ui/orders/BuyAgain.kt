package com.cartmandu.shop.ui.orders

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.BoughtAgain
import com.cartmandu.shop.data.BuyAgainResult
import com.cartmandu.shop.data.CartKeeper
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.coroutines.CoroutineScope

/** A finished order back in the cart. */
class BuyAgain(private val cart: CartKeeper, scope: CoroutineScope) {
    val task = Task(scope)

    /** The number of the order, and what came of it. */
    var result by mutableStateOf<Pair<String, BuyAgainResult>?>(null)
        private set

    fun start(id: String, number: String) = task.start { result = number to cart.buyAgain(id) }

    fun close() {
        result = null
    }
}

/** What follows a tap on "Buy again": the cart, or first what can't be had any more. */
@Composable
fun AfterBuyAgain(again: BuyAgain, go: Go) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    LaunchedEffect(again.task.error) { again.task.error?.let { notices.say(t(cartProblem(it))) } }
    val (number, result) = again.result ?: return
    val pieces = result.added.sumOf(BoughtAgain::quantity)
    val added = if (pieces > 0) t("orders.buyAgain.added", "count" to pieces, "number" to number) else null
    if (result.unavailable.isEmpty()) {
        LaunchedEffect(result) {
            again.close()
            added?.let(notices::say)
            go(Route.CartNow)
        }
        return
    }
    Sheet(t("orders.buyAgain.button"), again::close) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 16.dp), Arrangement.spacedBy(8.dp)) {
            if (added != null) Text(added, style = Shop.type.bodyBold)
            for (miss in result.unavailable) {
                val name = t.productName(miss.nameEn, miss.nameNe)
                Text("$name: ${t("orders.buyAgain.reasons.${miss.reason}")}", style = Shop.type.body)
            }
            if (added != null) {
                MainButton(t("cart.view"), { again.close(); go(Route.CartNow) }, Modifier.fillMaxWidth().padding(top = 8.dp))
            }
        }
    }
}
