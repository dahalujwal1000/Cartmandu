package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.AddressField
import com.cartmandu.shop.rules.TypedAddress
import com.cartmandu.shop.rules.toAddress
import com.cartmandu.shop.rules.wrongFields
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.checkout.AddressForm
import com.cartmandu.shop.ui.parts.FormColumn
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop
import kotlinx.serialization.json.Json

private const val FORM = "form"

class AddressEditModel(
    private val shop: ShopContainer,
    private val route: Route.AddressEdit,
    private val kept: SavedStateHandle,
) : ViewModel() {
    val isNew = route.id == null

    /** Stays when the phone closes the app in the background. */
    var form by mutableStateOf(
        (kept.get<String>(FORM) ?: route.typed)?.let { Json.decodeFromString<TypedAddress>(it) } ?: ofTheBuyer(),
    )
        private set
    private var tried by mutableStateOf(false)
    val showHelp: Boolean get() = tried || !isNew
    val wrong: Map<AddressField, String> get() = if (tried) wrongFields(form) else emptyMap()

    /** Counts the tries that found something wrong. */
    var asked by mutableIntStateOf(0)
        private set
    val saving = Task(viewModelScope)

    private fun ofTheBuyer(): TypedAddress {
        val user = shop.session.user
        return TypedAddress(recipientName = user?.fullName.orEmpty(), phone = user?.phone.orEmpty())
    }

    fun type(next: TypedAddress) {
        form = next
        kept[FORM] = Json.encodeToString(next)
    }

    fun save(onSaved: () -> Unit) {
        tried = true
        if (wrong.isNotEmpty()) {
            asked++
            return
        }
        saving.start {
            // The server makes the first one the default by itself.
            shop.checkout.save(toAddress(form).copy(isDefault = route.isDefault), route.id)
            onSaved()
        }
    }
}

/** A new address for the book, or another text for one of them. */
@Composable
fun AddressEditScreen(model: AddressEditModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val save = { model.save(onBack) }
    OwnPage(t(if (model.isNew) "address.add" else "app.editAddress"), onBack, Icons.pin, t("address.bookHint"), go) {
        FormColumn {
            Text(t("address.bookHint"), style = Shop.type.lead, color = Colours.inkSoft)
            AddressForm(model.form, model::type, model.wrong, model.showHelp, model.asked, onDone = save)
            model.saving.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
            MainButton(t("address.save"), save, Modifier.fillMaxWidth(), enabled = !model.saving.running)
        }
    }
}
