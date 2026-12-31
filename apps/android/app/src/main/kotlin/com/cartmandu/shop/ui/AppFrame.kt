package com.cartmandu.shop.ui

import android.net.Uri
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.spring
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.createSavedStateHandle
import androidx.lifecycle.viewmodel.CreationExtras
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navDeepLink
import androidx.navigation.toRoute
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.data.ProductQuery
import com.cartmandu.shop.texts.Texts
import com.cartmandu.shop.ui.account.AboutScreen
import com.cartmandu.shop.ui.account.AccountScreen
import com.cartmandu.shop.ui.account.AddressBookModel
import com.cartmandu.shop.ui.account.AddressBookScreen
import com.cartmandu.shop.ui.account.AddressEditModel
import com.cartmandu.shop.ui.account.AddressEditScreen
import com.cartmandu.shop.ui.account.DetailsModel
import com.cartmandu.shop.ui.account.DetailsScreen
import com.cartmandu.shop.ui.account.LicencesScreen
import com.cartmandu.shop.ui.account.NewsSettingsModel
import com.cartmandu.shop.ui.account.NewsSettingsScreen
import com.cartmandu.shop.ui.account.PasswordModel
import com.cartmandu.shop.ui.account.PasswordScreen
import com.cartmandu.shop.ui.account.SignInModel
import com.cartmandu.shop.ui.account.SignInScreen
import com.cartmandu.shop.ui.browse.CategoriesModel
import com.cartmandu.shop.ui.browse.CategoriesScreen
import com.cartmandu.shop.ui.browse.DealsModel
import com.cartmandu.shop.ui.browse.DealsScreen
import com.cartmandu.shop.ui.browse.ProductsModel
import com.cartmandu.shop.ui.browse.ProductsScreen
import com.cartmandu.shop.ui.browse.SaleModel
import com.cartmandu.shop.ui.browse.SaleScreen
import com.cartmandu.shop.ui.cart.CartModel
import com.cartmandu.shop.ui.cart.CartScreen
import com.cartmandu.shop.ui.chat.TalkModel
import com.cartmandu.shop.ui.chat.TalkScreen
import com.cartmandu.shop.ui.chat.TalksModel
import com.cartmandu.shop.ui.chat.TalksScreen
import com.cartmandu.shop.ui.checkout.CheckoutModel
import com.cartmandu.shop.ui.checkout.CheckoutScreen
import com.cartmandu.shop.ui.checkout.ThanksScreen
import com.cartmandu.shop.ui.home.HomeModel
import com.cartmandu.shop.ui.home.HomeScreen
import com.cartmandu.shop.ui.news.NewsModel
import com.cartmandu.shop.ui.news.NewsScreen
import com.cartmandu.shop.ui.orders.OrderModel
import com.cartmandu.shop.ui.orders.OrderScreen
import com.cartmandu.shop.ui.orders.OrdersModel
import com.cartmandu.shop.ui.orders.OrdersScreen
import com.cartmandu.shop.ui.orders.PaperModel
import com.cartmandu.shop.ui.orders.PaperScreen
import com.cartmandu.shop.ui.orders.TrackModel
import com.cartmandu.shop.ui.orders.TrackScreen
import com.cartmandu.shop.ui.orders.giftPaper
import com.cartmandu.shop.ui.orders.receiptPaper
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.LocalNotices
import com.cartmandu.shop.ui.parts.LocalToTop
import com.cartmandu.shop.ui.parts.Locked
import com.cartmandu.shop.ui.parts.NoticePlace
import com.cartmandu.shop.ui.parts.Notices
import com.cartmandu.shop.ui.parts.UnderStrip
import com.cartmandu.shop.ui.parts.WatchLock
import com.cartmandu.shop.ui.parts.WhileShown
import com.cartmandu.shop.ui.parts.isOffline
import com.cartmandu.shop.ui.product.ProductModel
import com.cartmandu.shop.ui.product.ProductScreen
import com.cartmandu.shop.ui.questions.QuestionsModel
import com.cartmandu.shop.ui.questions.QuestionsScreen
import com.cartmandu.shop.ui.reviews.ReviewModel
import com.cartmandu.shop.ui.reviews.ReviewScreen
import com.cartmandu.shop.ui.search.SearchModel
import com.cartmandu.shop.ui.search.SearchScreen
import com.cartmandu.shop.ui.seller.SellerModel
import com.cartmandu.shop.ui.seller.SellerScreen
import com.cartmandu.shop.ui.theme.LocalTexts
import com.cartmandu.shop.ui.wishlist.WishlistModel
import com.cartmandu.shop.ui.wishlist.WishlistScreen
import kotlinx.coroutines.channels.ReceiveChannel
import kotlinx.coroutines.flow.MutableSharedFlow

