package com.cartmandu.shop.ui.news

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.net.toUri
import com.cartmandu.shop.MainActivity
import com.cartmandu.shop.R
import com.cartmandu.shop.data.NoteBoard
import com.cartmandu.shop.data.PhoneMessage
import com.cartmandu.shop.texts.Texts

private const val CHANNEL = "orders"

/** One for each order: the newest news about it. */
private const val ID = 1

/** Shows messages in the phone's own list, in the language of the app. */
class PhoneNotes(private val context: Context, private val shop: String, private val texts: () -> Texts) : NoteBoard {
    private val board = NotificationManagerCompat.from(context)
    override val allowed: Boolean get() = board.areNotificationsEnabled()

    @SuppressLint("MissingPermission") // PhoneNews shows nothing that isn't allowed, and Android drops it otherwise
    override fun show(message: PhoneMessage, secret: Boolean) {
        val t = texts()
        val channel = NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT)
        board.createNotificationChannel(channel.setName(t("app.phoneNews.channel")).build())

        val title = "account.notifications.kinds.${message.kind.removePrefix("buyer.")}"
        val words = if (secret) t("app.phoneNews.secret") else newsWords(message.kind, message.number, t)
        val note = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.note)
            .setColor(context.getColor(R.color.navy))
            .setContentTitle(if (!secret && t.has(title)) t(title) else context.getString(R.string.app_name))
            .setContentText(words)
            .setStyle(NotificationCompat.BigTextStyle().bigText(words))
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setContentIntent(opens(message))
            .setAutoCancel(true)
        board.notify(message.number, ID, note.build())
    }

    private fun opens(message: PhoneMessage): PendingIntent {
        val page = message.orderId?.let { "orders/${Uri.encode(it)}" } ?: "notifications"
        val open = Intent(Intent.ACTION_VIEW, "$shop/$page".toUri(), context, MainActivity::class.java)
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE)
    }

    override fun clear() = board.cancelAll()
}
