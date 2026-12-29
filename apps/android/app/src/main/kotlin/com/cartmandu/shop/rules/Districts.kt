package com.cartmandu.shop.rules

/** What people write for a district beside its two names. The old Nawalparasi and Rukum are two districts now. */
private val ALSO = mapOf(
    "Achham" to listOf("Acham", "Accham"),
    "Arghakhanchi" to listOf("Argakhanchi"),
    "Bajhang" to listOf("Bajang"),
    "Bardiya" to listOf("Bardia"),
    "Bhaktapur" to listOf("Bhadgaon"),
    "Chitwan" to listOf("Chitawan"),
    "Dadeldhura" to listOf("Dandeldhura", "डँडेलधुरा"),
    "Dhanusha" to listOf("Dhanusa"),
    "Dolpa" to listOf("Dolpo"),
    "Ilam" to listOf("Illam"),
    "Kapilvastu" to listOf("Kapilbastu"),
    "Kathmandu" to listOf("KTM", "काठमाण्डौ", "काठमाण्डू"),
    "Kavrepalanchok" to listOf("Kabhrepalanchok", "Kavrepalanchowk"),
    "Lalitpur" to listOf("Patan", "पाटन"),
    "Mahottari" to listOf("Mahotari"),
    "Makwanpur" to listOf("Makawanpur"),
    "Myagdi" to listOf("Myagdhi"),
    "Nawalpur" to listOf("East Nawalparasi", "Nawalparasi East", "नवलपरासी पूर्व"),
    "Panchthar" to listOf("Pachthar", "Panchathar"),
    "Parasi" to listOf("West Nawalparasi", "Nawalparasi West", "नवलपरासी पश्चिम"),
    "Parbat" to listOf("Parvat", "Parwat"),
    "Rautahat" to listOf("Rauthat"),
    "Rukum East" to listOf("East Rukum", "Eastern Rukum", "पूर्वी रुकुम"),
    "Rukum West" to listOf("West Rukum", "Western Rukum", "पश्चिमी रुकुम"),
    "Salyan" to listOf("Sallyan"),
    "Sankhuwasabha" to listOf("Sankhuwasava"),
    "Sindhupalchok" to listOf("Sindhupalchowk"),
    "Solukhumbu" to listOf("Solukhumbhu"),
    "Syangja" to listOf("Syanja"),
    "Tanahun" to listOf("Tanhu"),
    "Terhathum" to listOf("Tehrathum", "Terathum"),
    "Udayapur" to listOf("Udaypur"),
)

/** Nepali letters and signs that sound alike, and are often written one for the other. */
private val ALIKE = listOf(
    Regex("[\\s.\\-\\u200c\\u200d]") to "", // between two parts of a name
    Regex("\\u0919\\u094d") to "न", // nga, joined to the next letter
    Regex("\\u0919") to "नग",
    Regex("[ञणम\\u0901\\u0902]") to "न", // the other nasal letters and signs
    Regex("\\u0940") to "\u093f", // long i
    Regex("\\u0942") to "\u0941", // long u
    Regex("[शष]") to "स",
    Regex("व") to "ब",
    Regex("\\u094d") to "", // joins two letters
)

private fun plain(words: String): String = ALIKE.fold(words.lowercase()) { text, (from, to) -> text.replace(from, to) }

/** Whether somebody who has typed [part] so far means this district. */
fun isMeant(part: String, name: String, nepali: String): Boolean {
    val exact = part.trim()
    val plain = plain(part)
    return (listOf(name, nepali) + ALSO[name].orEmpty()).any { it.contains(exact, ignoreCase = true) || plain in plain(it) }
}
