package com.cartmandu.shop.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import coil3.imageLoader
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.request.allowHardware
import coil3.toBitmap
import java.io.ByteArrayOutputStream
import java.io.FileNotFoundException
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import okio.buffer
import okio.source

/** What the server takes (media/service.py). */
private val TYPES = setOf("image/jpeg", "image/png", "image/webp")
private const val MOST_BYTES = 5_000_000

/** Quick to send on any connection, so it is left alone. The website does the same (fileBody.ts). */
private const val SMALL_ENOUGH = 500_000L

/** Wider than the widest copy that the server keeps. The height only stops a picture without end. */
private const val WIDTH = 1600
private const val MOST_HEIGHT = 4800
private const val QUALITY = 85

/** The photo is there. Whoever sends it along names it by its [id]. [thumb]: where the shop's own copy is. */
@Serializable
data class Media(val id: String, val thumb: String)

/** Proof about an order. The addresses stop working after one to two hours. */
@Serializable
data class PrivatePhoto(val url: String, val thumb: String)

/** A photo as it is sent. [type]: such as image/jpeg. */
class RawPhoto(val bytes: ByteArray, val type: String)

class NotAPhoto : IOException("This file is no photo")

/** The phone's own photos. */
fun interface PhotoReader {
    /** Ready to be sent: of a kind that the server takes, and as small as the shop needs it. */
    suspend fun read(photo: Uri): RawPhoto
}

/** A phone takes photos of 5 to 12 MB, and the server keeps a smaller copy anyway. So the photo gets
 *  smaller here, before it costs any data. */
class PhonePhotos(private val context: Context) : PhotoReader {

    override suspend fun read(photo: Uri): RawPhoto = withContext(Dispatchers.IO) {
        val type = kind(photo) ?: throw NotAPhoto()
        small(photo)?.takeIf { type in TYPES }?.let { RawPhoto(it, type) } ?: smaller(photo)
    }

    private fun open(photo: Uri) = try {
        context.contentResolver.openInputStream(photo) ?: throw FileNotFoundException("$photo")
    } catch (e: SecurityException) {
        // Android lends a photo for a while only.
        throw IOException("No longer allowed to read $photo", e)
    }

    /** What the file is, whatever its name says. Null when it is no picture. */
    private fun kind(photo: Uri): String? {
        val look = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        open(photo).use { BitmapFactory.decodeStream(it, null, look) }
        return look.outMimeType
    }

    /** All of it, unless it is large. */
    private fun small(photo: Uri): ByteArray? =
        open(photo).source().buffer().use { if (it.request(SMALL_ENOUGH + 1)) null else it.readByteArray() }

    /** Coil turns it upright, as the camera has noted it in the file, and never opens it in full size. */
    private suspend fun smaller(photo: Uri): RawPhoto {
        val request = ImageRequest.Builder(context).data(photo).size(WIDTH, MOST_HEIGHT)
            .allowHardware(false).memoryCachePolicy(CachePolicy.DISABLED).build()
        val read = context.imageLoader.execute(request) as? SuccessResult ?: throw NotAPhoto()
        val bitmap = read.image.toBitmap()
        // A picture without a background stays without one.
        val png = bitmap.hasAlpha()
        val out = ByteArrayOutputStream()
        bitmap.compress(if (png) Bitmap.CompressFormat.PNG else Bitmap.CompressFormat.JPEG, QUALITY, out)
        if (out.size() > MOST_BYTES) throw Refused(status = 413, code = "image_too_large")
        return RawPhoto(out.toByteArray(), if (png) "image/png" else "image/jpeg")
    }
}

/** Sends photos ahead. What they belong to follows within a day, or the server throws them away. */
class PhotoDesk(private val api: Api, private val phone: PhotoReader) {

    /** Proof for a return or a report. Only the buyer, the shop and Cartmandu see it. */
    suspend fun aboutOrder(id: String, photo: Uri): Media = send("/orders/$id/photos", photo)

    /** For a review: everybody sees it. */
    suspend fun forReview(photo: Uri): Media = send("/media?purpose=review", photo)

    private suspend fun send(path: String, photo: Uri): Media =
        api.upload(Media.serializer(), path, phone.read(photo)).let { it.copy(thumb = api.address(it.thumb)) }
}
