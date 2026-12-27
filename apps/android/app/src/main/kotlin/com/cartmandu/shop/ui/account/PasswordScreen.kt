package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Task
import com.cartmandu.shop.rules.PASSWORD_LENGTH
import com.cartmandu.shop.texts.accountProblem
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.FormColumn
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.parts.LocalAsk
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.OwnPage
import com.cartmandu.shop.ui.parts.Part
import com.cartmandu.shop.ui.parts.PasswordField
import com.cartmandu.shop.ui.parts.SwitchRow
import com.cartmandu.shop.ui.parts.Tile
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

class PasswordModel(private val shop: ShopContainer) : ViewModel() {
    var current = ""
    var new by mutableStateOf("")
    val changing = Task(viewModelScope)
    private var tried by mutableStateOf(false)
    val wrongLength: Boolean get() = tried && new.length !in PASSWORD_LENGTH

    fun change(onChanged: () -> Unit) {
        tried = true
        if (wrongLength) return
        changing.start {
            shop.account.changePassword(current, new)
            onChanged()
        }
    }
}

@Composable
fun PasswordScreen(model: PasswordModel, go: Go, onBack: () -> Unit) {
    val t = LocalTexts.current
    val notices = LocalNotices.current
    val change = { model.change { notices.say(t("account.password.done")); onBack() } }
    OwnPage(t("account.security"), onBack, Icons.lock, t("account.password.intro"), go) {
        FormColumn {
            LockSwitch()
            Text(t("account.password.intro"), style = Shop.type.lead, color = Colours.inkSoft)
            PasswordField(
                { model.current = it },
                ContentType.Password,
                onDone = null,
                label = t("account.password.current"),
            )
            PasswordField(
                { model.new = it },
                ContentType.NewPassword,
                onDone = change,
                label = t("account.password.new"),
                error = if (model.wrongLength) t("account.password.hint") else null,
                hint = t("account.password.hint"),
            )
            model.changing.error?.let { Note(t(accountProblem(it)), Tone.BAD) }
            MainButton(t("account.password.submit"), change, Modifier.fillMaxWidth(), enabled = !model.changing.running)
            Privacy()
        }
    }
}

/** It asks first in both directions: nobody else switches it off, and it works when it is on. */
@Composable
private fun LockSwitch() {
    val t = LocalTexts.current
    val ask = LocalAsk.current
    val lock = LocalShop.current.lock
    val hint = t(if (lock.possible) "app.lock.switchHint" else "app.lock.none")
    Tile {
        Column(Modifier.padding(horizontal = 14.dp, vertical = 4.dp)) {
            SwitchRow(t("app.lock.switch"), hint, lock.on, { ask(t("app.lock.ask")) { lock.set(it) } }, lock.possible)
        }
    }
}

@Composable
private fun Privacy() {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    val open = { openWebsite(context, shop.api.address("/account#privacy")) }
    Part(t("app.onWebsite")) {
        Text(t("app.onWebsiteHint"), style = Shop.type.small, color = Colours.inkSoft)
        LinkRow(t("account.privacy.export"), open)
        LinkRow(t("account.privacy.deleteTitle"), open)
    }
}
