package com.cartmandu.shop.ui.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.ProductPage
import com.cartmandu.shop.data.ProductQuery
import com.cartmandu.shop.rules.nprInput
import com.cartmandu.shop.rules.parseNpr
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val GOOD_RATING = 4
private const val MOST_BRANDS = 20

/** One of several orders; the choice closes the sheet. [options]: what the server calls it, and
 *  the words for it. */
@Composable
fun SortSheet(
    options: List<Pair<String, String>>,
    chosen: String?,
    onChoose: (String) -> Unit,
    onClose: () -> Unit,
) {
    Sheet(LocalTexts.current("catalog.sortBy"), onClose) {
        Column(Modifier.selectableGroup().padding(bottom = 12.dp)) {
            for ((value, words) in options) {
                val on = value == chosen
                Row(
                    Modifier.fillMaxWidth().selectable(on, role = Role.RadioButton) { onChoose(value) }
                        .heightIn(min = 52.dp).padding(horizontal = 20.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        words,
                        style = if (on) Shop.type.bodyBold else Shop.type.body,
                        color = if (on) Colours.navyAction else Colours.ink,
                        modifier = Modifier.weight(1f),
                    )
                    if (on) Icon(Icons.check, contentDescription = null, tint = Colours.navyAction)
                }
            }
        }
    }
}

/** Price, stars, sizes and brands. Nothing changes in the list before "Show results". */
@Composable
fun FilterSheet(query: ProductQuery, first: ProductPage?, onApply: (ProductQuery) -> Unit, onClose: () -> Unit) {
    val t = LocalTexts.current
    var draft by remember { mutableStateOf(query) }
    var min by remember { mutableStateOf(query.minPricePaisa?.let(::nprInput).orEmpty()) }
    var max by remember { mutableStateOf(query.maxPricePaisa?.let(::nprInput).orEmpty()) }
    Sheet(t("catalog.filters"), onClose) {
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).imePadding()
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Part(t("catalog.priceFilter"))
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PriceField(t("catalog.minPrice"), min, { min = it }, ImeAction.Next, Modifier.weight(1f))
                PriceField(t("catalog.maxPrice"), max, { max = it }, ImeAction.Done, Modifier.weight(1f))
            }
            Chip(
                t("catalog.fourUp"),
                { draft = draft.copy(minRating = if (draft.minRating == null) GOOD_RATING else null) },
                selected = draft.minRating != null,
                icon = Icons.star,
            )
            for (group in first?.sizes.orEmpty()) {
                Part(t("catalog.sizes.${group.kind}"))
                ChipCloud(group.sizes, draft.sizes, { it.removePrefix("EU ") }) { draft = draft.copy(sizes = it) }
            }
            val brands = first?.brands.orEmpty().take(MOST_BRANDS).map { it.brand }
            if (brands.isNotEmpty()) {
                Part(t("catalog.brand"))
                ChipCloud((draft.brands + brands).distinct(), draft.brands, { it }) { draft = draft.copy(brands = it) }
            }
        }
        Row(
            Modifier.padding(horizontal = 20.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            QuietButton(t("catalog.clear"), { onApply(query.withoutFilters()) }, Modifier.weight(1f))
            MainButton(
                t("catalog.showResults"),
                { onApply(draft.copy(minPricePaisa = parseNpr(min), maxPricePaisa = parseNpr(max))) },
                Modifier.weight(1.6f),
            )
        }
    }
}

@Composable
private fun Part(title: String) {
    Text(title, style = Shop.type.bodyBold, modifier = Modifier.padding(top = 4.dp).semantics { heading() })
}

/** Several can be on at once. */
@Composable
private fun ChipCloud(all: List<String>, on: List<String>, words: (String) -> String, onChange: (List<String>) -> Unit) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        for (value in all) {
            val chosen = value in on
            Chip(words(value), { onChange(if (chosen) on - value else on + value) }, selected = chosen)
        }
    }
}

@Composable
private fun PriceField(label: String, value: String, onChange: (String) -> Unit, action: ImeAction, modifier: Modifier) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = modifier,
        label = { Text(label, style = Shop.type.small) },
        isError = value.isNotBlank() && parseNpr(value) == null,
        singleLine = true,
        shape = Corners.small,
        textStyle = Shop.type.body,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = action),
    )
}
