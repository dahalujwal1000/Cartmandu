package com.cartmandu.shop.rules

import com.cartmandu.shop.data.Address
import com.cartmandu.shop.data.AddressInput
import kotlinx.serialization.Serializable

// The website's rules (checkout/addressSchema.ts). tests/shared holds examples for both.

private const val SHORT_TEXT = 80
private const val LANDMARK_TEXT = 120
private const val SHORT_LANDMARK = 5
private val WARDS = 1..35
private val PHONE = Regex("9\\d{9}")
private val NAME_LENGTH = 2..SHORT_TEXT

/** The form keeps every field as text. */
@Serializable
data class TypedAddress(
    val recipientName: String = "",
    val phone: String = "",
    val province: String = "",
    val district: String = "",
    val municipality: String = "",
    val ward: String = "",
    val tole: String = "",
    val landmark: String = "",
)

enum class AddressField { NAME, PHONE, PROVINCE, DISTRICT, MUNICIPALITY, WARD, TOLE, LANDMARK }

/** The fields that are not right yet, in the order of the form, each with the text that says so. */
fun wrongFields(typed: TypedAddress): Map<AddressField, String> = buildMap {
    fun check(field: AddressField, words: String, right: Boolean) {
        if (!right) put(field, words)
    }
    check(AddressField.NAME, "address.validation.name", typed.recipientName.trim().length in NAME_LENGTH)
    check(AddressField.PHONE, "address.validation.phone", PHONE.matches(plainPhone(typed.phone)))
    check(AddressField.PROVINCE, "address.validation.province", typed.province.isNotEmpty())
    check(AddressField.DISTRICT, "address.validation.district", typed.district.isNotEmpty())
    check(AddressField.MUNICIPALITY, "address.validation.municipality", typed.municipality.trim().length in NAME_LENGTH)
    check(AddressField.WARD, "address.validation.ward", typed.ward.isBlank() || typed.ward.trim().toIntOrNull() in WARDS)
    check(AddressField.TOLE, "address.validation.tooLong", typed.tole.trim().length <= SHORT_TEXT)
    check(AddressField.LANDMARK, "address.validation.tooLong", typed.landmark.trim().length <= LANDMARK_TEXT)
}

/** What is sent. Only for an address without [wrongFields]. */
fun toAddress(typed: TypedAddress) = AddressInput(
    recipientName = typed.recipientName.trim(),
    phone = plainPhone(typed.phone),
    province = typed.province,
    district = typed.district,
    municipality = typed.municipality.trim(),
    ward = typed.ward.trim().toIntOrNull(),
    tole = optional(typed.tole),
    landmark = optional(typed.landmark),
)

fun typed(address: Address) = TypedAddress(
    recipientName = address.recipientName,
    phone = address.phone,
    province = address.province,
    district = address.district,
    municipality = address.municipality,
    ward = address.ward?.toString().orEmpty(),
    tole = address.tole.orEmpty(),
    landmark = address.landmark.orEmpty(),
)

/** What would help the rider. It can be left out. */
fun missingHelp(typed: TypedAddress): List<String> = buildList {
    val landmark = typed.landmark.trim()
    if (typed.ward.isBlank()) add("missing_ward")
    if (typed.tole.isBlank()) add("missing_tole")
    if (landmark.isEmpty()) {
        add("missing_landmark")
    } else if (landmark.length < SHORT_LANDMARK) {
        add("short_landmark")
    }
}

/** "+977 981-234 5678" is 9812345678. */
fun plainPhone(typed: String): String =
    typed.replace(Regex("[\\s\\-()]"), "").replace(Regex("^\\+?977(?=9\\d{9}$)"), "")

private fun optional(text: String): String? = text.trim().replace(Regex("\\s+"), " ").ifEmpty { null }
