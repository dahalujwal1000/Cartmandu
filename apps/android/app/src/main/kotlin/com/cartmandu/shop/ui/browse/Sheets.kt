package com.cartmandu.shop.ui.browse

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.ProductPage
import com.cartmandu.shop.data.ProductQuery
import com.cartmandu.shop.data.SizeGroup
import com.cartmandu.shop.rules.latinDigits
import com.cartmandu.shop.rules.nprInput
import com.cartmandu.shop.rules.parseNpr
import com.cartmandu.shop.rules.priceRangeProblem
import com.cartmandu.shop.rules.sizeName
import com.cartmandu.shop.ui.parts.ButtonRow
import com.cartmandu.shop.ui.parts.Chip
import com.cartmandu.shop.ui.parts.MainButton
import com.cartmandu.shop.ui.parts.Note
import com.cartmandu.shop.ui.parts.QuietButton
import com.cartmandu.shop.ui.parts.Sheet
import com.cartmandu.shop.ui.parts.Tone
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

private const val GOOD_RATING = 4
private const val MOST_BRANDS = 20

/** Percent below the printed price. Hardly any product here is reduced by more. */
private val DISCOUNTS = listOf(10, 20, 30)

/** Price, discount, stars, sizes and brands. Nothing changes in the list before "Show results". */
@Composable
fun FilterSheet(query: ProductQuery, first: ProductPage?, onApply: (ProductQuery) -> Unit, onClose: () -> Unit) {
    val t = LocalTexts.current
    var draft by rememberSaveable(stateSaver = QUERY_SAVER) { mutableStateOf(query) }
    var min by rememberSaveable { mutableStateOf(query.minPricePaisa?.let(::nprInput).orEmpty()) }
    var max by rememberSaveable { mutableStateOf(query.maxPricePaisa?.let(::nprInput).orEmpty()) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    val prices = remember { BringIntoViewRequester() }
    LaunchedEffect(problem) { if (problem != null) prices.bringIntoView() }
    Sheet(t("catalog.filters"), onClose) {
        Column(
            Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).imePadding()
                .padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Part(t("catalog.priceFilter"))
            Column(Modifier.bringIntoViewRequester(prices), Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val wrong = problem == "catalog.priceOrder"
                    val typed = { value: String -> problem = null; latinDigits(value) }
                    PriceField(t("catalog.minPrice"), min, { min = typed(it) }, wrong, ImeAction.Next, Modifier.weight(1f))
                    PriceField(t("catalog.maxPrice"), max, { max = typed(it) }, wrong, ImeAction.Done, Modifier.weight(1f))
                }
                problem?.let { Note(t(it), Tone.BAD, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
            }
            Chip(
                t("catalog.fourUp"),
                { draft = draft.copy(minRating = if (draft.minRating == null) GOOD_RATING else null) },
                selected = draft.minRating != null,
                icon = Icons.star,
            )
            Part(t("app.discount"))
            // Only one can be on: the larger discounts are among the smaller ones.
            ChipCloud(DISCOUNTS, listOfNotNull(draft.minDiscount), { t("app.discountFrom", "percent" to it) }) {
                draft = draft.copy(minDiscount = (it - draft.minDiscount).firstOrNull())
            }
            val ages = first?.ages.orEmpty().ifEmpty { null }?.let { SizeGroup("age", it) }
            for (group in first?.sizes.orEmpty() + listOfNotNull(ages)) {
                Part(t("catalog.sizes.${group.kind}"))
                ChipCloud(group.sizes, draft.sizes, { sizeName(it.removePrefix("EU "), t) }) { draft = draft.copy(sizes = it) }
            }
            val brands = first?.brands.orEmpty().take(MOST_BRANDS).map { it.brand }
            if (brands.isNotEmpty()) {
                Part(t("catalog.brand"))
                ChipCloud((draft.brands + brands).distinct(), draft.brands, { it }) { draft = draft.copy(brands = it) }
            }
        }
        ButtonRow(Modifier.padding(horizontal = 20.dp, vertical = 14.dp)) {
            QuietButton(t("catalog.clear"), { onApply(query.withoutFilters()) }, it.weight(1f))
            MainButton(
                t("catalog.showResults"),
                {
                    problem = priceRangeProblem(min, max)
                    if (problem == null) onApply(draft.copy(minPricePaisa = parseNpr(min), maxPricePaisa = parseNpr(max)))
                },
                it.weight(1.6f),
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
private fun <T> ChipCloud(all: List<T>, on: List<T>, words: (T) -> String, onChange: (List<T>) -> Unit) {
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
private fun PriceField(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    wrong: Boolean,
    action: ImeAction,
    modifier: Modifier,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        modifier = modifier,
        label = { Text(label, style = Shop.type.small) },
        isError = wrong || (value.isNotBlank() && parseNpr(value) == null),
        singleLine = true,
        shape = Corners.small,
        textStyle = Shop.type.body,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = action),
    )
}