/** Screens that take the whole phone: one thing to do, with its own button at the bottom. */
private val WITHOUT_TABS = listOf(
    Route.Product::class,
    Route.Search::class,
    Route.CartNow::class,
    Route.Checkout::class,
    Route.Thanks::class,
    Route.SignIn::class,
    Route.Details::class,
    Route.Password::class,
    Route.AddressEdit::class,
    Route.NewsSettings::class,
    Route.Review::class,
    Route.Talk::class,
    Route.NewTalk::class,
)

/** All screens, and the tabs over them. */
@Composable
fun AppFrame(links: ReceiveChannel<Uri>, nav: NavHostController = rememberNavController(), pages: Pages = rememberPages()) {
    val shop = LocalShop.current
    val entry by nav.currentBackStackEntryAsState()
    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    LaunchedEffect(entry) { tabOf(entry)?.let { tab = it } }
    val tabsShown = entry?.destination?.let { here -> WITHOUT_TABS.none { here.hasRoute(it) } } ?: true
    val notices = rememberNotices()
    val space = TAB_BAR_HEIGHT + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    val toTop = remember { MutableSharedFlow<Unit>(extraBufferCapacity = 1) }
    fun choose(chosen: Tab) {
        val here = nav.currentDestination?.hasRoute(chosen.route::class) == true
        if (here) toTop.tryEmit(Unit) else open(nav, chosen, again = chosen == tab)
        // It may open in the middle, at a page that doesn't say which tab it is in.
        tab = chosen
    }

    if (shop.tooOld) {
        UpdateScreen()
        return
    }
    SayNewVersion(notices) { nav.navigate(Route.About) }
    // At the start NavHost takes the link itself; one that comes later is ours to open.
    LaunchedEffect(nav, links) { for (link in links) openLink(nav, link) }
    // Every time that the app is in front again, and when the account opens.
    WhileShown(tab == Tab.ACCOUNT) { shop.news.look(); shop.talks.look() }
    WatchLock(shop.lock)
    val offline = isOffline(shop.net)
    CompositionLocalProvider(LocalBottomSpace provides space, LocalToTop provides toTop, LocalNotices provides notices) {
        UnderStrip(offline) {
            Screens(nav, pages, shop)
            AnimatedVisibility(
                visible = tabsShown,
                enter = slideInVertically(spring(stiffness = STIFFNESS)) { it },
                exit = slideOutVertically(spring(stiffness = STIFFNESS)) { it },
                modifier = Modifier.align(Alignment.BottomCenter),
            ) { TabBar(tab, shop.news.unread + shop.talks.unread, ::choose) }
            NoticePlace(notices, Modifier.align(Alignment.BottomCenter).padding(bottom = maxOf(space, notices.bar) + 6.dp).imePadding())
        }
    }
}

fun openLink(nav: NavHostController, link: Uri) {
    if (nav.graph.hasDeepLink(link)) nav.navigate(link)
}

fun tabOf(entry: NavBackStackEntry?): Tab? =
    entry?.destination?.let { here -> Tab.entries.firstOrNull { here.hasRoute(it.route::class) } }

