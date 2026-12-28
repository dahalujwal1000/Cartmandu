package com.cartmandu.shop.data

import kotlinx.serialization.Serializable

/** What a card showed of its product. The page opens with it, and the server fills in the rest. */
@Serializable
data class Glimpse(
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val image: ProductImage? = null,
    val pricePaisa: Long? = null,
    val mrpPaisa: Long? = null,
    val inStock: Boolean = true,
) {
    /** [pricePaisa]: a card in a sale shows one seller's price. */
    constructor(product: ProductSummary, pricePaisa: Long?) :
        this(product.slug, product.nameEn, product.nameNe, product.image, pricePaisa, product.mrpPaisa, product.inStock)

    /** For the row of products looked at last: without a price, which may change until then. */
    constructor(product: ProductDetail) :
        this(product.slug, product.nameEn, product.nameNe, product.images.firstOrNull(), pricePaisa = null)

    constructor(product: SuggestProduct) :
        this(product.slug, product.nameEn, product.nameNe, product.image, product.bestPricePaisa)
}
