package com.cartmandu.shop.data

/** What a card showed of its product. The page opens with it, and the server fills in the rest. */
data class Glimpse(
    val slug: String,
    val nameEn: String,
    val nameNe: String?,
    val image: ProductImage?,
    val pricePaisa: Long?,
    val mrpPaisa: Long? = null,
    val inStock: Boolean = true,
) {
    /** [pricePaisa]: a card in a sale shows one seller's price. */
    constructor(product: ProductSummary, pricePaisa: Long?) :
        this(product.slug, product.nameEn, product.nameNe, product.image, pricePaisa, product.mrpPaisa, product.inStock)

    constructor(product: SuggestProduct) :
        this(product.slug, product.nameEn, product.nameNe, product.image, product.bestPricePaisa)
}