/** Every tab remembers where the buyer was in it. Its own button leads back to its first screen. Home lies
 *  under all others: navigate() would bring back the page that a link has opened over it. */
private fun open(nav: NavHostController, tab: Tab, again: Boolean) {
    if ((again || tab == Tab.HOME) && nav.popBackStack(tab.route, inclusive = false, saveState = !again)) return
    nav.navigate(tab.route) {
        popUpTo(nav.graph.findStartDestination().id) { saveState = !again }
        launchSingleTop = true
        restoreState = !again
    }
}

@Composable
private fun Screens(nav: NavHostController, pages: Pages, shop: ShopContainer) {
    val wanted = nav.currentBackStackEntryAsState().value?.id
    SideEffect {
        pages.wanted = wanted
        pages.close = { nav.popBackStack() }
    }
    pages.Settle()
    val go: Go = go@{ route ->
        // A tab is not one more page on top: it starts at its first screen.
        Tab.entries.firstOrNull { it.route == route }?.let { return@go open(nav, it, again = true) }
        nav.navigate(route) {
            // From the search a result takes its place: Back leads to where the search was opened.
            if (nav.currentDestination?.hasRoute<Route.Search>() == true) popUpTo<Route.Search> { inclusive = true }
        }
        pages.tapped?.let { nav.currentBackStackEntry?.ticket = it }
    }
    // A page closes only itself: a second tap, or an answer that comes while it is leaving, must not
    // close the one behind it as well.
    val back: Back = { page ->
        {
            val coming = pages.coming
            if (nav.currentBackStackEntry?.id == page.id) if (coming != null) coming.turn() else nav.popBackStack()
        }
    }
    CompositionLocalProvider(LocalGo provides go, LocalPages provides pages) {
        NavHost(
            navController = nav,
            startDestination = Route.Home,
            enterTransition = { comeOver(pages) },
            exitTransition = { goUnder() },
            popEnterTransition = { comeBack(pages) },
            popExitTransition = { leave() },
            predictivePopEnterTransition = { comeBackSwiped(pages) },
            predictivePopExitTransition = { leaveSwiped() },
        ) {
            tabs(shop, go)
            lists(shop, go, back)
            sellers(shop, go, back)
            buying(shop, nav, go, back)
            own(shop, go, back)
            account(shop, go, back)
            page<Route.Product>(
                deepLinks = listOf(navDeepLink<Route.Product>(basePath = "${shop.api.shop}/products")),
            ) {
                val route = it.toRoute<Route.Product>()
                ProductScreen(viewModel { ProductModel(shop, createSavedStateHandle(), route) }, go, back(it))
            }
            page<Route.Search> {
                val route = it.toRoute<Route.Search>()
                SearchScreen(viewModel { SearchModel(shop, createSavedStateHandle(), route.q) }, go, back(it))
            }
        }
        BackWhileComing(pages)
    }
}

/** How the given page closes. */
private typealias Back = (NavBackStackEntry) -> () -> Unit

private fun NavGraphBuilder.tabs(shop: ShopContainer, go: Go) {
    page<Route.Home> { HomeScreen(viewModel { HomeModel(shop, createSavedStateHandle()) }, go) }
    page<Route.Categories>(
        deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/categories" }),
    ) { CategoriesScreen(viewModel { CategoriesModel(shop) }, go) }
    page<Route.Cart> { CartScreen(viewModel { CartModel(shop) }, go) }
    page<Route.Account> { Locked { AccountScreen(go) } }
}

private fun NavGraphBuilder.lists(shop: ShopContainer, go: Go, back: Back) {
    page<Route.Products>(
        deepLinks = listOf(
            navDeepLink<Route.Products>(basePath = "${shop.api.shop}/products"),
            navDeepLink { uriPattern = "${shop.api.shop}/c/{category}" },
        ),
    ) {
        val route = it.toRoute<Route.Products>()
        ProductsScreen(viewModel { ProductsModel(shop, createSavedStateHandle(), route) }, go, back(it))
    }
    page<Route.Deals>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/deals" })) {
        DealsScreen(viewModel { DealsModel(shop, createSavedStateHandle()) }, go, back(it))
    }
    page<Route.Sale>(deepLinks = listOf(navDeepLink<Route.Sale>(basePath = "${shop.api.shop}/sale"))) {
        val route = it.toRoute<Route.Sale>()
        SaleScreen(viewModel { SaleModel(shop, route.slug) }, go, back(it))
    }
}

