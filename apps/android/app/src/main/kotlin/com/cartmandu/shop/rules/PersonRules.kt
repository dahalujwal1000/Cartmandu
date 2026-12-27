package com.cartmandu.shop.rules

// What the server takes for an account (apps/api/app/modules/auth/schemas.py, account/schemas.py).

private val NAME_LENGTH = 2..120
private val MOBILE = Regex("9\\d{9}")

val PASSWORD_LENGTH = 8..128

/** "  Asha   Rai " is Asha Rai. Null when it is no name. */
fun wholeName(typed: String): String? =
    typed.trim().replace(Regex("\\s+"), " ").takeIf { it.length in NAME_LENGTH }

/** After [plainPhone]. */
fun isMobile(number: String): Boolean = MOBILE.matches(number)
