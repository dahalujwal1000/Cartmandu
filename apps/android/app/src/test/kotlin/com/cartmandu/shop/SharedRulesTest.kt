package com.cartmandu.shop

import com.cartmandu.shop.data.AddressInput
import com.cartmandu.shop.data.Cart
import com.cartmandu.shop.data.CartGroup
import com.cartmandu.shop.data.CartItem
import com.cartmandu.shop.data.CategoryRef
import com.cartmandu.shop.data.DeliveryEstimate
import com.cartmandu.shop.data.Offer
import com.cartmandu.shop.data.OfferSale
import com.cartmandu.shop.data.ProductDetail
import com.cartmandu.shop.data.Variant
import com.cartmandu.shop.data.shopJson
import com.cartmandu.shop.rules.AddressField
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.OrderStep
import com.cartmandu.shop.rules.OrderThread
import com.cartmandu.shop.rules.Parcel
import com.cartmandu.shop.rules.SizeFound
import com.cartmandu.shop.rules.TypedAddress
import com.cartmandu.shop.rules.cheapestFirst
import com.cartmandu.shop.rules.delivered
import com.cartmandu.shop.rules.describeChoices
import com.cartmandu.shop.rules.discountPercent
import com.cartmandu.shop.rules.feeAtCounter
import com.cartmandu.shop.rules.formatDate
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.formatTime
import com.cartmandu.shop.rules.hasChoice
import com.cartmandu.shop.rules.inCentimetres
import com.cartmandu.shop.rules.kathmanduDay
import com.cartmandu.shop.rules.missingHelp
import com.cartmandu.shop.rules.nprInput
import com.cartmandu.shop.rules.onePerSeller
import com.cartmandu.shop.rules.orderNumberIs
import com.cartmandu.shop.rules.orderRank
import com.cartmandu.shop.rules.parcels
import com.cartmandu.shop.rules.parseNpr
import com.cartmandu.shop.rules.productName
import com.cartmandu.shop.rules.sizeChart
import com.cartmandu.shop.rules.sizeFor
import com.cartmandu.shop.rules.threadOf
import com.cartmandu.shop.rules.toAddress
import com.cartmandu.shop.rules.wrongFields
import com.cartmandu.shop.texts.testTexts
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Test

/** The same examples as apps/web/src/tests/sharedRules.test.ts: a price, a date or a name must not
 *  look different in the app and on the website. */
class SharedRulesTest {
    private val examples = Project.json("tests/shared/shopRules.json")

    private fun inBothLanguages(list: String, check: (JsonElement, Language, String) -> Unit) {
        val all = examples.list(list)
        assert(all.isNotEmpty())
        for (example in all) {
            for (language in Language.entries) check(example, language, language.code)
        }
    }

    @Test
    fun `writes money and numbers like the website`() {
        inBothLanguages("money") { example, language, key ->
            assertEquals(example.text(key), formatNpr(example.long("paisa"), language))
        }
        inBothLanguages("numbers") { example, language, key ->
            assertEquals(example.text(key), formatNumber(example.long("value"), language))
        }
    }

    @Test
    fun `writes days and times like the website`() {
        inBothLanguages("days") { example, language, key ->
            assertEquals(example.text(key), formatDay(example.text("day"), language))
            assertEquals(
                example.part("withBs").text(key),
                formatDay(example.text("day"), language, bs = true),
            )
        }
        inBothLanguages("times") { example, language, key ->
            val at = example.text("at")
            assertEquals(example.text("isoDay"), kathmanduDay(at).toString())
            assertEquals(example.part("time").text(key), formatTime(at, language))
            assertEquals(example.part("date").text(key), formatDate(at, language))
            assertEquals(example.part("dateTime").text(key), formatDateTime(at, language))
            assertEquals(
                example.part("dateTimeWithBs").text(key),
                formatDateTime(at, language, bs = true),
            )
        }
    }

    @Test
    fun `names products like the website`() {
        inBothLanguages("names") { example, language, key ->
            val name = productName(example.text("name_en"), example.textOrNull("name_ne"), language)
            assertEquals(example.text(key), name)
        }
    }