private fun NavGraphBuilder.sellers(shop: ShopContainer, go: Go, back: Back) {
    page<Route.Seller>(deepLinks = listOf(navDeepLink<Route.Seller>(basePath = "${shop.api.shop}/shops"))) {
        val route = it.toRoute<Route.Seller>()
        SellerScreen(viewModel { SellerModel(shop, route.slug) }, { slug -> productsOf(shop, slug) }, go, back(it))
    }
    page<Route.SellerOf> {
        val route = it.toRoute<Route.SellerOf>()
        val model = viewModel { SellerModel(shop) { shop.catalogue.sellerOf(route.seller, route.products) } }
        SellerScreen(model, { slug -> productsOf(shop, slug) }, go, back(it))
    }
}

@Composable
private fun productsOf(shop: ShopContainer, seller: String) =
    viewModel { ProductsModel(shop, createSavedStateHandle(), ProductQuery(seller = seller)) }

private fun NavGraphBuilder.buying(shop: ShopContainer, nav: NavHostController, go: Go, back: Back) {
    page<Route.CartNow> {
        // There are no tabs below it.
        CompositionLocalProvider(LocalBottomSpace provides 0.dp) { CartScreen(viewModel { CartModel(shop) }, go, back(it)) }
    }
    page<Route.Checkout> {
        // It shows where the buyer lives.
        Own(shop, back(it)) {
            val model = viewModel { CheckoutModel(shop, createSavedStateHandle()) }
            CheckoutScreen(model, go, back(it)) { order ->
                // Back must not lead to an order that is already placed.
                val parcels = model.quote?.shipments.orEmpty()
                val thanks = Route.Thanks(
                    order.orders.map { it.number },
                    parcels.minOfOrNull { it.earliestDate },
                    parcels.maxOfOrNull { it.latestDate },
                    model.quote?.address?.pickupPoint?.name,
                )
                nav.navigate(thanks) {
                    popUpTo<Route.Checkout> { inclusive = true }
                }
            }
        }
    }
    page<Route.Thanks> { ThanksScreen(it.toRoute(), go) }
    page<Route.SignIn> {
        SignInScreen(viewModel { SignInModel(shop, createSavedStateHandle()) }, it.toRoute<Route.SignIn>().save, back(it))
    }
}

