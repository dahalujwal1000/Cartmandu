package com.cartmandu.shop.ui

import android.app.Activity
import android.app.Application.ActivityLifecycleCallbacks
import android.os.Bundle
import android.os.Parcel
import java.lang.reflect.Proxy

/** A phone keeps what the screens give it as bytes. Robolectric hands over the very same objects instead,
 *  and what the closed app does to them on its way out would reach the new one. */
object AsBytes : ActivityLifecycleCallbacks by deaf() {
    override fun onActivityPreCreated(activity: Activity, savedInstanceState: Bundle?) {
        val kept = savedInstanceState ?: return
        val parcel = Parcel.obtain()
        parcel.writeBundle(kept)
        parcel.setDataPosition(0)
        kept.clear()
        kept.putAll(checkNotNull(parcel.readBundle(activity.classLoader)))
        parcel.recycle()
    }
}

/** Listens to nothing. */
private fun deaf(): ActivityLifecycleCallbacks {
    val type = ActivityLifecycleCallbacks::class.java
    return type.cast(Proxy.newProxyInstance(type.classLoader, arrayOf(type)) { _, _, _ -> null })!!
}
