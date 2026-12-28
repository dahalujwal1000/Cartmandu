package com.cartmandu.shop.ui.chat

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.cartmandu.shop.data.Talk
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.Go
import com.cartmandu.shop.ui.Route
import com.cartmandu.shop.ui.parts.LinkRow
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts

/** What a conversation is about. */
fun subjectOf(talk: Talk, t: Texts): String = when {
    talk.orderNumber != null -> t("chat.aboutOrder", "number" to talk.orderNumber)
    talk.productName != null -> t("chat.aboutProduct", "name" to talk.productName)
    else -> t("chat.aboutShop")
}

fun pageOf(talk: Talk): Route? = when {
    talk.orderId != null -> Route.Order(talk.orderId)
    talk.productSlug != null -> Route.Product(talk.productSlug)
    else -> talk.shopSlug?.let { Route.Seller(it) }
}

/** Opens the conversation with a shop. Somebody without an account is asked to sign in there. */
@Composable
fun MessageRow(about: Route.NewTalk, go: Go, modifier: Modifier = Modifier) =
    LinkRow(LocalTexts.current("chat.message", "seller" to about.name), { go(about) }, modifier, Icons.chat)
