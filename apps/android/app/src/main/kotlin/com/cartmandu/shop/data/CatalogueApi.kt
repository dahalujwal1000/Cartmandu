package com.cartmandu.shop.data

import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

/** As many as the website asks for at once. */
const val PAGE_SIZE = 24

/** The server takes this many offers at once. */
private const val MAX_ESTIMATES = 100

/** One of the first products nearly always knows the shop. */
private const val MOST_LOOKED_UP = 3

/** Which products, in which order. [sort]: relevance, newest, rating, discount, price_asc, price_desc, name.
 *  [asTyped]: [q] is not misspelled. */
@Serializable
data class ProductQuery(
    val q: String? = null,
    val asTyped: Boolean = false,
    val category: String? = null,
    val sort: String? = null,
    val minPricePaisa: Long? = null,
    val maxPricePaisa: Long? = null,
    val minRating: Int? = null,
    val brands: List<String> = emptyList(),
    val sizes: List<String> = emptyList(),
    val minDiscount: Int? = null,
    val seller: String? = null,
)

/** Everything a visitor can look at without an account. */
class Catalogue(private val api: Api) {
    private val categories = Once { api.get(ListSerializer(Category.serializer()), "/categories") }
    private val locations = Once { api.get(Locations.serializer(), "/locations") }

    /** Categories and districts hardly ever change: one request while the app is open. */
    suspend fun categories(): List<Category> = categories.get()

    suspend fun locations(): Locations = locations.get()

    suspend fun products(query: ProductQuery, cursor: String? = null, limit: Int = PAGE_SIZE): ProductPage =
        api.get(
            ProductPage.serializer(),
            "/products",
            "q" to query.q,
            "as_typed" to true.takeIf { query.asTyped },
            "category" to query.category,
            "sort" to query.sort,
            "min_price" to query.minPricePaisa,
            "max_price" to query.maxPricePaisa,
            "min_rating" to query.minRating,
            "brand" to query.brands,
            "size" to query.sizes,
            "min_discount" to query.minDiscount,
            "seller" to query.seller,
            "cursor" to cursor,
            "limit" to limit,
        )

    suspend fun product(slug: String): ProductDetail =
        api.get(ProductDetail.serializer(), "/products/$slug")

    suspend fun seller(slug: String): SellerShop = api.get(SellerShop.serializer(), "/shops/$slug")

    /** The address of a shop's page. Cart and orders only name the shop, its address stands beside
     *  its offers: so it is found through the [products] that it sold. Null when it sells none of
     *  them any more. */
    suspend fun sellerOf(seller: String, products: List<String>): String? =
        products.distinct().take(MOST_LOOKED_UP).firstNotNullOfOrNull { slug ->
            offersOf(slug).firstOrNull { it.sellerId == seller }?.sellerSlug
        }

    private suspend fun offersOf(slug: String): List<Offer> = try {
        product(slug).variants.flatMap { it.offers }
    } catch (no: Refused) {
        if (no.gone) emptyList() else throw no
    }

    suspend fun similar(slug: String, limit: Int): Recommendations =
        api.get(Recommendations.serializer(), "/products/$slug/recommendations", "limit" to limit)

    /** Things to buy with it, best from the seller of this [offer]. */
    suspend fun together(slug: String, offer: String): List<GoesWith> =
        api.get(GoesWithList.serializer(), "/products/$slug/together", "offer" to offer).items

    /** For this visitor, from what was [seen] on this phone. The server doesn't keep the list. */
    suspend fun recommended(seen: List<String>, limit: Int): Recommendations =
        api.get(Recommendations.serializer(), "/recommendations", "seen" to seen, "limit" to limit)

    suspend fun suggestions(q: String): Suggestions =
        api.get(Suggestions.serializer(), "/search/suggest", "q" to q)

    /** Real deals; with [small] the price drops that are too small to be called one. */
    suspend fun deals(small: Boolean = false, cursor: String? = null, limit: Int = PAGE_SIZE): DealPage =
        api.get(
            DealPage.serializer(),
            "/deals",
            "drop" to "small".takeIf { small },
            "cursor" to cursor,
            "limit" to limit,
        )

    suspend fun sales(): List<SaleEvent> =
        api.get(ListSerializer(SaleEvent.serializer()), "/sales/current")

    suspend fun sale(slug: String): SalePage = api.get(SalePage.serializer(), "/sales/$slug")

    /** Delivery to a district, by offer. A product in many sizes from many sellers takes several questions. */
    suspend fun estimates(district: String, offers: List<String>): Map<String, DeliveryEstimate> =
        offers.chunked(MAX_ESTIMATES).flatMap {
            api.get(DeliveryEstimates.serializer(), "/delivery/estimate", "district" to district, "offer_id" to it).estimates
        }.associateBy { it.offerId }
}

/** Asks once and keeps the answer. After a failure the next one asks again. */
private class Once<T : Any>(private val ask: suspend () -> T) {
    private val turn = Mutex()
    private var answer: T? = null

    suspend fun get(): T {
        // What the phone has from the last time is not the answer yet.
        if (onlyKept()) return answer ?: ask()
        return turn.withLock { answer ?: ask().also { answer = it } }
    }
}
