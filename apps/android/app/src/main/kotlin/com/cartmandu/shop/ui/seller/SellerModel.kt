package com.cartmandu.shop.ui.seller

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.Loader
import java.io.IOException

/** The shop is there, but nothing that the app knows leads to its page. */
class NoWayThere : IOException("No offer of this shop")

/** The page of a shop. [known] is its address; without one [find] looks for it. */
class SellerModel(shop: ShopContainer, known: String? = null, find: suspend () -> String? = { null }) : ViewModel() {
    /** As soon as it is known, its products can load as well. */
    var slug by mutableStateOf(known)
        private set

    val seller = Loader(viewModelScope) {
        val address = slug ?: find() ?: throw NoWayThere()
        slug = address
        shop.catalogue.seller(address)
    }.load()
}
