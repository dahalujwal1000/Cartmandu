package com.cartmandu.shop.ui

import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivity
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.core.util.Consumer
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navDeepLink
import androidx.navigation.toRoute
import com.cartmandu.shop.LocalShop
import com.cartmandu.shop.ShopContainer
import com.cartmandu.shop.ui.account.AccountScreen
import com.cartmandu.shop.ui.account.ComesNext
import com.cartmandu.shop.ui.browse.CategoriesModel
import com.cartmandu.shop.ui.browse.CategoriesScreen
import com.cartmandu.shop.ui.browse.DealsModel
import com.cartmandu.shop.ui.browse.DealsScreen
import com.cartmandu.shop.ui.browse.ProductsModel
import com.cartmandu.shop.ui.browse.ProductsScreen
import com.cartmandu.shop.ui.browse.SaleModel
import com.cartmandu.shop.ui.browse.SaleScreen
import com.cartmandu.shop.ui.home.HomeModel
import com.cartmandu.shop.ui.home.HomeScreen
import com.cartmandu.shop.ui.parts.LocalBottomSpace
import com.cartmandu.shop.ui.parts.LocalToTop
import com.cartmandu.shop.ui.product.ProductModel
import com.cartmandu.shop.ui.product.ProductScreen
import com.cartmandu.shop.ui.search.SearchModel
import com.cartmandu.shop.ui.search.SearchScreen
import com.cartmandu.shop.ui.theme.Colours
import com.cartmandu.shop.ui.theme.Icons
import com.cartmandu.shop.ui.theme.LocalTexts
import kotlinx.coroutines.flow.MutableSharedFlow

/** All screens, and the tabs over them. */
@Composable
fun AppFrame(nav: NavHostController = rememberNavController()) {
    val shop = LocalShop.current
    val entry by nav.currentBackStackEntryAsState()
    var tab by rememberSaveable { mutableStateOf(Tab.HOME) }
    LaunchedEffect(entry) { tabOf(entry)?.let { tab = it } }
    val tabsShown = entry?.destination?.let { !it.hasRoute<Route.Product>() && !it.hasRoute<Route.Search>() } ?: true
    val space = TAB_BAR_HEIGHT + WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding()

    val toTop = remember { MutableSharedFlow<Unit>(extraBufferCapacity = 1) }
    fun choose(chosen: Tab) {
        val here = nav.currentDestination?.hasRoute(chosen.route::class) == true
        if (here) toTop.tryEmit(Unit) else open(nav, chosen, again = chosen == tab)
    }

    LinksWhileOpen(nav)
    CompositionLocalProvider(LocalBottomSpace provides space, LocalToTop provides toTop) {
        Box(Modifier.fillMaxSize().background(Colours.cream)) {
            Screens(nav, shop)
            AnimatedVisibility(
                visible = tabsShown,
                enter = slideInVertically(slide()) { it },
                exit = slideOutVertically(slide()) { it },
                modifier = Modifier.align(Alignment.BottomCenter),
            ) { TabBar(tab, ::choose) }
        }
    }
}

/** At the start NavHost takes the link itself; one that comes later is ours to open. */
@Composable
private fun LinksWhileOpen(nav: NavHostController) {
    val activity = LocalActivity.current as? ComponentActivity ?: return
    DisposableEffect(activity, nav) {
        val listener = Consumer<Intent> { intent -> intent.data?.let { openLink(nav, it) } }
        activity.addOnNewIntentListener(listener)
        onDispose { activity.removeOnNewIntentListener(listener) }
    }
}

fun openLink(nav: NavHostController, link: Uri) {
    if (nav.graph.hasDeepLink(link)) nav.navigate(link)
}

fun tabOf(entry: NavBackStackEntry?): Tab? =
    entry?.destination?.let { here -> Tab.entries.firstOrNull { here.hasRoute(it.route::class) } }

/** Every tab remembers where the buyer was in it. Its own button leads back to its first screen. */
private fun open(nav: NavHostController, tab: Tab, again: Boolean) {
    if (again && nav.popBackStack(tab.route, inclusive = false)) return
    nav.navigate(tab.route) {
        popUpTo(nav.graph.findStartDestination().id) { saveState = !again }
        launchSingleTop = true
        restoreState = !again
    }
}

@Composable
private fun Screens(nav: NavHostController, shop: ShopContainer) {
    val go: Go = { route ->
        nav.navigate(route) {
            // From the search a result takes its place: Back leads to where the search was opened.
            if (nav.currentDestination?.hasRoute<Route.Search>() == true) popUpTo<Route.Search> { inclusive = true }
        }
    }
    val back: () -> Unit = { nav.popBackStack() }
    NavHost(
        navController = nav,
        startDestination = Route.Home,
        enterTransition = { comeOver() },
        exitTransition = { goUnder() },
        popEnterTransition = { comeBack() },
        popExitTransition = { leave() },
    ) {
        tabs(shop, go)
        lists(shop, go, back)
        composable<Route.Product>(
            deepLinks = listOf(navDeepLink<Route.Product>(basePath = "${shop.api.shop}/products")),
        ) {
            val route = it.toRoute<Route.Product>()
            ProductScreen(viewModel { ProductModel(shop, route) }, go, back)
        }
        composable<Route.Search> {
            val route = it.toRoute<Route.Search>()
            SearchScreen(viewModel { SearchModel(shop, route.q) }, go, back)
        }
    }
}

private fun NavGraphBuilder.tabs(shop: ShopContainer, go: Go) {
    composable<Route.Home> { HomeScreen(viewModel { HomeModel(shop) }, go) }
    composable<Route.Categories>(
        deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/categories" }),
    ) { CategoriesScreen(viewModel { CategoriesModel(shop) }, go) }
    composable<Route.Cart> { ComesNext(LocalTexts.current("shopUI.cart"), Icons.cart, "/cart") }
    composable<Route.Orders> { ComesNext(LocalTexts.current("nav.orders"), Icons.box, "/orders") }
    composable<Route.Account> { AccountScreen() }
}

private fun NavGraphBuilder.lists(shop: ShopContainer, go: Go, back: () -> Unit) {
    composable<Route.Products>(
        deepLinks = listOf(
            navDeepLink<Route.Products>(basePath = "${shop.api.shop}/products"),
            navDeepLink { uriPattern = "${shop.api.shop}/c/{category}" },
        ),
    ) {
        val route = it.toRoute<Route.Products>()
        ProductsScreen(viewModel { ProductsModel(shop, route) }, go, back)
    }
    composable<Route.Deals>(deepLinks = listOf(navDeepLink { uriPattern = "${shop.api.shop}/deals" })) {
        DealsScreen(viewModel { DealsModel(shop) }, go, back)
    }
    composable<Route.Sale>(deepLinks = listOf(navDeepLink<Route.Sale>(basePath = "${shop.api.shop}/sale"))) {
        val route = it.toRoute<Route.Sale>()
        SaleScreen(viewModel { SaleModel(shop, route.slug) }, go, back)
    }
}
