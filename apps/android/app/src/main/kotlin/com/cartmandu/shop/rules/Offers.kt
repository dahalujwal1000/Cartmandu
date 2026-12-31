package com.cartmandu.shop.rules

import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.texts.Texts
import kotlinx.serialization.json.JsonPrimitive

/** The server's rule (ADR 0034): the sale price holds only if the whole line fits in the sale. */
fun fitsSale(offer: Offer, quantity: Int): Boolean =
    offer.sale == null || quantity <= offer.sale.unitsLeft

/** The price at the door: a running sale counts, and one delivery at the chosen district's fee. */
fun delivered(offer: Offer, estimate: DeliveryEstimate? = null, quantity: Int = 1): Long {
    val unit = offer.salePricePaisa.takeIf { fitsSale(offer, quantity) } ?: offer.pricePaisa
    return unit * quantity + (estimate?.feePaisa ?: offer.deliveryFeePaisa)
}

/** A shop sends its things in one parcel, for the highest of their fees (as in the cart). [fees] by seller. */
fun feeTogether(fees: List<Pair<String, Long>>): Long =
    fees.groupBy({ it.first }, { it.second }).values.sumOf { it.max() }

/** Sellers with stock first, the cheapest of them on top. */
fun cheapestFirst(offers: List<Offer>, price: (Offer) -> Long = { delivered(it) }): List<Offer> =
    offers.sortedWith(compareByDescending<Offer> { it.stock > 0 }.thenBy(price))

/** One offer per seller, the best of their sizes: what can be compared before one is chosen. */
fun onePerSeller(offers: List<Offer>): List<Offer> = cheapestFirst(offers).distinctBy { it.sellerId }

/** Whether the buyer has something to choose, such as a size. The shop never does it for them. */
fun hasChoice(variants: List<Variant>): Boolean = variants.any { it.attributes.isNotEmpty() }

/** The size a buyer searched for, if a seller has it in stock. */
fun inSize(variants: List<Variant>, size: String?): Variant? = variants.firstOrNull { variant ->
    size != null && variant.attributes["size"]?.content == size && variant.offers.any { it.stock > 0 }
}

/** Whether another size can cost something else: then the price above the choice is a "from". */
fun dependsOnChoice(variants: List<Variant>, price: (Offer) -> Long): Boolean =
    variants.mapNotNull { variant -> variant.offers.filter { it.stock > 0 }.minOfOrNull(price) }
        .distinct().size > 1

/** The heading above the choices, and what each one says. */
data class Choices(val heading: String, val labels: List<String>)

private val EU_SIZE = Regex("""^EU (?=[0-9])""")
private val WAIST_SIZE = Regex("""[0-9]{2}""")

/** What all sizes have in common, such as "EU", moves into the heading. Plain numbers are the
 *  waist on a garment, and only there. */
fun describeChoices(variants: List<Variant>, garment: Boolean, t: Texts): Choices {
    val keys = variants.flatMap { it.attributes.keys }.distinct()
    val labels = variants.map { variant ->
        variant.attributes.values.joinToString(" · ") { sizeName(it.content, t) }
    }
    val key = keys.singleOrNull() ?: return Choices(t("options.other"), labels)
    val size = key == "size"
    return when {
        size && labels.all { EU_SIZE.containsMatchIn(it) } ->
            Choices(t("options.sizeEu"), labels.map { it.replaceFirst(EU_SIZE, "") })
        size && garment && labels.all(WAIST_SIZE::matches) -> Choices(t("options.sizeWaist"), labels)
        else -> Choices(optionName(key, t), labels)
    }
}

/** A size or a colour has a name in both languages; any other option keeps the seller's word. */
fun optionName(key: String, t: Texts): String = when (key) {
    "size" -> t("options.size")
    "colour" -> t("options.colour")
    else -> key
}

private val AGE = Regex("""([0-9]+)-([0-9]+) (months|years)""")

/** A size as the reader says it: "1-2 years" is "१–२ वर्ष" in Nepali. "EU 41" and "XL" are the same in
 *  both languages. Only for showing: links, filters and orders keep the stored name. */
fun sizeName(size: String, t: Texts): String {
    val (from, to, unit) = AGE.matchEntire(size)?.destructured ?: return size
    return t("options.$unit", "from" to digits(from, t.language), "to" to digits(to, t.language))
}

/** "Size: EU 41", as the cart and the order show it. */
fun optionText(attributes: Map<String, JsonPrimitive>, t: Texts): String =
    attributes.entries.joinToString(" · ") { (key, value) -> "${optionName(key, t)}: ${sizeName(value.content, t)}" }

/** Which offers a product page shows. [cheapest] of those with stock; [requested]: the one of the
 *  seller that was tapped, here or on a sale card, in the size that is chosen now; [linked]: the
 *  offer that was tapped, while its seller has any size left. */
data class PickedOffers(
    val offers: List<Offer>,
    val cheapest: Offer?,
    val requested: Offer?,
    val linked: Offer?,
) {
    /** What the buttons buy. */
    val best: Offer? get() = requested ?: cheapest
}

/** A sale card leads to one offer. It stands for its seller: the size is the buyer's to choose. */
fun pickOffers(variants: List<Variant>, chosen: Variant?, linkedId: String?, price: (Offer) -> Long): PickedOffers {
    val every = variants.flatMap { it.offers }
    val offers = cheapestFirst(chosen?.offers ?: onePerSeller(every), price)
    val linked = every.firstOrNull { it.id == linkedId }
    fun fromLinkedSeller(offer: Offer) = offer.sellerId == linked?.sellerId && offer.stock > 0
    return PickedOffers(
        offers = offers,
        cheapest = offers.firstOrNull { it.stock > 0 },
        requested = offers.firstOrNull(::fromLinkedSeller),
        linked = linked.takeIf { every.any(::fromLinkedSeller) },
    )
}
