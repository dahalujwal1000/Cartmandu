package com.cartmandu.shop.rules

/** The server's words for where an order is. */
object OrderStatus {
    const val PLACED = "PLACED"
    const val TO_PAY = "PAYMENT_PENDING"
    const val PAID = "PAID_HELD"
    const val CASH = "COD_PENDING"
    const val SHIPPED = "SHIPPED"
    const val AT_DOOR = "DELIVERED_AWAITING_OTP"
    const val DELIVERED = "COMPLETED"
    const val FAILED = "FAILED_DELIVERY"
    const val RETURNING = "RETURN_REQUESTED"
    const val DISPUTED = "DISPUTED"
    const val REFUNDED = "REFUNDED"
    const val CANCELLED = "CANCELLED"

    /** In the order of a filter. */
    val ALL = listOf(
        PLACED, TO_PAY, PAID, CASH, SHIPPED, AT_DOOR, DELIVERED, FAILED, RETURNING, DISPUTED, REFUNDED, CANCELLED,
    )
    val CLOSED = setOf(CANCELLED, REFUNDED)

    /** Nothing more comes, so the same things can be bought again. */
    val FINISHED = setOf(DELIVERED, CANCELLED, REFUNDED)
    val ON_ITS_WAY = setOf(PLACED, CASH, PAID, SHIPPED, FAILED)

    /** A parcel can be followed. The others are only looked at: they wait for money, or go back. */
    val TRACKED = ON_ITS_WAY + AT_DOOR
    val MOVING = setOf(TO_PAY, PAID, CASH, SHIPPED, AT_DOOR)
}

const val CASH_ON_DELIVERY = "cod"

/** The place in the list: a rider at the door first, then what is still moving, then the rest. */
fun orderRank(status: String): Int = when (status) {
    OrderStatus.AT_DOOR -> 0
    in OrderStatus.MOVING -> 1
    else -> 2
}

enum class OrderStep(val words: String) {
    PLACED("orders.steps.placed"),
    PAID("orders.steps.paid"),
    SHIPPED("orders.steps.shipped"),
    AT_DOOR("orders.steps.atDoor"),
    DELIVERED("orders.steps.delivered"),
}

private val REACHED = mapOf(
    OrderStatus.PLACED to OrderStep.PLACED,
    OrderStatus.TO_PAY to OrderStep.PLACED,
    OrderStatus.CASH to OrderStep.PLACED,
    OrderStatus.PAID to OrderStep.PAID,
    OrderStatus.SHIPPED to OrderStep.SHIPPED,
    OrderStatus.FAILED to OrderStep.SHIPPED,
    OrderStatus.AT_DOOR to OrderStep.AT_DOOR,
    OrderStatus.DELIVERED to OrderStep.DELIVERED,
    OrderStatus.RETURNING to OrderStep.DELIVERED,
)

/** [current] is the place of the step that is reached, -1 for none. */
data class OrderThread(val steps: List<OrderStep>, val current: Int)

/** Somebody who pays in cash has no step "Paid". An order that is cancelled or under review keeps
 *  the last step it had reached. [history]: every status it has had, the oldest first. */
fun threadOf(status: String, history: List<String>, method: String): OrderThread {
    val steps = OrderStep.entries.filter { it != OrderStep.PAID || method != CASH_ON_DELIVERY }
    val step = (listOf(status) + history.asReversed()).firstNotNullOfOrNull { REACHED[it] }
    return OrderThread(steps, steps.indexOf(step))
}