    @Test
    fun `describes sizes and other choices like the website`() {
        inBothLanguages("choices") { example, language, key ->
            val variants = example.list("attributes").mapIndexed { i, attributes ->
                Variant(
                    id = "v$i",
                    sku = "SKU-$i",
                    attributes = attributes.jsonObject.mapValues { it.value.jsonPrimitive },
                    offers = emptyList(),
                )
            }
            assertEquals(example.truth("asks"), hasChoice(variants))
            val said = describeChoices(variants, example.truth("garment"), testTexts(language))
            assertEquals(example.part(key).text("heading"), said.heading)
            assertEquals(
                example.part(key).list("labels").map { it.jsonPrimitive.content },
                said.labels,
            )
        }
    }

    @Test
    fun `reads typed money and never a wrong amount`() {
        for (example in examples.list("typedMoney")) {
            assertEquals(example.longOrNull("paisa"), parseNpr(example.text("text")))
        }
        for (example in examples.list("inputMoney")) {
            assertEquals(example.text("text"), nprInput(example.long("paisa")))
        }
    }

    @Test
    fun `names the same savings as the website`() {
        for (example in examples.list("discounts")) {
            val percent = discountPercent(example.long("price"), example.longOrNull("mrp"))
            assertEquals(example.intOrNull("percent"), percent)
        }
    }

    @Test
    fun `asks the same price at the door as the website`() {
        for (example in examples.list("atTheDoor")) {
            val estimate = example.longOrNull("district_fee_paisa")?.let {
                DeliveryEstimate("a", daysMin = 1, daysMax = 2, feePaisa = it, codAvailable = true)
            }
            assertEquals(
                example.long("total"),
                delivered(offer(example.part("offer")), estimate, example.int("quantity")),
            )
        }
    }

    @Test
    fun `puts the sellers in the same order as the website`() {
        val example = examples.part("offerOrder")
        val offers = example.list("offers").map(::offer)
        fun ids(key: String) = example.list(key).map { it.jsonPrimitive.content }
        assertEquals(ids("cheapestFirst"), cheapestFirst(offers).map { it.id })
        assertEquals(ids("onePerSeller"), onePerSeller(offers).map { it.id })
    }

    @Test
    fun `puts together the same parcels as the website, for the same fee`() {
        val all = examples.part("parcels")
        val terms = all.part("terms").mapValues { (offer, of) ->
            with(parcel(of)) { DeliveryEstimate(offer, daysMin, daysMax, feePaisa, cash) }
        }
        for (example in all.list("carts")) {
            val expected = (example.jsonObject["parcels"] as? JsonObject)?.mapValues { parcel(it.value) }
            assertEquals(example.text("why"), expected, parcels(cart(example.list("lines")), terms::get))
        }
    }

    @Test
    fun `takes the same off the fee at a counter`() {
        for (example in examples.list("counterFees").map { it.jsonObject }) {
            val sent = example.list("parcels").withIndex().associate { (i, fee) -> "$i" to Parcel(fee.jsonPrimitive.long, 1, 2, true) }
            assertEquals(example.text("why"), example.long("fee"), sent.feeAtCounter(example.long("off")))
        }
    }

    @Test
    fun `checks a typed address like the website`() {
        val names = AddressField.entries.zip(
            listOf("recipient_name", "phone", "province", "district", "municipality", "ward", "tole", "landmark"),
        ).toMap()
        for (example in examples.list("addresses")) {
            val typed = shopJson.decodeFromJsonElement<TypedAddress>(example.part("typed"))
            val wrong = wrongFields(typed).mapKeys { names.getValue(it.key) }
            assertEquals(example.part("wrong").mapValues { it.value.jsonPrimitive.content }, wrong)
            assertEquals(example.list("flags").map { it.jsonPrimitive.content }, missingHelp(typed))
            if (wrong.isEmpty()) {
                val right = shopJson.decodeFromJsonElement<AddressInput>(example.part("address"))
                assertEquals(right, toAddress(typed))
            }
        }
    }

    @Test
    fun `knows half an order number from a whole one`() {
        for (example in examples.list("orderNumbers")) {
            assertEquals(example.text("text"), example.text("is"), orderNumberIs(example.text("text")).name.lowercase())
        }
    }

