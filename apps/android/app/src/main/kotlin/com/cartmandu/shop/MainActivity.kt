package com.cartmandu.shop

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.cartmandu.shop.ui.AppFrame
import com.cartmandu.shop.ui.theme.ShopTheme

/** The only window of the app. All screens are drawn in it (ui/AppFrame.kt). */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        // White signs on the navy bar at the top, dark ones on the white tabs at the bottom.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        val shop = (application as CartmanduApp).shop
        setContent {
            val language = shop.prefs.language
            val texts = remember(language) { shop.texts(language) }
            CompositionLocalProvider(LocalShop provides shop) { ShopTheme(texts) { AppFrame() } }
        }
    }
}
