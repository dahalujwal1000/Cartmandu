package com.cartmandu.shop.ui.account

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.R
import com.cartmandu.shop.data.NotABuyer
import com.cartmandu.shop.rules.digits
import com.cartmandu.shop.texts.cartProblem
import com.cartmandu.shop.texts.signInProblem
import com.cartmandu.shop.ui.Screen
import com.cartmandu.shop.ui.openWebsite
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.InLine
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.PasswordField
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.SIDE
import com.cartmandu.shop.ui.parts.TitleBar
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val MINUTE = 60

/** Opened from the account, from checkout or by a heart. When it worked, it goes back there. */
@Composable
fun SignInScreen(model: SignInModel, save: String?, onBack: () -> Unit) {
    val t = LocalTexts.current
    val shop = LocalShop.current
    val user = shop.session.user
    val notices = LocalNotices.current
    LaunchedEffect(user) {
        if (user == null) return@LaunchedEffect
        notices.say(t("app.signedIn", "name" to user.fullName))
        if (save != null) shop.wishes.save(save, saved = true) { notices.say(t(cartProblem(it))) }
        onBack()
    }
    val new = model.way == Way.REGISTER
    Screen({ TitleBar(t(if (new) "auth.register.title" else "auth.login.title"), onBack) }, Modifier.imePadding()) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(SIDE).navigationBarsPadding(),
            Arrangement.spacedBy(14.dp),
        ) {
            Text(t(if (new) "auth.register.subtitle" else "auth.panel.subtitle"), style = Shop.type.body)
            WithGoogle(model)
            // Who went away for the code and comes back is still at it.
            if (!new && (shop.rules.phoneSignIn || model.way == Way.PHONE)) Ways(model)
            when (model.way) {
                Way.PHONE -> ByPhone(model)
                Way.EMAIL -> ByEmail(model)
                Way.REGISTER -> NewAccount(model)
            }
            Problem(model)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
                Text(t(if (new) "auth.register.haveAccount" else "auth.panel.newHere"), style = Shop.type.lead)
                WordButton(
                    t(if (new) "auth.login.link" else "auth.panel.createAccount"),
                    { model.go(if (new) Way.EMAIL else Way.REGISTER) },
                    InLine,
                )
            }
        }
    }
}

@Composable
private fun WithGoogle(model: SignInModel) {
    val t = LocalTexts.current
    val here = LocalContext.current
    val client = LocalShop.current.googleClient ?: return
    QuietButton(
        t("app.google"),
        { model.withGoogle(here, client) },
        Modifier.fillMaxWidth(),
        enabled = !model.task.running,
        picture = painterResource(R.drawable.google),
    )
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        HorizontalDivider(Modifier.weight(1f), color = Colours.rule)
        Text(t("app.or"), style = Shop.type.small, color = Colours.inkSoft)
        HorizontalDivider(Modifier.weight(1f), color = Colours.rule)
    }
}

@Composable
private fun Ways(model: SignInModel) {
    val t = LocalTexts.current
    val ways = listOf(Way.EMAIL to "auth.panel.tabEmail", Way.PHONE to "auth.panel.tabPhone")
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().height(IntrinsicSize.Max)) {
        ways.forEachIndexed { i, (way, words) ->
            val shape = SegmentedButtonDefaults.itemShape(i, ways.size)
            SegmentedButton(way == model.way, { model.go(way) }, shape, Modifier.fillMaxHeight()) {
                Text(t(words), style = Shop.type.label)
            }
        }
    }
}

/** No connection, or an account that is not a buyer's. */
@Composable
private fun Problem(model: SignInModel) {
    val error = model.task.error ?: return
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    Note(t(signInProblem(error)), Tone.BAD)
    if (error is NotABuyer) QuietButton(t("app.website"), { openWebsite(context, shop.api.address("/login")) })
}

