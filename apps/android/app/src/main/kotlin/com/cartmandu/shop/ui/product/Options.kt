package com.cartmandu.shop.ui.product

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.data.FitSummary
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.rules.SizeChart
import com.cartmandu.shop.rules.describeChoices
import com.cartmandu.shop.rules.isGarment
import com.cartmandu.shop.rules.sizeChart
import com.cartmandu.shop.ui.parts.WordButton
import com.cartmandu.shop.ui.parts.gives
import com.cartmandu.shop.ui.parts.rememberTouch
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The sizes of a shoe or a shirt. Nothing is chosen in advance: a size that the buyer did not pick
 *  is an order that comes back. */
@Composable
fun Options(model: ProductModel, product: ProductDetail) {
    val t = LocalTexts.current
    val choices = describeChoices(product.variants, isGarment(product.category, product.parentCategory), t)
    val chosen = model.chosen(product)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Heading(choices.heading, remember(product) { sizeChart(product) }, model::choose)
        FlowRow(
            Modifier.selectableGroup(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            product.variants.forEachIndexed { i, variant ->
                Key(variant, choices.labels[i], variant == chosen) { model.choose(variant) }
            }
        }
        if (chosen == null) {
            Text(
                t("options.choose"),
                style = if (model.choiceMissing) Shop.type.label else Shop.type.lead,
                color = if (model.choiceMissing) Colours.madder else Colours.inkSoft,
            )
        }
        product.fit?.let { Fit(it) }
    }
}

/** What there is to choose, and the size guide when the sizes have a known measure. */
@Composable
private fun Heading(words: String, chart: SizeChart?, onChoose: (Variant) -> Unit) {
    var guide by rememberSaveable { mutableStateOf(false) }
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(words, Modifier.weight(1f), style = Shop.type.bodyBold)
        if (chart == null) return@Row
        WordButton(LocalTexts.current("sizeGuide.title"), { guide = true }, Modifier.offset(x = 8.dp), icon = Icons.ruler)
        if (guide) SizeGuide(chart, onChoose = { onChoose(it); guide = false }, onClose = { guide = false })
    }
}

@Composable
private fun Key(variant: Variant, label: String, on: Boolean, onChoose: () -> Unit) {
    val t = LocalTexts.current
    val soldOut = variant.offers.none { it.stock > 0 }
    val touch = rememberTouch()
    Surface(
        selected = on,
        onClick = onChoose,
        enabled = !soldOut,
        interactionSource = touch,
        modifier = Modifier.gives(touch).semantics {
            role = Role.RadioButton
            if (soldOut) contentDescription = "$label, ${t("options.soldOut")}"
        },
        shape = Corners.small,
        color = if (on) {
            Colours.navyWash
        } else if (soldOut) {
            Colours.creamShade
        } else {
            Colours.white
        },
        contentColor = if (soldOut) Colours.inkFaint else Colours.ink,
        border = BorderStroke(
            if (on) 2.dp else 1.dp,
            if (on) {
                Colours.navyAction
            } else if (soldOut) {
                Colours.rule
            } else {
                Colours.border
            }
        ),
    ) {
        Box(Modifier.defaultMinSize(minWidth = 52.dp, minHeight = 48.dp).padding(horizontal = 12.dp), Alignment.Center) {
            Text(label, style = Shop.type.label, textDecoration = if (soldOut) TextDecoration.LineThrough else null)
        }
    }
}

/** What buyers said about the size. */
@Composable
private fun Fit(fit: FitSummary) {
    val said = when (fit.verdict) {
        "small" -> fit.small
        "right" -> fit.right
        "large" -> fit.large
        else -> 0
    }
    Text(
        LocalTexts.current(
            "sizeGuide.fit.${fit.verdict}",
            "said" to said,
            "all" to fit.small + fit.right + fit.large,
            "small" to fit.small,
            "right" to fit.right,
            "large" to fit.large,
        ),
        style = Shop.type.lead,
        color = Colours.inkSoft,
    )
}
