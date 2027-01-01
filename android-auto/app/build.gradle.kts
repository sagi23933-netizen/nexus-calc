import java.util.Properties

plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

// Signing key stays outside git: keystore.properties with storeFile, storePassword, keyAlias, keyPassword.
val keys = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

android {
    namespace = "il.zeekrself"
    compileSdk = 36
    defaultConfig { applicationId = "il.zeekrself"; minSdk = 26; targetSdk = 36; versionCode = 7; versionName = "1.6" }
    // drive: on the navigation surface while driving; Android Auto accepts it only from Google Play.
    // parked: an ordinary game screen for Android 15+, shown by Android Auto only while the car stands still.
    flavorDimensions += "mode"
    productFlavors { create("drive") { dimension = "mode" }; create("parked") { dimension = "mode"; applicationIdSuffix = ".parked"; minSdk = 35 } }
    signingConfigs { if (!keys.isEmpty) create("release") { storeFile = rootProject.file(keys.getProperty("storeFile")); storePassword = keys.getProperty("storePassword"); keyAlias = keys.getProperty("keyAlias"); keyPassword = keys.getProperty("keyPassword") } }
    buildTypes { release { isMinifyEnabled = false; signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    testOptions { unitTests.isIncludeAndroidResources = true; unitTests.all { t -> System.getenv("ROBOLECTRIC_REPO")?.let { t.systemProperty("robolectric.dependency.repo.url", it) } } }
    androidResources { noCompress += listOf("glb", "jpg", "webp", "woff2") }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }

dependencies {
    implementation("androidx.car.app:app:1.8.0")
    implementation("androidx.car.app:app-projected:1.8.0")
    implementation("androidx.webkit:webkit:1.14.0")
    implementation("androidx.core:core-ktx:1.16.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("androidx.car.app:app-testing:1.8.0")
    testImplementation("androidx.test:core:1.6.1")
    testImplementation("org.robolectric:robolectric:4.16")
}

// The 3D engine is a small web project; bundle it into the assets before packaging.
val web = rootProject.file("web")
val buildWeb by tasks.registering(Exec::class) {
    workingDir = web; commandLine("sh", "-c", "[ -d node_modules ] || npm ci; npm run build")
    inputs.dir(web.resolve("src")); inputs.dir(web.resolve("public")); inputs.files(web.resolve("index.html"), web.resolve("package.json"), web.resolve("vite.config.js")); outputs.dir(file("src/main/assets/web"))
}
tasks.named("preBuild") { dependsOn(buildWeb) }
