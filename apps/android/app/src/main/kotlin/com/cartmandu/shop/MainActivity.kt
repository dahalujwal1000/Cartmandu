package com.cartmandu.shop

import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.biometric.AuthenticationRequest.Biometric.Fallback.DeviceCredential
import androidx.biometric.AuthenticationRequest.Biometric.Strength.Class2
import androidx.biometric.AuthenticationRequest.Companion.biometricRequest
import androidx.biometric.registerForAuthenticationResult
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.cartmandu.shop.ui.AppFrame
import com.cartmandu.shop.ui.parts.LocalAsk
import com.cartmandu.shop.ui.theme.ShopTheme
import kotlinx.coroutines.channels.Channel

/** The only window of the app. All screens are drawn in it (ui/AppFrame.kt). */
class MainActivity : ComponentActivity() {
    /** Links tapped after the start. One can come before the first picture is drawn, when Android had
     *  closed the app in the background, so they wait here. */
    private val links = Channel<Uri>(Channel.CONFLATED)

    private var onRight: (() -> Unit)? = null
    private val owner = registerForAuthenticationResult { answer ->
        if (answer.isSuccess()) onRight?.invoke()
        onRight = null
    }

    /** The phone's own window, with the PIN as the other way. */
    private fun ask(words: String, onRight: () -> Unit) {
        this.onRight = onRight
        owner.launch(biometricRequest(words, DeviceCredential) { setMinStrength(Class2) })
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)
        // White signs on the navy bar at the top, dark ones on the white tabs at the bottom.
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        addOnNewIntentListener { intent -> intent.data?.let(links::trySend) }
        val shop = (application as CartmanduApp).shop
        setContent {
            val language = shop.prefs.language
            val texts = remember(language) { shop.texts(language) }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                // The list of open apps shows no picture of what is locked.
                LaunchedEffect(shop.lock.on) { setRecentsScreenshotEnabled(!shop.lock.on) }
            }
            CompositionLocalProvider(LocalShop provides shop, LocalAsk provides ::ask) {
                ShopTheme(texts) { AppFrame(links) }
            }
        }
    }
}
