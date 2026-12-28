package com.cartmandu.shop.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import androidx.core.net.toUri
import androidx.test.core.app.ApplicationProvider
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.util.Random
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PhonePhotosTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val phone = PhonePhotos(context)

    /** Noise, because a plain picture is always a small file. The left half is red. */
    private fun picture(width: Int, height: Int, dots: Int): Bitmap {
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val chance = Random(1)
        canvas.drawColor(Color.WHITE)
        val paint = Paint()
        repeat(dots) {
            paint.color = Color.rgb(chance.nextInt(256), chance.nextInt(256), chance.nextInt(256))
            val x = chance.nextInt(width).toFloat()
            val y = chance.nextInt(height).toFloat()
            canvas.drawRect(x, y, x + DOT, y + DOT, paint)
        }
        paint.color = Color.RED
        canvas.drawRect(0f, 0f, width / 2f, height.toFloat(), paint)
        return bitmap
    }

    private fun Bitmap.file(type: Bitmap.CompressFormat = Bitmap.CompressFormat.JPEG): ByteArray =
        ByteArrayOutputStream().also { compress(type, 100, it) }.toByteArray()

    /** Held upright, a camera still writes the photo lying down, and beside it how to turn it. */
    private fun ByteArray.lyingDown(): ByteArray {
        val turn = byteArrayOf(
            0xFF.toByte(), 0xE1.toByte(), 0, 34, 'E'.code.toByte(), 'x'.code.toByte(), 'i'.code.toByte(), 'f'.code.toByte(), 0, 0,
            'M'.code.toByte(), 'M'.code.toByte(), 0, 42, 0, 0, 0, 8, 0, 1, 1, 0x12, 0, 3, 0, 0, 0, 1, 0, QUARTER_RIGHT, 0, 0, 0, 0, 0, 0,
        )
        return copyOfRange(0, 2) + turn + copyOfRange(2, size)
    }

    private fun onThePhone(name: String, bytes: ByteArray): Uri =
        File(context.cacheDir, name).apply { writeBytes(bytes) }.toUri()

    @Test
    fun `a small photo is sent as it is`() = runBlocking {
        val file = picture(400, 300, dots = 100).file()
        val read = phone.read(onThePhone("small.jpg", file))
        assertEquals("image/jpeg", read.type)
        assertArrayEquals(file, read.bytes)
    }

    @Test
    fun `a photo of the camera gets smaller and stays upright`() = runBlocking {
        val file = picture(3000, 2000, dots = 60_000).file().lyingDown()
        assertTrue("${file.size}", file.size > 1_000_000)
        val read = phone.read(onThePhone("camera.jpg", file))
        val now = BitmapFactory.decodeByteArray(read.bytes, 0, read.bytes.size)
        assertEquals("image/jpeg", read.type)
        assertEquals("1600 x 2400", "${now.width} x ${now.height}")
        assertTrue("${read.bytes.size}", read.bytes.size < file.size / 2)
        // What was at the left before the turn is at the top now.
        val top = now.getPixel(800, 300)
        assertTrue("red at the top", Color.red(top) > 200 && Color.green(top) < 80)
    }

    @Test
    fun `what is no photo is refused before it costs any data`() {
        val text = onThePhone("letter.jpg", "Dear shop".toByteArray())
        assertThrows(NotAPhoto::class.java) { runBlocking { phone.read(text) } }
    }

    @Test
    fun `a photo that is gone is an error, not a crash`() {
        assertThrows(IOException::class.java) { runBlocking { phone.read(File(context.cacheDir, "gone.jpg").toUri()) } }
    }

    private companion object {
        const val DOT = 12f
        const val QUARTER_RIGHT: Byte = 6
    }
}
