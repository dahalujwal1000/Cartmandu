package com.cartmandu.shop.data

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNamingStrategy

/** Women, men and children on the home page. [name] is the key of the word under the photo. */
@Serializable
data class ShopForTile(val slug: String, val name: String, val photo: String, val creditName: String, val creditUrl: String) {
    /** The photo at a third of a phone's width. Unsplash cuts and compresses it. */
    val image: ProductImage
        get() {
            val cut = "$photo&auto=format&fit=crop&w=480&h=320&q=75"
            return ProductImage(cut, cut, alt = "", creditName, creditUrl, source = "unsplash")
        }
}

/** The website's features/storefront/shopFor.json. [seeAlso]: which category leads to which other one. */
@Serializable
data class ShopFor(val tiles: List<ShopForTile>, val seeAlso: Map<String, String>)

private val snakeCase = Json { namingStrategy = JsonNamingStrategy.SnakeCase }

fun readShopFor(file: String): ShopFor = snakeCase.decodeFromString(file)