@Composable
private fun ByPhone(model: SignInModel) {
    val t = LocalTexts.current
    val busy = model.task.running
    fun error(box: Box) = model.wrong[box]?.let { t(it) }
    when (model.step) {
        PhoneStep.NUMBER -> {
            Field(
                t("auth.panel.phoneLabel"),
                model.phone,
                { model.type(Box.PHONE, it) },
                error = error(Box.PHONE),
                hint = t("auth.panel.phoneHint"),
                placeholder = "98XXXXXXXX",
                prefix = "+977 ",
                keyboard = keys(KeyboardType.Phone, done = true),
                onDone = model::sendCode,
                fills = ContentType.PhoneNumberNational,
            )
            Main(if (busy) "auth.panel.sending" else "auth.panel.sendOtp", model::sendCode, busy)
        }
        PhoneStep.CODE -> {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("${t("auth.panel.sentTo")} +977 ${model.phone}", style = Shop.type.lead)
                WordButton(t("auth.panel.change"), model::otherNumber)
            }
            Field(
                t("auth.panel.otpLabel"),
                model.code,
                { model.type(Box.CODE, it) },
                error = error(Box.CODE),
                hint = t("auth.panel.demoCode"),
                keyboard = keys(KeyboardType.NumberPassword, done = true),
                onDone = model::enterCode,
                fills = ContentType.SmsOtpCode,
            )
            Main(if (busy) "auth.panel.verifying" else "auth.panel.verify", model::enterCode, busy)
            Again(model)
        }
        PhoneStep.NAME -> {
            Text(t("auth.panel.newNumber"), style = Shop.type.bodyBold, modifier = Modifier.semantics { heading() })
            Text(t("auth.panel.newNumberBody", "phone" to "+977 ${model.phone}"), style = Shop.type.lead)
            NameField(model, onDone = model::enterName)
            Main(if (busy) "auth.panel.creating" else "auth.panel.createAndSignIn", model::enterName, busy)
            WordButton(t("auth.panel.useOtherNumber"), model::otherNumber, InLine)
        }
    }
}

@Composable
private fun Again(model: SignInModel) {
    val t = LocalTexts.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(t("auth.panel.didntGet"), style = Shop.type.lead)
        if (model.wait == 0) {
            WordButton(t("auth.panel.resend"), model::sendCode, enabled = !model.task.running)
            return
        }
        val clock = "${model.wait / MINUTE}:${(model.wait % MINUTE).toString().padStart(2, '0')}"
        Text(
            t("auth.panel.resendIn", "time" to digits(clock, t.language)),
            Modifier.padding(horizontal = 8.dp, vertical = 14.dp),
            style = Shop.type.lead,
            color = Colours.inkSoft,
        )
    }
}

@Composable
private fun ByEmail(model: SignInModel) {
    val t = LocalTexts.current
    val busy = model.task.running
    EmailField(model)
    PasswordField(
        { model.type(Box.PASSWORD, it) },
        ContentType.Password,
        onDone = model::enterPassword,
        error = model.wrong[Box.PASSWORD]?.let { t(it) },
    )
    Main(if (busy) "auth.panel.loggingIn" else "auth.panel.login", model::enterPassword, busy)
    Forgotten()
}

/** Where the shop's emails reach nobody a link for a new password can't help, so it says what does. */
@Composable
private fun Forgotten() {
    val t = LocalTexts.current
    val context = LocalContext.current
    val shop = LocalShop.current
    if (shop.rules.passwordReset) {
        WordButton(t("app.forgotOnWebsite"), { openWebsite(context, shop.api.address("/login?forgot=1")) }, InLine)
        return
    }
    var asked by rememberSaveable { mutableStateOf(false) }
    WordButton(t("auth.panel.forgot"), { asked = true }, InLine)
    if (!asked) return
    val google = if (shop.googleClient == null) "" else " " + t("auth.panel.noResetGoogle")
    Note(t("auth.panel.noReset") + google, Tone.LOOK)
}

@Composable
private fun NewAccount(model: SignInModel) {
    val t = LocalTexts.current
    val busy = model.task.running
    NameField(model, onDone = null)
    EmailField(model)
    PasswordField(
        { model.type(Box.PASSWORD, it) },
        ContentType.NewPassword,
        onDone = model::register,
        error = model.wrong[Box.PASSWORD]?.let { t(it) },
        hint = t("auth.validation.passwordLength"),
    )
    Main(if (busy) "auth.register.submitting" else "auth.register.submit", model::register, busy)
}

@Composable
private fun EmailField(model: SignInModel) {
    val t = LocalTexts.current
    Field(
        t("auth.panel.emailLabel"),
        model.email,
        { model.type(Box.EMAIL, it) },
        error = model.wrong[Box.EMAIL]?.let { t(it) },
        placeholder = "you@example.com",
        keyboard = keys(KeyboardType.Email),
        fills = ContentType.EmailAddress,
    )
}

@Composable
private fun NameField(model: SignInModel, onDone: (() -> Unit)?) {
    val t = LocalTexts.current
    Field(
        t("auth.fields.fullName"),
        model.name,
        { model.type(Box.NAME, it) },
        error = model.wrong[Box.NAME]?.let { t(it) },
        keyboard = keys(names = true, done = onDone != null),
        onDone = onDone,
        fills = ContentType.PersonFullName,
    )
}

@Composable
private fun Main(words: String, onClick: () -> Unit, busy: Boolean) =
    MainButton(LocalTexts.current(words), onClick, Modifier.fillMaxWidth(), enabled = !busy)
