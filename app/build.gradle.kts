plugins {
    id("com.android.application")
}

android {
    namespace = "com.danji.jiwu"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.danji.jiwu"
        minSdk = 24
        targetSdk = 34
        versionCode = 23
        versionName = "1.0.24"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // 本地构建用 debug 签名，方便直接安装；正式发布请换成自己的 keystore
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    packaging {
        resources.excludes += setOf("META-INF/*.kotlin_module")
    }
}