private fun NavGraphBuilder.own(shop: ShopContainer, go: Go, back: Back) {
    page<Route.Orders>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/orders" })) {
        Own(shop) { OrdersScreen(own(shop) { OrdersModel(shop, createSavedStateHandle()) }, go) }
    }
    page<Route.Order>(deepLinks = listOf(navDeepLink<Route.Order>(basePath = "${shop.api.shop}/orders"))) {
        val route = it.toRoute<Route.Order>()
        Own(shop, back(it)) { OrderScreen(own(shop) { OrderModel(shop, createSavedStateHandle(), route.id) }, go, back(it)) }
    }
    page<Route.Receipt> {
        val id = it.toRoute<Route.Receipt>().order
        val ask = suspend { shop.orders.receipt(id).let { got -> { t: Texts -> receiptPaper(got, t) } } }
        Own(shop, back(it)) { PaperScreen(own(shop) { PaperModel(ask) }, LocalTexts.current("app.receipt"), back(it)) }
    }
    page<Route.GiftSlip> {
        val id = it.toRoute<Route.GiftSlip>().order
        val ask = suspend { shop.orders.giftSlip(id).let { got -> { t: Texts -> giftPaper(got, t) } } }
        Own(shop, back(it)) { PaperScreen(own(shop) { PaperModel(ask) }, LocalTexts.current("app.giftSlip"), back(it)) }
    }
    page<Route.Review> {
        val route = it.toRoute<Route.Review>()
        Own(shop, back(it)) { ReviewScreen(own(shop) { ReviewModel(shop, createSavedStateHandle(), route.slug) }, route, go, back(it)) }
    }
    page<Route.Questions> {
        val route = it.toRoute<Route.Questions>()
        QuestionsScreen(viewModel { QuestionsModel(shop, createSavedStateHandle(), route.slug) }, route, go, back(it))
    }
    page<Route.Wishlist>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/wishlist" })) {
        Own(shop, back(it)) { WishlistScreen(own(shop) { WishlistModel(shop) }, go, back(it)) }
    }
    page<Route.News>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/notifications" })) {
        Own(shop, back(it)) { NewsScreen(own(shop) { NewsModel(shop, createSavedStateHandle()) }, go, back(it)) }
    }
    page<Route.Talks>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/messages" })) {
        Own(shop, back(it)) { TalksScreen(own(shop) { TalksModel(shop) }, go, back(it)) }
    }
    page<Route.Talk>(deepLinks = listOf(navDeepLink<Route.Talk>(basePath = "${shop.api.shop}/messages"))) {
        val route = it.toRoute<Route.Talk>()
        Own(shop, back(it)) { TalkScreen(own(shop) { TalkModel(shop, route) }, name = null, go, back(it)) }
    }
    page<Route.NewTalk> {
        val route = it.toRoute<Route.NewTalk>()
        Own(shop, back(it)) { TalkScreen(own(shop) { TalkModel(shop, route) }, route.name, go, back(it)) }
    }
    page<Route.Track>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/track" })) {
        TrackScreen(viewModel { TrackModel(shop, createSavedStateHandle()) }, go, back(it))
    }
}

/** What a buyer can change about their account. */
private fun NavGraphBuilder.account(shop: ShopContainer, go: Go, back: Back) {
    page<Route.Details> {
        Own(shop, back(it)) { DetailsScreen(own(shop) { DetailsModel(shop, createSavedStateHandle()) }, go, back(it)) }
    }
    page<Route.Password> { Own(shop, back(it)) { PasswordScreen(own(shop) { PasswordModel(shop) }, go, back(it)) } }
    page<Route.NewsSettings> {
        Own(shop, back(it)) { NewsSettingsScreen(own(shop) { NewsSettingsModel(shop) }, go, back(it)) }
    }
    page<Route.Addresses> {
        Own(shop, back(it)) { AddressBookScreen(own(shop) { AddressBookModel(shop) }, go, back(it)) }
    }
    page<Route.AddressEdit> {
        val route = it.toRoute<Route.AddressEdit>()
        Own(shop, back(it)) {
            AddressEditScreen(own(shop) { AddressEditModel(shop, route, createSavedStateHandle()) }, go, back(it))
        }
    }
    page<Route.About> { AboutScreen(go, back(it)) }
    page<Route.Licences> { LicencesScreen(back(it)) }
}

/** A screen with somebody's own things: once the phone knows who is there, and behind their lock. The
 *  next person's starts anew, also where the last one has typed something. */
@Composable
private fun Own(shop: ShopContainer, onBack: (() -> Unit)? = null, screen: @Composable () -> Unit) {
    if (shop.session.known) key(shop.session.turn) { Locked(onBack, screen) }
}

/** For screens with somebody's own things. They stay in the memory of a tab when that person signs
 *  out, so the next one gets a new model and never sees what was there. */
@Composable
private inline fun <reified M : ViewModel> own(shop: ShopContainer, noinline make: CreationExtras.() -> M): M =
    viewModel(key = "person ${shop.session.turn}") { make() }

@Composable
private fun rememberNotices(): Notices {
    val scope = rememberCoroutineScope()
    return remember { Notices(scope) }
}
