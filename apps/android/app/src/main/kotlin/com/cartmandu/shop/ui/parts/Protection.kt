package com.cartmandu.shop.ui.parts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Corners
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.theme.Shop

/** The shop's promise on its gold strip. A tap explains it. */
@Composable
fun PromiseStrip(modifier: Modifier = Modifier) {
    val t = LocalTexts.current
    var open by rememberSaveable { mutableStateOf(false) }
    Surface(
        onClick = { open = true },
        modifier = modifier.fillMaxWidth(),
        shape = Corners.card,
        color = Colours.goldWash,
        contentColor = Colours.navyShell,
    ) {
        Row(
            Modifier.heightIn(min = 52.dp).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.shield, contentDescription = null, tint = Colours.goldInk, modifier = Modifier.size(24.dp))
            Text(t("home.hero.protection"), style = Shop.type.label, modifier = Modifier.weight(1f))
            Text(
                t("home.hero.how"),
                style = Shop.type.label,
                color = Colours.navyAction,
                textDecoration = TextDecoration.Underline,
            )
        }
    }
    if (open) ProtectionSheet { open = false }
}

@Composable
private fun ProtectionSheet(onClose: () -> Unit) {
    val t = LocalTexts.current
    val steps = listOf(
        t("protection.order") to t("protection.orderNote"),
        t("protection.receive") to t("protection.receiveNote"),
        t("protection.confirm") to t("protection.confirmNote"),
        t("protection.late") to t("protection.lateNote"),
    )
    Sheet(t("protection.title"), onClose) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            steps.forEachIndexed { i, (what, why) ->
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.size(32.dp).background(Colours.goldWash, CircleShape), Alignment.Center) {
                        Text(formatNumber(i + 1L, t.language), style = Shop.type.label, color = Colours.goldInk)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(what, style = Shop.type.bodyBold)
                        Text(why, style = Shop.type.lead, color = Colours.inkSoft)
                    }
                }
            }
        }
    }
}
