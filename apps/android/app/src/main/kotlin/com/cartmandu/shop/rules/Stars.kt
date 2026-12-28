package com.cartmandu.shop.rules

const val MOST_STARS = 5

/** How much of each star is full, to the nearest half (the website's features/reviews/Stars.tsx). */
fun starFills(rating: Double): List<Float> {
    val halves = Math.round(rating * 2)
    return List(MOST_STARS) { i -> (halves - 2 * i).coerceIn(0, 2) / 2f }
}
