package com.cartmandu.shop.ui

import android.net.Uri
import androidx.activity.result.ActivityResultRegistry
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.core.app.ActivityOptionsCompat
import androidx.core.net.toUri
import com.cartmandu.shop.data.NotAPhoto
import com.cartmandu.shop.data.PhotoReader
import com.cartmandu.shop.data.RawPhoto

/** The photos on the phone, and Android's window in which the buyer picks some of them. */
class FakePhotos : ActivityResultRegistryOwner, PhotoReader {
    private var picked = emptyList<Uri>()

    /** What the buyer taps the next time the window opens. */
    fun pick(vararg names: String) {
        picked = names.map { "content://photos/$it".toUri() }
    }

    override val activityResultRegistry = object : ActivityResultRegistry() {
        override fun <I, O> onLaunch(
            requestCode: Int,
            contract: ActivityResultContract<I, O>,
            input: I,
            options: ActivityOptionsCompat?,
        ) {
            if (contract is PickVisualMedia) dispatchResult(requestCode, picked.firstOrNull()) else dispatchResult(requestCode, picked)
        }
    }

    override suspend fun read(photo: Uri): RawPhoto {
        val name = checkNotNull(photo.lastPathSegment)
        if (name.endsWith(".txt")) throw NotAPhoto()
        return RawPhoto(name.toByteArray(), "image/jpeg")
    }
}
