import java.util.Properties

plugins {
    id("com.android.application") version "9.5.3"
    id("org.jetbrains.kotlin.plugin.compose") version "2.5.0"
    id("org.jetbrains.kotlin.plugin.serialization") version "2.5.0"
}

/** The live shop, where the app gets its data. A new address needs a new version of the app. */
val shop = "https://cartmandu.up.railway.app"

/** The throwaway shop of a developer, on their own computer (adb reverse tcp:5184 tcp:5184). */
val testShop = "http://localhost:5184"

/** The release key's SHA-256. The shop publishes the same one in /.well-known/assetlinks.json. */
val releaseFingerprint = "F1:23:BF:F4:77:87:59:1F:6A:C4:E3:6D:D9:CF:3B:85:81:30:6E:20:6D:1B:46:2B:FD:37:0C:CB:64:CA:FB:CA"

/** Where the release key and its password are: never in this repository (docs/android.md). */
val signingFile = file(
    System.getenv("CARTMANDU_ANDROID_SIGNING")
        ?: "${System.getProperty("user.home")}/.local/share/cartmandu/android/signing.properties",
)

/** What the app needs to receive order messages, from the file that Firebase's console gives for it.
 *  Without that file the app is built without messages, and doesn't speak of them (docs/android.md). */
val firebaseFile = signingFile.resolveSibling("google-services.json")

@Suppress("UNCHECKED_CAST")
fun firebase(app: String): Map<String, String> {
    if (!firebaseFile.exists()) return emptyMap()
    val file = groovy.json.JsonSlurper().parse(firebaseFile) as Map<String, Any>
    val project = file["project_info"] as Map<String, String>
    val client = (file["client"] as List<Map<String, Any>>).firstOrNull {
        val info = it["client_info"] as Map<String, Any>
        (info["android_client_info"] as Map<String, String>)["package_name"] == app
    } ?: return emptyMap()
    return mapOf(
        "google_app_id" to (client["client_info"] as Map<String, String>).getValue("mobilesdk_app_id"),
        "google_api_key" to (client["api_key"] as List<Map<String, String>>).first().getValue("current_key"),
        "gcm_defaultSenderId" to project.getValue("project_number"),
        "project_id" to project.getValue("project_id"),
    )
}

android {
    namespace = "com.cartmandu.shop"
    compileSdk {
        version = release(37) { minorApiLevel = 1 }
    }

    defaultConfig {
        applicationId = "com.cartmandu.shop"
        minSdk = 24
        targetSdk = 36
        versionCode = 15
        versionName = "2.8.1"
        buildConfigField("String", "SHOP", "\"$shop\"")
        resValue("string", "shop_host", shop.substringAfter("://"))
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildFeatures {
        buildConfig = true
        compose = true
        resValues = true
    }

    compileOptions {
        // Dates (java.time) on Android 7, which doesn't have them yet.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    androidResources {
        // Words of the libraries, such as "Close sheet". The app has no other languages.
        localeFilters += listOf("en", "ne")
    }

    lint {
        warningsAsErrors = true
        // A new version somewhere else must not break the build of an old commit.
        disable += setOf("AndroidGradlePluginVersion", "GradleDependency", "NewerVersionAvailable", "OldTargetApi")
        // Only Google Play takes languages out of an app. Ours goes from hand to hand, with both inside.
        disable += "AppBundleLocaleChanges"
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        // Several classes at a time, with half of the computer.
        unitTests.all { it.maxParallelForks = (Runtime.getRuntime().availableProcessors() / 2).coerceIn(1, 4) }
    }

    packaging {
        resources.excludes += setOf("/META-INF/{AL2.0,LGPL2.1}", "DebugProbesKt.bin", "/kotlin/**")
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
            buildConfigField("String", "SHOP", "\"$testShop\"")
            firebase("com.cartmandu.shop.test").forEach { (name, value) -> resValue("string", name, value) }
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "rules.pro")
            signingConfig = signingConfigs.findByName("release")
            firebase("com.cartmandu.shop").forEach { (name, value) -> resValue("string", name, value) }
        }
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")

    val compose = platform("androidx.compose:compose-bom:2026.12.00")
    implementation(compose)
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation("androidx.biometric:biometric:1.4.0")
    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.credentials:credentials:1.6.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.6.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.11.1")
    implementation("androidx.navigation:navigation-compose:2.10.2")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.2.1")
    implementation("com.google.android.gms:play-services-base:18.9.0")
    implementation("com.google.firebase:firebase-messaging:26.0.3")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")
    implementation("io.coil-kt.coil3:coil-compose:3.7.0")
    implementation("io.coil-kt.coil3:coil-network-okhttp:3.7.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    testImplementation(compose)
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("androidx.test:core:1.7.0")
    testImplementation("com.squareup.okhttp3:mockwebserver3:5.5.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")
    testImplementation("org.robolectric:robolectric:4.18.1")
    debugImplementation(compose)
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}

/** The website's texts, so that both say the same (texts/Texts.kt), and the licences of fonts and
 *  libraries, which must go wherever those go. */
abstract class PackTexts : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val texts: ConfigurableFileCollection

    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val licences: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val into: DirectoryProperty

    @TaskAction
    fun pack() {
        val folder = into.get().dir("texts").asFile.apply { deleteRecursively(); mkdirs() }
        for (file in texts) {
            // Without the line breaks and spaces that are there for people.
            val json = groovy.json.JsonSlurper().parse(file)
            val small = groovy.json.JsonGenerator.Options().disableUnicodeEscaping().build().toJson(json)
            folder.resolve(file.name).writeText(small)
        }
        val fonts = into.get().dir("licences").asFile.apply { deleteRecursively(); mkdirs() }
        for (file in licences) file.copyTo(fonts.resolve(file.name))
    }
}

