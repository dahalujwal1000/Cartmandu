package com.cartmandu.shop.ui

import com.cartmandu.shop.data.Answer
import com.cartmandu.shop.data.Installer
import java.io.InputStream

/** The part of Android that installs apps. What it says to an app is up to the test. */
class FakeInstaller : Installer {
    override var allowed = true

    /** What it was handed, and how large that was said to be. */
    var given: Pair<String, Long>? = null
    private var onAnswer: (Answer) -> Unit = {}

    override fun install(size: Long, app: InputStream, onAnswer: (Answer) -> Unit) {
        this.onAnswer = onAnswer
        given = app.readBytes().decodeToString() to size
    }

    fun says(answer: Answer) = onAnswer(answer)
}
