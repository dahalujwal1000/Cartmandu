package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.Load
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.toAddress
import com.cartmandu.shop.rules.typed
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.checkout.AddressWords
import com.cartmandu.shop.ui.checkout.HelpTheRider
import com.cartmandu.shop.ui.parts.EmptyState
import com.cartmandu.shop.ui.parts.FailedState
import com.cartmandu.shop.ui.parts.GAP
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WaitingBox
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.aboveTabs
import com.cartmandu.shop.ui.parts.arriving
import com.cartmandu.shop.ui.parts.rememberArrival
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** As many as the server keeps for one buyer. */
private const val MOST_ADDRESSES = 10

class AddressBookModel(private val shop: ShopContainer) : ViewModel() {
    val book = Loader(viewModelScope) { shop.checkout.addresses() }
    val changing = Task(viewModelScope)

    fun makeDefault(address: Address) = changing.start {
        shop.checkout.save(toAddress(typed(address)).copy(isDefault = true), address.id)
        put { list -> list.map { it.copy(isDefault = it.id == address.id) } }
    }

    fun remove(address: Address, onRemoved: () -> Unit) = changing.start {
        shop.checkout.delete(address)
        put { list -> list.filter { it.id != address.id } }
        onRemoved()
    }

    /** Shown at once, and then what the server makes of it: it may choose another default. */
    private fun put(change: (List<Address>) -> List<Address>) {
        book.put(change(book.value.orEmpty()))
        book.lookAgain()
    }
}

@Composable
fun AddressBookScreen(model: AddressBookModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val arrival = rememberArrival(model.book.state is Load.Waiting)
    OwnPage(t("address.bookTitle"), onBack, Icons.pin, t("address.bookHint"), go) {
        WhileShown(model) { model.book.lookAgain() }
        when (val state = model.book.state) {
            Load.Waiting -> Rows { repeat(2) { WaitingBox(Modifier.fillMaxWidth().height(150.dp), Corners.card) } }
            is Load.Failed -> Rows { FailedState(state.error, { model.book.load() }) }
            is Load.Ready -> Rows(Modifier.arriving(arrival)) { Book(state.value, model, go) }
        }
    }
}

/** The boxes that wait scroll on their own: they are too few to keep the place in the book. */
@Composable
private fun ColumnScope.Rows(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(
    modifier.weight(1f).aboveTabs().verticalScroll(rememberScrollState()).padding(SIDE),
    Arrangement.spacedBy(GAP),
    content = content,
)

@Composable
private fun Book(book: List<Address>, model: AddressBookModel, go: Go) {
    val t = LocalTexts.current
    var removing by rememberSaveable { mutableStateOf<String?>(null) }
    val add: @Composable () -> Unit = {
        MainButton(t("address.add"), { go(Route.AddressEdit()) }, Modifier.fillMaxWidth())
    }
    if (book.isEmpty()) {
        EmptyState(Icons.pin, t("address.none"), hint = t("address.bookHint"), action = add)
    }
    model.changing.error?.let { if (removing == null) Note(t(cartProblem(it)), Tone.BAD) }
    for (address in book) {
        Saved(address, model, onEdit = { go(Route.AddressEdit(address)) }, onRemove = { removing = address.id })
    }
    if (book.isNotEmpty()) {
        if (book.size < MOST_ADDRESSES) add() else Note(t("checkout.errors.addressLimit"), Tone.LOOK)
    }
    book.firstOrNull { it.id == removing }?.let { RemoveSheet(it, model) { removing = null } }
}

@Composable
private fun Saved(address: Address, model: AddressBookModel, onEdit: () -> Unit, onRemove: () -> Unit) {
    val t = LocalTexts.current
    val free = !model.changing.running
    Tile {
        Column(Modifier.padding(14.dp), Arrangement.spacedBy(8.dp)) {
            if (address.isDefault) Text(t("address.default"), style = Shop.type.smallBold, color = Colours.navyAction)
            AddressWords(address, t)
            HelpTheRider(address.qualityFlags)
        }
        HorizontalDivider(color = Colours.rule)
        FlowRow(Modifier.fillMaxWidth().padding(horizontal = 4.dp)) {
            WordButton(t("address.edit"), onEdit, enabled = free)
            if (!address.isDefault) WordButton(t("address.makeDefault"), { model.makeDefault(address) }, enabled = free)
            WordButton(t("address.delete"), onRemove, enabled = free)
        }
    }
}

/** Asks once more, because a removed address has to be typed again. */
@Composable
private fun RemoveSheet(address: Address, model: AddressBookModel, onClose: () -> Unit) {
    val t = LocalTexts.current
    Sheet(t("address.confirmPrompt", "name" to address.recipientName), onClose) {
        Column(Modifier.padding(start = 20.dp, end = 20.dp, bottom = 16.dp), Arrangement.spacedBy(10.dp)) {
            AddressWords(address, t)
            model.changing.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
            MainButton(
                t("address.confirmDelete"),
                { model.remove(address, onClose) },
                Modifier.fillMaxWidth(),
                enabled = !model.changing.running,
            )
            QuietButton(t("common.cancel"), onClose, Modifier.fillMaxWidth())
        }
    }
}
