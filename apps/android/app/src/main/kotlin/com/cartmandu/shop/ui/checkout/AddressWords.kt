package com.cartmandu.shop.ui.checkout

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.DeliveryAddress
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Shop

@Composable
fun AddressWords(address: Address, t: Texts) =
    Words("${address.recipientName} · ${address.phone}", place(address, t), address.landmark, t)

@Composable
fun AddressWords(address: DeliveryAddress, t: Texts) =
    Words("${address.recipientName} · ${address.phone}", place(address, t), address.landmark, t)

fun place(address: Address, t: Texts) = place(address.tole, address.ward, address.municipality, address.district, t)

fun place(address: DeliveryAddress, t: Texts) =
    place(address.tole, address.ward, address.municipality, address.district, t)

/** The way a rider reads it: from the door outwards. */
private fun place(tole: String?, ward: Int?, municipality: String, district: String, t: Texts): String {
    val town = if (ward == null) municipality else t("address.municipalityWard", "municipality" to municipality, "ward" to ward)
    return listOfNotNull(tole, town, t.district(district)).joinToString(", ")
}

@Composable
private fun Words(who: String, place: String, landmark: String?, t: Texts) {
    Column {
        Text(who, style = Shop.type.label)
        Text(place, style = Shop.type.lead)
        landmark?.let { Text(t("address.near", "landmark" to it), style = Shop.type.small, color = Colours.inkSoft) }
    }
}
