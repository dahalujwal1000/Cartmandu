package com.cartmandu.shop

import android.app.Application
import android.content.Context
import android.os.Build
import androidx.compose.runtime.staticCompositionLocalOf
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.disk.DiskCache
import coil3.disk.directory
import coil3.memory.MemoryCache
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.request.crossfade
import com.cartmandu.shop.data.Api
import com.cartmandu.shop.data.Catalogue
import com.cartmandu.shop.data.Prefs
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.readWords
import java.util.concurrent.TimeUnit
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import okhttp3.OkHttpClient

/** The server sleeps when nobody visits, and the first answer after that takes longer. */
private const val ANSWER_SECONDS = 45L
private const val CONNECT_SECONDS = 15L

/** Photos kept in RAM: the ones around what is on the screen. The rest comes from the disk. */
private const val PHOTO_SHARE_OF_RAM = 0.12
private const val PHOTOS_ON_DISK = 60L * 1024 * 1024
private const val PHOTO_FADE_MS = 150

/** Everything that lives as long as the app does. Screens get it from [LocalShop]. */
class ShopContainer(
    private val context: Context,
    address: String = BuildConfig.SHOP,
    val http: OkHttpClient = shopClient(),
) {
    val prefs = Prefs(context)
    val api = Api(http, address)
    val catalogue = Catalogue(api)

    private val english by lazy { words(Language.EN) }

    fun texts(language: Language): Texts = when (language) {
        Language.EN -> Texts(language, english, english)
        Language.NE -> Texts(language, words(language), english, categoryNames())
    }

    private fun words(language: Language) =
        readWords(asset("${language.code}.json"), asset("app.${language.code}.json"))

    private fun categoryNames(): Map<String, String> =
        Json.decodeFromString(MapSerializer(String.serializer(), String.serializer()), asset("categoryNames.ne.json"))

    private fun asset(name: String) = context.assets.open("texts/$name").bufferedReader().use { it.readText() }
}

val LocalShop = staticCompositionLocalOf<ShopContainer> { error("No shop") }

private fun shopClient() = OkHttpClient.Builder()
    .connectTimeout(CONNECT_SECONDS, TimeUnit.SECONDS)
    .readTimeout(ANSWER_SECONDS, TimeUnit.SECONDS)
    .addInterceptor { chain ->
        val agent = "Cartmandu/${BuildConfig.VERSION_NAME} Android/${Build.VERSION.SDK_INT}"
        chain.proceed(chain.request().newBuilder().header("User-Agent", agent).build())
    }
    .build()

class CartmanduApp : Application(), SingletonImageLoader.Factory {
    val shop by lazy { ShopContainer(this) }

    override fun newImageLoader(context: PlatformContext): ImageLoader = ImageLoader.Builder(context)
        .components { add(OkHttpNetworkFetcherFactory(callFactory = { shop.http })) }
        .memoryCache { MemoryCache.Builder().maxSizePercent(context, PHOTO_SHARE_OF_RAM).build() }
        .diskCache {
            DiskCache.Builder().directory(cacheDir.resolve("photos")).maxSizeBytes(PHOTOS_ON_DISK).build()
        }
        .crossfade(PHOTO_FADE_MS)
        .build()
}
