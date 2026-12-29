package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.text.input.KeyboardType
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.SavedStateHandleSaveableApi
import androidx.lifecycle.viewmodel.compose.saveable
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.isMobile
import com.cartmandu.shop.rules.plainPhone
import com.cartmandu.shop.rules.wholeName
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.FormColumn
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

@OptIn(SavedStateHandleSaveableApi::class)
class DetailsModel(private val shop: ShopContainer, kept: SavedStateHandle) : ViewModel() {
    var name by kept.saveable { mutableStateOf(shop.session.user?.fullName.orEmpty()) }
    var phone by kept.saveable { mutableStateOf(shop.session.user?.phone.orEmpty()) }
    val saving = Task(viewModelScope)

    /** After the first try the messages follow the fields. */
    private var tried by mutableStateOf(false)
    private val plain: String get() = plainPhone(phone)
    val nameWrong: Boolean get() = tried && wholeName(name) == null
    val phoneWrong: Boolean get() = tried && plain.isNotEmpty() && !isMobile(plain)

    fun save(onSaved: () -> Unit) {
        tried = true
        val whole = wholeName(name) ?: return
        if (phoneWrong) return
        saving.start {
            shop.account.saveDetails(whole, plain.ifEmpty { null })
            onSaved()
        }
    }
}

/** The name and the number that sellers and riders see on an order. */
@Composable
fun DetailsScreen(model: DetailsModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    val save = { model.save { notices.say(t("account.saved")); onBack() } }
    OwnPage(t("account.details"), onBack, Icons.person, t("account.detailsHint"), go) { user ->
        FormColumn {
            Text(t("account.detailsHint"), style = Shop.type.lead, color = Colours.inkSoft)
            Field(
                t("auth.fields.fullName"),
                model.name,
                { model.name = it },
                error = if (model.nameWrong) t("account.errors.name") else null,
                keyboard = keys(names = true),
                fills = ContentType.PersonFullName,
            )
            Field(
                t("account.mobile"),
                model.phone,
                { model.phone = it },
                error = if (model.phoneWrong) t("account.errors.phone") else null,
                hint = t("account.profile.phoneHint"),
                placeholder = "98XXXXXXXX",
                prefix = "+977 ",
                keyboard = keys(KeyboardType.Phone, done = true),
                onDone = save,
                fills = ContentType.PhoneNumberNational,
            )
            user.email?.let { Text("${t("auth.fields.email")}: $it", style = Shop.type.lead, color = Colours.inkSoft) }
            model.saving.error?.let { Note(t(cartProblem(it)), Tone.BAD) }
            MainButton(t("account.saveChanges"), save, Modifier.fillMaxWidth(), enabled = !model.saving.running)
        }
    }
}
