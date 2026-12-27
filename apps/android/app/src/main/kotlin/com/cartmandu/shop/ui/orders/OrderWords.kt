package com.cartmandu.shop.ui.orders

import com.cartmandu.shop.data.Issue
import com.cartmandu.shop.data.OrderDetail
import com.cartmandu.shop.data.OrderEvent
import com.cartmandu.shop.rules.OrderStatus
import com.cartmandu.shop.rules.formatDay
import com.cartmandu.shop.rules.formatNpr
import com.cartmandu.shop.texts.Texts

// What the shop says about an order, from its history. The website says the same (orders/ClosedNote.tsx,
// IssueNote.tsx and reasonText.ts).

private const val BUYER = "buyer"
private const val SELLER = "seller"
private const val RIDER = "rider"
private const val SYSTEM = "system"

private val REASONS = mapOf(
    BUYER to "orders.after.reason",
    SELLER to "orders.sellerReasons",
    SYSTEM to "orders.reasons",
)

private fun Texts.orNull(key: String): String? = if (has(key)) this(key) else null

/** The forms and the system send codes; what a person wrote themselves is shown as they wrote it. */
fun reasonText(reason: String, by: String, t: Texts): String = when (by) {
    RIDER -> ridersReason(reason, t)
    else -> REASONS[by]?.let { t.orNull("$it.$reason") } ?: reason
}

/** "not_home", or "not_home: what the rider wrote". After "problem_found" comes what the buyer found
 *  in the parcel, as a code (ADR 0044). */
private fun ridersReason(reason: String, t: Texts): String {
    val why = t.orNull("orders.riderReasons.${reason.substringBefore(':')}") ?: return reason
    val detail = reason.substringAfter(':', "").trim()
    return if (detail.isEmpty()) why else "$why: ${t.orNull("orders.after.reason.$detail") ?: detail}"
}

/** Only for an order that never reached the buyer: they know their own reason, and a return has its
 *  own place on the page. */
fun whyNotSent(order: OrderDetail, t: Texts): String? {
    val last = order.events.lastOrNull() ?: return null
    val reason = last.reason ?: return null
    if (order.events.any { it.status == OrderStatus.DELIVERED }) return null
    return when (last.by) {
        SELLER -> t("orders.notSent.seller", "reason" to reasonText(reason, SELLER, t).trimEnd('.', '।', '!', ' '))
        SYSTEM -> t.orNull("orders.notSent.$reason")
        else -> null
    }
}

/** Where the money of a cancelled or refunded order is. */
fun moneyBack(order: OrderDetail, t: Texts): String {
    val refund = order.refund
        ?: return t(if (order.status == OrderStatus.REFUNDED) "orders.refundNote" else "orders.cancelledNote")
    return t(
        "orders.refund.${refund.state}",
        "amount" to formatNpr(refund.amountPaisa, t.language),
        "method" to paidWith(refund.method, t),
    )
}

fun paidWith(method: String, t: Texts): String = t.orNull("checkout.payment.$method") ?: method

/** How a return or a report stands: the decision, or else whose turn it is and until when. */
fun whereItStands(issue: Issue, events: List<OrderEvent>, t: Texts): String {
    val isReturn = issue.kind == "return"
    val asked = if (isReturn) OrderStatus.RETURNING else OrderStatus.DISPUTED
    val start = events.indexOfFirst { it.status == asked && it.by == BUYER }
    val later = if (start < 0) emptyList() else events.drop(start + 1)
    val decision = later.firstOrNull { it.status == OrderStatus.REFUNDED || it.status == OrderStatus.DELIVERED }
    return when {
        decision?.status == OrderStatus.REFUNDED ->
            t(if (isReturn) "orders.after.returnAccepted" else "orders.after.reportAccepted")
        decision != null -> {
            val refused = t(if (isReturn) "orders.after.returnRefused" else "orders.after.reportRefused")
            listOfNotNull(refused, decision.reason?.let { t("orders.after.decisionReason", "reason" to it) }).joinToString(" ")
        }
        !isReturn -> t("orders.after.reportSent")
        later.any { it.status == OrderStatus.DISPUTED } -> t("orders.after.returnEscalated")
        issue.answerBy == null -> t("orders.after.returnSent")
        else -> {
            val turn = if (issue.late) "late" else "wait"
            val step = if (issue.acceptedAt != null) "finish" else "answer"
            t("orders.after.$turn.$step", "date" to formatDay(issue.answerBy, t.language))
        }
    }
}