val packTexts = tasks.register<PackTexts>("packTexts") {
    val web = rootProject.layout.projectDirectory.dir("../web/src/i18n")
    texts.from(listOf("en", "ne", "categoryNames.ne", "categoryShort", "districtNames.ne").map { web.file("$it.json") })
    texts.from(web.file("../features/catalog/categoryIcons.json"), web.file("../features/storefront/shopFor.json"))
    texts.from(layout.projectDirectory.files("src/main/texts/app.en.json", "src/main/texts/app.ne.json"))
    licences.from(
        fileTree(web.dir("../assets/fonts")) {
            include("OFL-*.txt")
        },
        web.file("../../public/icons/MIT-tabler.txt"),
        layout.projectDirectory.file("src/main/texts/Apache-2.0.txt")
    )
}

androidComponents {
    onVariants { it.sources.assets?.addGeneratedSourceDirectory(packTexts, PackTexts::into) }
}

// The examples that the website's tests check as well (tests/shared).
tasks.withType<Test>().configureEach {
    val project = rootProject.layout.projectDirectory.dir("../..")
    systemProperty("cartmandu.project", project.asFile.canonicalPath)
    inputs.dir(project.dir("tests/shared")).withPathSensitivity(PathSensitivity.RELATIVE)
    inputs.file(project.file("docs/api/openapi.json")).withPathSensitivity(PathSensitivity.NAME_ONLY)
    maxParallelForks = 2
    maxHeapSize = "1536m"
}

/** Reads all Kotlin files for style; with -Pfix it also corrects what it can. Rules: .editorconfig. */
val style: Configuration = configurations.create("style")
dependencies {
    "style"("com.pinterest.ktlint:ktlint-cli:1.8.0") {
        attributes { attribute(Bundling.BUNDLING_ATTRIBUTE, objects.named(Bundling.EXTERNAL)) }
    }
}
tasks.register<JavaExec>("ktlint") {
    group = "verification"
    classpath = style
    mainClass = "com.pinterest.ktlint.Main"
    workingDir = rootProject.projectDir
    args("app/src/**/*.kt", "**/*.gradle.kts", "!**/build/**")
    if (project.hasProperty("fix")) args("--format")
}

// Without the key the release would be built unsigned, and no phone installs that.
tasks.matching { it.name == "assembleRelease" }.configureEach {
    val file = signingFile
    doFirst {
        check(file.exists()) { "No release key at $file. See docs/android.md." }
    }
}
