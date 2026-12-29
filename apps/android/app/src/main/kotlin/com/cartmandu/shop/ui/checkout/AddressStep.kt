package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.rules.wrongFields
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.ActionBar
import com.cartmandu.shop.ui.parts.ChoiceBox
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TickRow
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Where it goes: a saved address, or a new one. */
@Composable
fun AddressStep(model: CheckoutModel, cart: Cart, go: Go) {
    val t = LocalTexts.current
    val book = model.addresses
    val typing = book.state is Load.Ready && model.chosen == null && !model.undecided
    // After the first try the messages follow the fields: one goes away when its field is right.
    var tried by rememberSaveable { mutableStateOf(false) }
    val wrong = if (tried) wrongFields(model.form) else emptyMap()
    var asked by rememberSaveable { mutableIntStateOf(0) }

    fun goOn() {
        if (!typing) {
            model.goOn()
            return
        }
        tried = true
        if (wrongFields(model.form).isEmpty()) model.goOnWithForm() else asked++
    }

    Column(Modifier.fillMaxWidth()) {
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(SIDE),
            Arrangement.spacedBy(12.dp),
        ) {
            Text(t("checkout.addressStep"), style = Shop.type.section, modifier = Modifier.semantics { heading() })
            if (model.user == null) Guest(go)
            when (val state = book.state) {
                Load.Waiting -> repeat(2) { WaitingBox(Modifier.fillMaxWidth().height(90.dp)) }
                is Load.Failed -> FailedState(state.error, { book.load() })
                is Load.Ready -> SavedAddresses(state.value, model)
            }
            if (typing) {
                AddressForm(model.form, model::type, wrong, showHelp = tried, firstWrong = asked, onDone = ::goOn)
                if (model.user != null) TickRow(t("checkout.saveAddress"), model.saveNew, { model.saveNew = it })
            }
        }
        model.pricing.error?.let {
            Note(t(cartProblem(it)), Tone.BAD, Modifier.padding(horizontal = SIDE, vertical = 8.dp))
        }
        ActionBar(
            t("shopUI.subtotal"),
            cart.subtotalPaisa,
            t("checkout.continue"),
            ::goOn,
            enabled = book.state is Load.Ready && !model.undecided && !model.pricing.running,
        )
    }
}

@Composable
private fun Guest(go: Go) {
    val t = LocalTexts.current
    Column {
        Text(t("checkout.guestNote"), style = Shop.type.lead, color = Colours.inkSoft)
        WordButton(t("checkout.signIn"), { go(Route.SignIn()) }, InLine)
    }
}

@Composable
private fun SavedAddresses(saved: List<Address>, model: CheckoutModel) {
    if (saved.isEmpty()) return
    val t = LocalTexts.current
    if (model.undecided) Note(t("checkout.whichPlace", "district" to model.district.orEmpty()), Tone.LOOK)
    for (address in saved) {
        ChoiceBox(address.id == model.chosen, { model.choose(address) }) {
            AddressWords(address, t)
            if (address.isDefault) Text(t("address.default"), style = Shop.type.smallBold, color = Colours.navyAction)
        }
    }
    ChoiceBox(model.chosen == null && !model.undecided, { model.choose(null) }) {
        Text(t("checkout.newAddress"), style = Shop.type.label)
    }
}
