package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.KeyboardActionHandler
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** Which keyboard a field opens. Without [done] its last key goes to the next field. */
fun keys(
    type: KeyboardType = KeyboardType.Text,
    done: Boolean = false,
    names: Boolean = false,
    sentences: Boolean = false,
) = KeyboardOptions(
    capitalization = when {
        names -> KeyboardCapitalization.Words
        sentences -> KeyboardCapitalization.Sentences
        else -> KeyboardCapitalization.Unspecified
    },
    keyboardType = type,
    imeAction = if (done) ImeAction.Done else ImeAction.Next,
)

/** Several lines: the last key starts a new one. */
private val PROSE = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences)

/** A field to type in. An [error] takes the place of the [hint] under it. [fills] tells the phone
 *  what it can fill in by itself. It starts with so many [lines] and grows to the [most]. */
@Composable
fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    error: String? = null,
    hint: String? = null,
    placeholder: String? = null,
    prefix: String? = null,
    keyboard: KeyboardOptions? = null,
    onDone: (() -> Unit)? = null,
    fills: ContentType? = null,
    lines: Int = 1,
    most: Int = if (lines == 1) 1 else Int.MAX_VALUE,
) {
    val below = error ?: hint
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = modifier.fillMaxWidth().semantics {
            if (error != null) error(error)
            if (fills != null) contentType = fills
        },
        textStyle = Shop.type.body,
        label = { Text(label) },
        placeholder = placeholder?.let { { Text(it, style = Shop.type.body) } },
        prefix = prefix?.let { { Text(it, style = Shop.type.body) } },
        supportingText = below?.let { { Text(it, style = Shop.type.small) } },
        isError = error != null,
        keyboardOptions = keyboard ?: if (most == 1) keys() else PROSE,
        keyboardActions = KeyboardActions(onDone = onDone?.let { { it() } }),
        singleLine = most == 1,
        minLines = lines,
        maxLines = most,
        shape = Corners.small,
        colors = fieldColours(),
    )
}

/** A password, hidden until the buyer wants to see it. It can't be copied, and it is not kept when
 *  the phone closes the app. */
@Composable
fun PasswordField(
    onChange: (String) -> Unit,
    fills: ContentType,
    onDone: (() -> Unit)?,
    label: String = LocalTexts.current("auth.fields.password"),
    error: String? = null,
    hint: String? = null,
) {
    val t = LocalTexts.current
    val typed = remember { TextFieldState() }
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(typed) { snapshotFlow { typed.text.toString() }.collect(onChange) }
    val below = error ?: hint
    OutlinedSecureTextField(
        state = typed,
        modifier = Modifier.fillMaxWidth().semantics {
            if (error != null) error(error)
            contentType = fills
        },
        textStyle = Shop.type.body,
        label = { Text(label) },
        trailingIcon = {
            val spoken = t(if (shown) "auth.panel.hidePassword" else "auth.panel.showPassword")
            TextButton({ shown = !shown }, Modifier.semantics { contentDescription = spoken }) {
                Text(t(if (shown) "auth.panel.hide" else "auth.panel.show"), style = Shop.type.label)
            }
        },
        supportingText = below?.let { { Text(it, style = Shop.type.small) } },
        isError = error != null,
        textObfuscationMode = if (shown) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
        keyboardOptions = keys(KeyboardType.Password, done = onDone != null),
        onKeyboardAction = onDone?.let { KeyboardActionHandler { _ -> it() } },
        shape = Corners.small,
        colors = fieldColours(),
    )
}

@Composable
private fun fieldColours() = OutlinedTextFieldDefaults.colors(
    unfocusedBorderColor = Colours.border,
    unfocusedPlaceholderColor = Colours.inkSoft,
    focusedPlaceholderColor = Colours.inkSoft,
)
