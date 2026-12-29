package com.cartmandu.shop.rules

/** Why nothing can be paid at the door: this [SELLER] never takes cash, or nobody does in that [AREA]. */
enum class NoCash { SELLER, AREA }

/** [offered] by the seller at all; [takenThere] is null while no district is chosen, or not known for it. */
fun noCash(offered: Boolean, takenThere: Boolean?): NoCash? = when {
    !offered -> NoCash.SELLER
    takenThere == false -> NoCash.AREA
    else -> null
}
