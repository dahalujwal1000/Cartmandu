package com.cartmandu.shop.data

import kotlinx.serialization.Serializable

/** Somebody with an account. [role]: buyer, seller, rider or admin. */
@Serializable
data class User(
    val id: String,
    val email: String? = null,
    val fullName: String,
    val phone: String? = null,
    val role: String,
)

@Serializable
data class EmailSignIn(val email: String, val password: String)

@Serializable
data class NewAccount(val email: String, val password: String, val fullName: String)

@Serializable
data class CodeRequest(val phone: String)

/** Seconds until another code can be asked for. */
@Serializable
data class CodeSent(val resendAfter: Int)

/** A number that is new to the shop also needs a name. */
@Serializable
data class CodeSignIn(val phone: String, val code: String, val fullName: String? = null)

@Serializable
data class CodeSignedIn(val user: User)
