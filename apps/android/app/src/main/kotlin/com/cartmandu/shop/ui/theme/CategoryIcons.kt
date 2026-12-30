package com.cartmandu.shop.ui.theme

import androidx.compose.ui.graphics.vector.ImageVector
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

/** The website's icons of the categories, by slug ([file]: features/catalog/categoryIcons.json). Each is
 *  drawn when it is needed for the first time. */
class CategoryIcons(file: String) {
    private val paths = Json.decodeFromString(MapSerializer(String.serializer(), String.serializer()), file)
    private val drawn = mutableMapOf<String, ImageVector>()

    /** A new subcategory has the icon of its [main] category, a new main category a box. */
    fun of(slug: String, main: String): ImageVector {
        val known = listOf(slug, main).firstOrNull(paths::containsKey) ?: return Icons.box
        return drawn.getOrPut(known) { lineIcon(paths.getValue(known)) }
    }
}
