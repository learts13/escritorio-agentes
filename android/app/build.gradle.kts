import java.net.URI
import java.util.Properties

plugins {
    id("com.android.application")
}

// A chave de upload e as senhas ficam fora do Git, em ~/.config/firmopolis-android/ (ou onde FIRMOPOLIS_ASSINATURA
// apontar): assinatura.properties com storeFile, storePassword, keyAlias e keyPassword. Sem o arquivo, o release sai
// sem assinatura (o debug segue com a chave de debug do Android).
val arquivoAssinatura = file(
    System.getenv("FIRMOPOLIS_ASSINATURA")
        ?: "${System.getProperty("user.home")}/.config/firmopolis-android/assinatura.properties"
)
val assinatura = Properties().apply { if (arquivoAssinatura.isFile) arquivoAssinatura.inputStream().use { load(it) } }

// O endereço que o app abre. Produção por padrão; o build "qa" aponta para a prévia local (adb reverse), para o teste
// no emulador sem tocar na produção.
val producao = "https://escritorio.devmaniacs.com.br"
val qa = System.getenv("FIRMOPOLIS_QA_URL") ?: "http://127.0.0.1:7407"

// O lado do app no Digital Asset Links: o site em que ele confia (o outro lado é o /.well-known/assetlinks.json)
fun declaracao(site: String) =
    "[{\\\"relation\\\": [\\\"delegate_permission/common.handle_all_urls\\\"], " +
        "\\\"target\\\": {\\\"namespace\\\": \\\"web\\\", \\\"site\\\": \\\"$site\\\"}}]"

android {
    namespace = "br.com.devmaniacs.firmopolis"
    compileSdk = 36

    defaultConfig {
        applicationId = "br.com.devmaniacs.firmopolis"
        minSdk = 24
        targetSdk = 36
        versionCode = 3
        versionName = "1.1.0"
        manifestPlaceholders["hostName"] = producao.removePrefix("https://")
        manifestPlaceholders["launchUrl"] = "$producao/"
        manifestPlaceholders["scheme"] = "https"
        resValue("string", "asset_statements", declaracao(producao))
    }

    buildFeatures {
        resValues = true
    }

    signingConfigs {
        if (assinatura.isNotEmpty()) {
            create("upload") {
                storeFile = file(assinatura.getProperty("storeFile"))
                storePassword = assinatura.getProperty("storePassword")
                keyAlias = assinatura.getProperty("keyAlias")
                keyPassword = assinatura.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("upload")
        }
        create("qa") {
            initWith(getByName("release"))
            matchingFallbacks += "release"
            val uri = URI(qa)
            manifestPlaceholders["hostName"] = uri.host
            manifestPlaceholders["launchUrl"] = "$qa/"
            manifestPlaceholders["scheme"] = uri.scheme
            resValue("string", "asset_statements", declaracao(qa))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.8.0")
}
