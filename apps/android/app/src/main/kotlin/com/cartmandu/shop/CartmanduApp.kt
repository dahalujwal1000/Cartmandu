package com.cartmandu.shop

import android.app.Application
import android.app.KeyguardManager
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
import com.cartmandu.shop.data.AccountDesk
import com.cartmandu.shop.data.Api
import com.cartmandu.shop.data.CartKeeper
import com.cartmandu.shop.data.Catalogue
import com.cartmandu.shop.data.Checkout
import com.cartmandu.shop.data.Courier
import com.cartmandu.shop.data.DOOR
import com.cartmandu.shop.data.DeliveryTerms
import com.cartmandu.shop.data.Firebase
import com.cartmandu.shop.data.Glimpse
import com.cartmandu.shop.data.GoogleConfig
import com.cartmandu.shop.data.GoogleWindow
import com.cartmandu.shop.data.Installer
import com.cartmandu.shop.data.Loader
import com.cartmandu.shop.data.Lock
import com.cartmandu.shop.data.Net
import com.cartmandu.shop.data.NewsDesk
import com.cartmandu.shop.data.OrderDesk
import com.cartmandu.shop.data.Pass
import com.cartmandu.shop.data.PhoneInstaller
import com.cartmandu.shop.data.PhoneMessage
import com.cartmandu.shop.data.PhoneNews
import com.cartmandu.shop.data.PhonePhotos
import com.cartmandu.shop.data.PhonesGoogle
import com.cartmandu.shop.data.PhotoDesk
import com.cartmandu.shop.data.PhotoReader
import com.cartmandu.shop.data.Policies
import com.cartmandu.shop.data.Prefs
import com.cartmandu.shop.data.QuestionDesk
import com.cartmandu.shop.data.ReviewDesk
import com.cartmandu.shop.data.Session
import com.cartmandu.shop.data.Shelf
import com.cartmandu.shop.data.TalkDesk
import com.cartmandu.shop.data.TokenBox
import com.cartmandu.shop.data.Updater
import com.cartmandu.shop.data.Vault
import com.cartmandu.shop.data.WishKeeper
import com.cartmandu.shop.data.readShopFor
import com.cartmandu.shop.data.value
import com.cartmandu.shop.rules.Language
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.texts.readWords
import com.cartmandu.shop.ui.news.PhoneNotes
import com.cartmandu.shop.ui.theme.CategoryIcons
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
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
    vault: Vault = Vault(context),
    val scope: CoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate),
    val google: GoogleWindow = PhonesGoogle(context),
    courier: Courier = Firebase(context),
    phonePhotos: PhotoReader = PhonePhotos(context),
    installer: Installer = PhoneInstaller(context),
) {
    private val box = TokenBox(vault)

    /** Only what is sent to the shop's server says who is asking, never a photo. The server never
     *  sends a request elsewhere, and if one did, the session must not go along. */
    private val signed = http.newBuilder().followRedirects(false)
        .addInterceptor(Pass(box, address, onOver = { session.over() })).build()

    val prefs = Prefs(context)
    val lock = Lock(prefs, { context.getSystemService(KeyguardManager::class.java).isDeviceSecure })
    val shelf = Shelf(context.cacheDir.resolve("pages"), vault)
    val net = Net(context, onBack = { scope.launch { catchUp() } }, onDoubt = { scope.launch { knock() } })
    val api = Api(signed, address, shelf, net)
    val catalogue = Catalogue(api)
    val cart = CartKeeper(api, box, scope)

    /** Delivery of what is in the cart to the chosen district. */
    val cartDelivery by lazy { DeliveryTerms(scope, this) { cart.state.value?.items.orEmpty().map { it.offerId } } }
    val checkout = Checkout(api)
    val orders = OrderDesk(api, box)
    val photos = PhotoDesk(api, phonePhotos)
    val reviews = ReviewDesk(api)
    val questions = QuestionDesk(api)
    val wishes = WishKeeper(api, scope)
    val news = NewsDesk(api, scope)
    val talks = TalkDesk(api, scope)
    val phoneNews = PhoneNews(courier, PhoneNotes(context, address) { texts(prefs.language) }, prefs, api, scope)
    val session: Session = Session(
        api,
        box,
        vault,
        prefs,
        scope,
        // What somebody read is not for the next one on this phone.
        makeWay = { user -> withContext(Dispatchers.IO) { shelf.belongsTo(user?.id) } },
    ) { user ->
        // Nor what they looked for and looked at.
        if (user == null) {
            prefs.forgetPerson()
            lock.set(false)
            scope.launch { google.forget() }
        }
        cart.startOver()
        wishes.startOver(signedIn = user != null)
        news.startOver(signedIn = user != null)
        talks.startOver(signedIn = user != null)
        phoneNews.startOver(signedIn = user != null)
    }

    val account = AccountDesk(api, session)
    val updater = Updater(http, address, installer, scope)

    /** The card that was tapped last. */
    var glimpse: Glimpse? = null

    /** The shop can say that this version no longer works with it. Without an answer it does. */
    private val policies: Loader<Policies> = Loader(scope) { api.get(Policies.serializer(), DOOR) }
    val rules: Policies get() = policies.value ?: Policies()

    /** The shop has said that its links for a new password reach nobody. Without an answer nobody knows. */
    val noNewPassword: Boolean get() = policies.value?.passwordReset == false
    val tooOld: Boolean get() = rules.appOldestVersion > BuildConfig.VERSION_CODE

    /** The number of a newer version of the app, if there is one. */
    val newerApp: Int? get() = rules.appNewestVersion.takeIf { it > BuildConfig.VERSION_CODE }

    private val googleConfig = Loader(scope) { api.get(GoogleConfig.serializer(), "/auth/google/config") }

    /** Null while the shop hasn't set up Google for the app. */
    val googleClient: String? get() = googleConfig.value?.takeIf { it.android }?.clientId

    /** From the shop, maybe while the app was closed: then the phone first has to look who is signed in. */
    suspend fun messageArrived(data: Map<String, String>) {
        started.join()
        phoneNews.arrived(PhoneMessage.of(data) ?: return, secret = lock.on)
        news.look()
    }

    /** Asks for something small, to hear whether the shop is there again. */
    fun knock() = policies.lookAgain()

    private fun catchUp() {
        cart.load()
        if (session.user == null) return
        wishes.lookAgain()
        news.look()
        talks.look()
    }

    private val started: Job

    init {
        policies.load()
        googleConfig.load()
        cart.load()
        started = session.start()
    }

    private val english by lazy { words(Language.EN) }
    private val districts by lazy { names("districtNames.ne") }
    private val shortNames by lazy { names("categoryShort") }
    val categoryIcons by lazy { CategoryIcons(asset("categoryIcons.json")) }
    val shopFor by lazy { readShopFor(asset("shopFor.json")) }

    fun texts(language: Language): Texts = when (language) {
        Language.EN -> Texts(language, english, english, districts = districts, shortNames = shortNames)
        Language.NE -> Texts(language, words(language), english, names("categoryNames.ne"), districts, shortNames)
    }

    private fun words(language: Language) =
        readWords(asset("${language.code}.json"), asset("app.${language.code}.json"))

    private fun names(file: String): Map<String, String> =
        Json.decodeFromString(MapSerializer(String.serializer(), String.serializer()), asset("$file.json"))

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
