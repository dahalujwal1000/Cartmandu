import java.util.Properties

plugins {
    id("com.android.application") version "9.5.3"
}

/** The live shop. The app shows it and nothing else; a new address needs a new version of the app. */
val shop = "https://web-production-dbe50a69.up.railway.app"

/** The throwaway shop of a developer, on their own computer (adb reverse tcp:5184 tcp:5184). */
val testShop = "http://localhost:5184"

/** The release key's SHA-256. The shop publishes the same one in /.well-known/assetlinks.json. */
val releaseFingerprint = "F1:23:BF:F4:77:87:59:1F:6A:C4:E3:6D:D9:CF:3B:85:81:30:6E:20:6D:1B:46:2B:FD:37:0C:CB:64:CA:FB:CA"

/** Where the release key and its password are: never in this repository (docs/android.md). */
val signingFile =
    file(System.getenv("CARTMANDU_ANDROID_SIGNING") ?: "${System.getProperty("user.home")}/.local/share/cartmandu/android/signing.properties")

android {
    namespace = "com.cartmandu.shop"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.cartmandu.shop"
        minSdk = 24
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        resValue("string", "shop_url", "$shop/")
        resValue("string", "shop_host", shop.substringAfter("://"))
    }

    buildFeatures {
        resValues = true
    }

    signingConfigs {
        if (signingFile.exists()) {
            val signing = Properties().apply { signingFile.inputStream().use(::load) }
            create("release") {
                storeFile = file(signing.getProperty("storeFile"))
                storePassword = signing.getProperty("storePassword")
                keyAlias = signing.getProperty("keyAlias")
                keyPassword = signing.getProperty("storePassword")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".test"
            resValue("string", "shop_url", "$testShop/")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }
}

dependencies {
    // Shows a website as an app, with the phone's own Chrome (a "Trusted Web Activity").
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}

/** Without the key the release would be built unsigned, and no phone installs that. */
tasks.matching { it.name == "assembleRelease" }.configureEach {
    val file = signingFile
    doFirst {
        check(file.exists()) { "No release key at $file. See docs/android.md." }
    }
}