    @Test
    fun `puts an order at the same step as the website, and in the same place of the list`() {
        val keys = OrderStep.entries.associateBy { it.words.removePrefix("orders.steps.") }
        for (example in examples.list("orders")) {
            val status = example.text("status")
            val history = example.list("history").map { it.jsonPrimitive.content }
            val steps = example.list("steps").map { keys.getValue(it.jsonPrimitive.content) }
            assertEquals(
                OrderThread(steps, example.int("current")),
                threadOf(status, history, example.text("payment_method")),
            )
            assertEquals(example.int("rank"), orderRank(status))
        }
    }

    private fun inSizes(example: JsonElement): ProductDetail {
        val soldOut = example.jsonObject["sold_out"]?.jsonArray.orEmpty().map { it.jsonPrimitive.content }
        return ProductDetail(
            id = "p", slug = "p", nameEn = "P", images = emptyList(),
            category = CategoryRef(example.text("category"), ""),
            parentCategory = CategoryRef(example.text("parent"), ""),
            variants = example.list("sizes").map { it.jsonPrimitive }.map { size ->
                val offer = Offer(
                    id = size.content, sellerId = "s", sellerName = "S", pricePaisa = 1, deliveryFeePaisa = 0,
                    stock = if (size.content in soldOut) 0 else 5, deliveryDaysMin = 1, deliveryDaysMax = 2,
                )
                Variant(size.content, "SKU", if (size.content.isEmpty()) emptyMap() else mapOf("size" to size), listOf(offer))
            },
        )
    }

    private fun number(example: JsonElement, key: String): Double? = example.jsonObject[key]?.jsonPrimitive?.doubleOrNull

    @Test
    fun `gives the same measures for a size as the website`() {
        for (example in examples.list("sizeCharts")) {
            val chart = sizeChart(inSizes(example))
            assertEquals("$example", example.textOrNull("measure"), chart?.measure?.key)
            val rows = chart?.rows.orEmpty()
            fun tenth(cm: Double) = Math.round(cm * 10) / 10.0
            assertEquals(
                example.list("rows").map { listOf(it.text("label"), number(it, "from"), number(it, "to"), number(it, "uk")) },
                rows.map { listOf(it.label, tenth(it.from), tenth(it.to), it.uk) },
            )
            assertEquals(example.list("sold_out").map { it.jsonPrimitive.content }, rows.filter { it.soldOut }.map { it.size })
        }
    }

    @Test
    fun `finds the same size for a measure as the website`() {
        for (example in examples.list("sizeAnswers")) {
            val chart = checkNotNull(sizeChart(inSizes(example)))
            val measured = inCentimetres(chart.measure, example.text("text"))
            assertEquals("$example", number(example, "cm") to number(example, "inches"), measured?.cm to measured?.inches)
            val fits = when (val found = measured?.let { sizeFor(chart, it.cm) }) {
                null -> null
                is SizeFound.Take -> found.row.label
                is SizeFound.None -> if (found.smaller) "smaller" else "larger"
            }
            assertEquals("$example", example.textOrNull("fits"), fits)
        }
    }

    private fun offer(example: JsonElement) = Offer(
        id = example.text("id"),
        sellerId = example.text("seller_id"),
        sellerName = "Shop",
        pricePaisa = example.long("price_paisa"),
        deliveryFeePaisa = example.long("delivery_fee_paisa"),
        stock = example.int("stock"),
        deliveryDaysMin = 1,
        deliveryDaysMax = 2,
        salePricePaisa = example.longOrNull("sale_price_paisa"),
        sale = example.intOrNull("units_left")?.let { OfferSale("dashain", "Dashain", unitsLeft = it) },
    )

    private fun parcel(of: JsonElement) =
        Parcel(of.long("fee_paisa"), of.int("days_min"), of.int("days_max"), of.truth("cod_available"))

    private fun cart(lines: List<JsonElement>) = Cart(
        lines.groupBy { it.text("seller") }.map { (seller, sold) ->
            CartGroup(seller, seller, sellerVerified = true, items = sold.map(::line), subtotalPaisa = 0, deliveryFeePaisa = 0)
        },
    )

    private fun line(example: JsonElement) = CartItem(
        id = example.text("offer"),
        offerId = example.text("offer"),
        productSlug = "thing",
        nameEn = "Thing",
        variantAttributes = emptyMap(),
        unitPricePaisa = 1,
        quantity = 1,
        lineTotalPaisa = 1,
        maxQuantity = 1,
        codAvailable = true,
        issue = example.textOrNull("issue"),
        selected = example.truth("selected"),
    )
}
