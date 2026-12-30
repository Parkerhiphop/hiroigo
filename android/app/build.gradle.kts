import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val siteOrigin = "https://hiroigo.parkerhiphop027.workers.dev"
val releaseNumber = (findProperty("releaseNumber") as String?)?.toInt() ?: 1
val keystorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")

android {
    namespace = "io.github.parkerhiphop.hiroigo"
    compileSdk = 36

    defaultConfig {
        // Changing this ID makes a different app. See docs/android.md.
        applicationId = "io.github.parkerhiphop.hiroigo"
        minSdk = 26
        targetSdk = 36
        versionCode = releaseNumber
        versionName = "1.0.$releaseNumber"
        buildConfigField("String", "SITE_ORIGIN", "\"$siteOrigin\"")
        resValue("string", "site_url", "$siteOrigin/")
        resValue(
            "string",
            "asset_statements",
            "[{\\\"relation\\\":[\\\"delegate_permission/common.handle_all_urls\\\"]," +
                "\\\"target\\\":{\\\"namespace\\\":\\\"web\\\",\\\"site\\\":\\\"$siteOrigin\\\"}}]",
        )
    }

    buildFeatures {
        buildConfig = true
        resValues = true
    }

    signingConfigs {
        if (keystorePath != null) {
            create("release") {
                storeFile = file(keystorePath)
                storeType = "PKCS12"
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = "hiroigo"
                keyPassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
    testImplementation("junit:junit:4.13.2")
}
