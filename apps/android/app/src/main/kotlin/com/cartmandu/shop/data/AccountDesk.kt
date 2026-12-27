package com.cartmandu.shop.data

import kotlinx.serialization.Serializable

/** [clearPhone]: the server keeps the old number when there is none. */
@Serializable
data class DetailsChange(val fullName: String, val phone: String?, val clearPhone: Boolean)

@Serializable
data class NewPassword(val currentPassword: String, val newPassword: String)

/** Whether one [kind] of update also comes by email or text. In the app it always comes. */
@Serializable
data class NewsSetting(val kind: String, val outsideApp: Boolean)

@Serializable
data class NewsSettings(val items: List<NewsSetting>, val smsUpdates: Boolean = true, val hasPhone: Boolean = false)

/** Only what is different now. */
@Serializable
data class NewsSettingsChange(val items: List<NewsSetting>, val smsUpdates: Boolean? = null)

/** What buyers can change about their own account. */
class AccountDesk(private val api: Api, private val session: Session) {
    suspend fun saveDetails(name: String, phone: String?) = session.renew(
        api.send(User.serializer(), "PATCH", "/auth/me", DetailsChange(name, phone, clearPhone = phone == null)),
    )

    /** Signs out the other devices. This one gets a new session with the answer. */
    suspend fun changePassword(current: String, new: String) = session.renew(
        api.send(User.serializer(), "POST", "/auth/password/change", NewPassword(current, new)),
    )

    suspend fun newsSettings(): NewsSettings = api.get(NewsSettings.serializer(), "/auth/me/notifications")

    suspend fun change(what: NewsSettingsChange): NewsSettings =
        api.send(NewsSettings.serializer(), "PUT", "/auth/me/notifications", what)
}
