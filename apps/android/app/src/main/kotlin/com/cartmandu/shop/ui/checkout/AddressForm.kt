package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.rules.AddressField
import com.cartmandu.shop.rules.TypedAddress
import com.cartmandu.shop.rules.missingHelp
import com.cartmandu.shop.ui.parts.DistrictSheet
import com.cartmandu.shop.ui.parts.Field
import com.cartmandu.shop.ui.parts.keys
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** A Nepali address, from the district to a landmark that a rider can ask for. The district brings
 *  its province along. When [firstWrong] changes, the first field that is not right comes into view. */
@Composable
fun AddressForm(
    form: TypedAddress,
    onChange: (TypedAddress) -> Unit,
    wrong: Map<AddressField, String>,
    showHelp: Boolean,
    firstWrong: Int,
    onDone: () -> Unit,
) {
    val t = LocalTexts.current
    val places = remember { AddressField.entries.associateWith { BringIntoViewRequester() } }
    LaunchedEffect(firstWrong) {
        if (firstWrong > 0) wrong.keys.firstOrNull()?.let { places.getValue(it).bringIntoView() }
    }
    fun at(field: AddressField) = Modifier.bringIntoViewRequester(places.getValue(field))
    fun error(field: AddressField) = wrong[field]?.let { t(it) }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Field(
            t("address.fields.recipient"),
            form.recipientName,
            { onChange(form.copy(recipientName = it)) },
            at(AddressField.NAME),
            error = error(AddressField.NAME),
            keyboard = keys(names = true),
            fills = ContentType.PersonFullName,
        )
        Field(
            t("address.fields.phone"),
            form.phone,
            { onChange(form.copy(phone = it)) },
            at(AddressField.PHONE),
            error = error(AddressField.PHONE),
            placeholder = "98XXXXXXXX",
            keyboard = keys(KeyboardType.Phone),
            fills = ContentType.PhoneNumberNational,
        )
        DistrictField(form.district, error(AddressField.DISTRICT), at(AddressField.DISTRICT)) { province, district ->
            onChange(form.copy(province = province, district = district))
        }
        Field(
            t("address.fields.municipality"),
            form.municipality,
            { onChange(form.copy(municipality = it)) },
            at(AddressField.MUNICIPALITY),
            error = error(AddressField.MUNICIPALITY),
            hint = t("address.hints.municipality"),
            keyboard = keys(names = true),
        )
        Field(
            t("address.fields.ward"),
            form.ward,
            { onChange(form.copy(ward = it)) },
            at(AddressField.WARD),
            error = error(AddressField.WARD),
            keyboard = keys(KeyboardType.Number),
        )
        Field(
            t("address.fields.tole"),
            form.tole,
            { onChange(form.copy(tole = it)) },
            at(AddressField.TOLE),
            error = error(AddressField.TOLE),
            hint = t("address.hints.tole"),
            keyboard = keys(names = true),
        )
        Field(
            t("address.fields.landmark"),
            form.landmark,
            { onChange(form.copy(landmark = it)) },
            at(AddressField.LANDMARK),
            error = error(AddressField.LANDMARK),
            hint = t("address.hints.landmark"),
            keyboard = keys(done = true),
            onDone = onDone,
        )
        if (showHelp) HelpTheRider(missingHelp(form))
    }
}

/** Looks like the other fields and opens the list of districts. */
@Composable
private fun DistrictField(district: String, error: String?, modifier: Modifier, onChoose: (String, String) -> Unit) {
    val t = LocalTexts.current
    val focus = LocalFocusManager.current
    var open by rememberSaveable { mutableStateOf(false) }
    Column(modifier.padding(top = 6.dp)) {
        Surface(
            onClick = {
                focus.clearFocus() // or the keyboard would come back after choosing
                open = true
            },
            modifier = Modifier.fillMaxWidth().semantics {
                role = Role.Button
                if (error != null) error(error)
            },
            shape = Corners.small,
            color = Colours.white,
            contentColor = Colours.ink,
            border = BorderStroke(1.dp, if (error == null) Colours.border else Colours.madder),
        ) {
            Row(
                Modifier.heightIn(min = 56.dp).padding(horizontal = 16.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(
                        t("address.fields.district"),
                        style = Shop.type.small,
                        color = if (error == null) Colours.inkSoft else Colours.madder,
                    )
                    Text(if (district.isEmpty()) t("delivery.chooseDistrict") else t.district(district), style = Shop.type.body)
                }
                Icon(Icons.chevron, contentDescription = null, tint = Colours.inkFaint, modifier = Modifier.size(18.dp))
            }
        }
        if (error != null) {
            Text(error, Modifier.padding(start = 16.dp, top = 4.dp), style = Shop.type.small, color = Colours.madder)
        }
    }
    if (!open) return
    DistrictSheet(
        chosen = district,
        onChoose = { province, name -> onChoose(province.nameEn, name); open = false },
        onClose = { open = false },
    )
}

/** What would help, although the address is complete without it. */
@Composable
fun HelpTheRider(missing: List<String>) {
    if (missing.isEmpty()) return
    val t = LocalTexts.current
    Column {
        Text(t("address.quality.title"), style = Shop.type.label, color = Colours.goldInk)
        for (what in missing) Text("• " + t("address.quality.$what"), style = Shop.type.lead, color = Colours.goldInk)
    }
}
