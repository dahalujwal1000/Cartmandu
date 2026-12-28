package com.cartmandu.shop.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonPrimitive

/*
 * What the server says about products (docs/api/openapi.json), only the parts that the app shows.
 * A field "sellerName" here is "seller_name" there (Api.kt). ApiModelsTest compares the two.
 */

@Serializable
data class Category(
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val children: List<Category> = emptyList(),
)

@Serializable
data class CategoryRef(val slug: String, val nameEn: String, val nameNe: String? = null)

/** [thumb] is 480 pixels wide, [url] the full photo. Both can be a path on the shop's own address. */
@Serializable
data class ProductImage(
    val url: String,
    val thumb: String,
    val alt: String,
    val creditName: String? = null,
    val creditUrl: String? = null,
    val source: String? = null,
)

@Serializable
data class ProductSummary(
    val id: String,
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val category: CategoryRef,
    val bestPricePaisa: Long? = null,
    val mrpPaisa: Long? = null,
    val offerCount: Int,
    val inStock: Boolean,
    val codAvailable: Boolean,
    val image: ProductImage? = null,
    val ratingAverage: Double? = null,
    val ratingCount: Int = 0,
)

@Serializable
data class BrandCount(val brand: String, val count: Int)

/** Sizes that can be filtered by; [kind] is shoes, clothes or waist. */
@Serializable
data class SizeGroup(val kind: String, val sizes: List<String>)

/** [match] says how well a search was met: all, any, similar or none. */
@Serializable
data class ProductPage(
    val items: List<ProductSummary>,
    val nextCursor: String? = null,
    val brands: List<BrandCount> = emptyList(),
    val sizes: List<SizeGroup> = emptyList(),
    val match: String = "all",
)

@Serializable
data class SellerRecord(val orders: Int, val good: Int)

@Serializable
data class OfferSale(
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val unitsLeft: Int,
)

/** What one seller asks for one size of a product. */
@Serializable
data class Offer(
    val id: String,
    val sellerId: String,
    val sellerSlug: String = "",
    val sellerName: String,
    val sellerVerified: Boolean = false,
    val sellerRecord: SellerRecord? = null,
    val pricePaisa: Long,
    val deliveryFeePaisa: Long,
    val stock: Int,
    val codAvailable: Boolean = false,
    val deliveryDaysMin: Int,
    val deliveryDaysMax: Int,
    val salePricePaisa: Long? = null,
    val sale: OfferSale? = null,
)

/** One size, colour or the like of a product; without a choice there is exactly one. */
@Serializable
data class Variant(
    val id: String,
    val sku: String,
    val attributes: Map<String, JsonPrimitive>,
    val offers: List<Offer>,
)

@Serializable
data class PricePoint(val day: String, val pricePaisa: Long)

/** What buyers said about the size: [verdict] is small, right, large or mixed. */
@Serializable
data class FitSummary(val verdict: String, val small: Int, val right: Int, val large: Int)

@Serializable
data class ProductDetail(
    val id: String,
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val brand: String? = null,
    val description: String? = null,
    val colour: String? = null,
    val material: String? = null,
    val category: CategoryRef,
    val parentCategory: CategoryRef? = null,
    val mrpPaisa: Long? = null,
    val bestPricePaisa: Long? = null,
    val isLocalProduct: Boolean = false,
    val images: List<ProductImage>,
    val variants: List<Variant>,
    val priceHistory: List<PricePoint> = emptyList(),
    @SerialName("lowest_in_30_days") val lowestIn30Days: Boolean = false,
    val ratingAverage: Double? = null,
    val ratingCount: Int = 0,
    val fit: FitSummary? = null,
)

@Serializable
data class SuggestProduct(
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val bestPricePaisa: Long? = null,
    val image: ProductImage? = null,
)

@Serializable
data class Suggestions(
    val query: String,
    val categories: List<CategoryRef>,
    val products: List<SuggestProduct>,
)

@Serializable
data class BecauseProduct(val slug: String, val nameEn: String, val nameNe: String? = null)

/** [reason]: chosen_together, similar, more_in_category, popular or new_arrival. */
@Serializable
data class Recommendation(
    val product: ProductSummary,
    val reason: String,
    val because: BecauseProduct? = null,
)

@Serializable
data class Recommendations(val items: List<Recommendation>)

@Serializable
data class DealItem(
    val product: ProductSummary,
    val offerId: String,
    val sellerName: String,
    val pricePaisa: Long,
    val deliveryFeePaisa: Long,
    val usualPricePaisa: Long,
    val dropPercent: Int,
)

@Serializable
data class DealPage(val items: List<DealItem>, val nextCursor: String? = null)

/** [status]: upcoming, running or ended. */
@Serializable
data class SaleEvent(
    val slug: String,
    val nameEn: String,
    val nameNe: String? = null,
    val startsAt: String,
    val endsAt: String,
    val status: String,
)

@Serializable
data class SaleItem(
    val product: ProductSummary,
    val offerId: String,
    val sellerName: String,
    val salePricePaisa: Long,
    val regularPricePaisa: Long,
    val deliveryFeePaisa: Long,
    val unitsLeft: Int,
)

@Serializable
data class SalePage(val event: SaleEvent, val items: List<SaleItem>)

@Serializable
data class DeliveryEstimate(
    val offerId: String,
    val daysMin: Int,
    val daysMax: Int,
    val feePaisa: Long,
    val codAvailable: Boolean,
)

@Serializable
data class DeliveryEstimates(val estimates: List<DeliveryEstimate>)

@Serializable
data class Province(val nameEn: String, val nameNe: String, val districts: List<String>)

@Serializable
data class Locations(val provinces: List<Province>)

/** How the orders of the last 90 days went that have ended. */
@Serializable
data class ShopRecord(
    val orders: Int,
    val good: Int,
    val late: Int,
    val cancelled: Int,
    val returned: Int,
    val poorlyRated: Int,
)

/** The page of a seller. [record] is null until [recordFrom] orders have ended: a few of them say
 *  nothing yet (ADR 0043). */
@Serializable
data class SellerShop(
    val sellerId: String,
    val slug: String,
    val name: String,
    val verified: Boolean,
    val panVatNumber: String?,
    val vatRegistered: Boolean,
    val memberSince: String?,
    val shipsFromDistrict: String?,
    val ratingAverage: Double?,
    val ratingCount: Int,
    val ordersCompleted: Int,
    val record: ShopRecord?,
    val recordFrom: Int,
)

/** [stars]: how many reviews gave 1, 2, 3, 4 and 5 stars. */
@Serializable
data class RatingSummary(val count: Int, val average: Double? = null, val stars: List<Int>)

@Serializable
data class SellerReply(val body: String, val repliedAt: String, val shopName: String)

@Serializable
data class Review(
    val id: String,
    val rating: Int,
    val title: String? = null,
    val body: String,
    val authorName: String,
    val verifiedPurchase: Boolean = false,
    val helpfulCount: Int,
    val photos: List<ProductImage> = emptyList(),
    val createdAt: String,
    val sellerReply: SellerReply? = null,
    val size: String? = null,
)

@Serializable
data class ReviewPage(
    val summary: RatingSummary,
    val items: List<Review>,
    val total: Int,
    val nextOffset: Int? = null,
)
