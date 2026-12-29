package com.cartmandu.shop.data

import java.io.IOException
import java.io.InputStream

/** What the phone says to a new version of this app. When it installs it, it closes the app without a word. */
sealed interface Answer {
    /** The owner decides, in Android's own window. */
    class Ask(val open: () -> Unit) : Answer

    enum class No : Answer { STOPPED, NO_ROOM, UNFIT }
}

/** The app has come, and the phone didn't install it. */
class NotInstalled(val why: Answer.No) : IOException("Not installed: $why")

/** Installs apps on this phone. */
interface Installer {
    /** The owner has let this app install apps. */
    val allowed: Boolean

    /** Hands the phone a new version of this app, [size] bytes long. The answer comes later, on the main thread. */
    fun install(size: Long, app: InputStream, onAnswer: (Answer) -> Unit)
}
