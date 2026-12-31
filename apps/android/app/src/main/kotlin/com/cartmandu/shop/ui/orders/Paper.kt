package com.cartmandu.shop.ui.orders

import com.cartmandu.shop.data.GiftSlip
import com.cartmandu.shop.data.Receipt
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.rules.formatDateTime
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.rules.formatNumber
import com.cartmandu.shop.rules.optionText
import com.cartmandu.shop.texts.Texts

/** A receipt or a gift slip in words, the same on the screen and in print. */
data class Paper(
    val language: Language,
    val name: String,
    val title: String,
    val under: String,
    val people: List<PaperPart>,
    val message: String?,
    val itemsTitle: String,
    val items: List<PaperItem>,
    val sums: List<Pair<String, String>>,
    val total: Pair<String, String>?,
    val vat: Pair<String, String>?,
    val foot: String,
)

data class PaperPart(val title: String, val lines: List<String>)

/** [amount]: what it cost; null where no price may show. */
data class PaperItem(val name: String, val options: String, val count: String, val amount: String?)

fun receiptPaper(receipt: Receipt, t: Texts): Paper {
    fun npr(paisa: Long) = formatNpr(paisa, t.language)
    val counter = receipt.pickupPoint?.let { "${t("checkout.pickup.at")}: $it" }
    return Paper(
        language = t.language,
        name = "Cartmandu ${receipt.number}",
        title = t("docs.receiptTitle"),
        under = t("docs.notTaxInvoice"),
        people = listOf(
            PaperPart(t("docs.orderNumber"), listOf(receipt.number, formatDateTime(receipt.placedAt, t.language, bs = true))),
            PaperPart(
                t("docs.soldBy"),
                listOf(
                    receipt.sellerName,
                    t("docs.pan", "pan" to receipt.sellerPan),
                    t("docs.shipsFrom", "district" to receipt.shipsFromDistrict),
                ),
            ),
            PaperPart(
                t("docs.billedTo"),
                listOfNotNull(receipt.buyerName, receipt.deliverTo, counter, paidWith(receipt.paymentMethod, t)),
            ),
        ),
        message = null,
        itemsTitle = t("docs.item"),
        items = receipt.items.map {
            val count = "${npr(it.unitPricePaisa)} × ${formatNumber(it.quantity.toLong(), t.language)}"
            PaperItem(t.productName(it.nameEn, it.nameNe), optionText(it.variantAttributes, t), count, npr(it.lineTotalPaisa))
        },
        sums = listOfNotNull(
            t("docs.subtotal") to npr(receipt.subtotalPaisa),
            t("docs.delivery") to npr(receipt.deliveryFeePaisa),
            (t("docs.discount") to "−${npr(receipt.discountPaisa)}").takeIf { receipt.discountPaisa > 0 },
        ),
        total = t("docs.total") to npr(receipt.totalPaisa),
        vat = receipt.vatIncludedPaisa?.let { t("docs.vatIncluded") to npr(it) },
        foot = t("docs.demoNote"),
    )
}

fun giftPaper(slip: GiftSlip, t: Texts) = Paper(
    language = t.language,
    name = "Cartmandu ${slip.number}",
    title = t("docs.gift.title"),
    under = t("docs.gift.for", "name" to slip.recipientName),
    people = emptyList(),
    message = slip.giftMessage,
    itemsTitle = t("docs.gift.inside"),
    items = slip.items.map {
        val count = t("docs.gift.qty", "count" to it.quantity, "n" to it.quantity)
        PaperItem(t.productName(it.nameEn, it.nameNe), optionText(it.variantAttributes, t), count, null)
    },
    sums = emptyList(),
    total = null,
    vat = null,
    foot = t("docs.gift.footer", "shop" to slip.sellerName, "number" to slip.number),
)

private const val STYLE = """
@page { margin: 15mm }
body { font: 11pt/1.5 sans-serif; color: #1c1917; margin: 0 }
h1 { font-size: 18pt; margin: 0 } h2 { font-size: 10pt; color: #57534e; margin: 14pt 0 2pt }
p { margin: 0 } .soft { color: #57534e } .message { font-size: 15pt; margin: 16pt 0; white-space: pre-line }
table { width: 100%; border-collapse: collapse } tr { break-inside: avoid }
td { padding: 5pt 0; border-bottom: 1px solid #e7e5e4; vertical-align: top }
td + td { text-align: right; white-space: nowrap; padding-left: 12pt }
.sums { margin-top: 10pt } .sums td { border: 0; padding: 2pt 0 } .total td { font-weight: bold; font-size: 13pt }
.foot { margin-top: 18pt; font-size: 9pt; color: #57534e }
"""

/** Names and messages come from people: none of it may act as a part of the page. */
private fun String.plain() =
    replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;")

/** The page that goes to the printer or into a PDF. It loads nothing and has no script. */
fun paperPage(paper: Paper): String = buildString {
    fun row(words: Pair<String, String>, kind: String = "") =
        append("<tr class=\"$kind\"><td>${words.first.plain()}</td><td>${words.second.plain()}</td></tr>")
    append("<!DOCTYPE html><html lang=\"${paper.language.code}\"><head><meta charset=\"utf-8\">")
    append("<title>${paper.name.plain()}</title><style>$STYLE</style></head><body>")
    append("<h1>${paper.title.plain()}</h1><p class=\"soft\">${paper.under.plain()}</p>")
    for (part in paper.people) {
        append("<h2>${part.title.plain()}</h2>")
        for (line in part.lines) append("<p>${line.plain()}</p>")
    }
    paper.message?.let { append("<p class=\"message\">${it.plain()}</p>") }
    append("<h2>${paper.itemsTitle.plain()}</h2><table>")
    for (item in paper.items) {
        val options = if (item.options.isEmpty()) "" else "<br><b>${item.options.plain()}</b>"
        val count = if (item.amount == null) "" else "<br><span class=\"soft\">${item.count.plain()}</span>"
        val end = (item.amount ?: item.count).plain()
        append("<tr><td>${item.name.plain()}$options$count</td><td>$end</td></tr>")
    }
    append("</table>")
    if (paper.total != null) {
        append("<table class=\"sums\">")
        paper.sums.forEach { row(it) }
        row(paper.total, "total")
        paper.vat?.let { row(it, "soft") }
        append("</table>")
    }
    append("<p class=\"foot\">${paper.foot.plain()}</p></body></html>")
}
