package com.cartmandu.shop.rules

/** Fewer words than this say what kind of product it is ("जुत्ता"), not which one. */
private const val WORDS_IN_A_NAME = 3
private val SPACES = Regex("""\s+""")

/** A full Nepali name stands alone. A kind of product gets the English name, with the model. */
fun productName(nameEn: String, nameNe: String?, language: Language): String {
    val local = nameNe?.trim().orEmpty()
    if (language != Language.NE || local.isEmpty()) return nameEn
    if (nameEn in local) return local
    val words = local.split(SPACES).count { word -> word.any(Char::isLetterOrDigit) }
    return if (words >= WORDS_IN_A_NAME) local else "$local · $nameEn"
}
