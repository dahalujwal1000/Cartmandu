package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.ui.opens
import com.cartmandu.shop.ui.rememberOpening
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** A part of a tile that leads somewhere: as wide as the tile, with an arrow at its end. */
@Composable
fun OpenRow(onClick: () -> Unit, modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val opening = rememberOpening()
    Row(
        modifier.opens(opening).fillMaxWidth().clickable(role = Role.Button) { opening(onClick) }.heightIn(min = 52.dp)
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(Modifier.weight(1f), Arrangement.spacedBy(2.dp), content = content)
        Icon(Icons.chevron, contentDescription = null, tint = Colours.inkSoft, modifier = Modifier.size(20.dp))
    }
}

/** Cartmandu has checked the business of this shop. */
@Composable
fun Verified(modifier: Modifier = Modifier) {
    Text("· " + LocalTexts.current("catalog.verifiedSeller"), modifier, style = Shop.type.lead, color = Colours.juniper)
}
