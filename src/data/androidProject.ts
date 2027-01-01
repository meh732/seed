import type { AndroidBuildConfig, AndroidFile } from "../types/assistant";

export const DEFAULT_BUILD_CONFIG: AndroidBuildConfig = {
  appName: "Seed",
  packageName: "ir.seed.assistant",
  wakeReply: "من در خدمتم",
  modelPack: "en-fa",
  ttsVoice: "amir",
  abiMode: "both",
  buildType: "release",
  includeVoiceEnrollment: true,
  includeAccessibilityControl: true,
  enableAutoUpdate: true,
  githubRepo: "meh732/seed",
};

function sanitizeGithubRepo(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  return /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(cleaned) ? cleaned : "meh732/seed";
}

function sanitizePackageName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, "")
    .replace(/\.+/g, ".")
    .replace(/^\.|\.$/g, "");
  return cleaned.includes(".") ? cleaned : "ir.seed.assistant";
}

function escapeKotlinString(raw: string): string {
  return raw.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function escapeXmlString(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function toJniSymbol(pkg: string): string {
  return pkg.replace(/_/g, "_1").replace(/\./g, "_");
}

export function buildAndroidProjectFiles(
  rawConfig: AndroidBuildConfig,
  opts?: { rootSubdir?: string },
): AndroidFile[] {
  const pkg = sanitizePackageName(rawConfig.packageName);
  const pkgPath = pkg.replace(/\./g, "/");
  const jniPkg = toJniSymbol(pkg);
  const appName = rawConfig.appName.trim() || "Seed";
  const appNameXml = escapeXmlString(appName);
  const appNameKt = escapeKotlinString(appName);
  const wakeReplyKt = escapeKotlinString(rawConfig.wakeReply.trim() || "من در خدمتم");
  const modelFileBase = rawConfig.modelPack === "en-fa" ? "en-fa" : "fa";
  const modelLangArg = rawConfig.modelPack === "en-fa" ? "fa" : "fa";
  const usePiperTts = rawConfig.ttsVoice !== "system";
  const piperModelName = usePiperTts ? `vits-piper-fa_IR-${rawConfig.ttsVoice}-medium` : "";
  const githubRepo = sanitizeGithubRepo(rawConfig.githubRepo || "meh732/seed");
  const enableAutoUpdate = rawConfig.enableAutoUpdate !== false;
  const abis = rawConfig.abiMode === "both" ? ["arm64-v8a", "armeabi-v7a"] : ["arm64-v8a"];
  const rustTargets =
    rawConfig.abiMode === "both"
      ? ["aarch64-linux-android", "armv7-linux-androideabi"]
      : ["aarch64-linux-android"];
  const abiGradleList = abis.map((a) => `"${a}"`).join(", ");
  const cargoNdkTargets = abis.map((a) => `-t ${a}`).join(" ");
  const isRelease = rawConfig.buildType === "release";
  const gradleTask = isRelease ? "assembleRelease" : "assembleDebug";
  const apkGlob = isRelease
    ? "app/build/outputs/apk/release/*.apk"
    : "app/build/outputs/apk/debug/*.apk";
  const subdir = opts?.rootSubdir ? opts.rootSubdir.replace(/^\/|\/$/g, "") : "";
  const prefix = subdir ? `${subdir}/` : "";
  const wfPath = subdir ? ".github/workflows/build-android-apk.yml" : ".github/workflows/build-apk.yml";
  const workDirLine = subdir ? `\n    defaults:\n      run:\n        working-directory: ${subdir}` : "";
  const apkUploadGlob = `${prefix}${apkGlob}`;

  const workflowYaml = `name: Build Offline ${appName} APK (TinyASR)

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build-apk:
    runs-on: ubuntu-latest${workDirLine}
    timeout-minutes: 35

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: "17"

      - name: Configure Android SDK, NDK 26.3 & CMake 3.22
        run: |
          SDK_DIR="\${ANDROID_HOME:-\${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
          echo "Using SDK_DIR=\$SDK_DIR"
          if [ ! -d "\$SDK_DIR" ]; then
            sudo mkdir -p "\$SDK_DIR"
          fi
          if [ ! -w "\$SDK_DIR" ]; then
            echo "Granting write permissions on \$SDK_DIR..."
            sudo chown -R "\$(id -u):\$(id -g)" "\$SDK_DIR" 2>/dev/null || sudo chmod -R a+rwX "\$SDK_DIR"
          fi
          SDKMANAGER="\$(find "\$SDK_DIR/cmdline-tools" -maxdepth 3 -name sdkmanager -type f 2>/dev/null | head -n 1 || true)"
          if [ -z "\$SDKMANAGER" ]; then
            echo "Downloading Android commandlinetools..."
            curl -fsSL "https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip" -o /tmp/cmdline-tools.zip
            sudo mkdir -p "\$SDK_DIR/cmdline-tools"
            sudo unzip -q -o /tmp/cmdline-tools.zip -d "\$SDK_DIR/cmdline-tools"
            sudo rm -rf "\$SDK_DIR/cmdline-tools/latest"
            sudo mv "\$SDK_DIR/cmdline-tools/cmdline-tools" "\$SDK_DIR/cmdline-tools/latest"
            sudo chown -R "\$(id -u):\$(id -g)" "\$SDK_DIR/cmdline-tools" 2>/dev/null || true
            rm -f /tmp/cmdline-tools.zip
            SDKMANAGER="\$SDK_DIR/cmdline-tools/latest/bin/sdkmanager"
          fi
          if [ ! -x "\$SDKMANAGER" ]; then
            sudo chmod +x "\$SDKMANAGER"
          fi
          if [ ! -w "\$(dirname "\$SDKMANAGER")" ] || { [ -d "\$SDK_DIR/licenses" ] && [ ! -w "\$SDK_DIR/licenses" ]; }; then
            sudo chown -R "\$(id -u):\$(id -g)" "\$SDK_DIR" 2>/dev/null || true
          fi
          set +o pipefail
          yes | "\$SDKMANAGER" --sdk_root="\$SDK_DIR" --licenses > /dev/null 2>&1 || true
          set -o pipefail
          MISSING=""
          [ -d "\$SDK_DIR/platform-tools" ] || MISSING="\$MISSING platform-tools"
          [ -d "\$SDK_DIR/platforms/android-35" ] || MISSING="\$MISSING platforms;android-35"
          [ -d "\$SDK_DIR/build-tools/35.0.0" ] || MISSING="\$MISSING build-tools;35.0.0"
          [ -d "\$SDK_DIR/ndk/26.3.11579264" ] || MISSING="\$MISSING ndk;26.3.11579264"
          [ -d "\$SDK_DIR/cmake/3.22.1" ] || MISSING="\$MISSING cmake;3.22.1"
          if [ -n "\$MISSING" ]; then
            echo "Installing missing Android SDK packages:\$MISSING"
            set +e +o pipefail
            yes | "\$SDKMANAGER" --sdk_root="\$SDK_DIR" \$MISSING
            STATUS=\${PIPESTATUS[1]}
            set -e -o pipefail
            if [ "\$STATUS" -ne 0 ]; then
              echo "Retrying sdkmanager with sudo..."
              set +e +o pipefail
              yes | sudo env "JAVA_HOME=\${JAVA_HOME:-}" "PATH=\$PATH" "\$SDKMANAGER" --sdk_root="\$SDK_DIR" \$MISSING
              STATUS=\${PIPESTATUS[1]}
              set -e -o pipefail
              if [ "\$STATUS" -ne 0 ]; then
                exit "\$STATUS"
              fi
            fi
          fi
          echo "ANDROID_HOME=\$SDK_DIR" >> "\$GITHUB_ENV"
          echo "ANDROID_SDK_ROOT=\$SDK_DIR" >> "\$GITHUB_ENV"
          echo "ANDROID_NDK_HOME=\$SDK_DIR/ndk/26.3.11579264" >> "\$GITHUB_ENV"
          echo "\$SDK_DIR/platform-tools" >> "\$GITHUB_PATH"
          ls -la "\$SDK_DIR/ndk/26.3.11579264"

      - name: Set up Rust toolchain for Android
        uses: dtolnay/rust-toolchain@stable
        with:
          targets: ${rustTargets.join(",")}

      - name: Install cargo-ndk (prebuilt)
        uses: taiki-e/install-action@v2
        with:
          tool: cargo-ndk

      - name: Cache TinyASR native build, models & offline TTS
        uses: actions/cache@v4
        with:
          path: |
            ${prefix}app/src/main/cpp/prebuilt
            ${prefix}app/src/main/cpp/include
            ${prefix}app/src/main/assets/models${
              usePiperTts
                ? `
            ${prefix}app/src/main/assets/tts
            ${prefix}app/libs/sherpa-onnx.aar`
                : ""
            }
          key: tinyasr-${modelFileBase}-tts-${rawConfig.ttsVoice}-${rawConfig.abiMode}-v4

      - name: Build Telegram TinyASR (libtinyasr.a) from source
        run: |
          NEED_BUILD=0
          for abi in ${abis.join(" ")}; do
            if [ ! -f "app/src/main/cpp/prebuilt/\$abi/libtinyasr.a" ]; then
              NEED_BUILD=1
            fi
          done
          if [ "\$NEED_BUILD" -eq 1 ]; then
            export ANDROID_NDK_HOME="\${ANDROID_NDK_HOME:-\${ANDROID_HOME}/ndk/26.3.11579264}"
            export CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_RUSTFLAGS="-C target-feature=+neon"
            git clone --depth 1 https://github.com/dkaraush/tinyasr.git /tmp/tinyasr
            mkdir -p app/src/main/cpp/include
            cp /tmp/tinyasr/include/tinyasr.h app/src/main/cpp/include/tinyasr.h
            cd /tmp/tinyasr
            cargo ndk ${cargoNdkTargets} --platform 26 build --release --features c-api
            for abi in ${abis.join(" ")}; do
              mkdir -p "$GITHUB_WORKSPACE/${prefix}app/src/main/cpp/prebuilt/\$abi"
              if [ "\$abi" = "arm64-v8a" ]; then
                cp target/aarch64-linux-android/release/libtinyasr.a "$GITHUB_WORKSPACE/${prefix}app/src/main/cpp/prebuilt/arm64-v8a/libtinyasr.a"
              fi
              if [ "\$abi" = "armeabi-v7a" ]; then
                cp target/armv7-linux-androideabi/release/libtinyasr.a "$GITHUB_WORKSPACE/${prefix}app/src/main/cpp/prebuilt/armeabi-v7a/libtinyasr.a"
              fi
            done
            cd "$GITHUB_WORKSPACE/${prefix || "."}"
            rm -rf /tmp/tinyasr
          fi
          for abi in ${abis.join(" ")}; do
            ls -lh "app/src/main/cpp/prebuilt/\$abi/libtinyasr.a"
          done
          ls -lh app/src/main/cpp/include/tinyasr.h

      - name: Download Offline Telegram TinyASR Model (${modelFileBase}.tzf) & Silero VAD
        run: |
          mkdir -p app/src/main/assets/models
          if [ ! -f "app/src/main/assets/models/${modelFileBase}.tzf" ]; then
            curl -fL "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/${modelFileBase}.tzf.gz" -o /tmp/${modelFileBase}.tzf.gz
            gunzip -c /tmp/${modelFileBase}.tzf.gz > app/src/main/assets/models/${modelFileBase}.tzf
            rm -f /tmp/${modelFileBase}.tzf.gz
          fi
          if [ ! -f "app/src/main/assets/models/silero_vad.onnx" ]; then
            curl -fL "https://huggingface.co/TelegramMessenger/TinyASR/resolve/main/models/silero_vad.onnx.gz" -o /tmp/silero_vad.onnx.gz
            gunzip -c /tmp/silero_vad.onnx.gz > app/src/main/assets/models/silero_vad.onnx
            rm -f /tmp/silero_vad.onnx.gz
          fi
          ls -lh app/src/main/assets/models/
${
  usePiperTts
    ? `
      - name: Download Offline Persian Piper TTS (${piperModelName}) & sherpa-onnx AAR
        run: |
          mkdir -p app/libs app/src/main/assets/tts
          if [ ! -f "app/libs/sherpa-onnx.aar" ]; then
            AAR_URL=\$(python3 scripts/fetch-sherpa-aar.py)
            echo "Downloading AAR: \$AAR_URL"
            curl -fL "\$AAR_URL" -o app/libs/sherpa-onnx.aar
          fi
          if [ ! -f "app/src/main/assets/tts/model.onnx" ]; then
            curl -fL "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${piperModelName}.tar.bz2" -o /tmp/fa_tts.tar.bz2
            rm -rf /tmp/fa_tts && mkdir -p /tmp/fa_tts
            tar -xjf /tmp/fa_tts.tar.bz2 -C /tmp/fa_tts --strip-components=1
            cp /tmp/fa_tts/*.onnx app/src/main/assets/tts/model.onnx
            cp /tmp/fa_tts/tokens.txt app/src/main/assets/tts/tokens.txt
            if [ -d "/tmp/fa_tts/espeak-ng-data" ]; then
              rm -rf app/src/main/assets/tts/espeak-ng-data
              cp -r /tmp/fa_tts/espeak-ng-data app/src/main/assets/tts/espeak-ng-data
            fi
            rm -rf /tmp/fa_tts /tmp/fa_tts.tar.bz2
          fi
          ls -lh app/libs/sherpa-onnx.aar
          ls -lh app/src/main/assets/tts/
`
    : ""
}
      - name: Set up Gradle 8.9
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: "8.9"
${
  isRelease
    ? `
      - name: Cache persistent Release signing keystore
        uses: actions/cache@v4
        with:
          path: ${prefix}app/release.jks
          key: seed-release-keystore-${pkg}-v1

      - name: Prepare Release Keystore (Secrets or persistent CI key)
        env:
          KEYSTORE_B64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
          SIGNING_STORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD || 'android123' }}
          SIGNING_KEY_ALIAS: \${{ secrets.KEY_ALIAS || 'seed' }}
          SIGNING_KEY_PASSWORD: \${{ secrets.KEY_PASSWORD || 'android123' }}
        run: |
          if [ -n "\$KEYSTORE_B64" ]; then
            echo "\$KEYSTORE_B64" | base64 -d > app/release.jks
          elif [ ! -f "app/release.jks" ]; then
            keytool -genkeypair -v -keystore app/release.jks -alias "\$SIGNING_KEY_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 -storepass "\$SIGNING_STORE_PASSWORD" -keypass "\$SIGNING_KEY_PASSWORD" -dname "CN=${appName}, O=SeedAssistant, C=IR"
          fi
          ls -lh app/release.jks
`
    : ""
}
      - name: Build Signed Offline Android APK (${gradleTask})${
  isRelease
    ? `
        env:
          SIGNING_STORE_PASSWORD: \${{ secrets.KEYSTORE_PASSWORD || 'android123' }}
          SIGNING_KEY_ALIAS: \${{ secrets.KEY_ALIAS || 'seed' }}
          SIGNING_KEY_PASSWORD: \${{ secrets.KEY_PASSWORD || 'android123' }}`
    : ""
}
        run: |
          export ANDROID_NDK_HOME="\${ANDROID_NDK_HOME:-\${ANDROID_HOME}/ndk/26.3.11579264}"
          gradle ${gradleTask} -PappVersionCode=\${{ github.run_number }} -PappVersionName=1.0.\${{ github.run_number }} --no-daemon --stacktrace
          APK_SRC=\$(ls ${apkGlob} | head -n 1)
          OUT_APK="app/build/outputs/apk/${rawConfig.buildType}/${appName.replace(/[^A-Za-z0-9]/g, "") || "Seed"}-Offline-v1.0.\${{ github.run_number }}.apk"
          cp "\$APK_SRC" "\$OUT_APK"
          ls -lh "\$OUT_APK"
          "\$ANDROID_HOME/build-tools/35.0.0/apksigner" verify --verbose --min-sdk-version 26 "\$OUT_APK"
          "\$ANDROID_HOME/build-tools/35.0.0/aapt2" dump badging "\$OUT_APK" | head -n 25
          sha256sum "\$OUT_APK"

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: ${appName}-Offline-TinyASR-${rawConfig.buildType}-APK
          path: ${prefix}app/build/outputs/apk/${rawConfig.buildType}/${appName.replace(/[^A-Za-z0-9]/g, "") || "Seed"}-Offline-v1.0.\${{ github.run_number }}.apk
          retention-days: 30

      - name: Publish Installable APK to GitHub Releases
        uses: softprops/action-gh-release@v2
        with:
          tag_name: v1.0.\${{ github.run_number }}
          name: "${appName} Offline APK v1.0.\${{ github.run_number }}"
          body: |
            نسخه آفلاین و امضاشده **${appName}** (پردازش صوت و پاسخ فارسی کاملاً آفلاین روی گوشی) با موتور تشخیص گفتار **TinyASR تلگرام (${modelFileBase}.tzf)**${
              usePiperTts
                ? ` و پاسخ صوتی فارسی آفلاین **Piper (${rawConfig.ttsVoice})**`
                : " و TTS داخلی گوشی"
            }.${
              enableAutoUpdate
                ? `\n            قابلیت آپدیت خودکار از مخزن \`${githubRepo}\` فعال است.`
                : ""
            }
            فایل \`.apk\` پایین را مستقیماً از همین بخش Releases دانلود و نصب کنید (نیاز به اکسترکت ZIP ندارد).
          files: ${prefix}app/build/outputs/apk/${rawConfig.buildType}/${appName.replace(/[^A-Za-z0-9]/g, "") || "Seed"}-Offline-v1.0.\${{ github.run_number }}.apk
`;

  const files: AndroidFile[] = [
    {
      path: wfPath,
      name: subdir ? "build-android-apk.yml" : "build-apk.yml",
      language: "yaml",
      category: "ci",
      description: "ساخت خودکار APK آفلاین، کامپایل libtinyasr.a و دانلود مدل فارسی از Hugging Face",
      content: workflowYaml,
    },
    {
      path: `${prefix}.gitignore`,
      name: ".gitignore",
      language: "properties",
      category: "ci",
      description: "فایل‌های موقت Gradle و فایل‌های سنگین محلی",
      content: `*.iml
.gradle/
local.properties
.idea/
build/
app/build/
app/release.jks
.cxx/
captures/
`,
    },
    ...(usePiperTts
      ? [
          {
            path: `${prefix}scripts/fetch-sherpa-aar.py`,
            name: "fetch-sherpa-aar.py",
            language: "properties" as const,
            category: "ci" as const,
            description: "یافتن خودکار آخرین لینک AAR آفلاین sherpa-onnx از Hugging Face",
            content: `import json
import urllib.request

for kind in ("models", "datasets"):
    try:
        url = f"https://huggingface.co/api/{kind}/csukuangfj2/sherpa-onnx-libs/tree/main/android/aar"
        items = json.loads(urllib.request.urlopen(url, timeout=20).read().decode())
        dirs = sorted([x["path"] for x in items if x.get("type") == "directory"], reverse=True)
        for d in dirs:
            sub_url = f"https://huggingface.co/api/{kind}/csukuangfj2/sherpa-onnx-libs/tree/main/{d}"
            sub = json.loads(urllib.request.urlopen(sub_url, timeout=20).read().decode())
            aars = [x["path"] for x in sub if x["path"].endswith(".aar") and "static-link" not in x["path"]]
            if not aars:
                aars = [x["path"] for x in sub if x["path"].endswith(".aar")]
            if aars:
                base = "datasets/" if kind == "datasets" else ""
                print(f"https://huggingface.co/{base}csukuangfj2/sherpa-onnx-libs/resolve/main/{aars[0]}")
                raise SystemExit(0)
        root_aars = sorted(
            [x["path"] for x in items if x["path"].endswith(".aar") and "static-link" not in x["path"]],
            reverse=True,
        )
        if root_aars:
            base = "datasets/" if kind == "datasets" else ""
            print(f"https://huggingface.co/{base}csukuangfj2/sherpa-onnx-libs/resolve/main/{root_aars[0]}")
            raise SystemExit(0)
    except Exception:
        pass

raise SystemExit("Could not locate sherpa-onnx AAR URL")
`,
          },
        ]
      : []),
    {
      path: `${prefix}gradle.properties`,
      name: "gradle.properties",
      language: "properties",
      category: "config",
      description: "تنظیمات حافظه Gradle و AndroidX",
      content: `org.gradle.jvmargs=-Xmx3072m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.enableJetifier=false
kotlin.code.style=official
android.nonTransitiveRClass=true
`,
    },
    {
      path: `${prefix}settings.gradle.kts`,
      name: "settings.gradle.kts",
      language: "gradle",
      category: "config",
      description: "مخازن پروژه اندروید",
      content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "${appName.replace(/[^A-Za-z0-9]/g, "") || "Seed"}Assistant"
include(":app")
`,
    },
    {
      path: `${prefix}build.gradle.kts`,
      name: "build.gradle.kts",
      language: "gradle",
      category: "config",
      description: "پلاگین‌های Kotlin 2.0 و Jetpack Compose",
      content: `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
}
`,
    },
    {
      path: `${prefix}app/proguard-rules.pro`,
      name: "proguard-rules.pro",
      language: "proguard",
      category: "config",
      description: "حفظ متدهای بومی JNI و sherpa-onnx در بیلد Release",
      content: `-keepclasseswithmembernames class * {
    native <methods>;
}
-keep class ${pkg}.asr.TinyAsrEngine { *; }
-keep class com.k2fsa.sherpa.onnx.** { *; }
`,
    },
    {
      path: `${prefix}app/build.gradle.kts`,
      name: "app/build.gradle.kts",
      language: "gradle",
      category: "config",
      description: `تنظیمات بیلد آفلاین (${abis.join(" + ")}) و لینک CMake/NDK`,
      content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

android {
    namespace = "${pkg}"
    compileSdk = 35
    ndkVersion = "26.3.11579264"

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 26
        targetSdk = 35
        versionCode = (project.findProperty("appVersionCode") as String?)?.toIntOrNull() ?: 1
        versionName = (project.findProperty("appVersionName") as String?) ?: "1.0.0"

        ndk {
            abiFilters += listOf(${abiGradleList})
        }
        externalNativeBuild {
            cmake {
                cppFlags += "-std=c++17"
            }
        }
    }

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "3.22.1"
        }
    }
${
  isRelease
    ? `
    signingConfigs {
        create("release") {
            val ksFile = file("release.jks")
            if (ksFile.exists()) {
                storeFile = ksFile
                storePassword = System.getenv("SIGNING_STORE_PASSWORD") ?: "android123"
                keyAlias = System.getenv("KEY_ALIAS") ?: System.getenv("SIGNING_KEY_ALIAS") ?: "seed"
                keyPassword = System.getenv("SIGNING_KEY_PASSWORD") ?: "android123"
                enableV1Signing = true
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }
`
    : ""
}
    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            isDebuggable = false${
              isRelease
                ? `
            signingConfig = signingConfigs.getByName("release")`
                : ""
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    androidResources {
        // مدل‌ها در اولین اجرا به حافظه داخلی کپی می‌شوند؛ فشرده‌سازی ZIP حجم APK را حدود ۴۵ مگابایت کمتر و دانلود را مطمئن‌تر می‌کند
        noCompress += listOf("gz")
    }
    packaging {
        jniLibs {
            useLegacyPackaging = true
            pickFirsts += listOf("**/libc++_shared.so")
        }
    }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.11.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.media:media:1.7.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")${
      usePiperTts
        ? `
    // موتور پاسخ صوتی فارسی کاملاً آفلاین (Piper VITS + ONNX Runtime)
    implementation(files("libs/sherpa-onnx.aar"))`
        : ""
    }
    // کاملاً آفلاین — صفر کتابخانه شبکه یا کلود!
}
`,
    },
    {
      path: `${prefix}app/src/main/res/values/styles.xml`,
      name: "styles.xml",
      language: "xml",
      category: "config",
      description: "تم تاریک مینیمال Material3 بدون وابستگی خارجی",
      content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="Theme.Seed" parent="android:Theme.Material.NoActionBar">
        <item name="android:windowBackground">#0C0E10</item>
        <item name="android:statusBarColor">#0C0E10</item>
        <item name="android:navigationBarColor">#0C0E10</item>
    </style>

    <style name="Theme.Seed.Overlay" parent="android:Theme.Translucent.NoTitleBar">
        <item name="android:windowIsTranslucent">true</item>
        <item name="android:windowBackground">@android:color/transparent</item>
    </style>
</resources>
`,
    },
    {
      path: `${prefix}app/src/main/res/values/colors.xml`,
      name: "colors.xml",
      language: "xml",
      category: "config",
      description: "رنگ پس‌زمینه آیکون تطبیقی (Adaptive Icon) اپلیکیشن Seed",
      content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#0C0E10</color>
</resources>
`,
    },
    {
      path: `${prefix}app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml`,
      name: "ic_launcher.xml",
      language: "xml",
      category: "config",
      description: "آیکون اختصاصی تطبیقی اندروید ۸ تا ۱۵ (Adaptive Launcher Icon)",
      content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
    },
    {
      path: `${prefix}app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml`,
      name: "ic_launcher_round.xml",
      language: "xml",
      category: "config",
      description: "آیکون دایره‌ای تطبیقی Seed روی لانچر و صفحه نصب",
      content: `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@drawable/ic_launcher_foreground" />
</adaptive-icon>
`,
    },
    {
      path: `${prefix}app/src/main/AndroidManifest.xml`,
      name: "AndroidManifest.xml",
      language: "xml",
      category: "config",
      description: enableAutoUpdate
        ? `مجوزهای آفلاین دستیار + دسترسی فقط برای آپدیت از ${githubRepo}`
        : "مجوزهای ۱۰۰٪ آفلاین (بدون مجوز اینترنت!) + Bixby Overlay + همه اپ‌ها",
      content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    ${
      enableAutoUpdate
        ? `<!-- پردازش ویس، پاسخ فارسی و کنترل اپ‌ها کاملاً آفلاین است؛ این مجوز صرفاً برای بررسی و دانلود آپدیت از GitHub (${githubRepo}) استفاده می‌شود -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />`
        : `<!-- عمداً مجوز INTERNET اضافه نشده است تا اپلیکیشن کاملاً آفلاین و امن بماند -->`
    }

    <!-- میکروفون و سرویس پس‌زمینه همیشه‌فعال (حالت قفل و باز) -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MICROPHONE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
    <uses-permission android:name="android.permission.USE_FULL_SCREEN_INTENT" />
    <uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />

    <!-- تماس، وضعیت تماس و خواندن مخاطبین -->
    <uses-permission android:name="android.permission.READ_CONTACTS" />
    <uses-permission android:name="android.permission.READ_PHONE_STATE" />
    <uses-permission android:name="android.permission.CALL_PHONE" />
    <uses-permission android:name="android.permission.ANSWER_PHONE_CALLS" />

    <!-- هندزفری بلوتوثی و کنترل صدا (سازگار با اندروید ۱۰ تا ۱۵) -->
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />

    <!-- کنترل چراغ قوه و آلارم -->
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="com.android.alarm.permission.SET_ALARM" />

    <!-- شناسایی تمام اپلیکیشن‌های نصب‌شده روی گوشی در اندروید ۱۱+ -->
    <queries>
        <intent>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent>
        <intent>
            <action android:name="android.intent.action.MEDIA_BUTTON" />
        </intent>
        <intent>
            <action android:name="android.intent.action.SEND" />
            <data android:mimeType="text/plain" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="${appNameXml}"
        android:supportsRtl="true"
        android:theme="@style/Theme.Seed">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
${
  rawConfig.includeVoiceEnrollment
    ? `
        <activity
            android:name=".ui.VoiceEnrollmentActivity"
            android:exported="false" />
`
    : ""
}
        <activity
            android:name=".assistant.SeedOverlayActivity"
            android:exported="true"
            android:excludeFromRecents="true"
            android:launchMode="singleInstance"
            android:showWhenLocked="true"
            android:turnScreenOn="true"
            android:theme="@style/Theme.Seed.Overlay">
            <intent-filter>
                <action android:name="android.intent.action.ASSIST" />
                <action android:name="android.intent.action.VOICE_COMMAND" />
                <category android:name="android.intent.category.DEFAULT" />
            </intent-filter>
        </activity>

        <!-- ثبت به‌عنوان دستیار صوتی پیش‌فرض سیستم (به‌جای Samsung Bixby) -->
        <service
            android:name=".assistant.SeedVoiceInteractionService"
            android:label="${appNameXml}"
            android:exported="true"
            android:permission="android.permission.BIND_VOICE_INTERACTION">
            <meta-data
                android:name="android.voice_interaction"
                android:resource="@xml/voice_interaction_service" />
            <intent-filter>
                <action android:name="android.service.voice.VoiceInteractionService" />
            </intent-filter>
        </service>

        <service
            android:name=".assistant.SeedVoiceSessionService"
            android:exported="true"
            android:permission="android.permission.BIND_VOICE_INTERACTION" />

        <service
            android:name=".service.SeedForegroundService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="microphone" />
${
  rawConfig.includeAccessibilityControl
    ? `
        <service
            android:name=".accessibility.SeedAccessibilityService"
            android:exported="true"
            android:permission="android.permission.BIND_ACCESSIBILITY_SERVICE">
            <intent-filter>
                <action android:name="android.accessibilityservice.AccessibilityService" />
            </intent-filter>
            <meta-data
                android:name="android.accessibilityservice"
                android:resource="@xml/accessibility_service_config" />
        </service>
`
    : ""
}
        <receiver
            android:name=".receiver.BootCompletedReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            </intent-filter>
        </receiver>

        <receiver
            android:name="androidx.media.session.MediaButtonReceiver"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MEDIA_BUTTON" />
            </intent-filter>
        </receiver>${
          enableAutoUpdate
            ? `

        <!-- اشتراک‌گذاری امن فایل APK دانلودشده برای نصب آپدیت از گیت‌هاب -->
        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="\${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>`
            : ""
        }
    </application>
</manifest>
`,
    },
    ...(enableAutoUpdate
      ? [
          {
            path: `${prefix}app/src/main/res/xml/file_paths.xml`,
            name: "file_paths.xml",
            language: "xml" as const,
            category: "config" as const,
            description: "مسیر امن FileProvider برای نصب خودکار APK آپدیت‌شده",
            content: `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-files-path name="updates" path="Download/" />
    <cache-path name="cache_updates" path="updates/" />
</paths>
`,
          },
          {
            path: `${prefix}app/src/main/java/${pkgPath}/update/GitHubAutoUpdater.kt`,
            name: "GitHubAutoUpdater.kt",
            language: "kotlin" as const,
            category: "service" as const,
            description: `بررسی و نصب خودکار نسخه جدید از Releases مخزن ${githubRepo}`,
            content: `package ${pkg}.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.content.FileProvider
import ${pkg}.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL

data class ReleaseInfo(
    val tagName: String,
    val remoteVersionCode: Int,
    val apkUrl: String,
    val notes: String,
)

/**
 * آپدیتر خودکار از GitHub Releases (${githubRepo}).
 * هیچ صوت یا داده کاربری به اینترنت ارسال نمی‌شود؛ فقط در صورت اتصال به اینترنت،
 * آخرین Release گیت‌هاب را بررسی می‌کند و در صورت وجود نسخه جدیدتر، APK را دانلود و آماده نصب می‌کند.
 */
class GitHubAutoUpdater(private val context: Context) {

    private val repo = "${githubRepo}"
    private val prefs = context.getSharedPreferences("seed_update_prefs", Context.MODE_PRIVATE)

    var autoCheckEnabled: Boolean
        get() = prefs.getBoolean("auto_check_enabled", true)
        set(value) = prefs.edit().putBoolean("auto_check_enabled", value).apply()

    fun shouldRunDailyAutoCheck(): Boolean {
        if (!autoCheckEnabled) return false
        val last = prefs.getLong("last_check_ms", 0L)
        return (System.currentTimeMillis() - last) >= 24L * 60L * 60L * 1000L
    }

    suspend fun checkForUpdate(): Result<ReleaseInfo?> = withContext(Dispatchers.IO) {
        runCatching {
            prefs.edit().putLong("last_check_ms", System.currentTimeMillis()).apply()
            val url = URL("https://api.github.com/repos/\$repo/releases/latest")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 10_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "${appNameKt}-Android-Updater")
            }
            val code = conn.responseCode
            if (code == 404) return@runCatching null
            if (code !in 200..299) error("خطای گیت‌هاب: HTTP \$code")

            val json = JSONObject(conn.inputStream.bufferedReader().readText())
            conn.disconnect()

            val tagName = json.optString("tag_name", "").trim()
            val notes = json.optString("body", "").trim()
            val assets = json.optJSONArray("assets") ?: return@runCatching null

            var apkUrl = ""
            for (i in 0 until assets.length()) {
                val asset = assets.optJSONObject(i) ?: continue
                val name = asset.optString("name", "")
                if (name.endsWith(".apk", ignoreCase = true)) {
                    apkUrl = asset.optString("browser_download_url", "")
                    break
                }
            }
            if (apkUrl.isEmpty()) return@runCatching null

            val remoteCode = parseBuildNumber(tagName)
            if (remoteCode > BuildConfig.VERSION_CODE) {
                ReleaseInfo(
                    tagName = tagName,
                    remoteVersionCode = remoteCode,
                    apkUrl = apkUrl,
                    notes = notes,
                )
            } else {
                null
            }
        }
    }

    suspend fun downloadApk(
        release: ReleaseInfo,
        onProgress: (Int) -> Unit,
    ): Result<File> = withContext(Dispatchers.IO) {
        runCatching {
            val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.cacheDir
            val outFile = File(dir, "seed-update-\${release.remoteVersionCode}.apk")
            if (outFile.exists()) outFile.delete()

            val conn = (URL(release.apkUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "${appNameKt}-Android-Updater")
            }
            if (conn.responseCode !in 200..299) error("خطا در دانلود APK: HTTP \${conn.responseCode}")

            val totalBytes = conn.contentLengthLong.coerceAtLeast(1L)
            var readBytes = 0L
            conn.inputStream.use { input ->
                FileOutputStream(outFile).use { output ->
                    val buf = ByteArray(16 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n <= 0) break
                        output.write(buf, 0, n)
                        readBytes += n
                        onProgress(((readBytes * 100L) / totalBytes).toInt().coerceIn(0, 100))
                    }
                }
            }
            conn.disconnect()
            outFile
        }
    }

    fun canInstallPackages(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }
    }

    fun openInstallUnknownAppsSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            runCatching {
                context.startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:\${context.packageName}")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            }
        }
    }

    fun promptInstall(apkFile: File) {
        val uri = FileProvider.getUriForFile(
            context,
            "\${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
    }

    private fun parseBuildNumber(tag: String): Int {
        val match = Regex("(\\\\d+)\\\\s*$").find(tag)
        return match?.groupValues?.get(1)?.toIntOrNull() ?: 0
    }
}
`,
          },
        ]
      : []),
    {
      path: `${prefix}app/src/main/res/xml/voice_interaction_service.xml`,
      name: "voice_interaction_service.xml",
      language: "xml",
      category: "config",
      description: "ثبت دستیار در تنظیمات Digital Assistant گوشی",
      content: `<?xml version="1.0" encoding="utf-8"?>
<voice-interaction-service
    xmlns:android="http://schemas.android.com/apk/res/android"
    android:sessionService="${pkg}.assistant.SeedVoiceSessionService"
    android:settingsActivity="${pkg}.MainActivity"
    android:supportsAssist="true"
    android:supportsLaunchVoiceAssistFromKeyguard="true"
    android:supportsLocalInteraction="true" />
`,
    },
    {
      path: `${prefix}app/src/main/cpp/CMakeLists.txt`,
      name: "CMakeLists.txt",
      language: "cmake",
      category: "core",
      description: "لینک کتابخانه استاتیک libtinyasr.a به رابط JNI",
      content: `cmake_minimum_required(VERSION 3.22.1)
project("seed_tinyasr_jni")

add_library(tinyasr_prebuilt STATIC IMPORTED)
set_target_properties(tinyasr_prebuilt PROPERTIES
    IMPORTED_LOCATION \${CMAKE_CURRENT_SOURCE_DIR}/prebuilt/\${ANDROID_ABI}/libtinyasr.a
)

add_library(seed_tinyasr_jni SHARED
    native-lib.cpp
)

target_include_directories(seed_tinyasr_jni PRIVATE
    \${CMAKE_CURRENT_SOURCE_DIR}/include
)

find_library(log-lib log)

target_link_libraries(seed_tinyasr_jni
    tinyasr_prebuilt
    \${log-lib}
    m
    dl
)
`,
    },
    {
      path: `${prefix}app/src/main/cpp/native-lib.cpp`,
      name: "native-lib.cpp",
      language: "cpp",
      category: "core",
      description: "رابط JNI منطبق با امضای واقعی tinyasr.h تلگرام",
      content: `#include <jni.h>
#include <android/log.h>
#include <string>
#include <vector>
#include "tinyasr.h"

#define LOG_TAG "SeedTinyASR"
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)

extern "C" JNIEXPORT jint JNICALL
Java_${jniPkg}_asr_TinyAsrEngine_nativeVersion(
    JNIEnv* /*env*/,
    jobject /*thiz*/
) {
    return static_cast<jint>(tinyasr_version());
}

extern "C" JNIEXPORT jlong JNICALL
Java_${jniPkg}_asr_TinyAsrEngine_nativeLoadModel(
    JNIEnv* env,
    jobject /*thiz*/,
    jstring modelPath,
    jstring vadPath
) {
    const char* asrC = env->GetStringUTFChars(modelPath, nullptr);
    const char* vadC = vadPath ? env->GetStringUTFChars(vadPath, nullptr) : nullptr;
    if (!asrC) {
        if (vadC) env->ReleaseStringUTFChars(vadPath, vadC);
        return 0L;
    }

    char err[512] = {0};
    tinyasr_models* models = tinyasr_load_file(asrC, vadC, err, sizeof(err));
    if (!models) {
        LOGE("tinyasr_load_file failed: %s", err);
    } else {
        LOGI("Loaded TinyASR offline model (version=%u)", tinyasr_version());
    }

    env->ReleaseStringUTFChars(modelPath, asrC);
    if (vadC) env->ReleaseStringUTFChars(vadPath, vadC);
    return reinterpret_cast<jlong>(models);
}

extern "C" JNIEXPORT jstring JNICALL
Java_${jniPkg}_asr_TinyAsrEngine_nativeTranscribePcm(
    JNIEnv* env,
    jobject /*thiz*/,
    jlong handle,
    jfloatArray pcmArray,
    jstring langStr
) {
    if (handle == 0L || pcmArray == nullptr) {
        return env->NewStringUTF("[]");
    }

    const char* langC = langStr ? env->GetStringUTFChars(langStr, nullptr) : "fa";
    auto* models = reinterpret_cast<const tinyasr_models*>(handle);

    char err[512] = {0};
    tinyasr_file* file = tinyasr_file_new(models, langC, 0, err, sizeof(err));
    if (!file) {
        // تلاش مجدد با زبان پیش‌فرض در پک‌های دوزبانه
        file = tinyasr_file_new(models, nullptr, 0, err, sizeof(err));
    }
    if (langStr && langC) env->ReleaseStringUTFChars(langStr, langC);

    if (!file) {
        LOGE("tinyasr_file_new failed: %s", err);
        return env->NewStringUTF("[]");
    }

    jsize len = env->GetArrayLength(pcmArray);
    std::vector<float> samples(len);
    env->GetFloatArrayRegion(pcmArray, 0, len, samples.data());

    tinyasr_file_push(file, samples.data(), static_cast<size_t>(samples.size()));

    std::string combined = "[";
    bool first = true;
    const char* chunk = nullptr;
    while ((chunk = tinyasr_file_next(file)) != nullptr) {
        if (!first) combined += ",";
        combined += chunk;
        first = false;
    }

    tinyasr_file_finish(file);
    while ((chunk = tinyasr_file_next(file)) != nullptr) {
        if (!first) combined += ",";
        combined += chunk;
        first = false;
    }
    combined += "]";

    tinyasr_file_free(file);
    return env->NewStringUTF(combined.c_str());
}

extern "C" JNIEXPORT void JNICALL
Java_${jniPkg}_asr_TinyAsrEngine_nativeRelease(
    JNIEnv* /*env*/,
    jobject /*thiz*/,
    jlong handle
) {
    if (handle != 0L) {
        tinyasr_free(reinterpret_cast<tinyasr_models*>(handle));
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/asr/TinyAsrEngine.kt`,
      name: "TinyAsrEngine.kt",
      language: "kotlin",
      category: "core",
      description: `موتور آفلاین TinyASR تلگرام (${modelFileBase}.tzf) با Silero VAD`,
      content: `package ${pkg}.asr

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import org.json.JSONArray
import java.io.File
import java.io.FileOutputStream
import java.util.zip.GZIPInputStream
import kotlin.math.sqrt

class TinyAsrEngine(private val context: Context) {

    private val sampleRate = 16_000
    private val chunkSize = 1_600 // 100ms
    private val maxUtteranceSamples = sampleRate * 7
    private val vadEnergyThreshold = 0.017f
    private val silenceFramesToCommit = 7

    private var nativeHandle: Long = 0L
    @Volatile
    var isModelReady: Boolean = false
        private set

    companion object {
        init {
            System.loadLibrary("seed_tinyasr_jni")
        }
    }

    private external fun nativeVersion(): Int
    private external fun nativeLoadModel(modelPath: String, vadPath: String?): Long
    private external fun nativeTranscribePcm(handle: Long, pcmFloat: FloatArray, lang: String): String
    private external fun nativeRelease(handle: Long)

    suspend fun initialize(): Boolean = withContext(Dispatchers.IO) {
        runCatching {
            val modelFile = ensureAssetReady(
                plainAsset = "models/${modelFileBase}.tzf",
                gzAsset = "models/${modelFileBase}.tzf.gz"
            )
            val vadFile = runCatching {
                ensureAssetReady(
                    plainAsset = "models/silero_vad.onnx",
                    gzAsset = "models/silero_vad.onnx.gz"
                )
            }.getOrNull()

            if (nativeVersion() <= 0) return@runCatching false
            nativeHandle = nativeLoadModel(modelFile.absolutePath, vadFile?.absolutePath)
            isModelReady = nativeHandle != 0L
            isModelReady
        }.getOrElse {
            isModelReady = false
            false
        }
    }

    @SuppressLint("MissingPermission")
    suspend fun listenLoop(
        onRms: (Float) -> Unit,
        onTranscript: (String, FloatArray) -> Unit,
        onError: (String) -> Unit,
    ) = withContext(Dispatchers.IO) {
        val minBuf = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(chunkSize * 4)

        val recorder = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuf
        )

        if (recorder.state != AudioRecord.STATE_INITIALIZED) {
            onError("میکروفون در دسترس نیست.")
            return@withContext
        }

        val buffer = ShortArray(chunkSize)
        val utterance = ArrayList<Float>(sampleRate * 4)
        var speaking = false
        var silentFrames = 0

        recorder.startRecording()
        try {
            while (isActive) {
                val read = recorder.read(buffer, 0, buffer.size)
                if (read <= 0) continue

                var energySum = 0.0
                for (i in 0 until read) {
                    val s = buffer[i] / 32768.0f
                    energySum += s * s
                }
                val rms = sqrt(energySum / read).toFloat()
                onRms(rms)

                if (rms > vadEnergyThreshold) {
                    speaking = true
                    silentFrames = 0
                } else if (speaking) {
                    silentFrames++
                }

                if (speaking) {
                    for (i in 0 until read) {
                        if (utterance.size < maxUtteranceSamples) {
                            utterance.add(buffer[i] / 32768.0f)
                        }
                    }

                    if (silentFrames >= silenceFramesToCommit || utterance.size >= maxUtteranceSamples) {
                        val audioFloat = utterance.toFloatArray()
                        utterance.clear()
                        speaking = false
                        silentFrames = 0

                        if (audioFloat.size >= sampleRate * 0.4) {
                            val text = transcribe(audioFloat)
                            if (text.isNotBlank()) {
                                onTranscript(text.trim(), audioFloat)
                            }
                        }
                    }
                }
            }
        } finally {
            runCatching { recorder.stop() }
            recorder.release()
        }
    }

    fun transcribe(pcm: FloatArray): String {
        if (!isModelReady || nativeHandle == 0L) return ""
        val rawJson = nativeTranscribePcm(nativeHandle, pcm, "${modelLangArg}")
        return extractTextFromTinyAsrJson(rawJson)
    }

    private fun extractTextFromTinyAsrJson(raw: String): String {
        return runCatching {
            val outer = JSONArray(raw)
            val sb = StringBuilder()
            for (i in 0 until outer.length()) {
                val entry = outer.opt(i)
                when (entry) {
                    is JSONArray -> {
                        for (j in 0 until entry.length()) {
                            val obj = entry.optJSONObject(j) ?: continue
                            val t = obj.optString("text").trim()
                            if (t.isNotEmpty()) sb.append(t).append(' ')
                        }
                    }
                    is org.json.JSONObject -> {
                        val t = entry.optString("text").trim()
                        if (t.isNotEmpty()) sb.append(t).append(' ')
                    }
                }
            }
            sb.toString().trim()
        }.getOrElse { raw.trim() }
    }

    private fun ensureAssetReady(plainAsset: String, gzAsset: String): File {
        val outFile = File(context.filesDir, plainAsset)
        if (outFile.exists() && outFile.length() > 0L) return outFile
        outFile.parentFile?.mkdirs()

        val folder = plainAsset.substringBeforeLast("/")
        val plainName = plainAsset.substringAfterLast("/")
        val available = context.assets.list(folder)?.toSet().orEmpty()

        if (available.contains(plainName)) {
            context.assets.open(plainAsset).use { input ->
                FileOutputStream(outFile).use { output -> input.copyTo(output) }
            }
            return outFile
        }

        context.assets.open(gzAsset).use { raw ->
            GZIPInputStream(raw).use { gzip ->
                FileOutputStream(outFile).use { output -> gzip.copyTo(output) }
            }
        }
        return outFile
    }

    fun release() {
        if (nativeHandle != 0L) {
            nativeRelease(nativeHandle)
            nativeHandle = 0L
        }
        isModelReady = false
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/auth/SpeakerVerifier.kt`,
      name: "SpeakerVerifier.kt",
      language: "kotlin",
      category: "core",
      description: "احراز هویت آفلاین صدای صاحب گوشی با شباهت کسینوسی",
      content: `package ${pkg}.auth

import android.content.Context
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sqrt

class SpeakerVerifier(context: Context) {

    private val prefs = context.getSharedPreferences("seed_voiceprint_prefs", Context.MODE_PRIVATE)
    private val keyVector = "owner_embedding_csv"
    private val keyThreshold = "owner_threshold"
    private val keyEnabled = "owner_verify_enabled"

    private val numBands = 20
    private val sampleRate = 16_000

    var isEnabled: Boolean
        get() = prefs.getBoolean(keyEnabled, false) && hasEnrolledOwner()
        set(value) = prefs.edit().putBoolean(keyEnabled, value).apply()

    var threshold: Float
        get() = prefs.getFloat(keyThreshold, 0.80f)
        set(value) = prefs.edit().putFloat(keyThreshold, value.coerceIn(0.60f, 0.95f)).apply()

    fun hasEnrolledOwner(): Boolean = !prefs.getString(keyVector, null).isNullOrBlank()

    fun enrollOwner(samples: List<FloatArray>): Boolean {
        val embeddings = samples.mapNotNull { extractEmbedding(it) }
        if (embeddings.size < 2) return false
        val master = averageAndNormalize(embeddings)
        prefs.edit()
            .putString(keyVector, master.joinToString(","))
            .putBoolean(keyEnabled, true)
            .apply()
        return true
    }

    fun verifyOwner(pcm: FloatArray): Pair<Boolean, Float> {
        if (!isEnabled) return true to 1.0f
        val stored = loadStoredEmbedding() ?: return true to 1.0f
        val current = extractEmbedding(pcm) ?: return false to 0f
        val sim = cosineSimilarity(stored, current)
        return (sim >= threshold) to sim
    }

    fun clearEnrollment() {
        prefs.edit().remove(keyVector).putBoolean(keyEnabled, false).apply()
    }

    private fun extractEmbedding(pcm: FloatArray): FloatArray? {
        val frameSize = 400
        val hopSize = 200
        if (pcm.size < frameSize * 4) return null

        val energies = ArrayList<Float>()
        var start = 0
        while (start + frameSize <= pcm.size) {
            var sumSq = 0.0
            for (i in 0 until frameSize) {
                val s = pcm[start + i]
                sumSq += s * s
            }
            energies.add(sqrt(sumSq / frameSize).toFloat())
            start += hopSize
        }
        val maxE = energies.maxOrNull() ?: return null
        val gate = max(0.008f, maxE * 0.22f)

        val frames = ArrayList<FloatArray>()
        var idx = 0
        start = 0
        while (start + frameSize <= pcm.size) {
            if (energies[idx] >= gate) {
                frames.add(computeFrameFeatures(pcm, start, frameSize))
            }
            idx++
            start += hopSize
        }
        if (frames.size < 4) return null
        return averageAndNormalize(frames)
    }

    private fun computeFrameFeatures(pcm: FloatArray, offset: Int, n: Int): FloatArray {
        val windowed = FloatArray(n)
        var zcr = 0
        for (i in 0 until n) {
            val w = (0.54 - 0.46 * cos(2.0 * Math.PI * i / (n - 1))).toFloat()
            val cur = pcm[offset + i]
            windowed[i] = cur * w
            if (i > 0) {
                val prev = pcm[offset + i - 1]
                if ((cur >= 0f && prev < 0f) || (cur < 0f && prev >= 0f)) zcr++
            }
        }

        val fMin = 90.0
        val fMax = 4200.0
        val logMin = ln(fMin)
        val logMax = ln(fMax)
        val bands = FloatArray(numBands)
        var weightedFreq = 0.0
        var totalMag = 0.0

        for (b in 0 until numBands) {
            val freq = exp(logMin + (b + 0.5) / numBands * (logMax - logMin))
            val k = max(1, (freq * n / sampleRate).roundToInt())
            val omega = 2.0 * Math.PI * k / n
            val coeff = 2.0 * cos(omega)
            var s0: Double
            var s1 = 0.0
            var s2 = 0.0
            for (i in 0 until n) {
                s0 = windowed[i] + coeff * s1 - s2
                s2 = s1
                s1 = s0
            }
            val power = max(1e-10, s1 * s1 + s2 * s2 - coeff * s1 * s2)
            val mag = sqrt(power) / n
            bands[b] = log10(1.0 + mag * 120.0).toFloat()
            weightedFreq += freq * mag
            totalMag += mag
        }

        val mean = bands.average().toFloat()
        val out = FloatArray(numBands + 2)
        for (b in 0 until numBands) out[b] = bands[b] - mean
        out[numBands] = ((if (totalMag > 0) weightedFreq / totalMag / fMax else 0.0) * 2.5).toFloat()
        out[numBands + 1] = ((zcr.toFloat() / n) * 2.5f)
        return out
    }

    private fun averageAndNormalize(vectors: List<FloatArray>): FloatArray {
        val dim = vectors[0].size
        val mean = FloatArray(dim)
        for (v in vectors) {
            for (i in 0 until dim) mean[i] += v[i] / vectors.size
        }
        val norm = sqrt(mean.sumOf { (it * it).toDouble() }).toFloat()
        if (norm > 0f) {
            for (i in 0 until dim) mean[i] /= norm
        }
        return mean
    }

    private fun cosineSimilarity(a: FloatArray, b: FloatArray): Float {
        var dot = 0f
        var magA = 0f
        var magB = 0f
        for (i in a.indices) {
            dot += a[i] * b[i]
            magA += a[i] * a[i]
            magB += b[i] * b[i]
        }
        val denom = sqrt(magA) * sqrt(magB)
        return if (denom == 0f) 0f else min(1f, max(0f, dot / denom))
    }

    private fun loadStoredEmbedding(): FloatArray? {
        val csv = prefs.getString(keyVector, null) ?: return null
        return runCatching {
            csv.split(",").map { it.toFloat() }.toFloatArray()
        }.getOrNull()
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/nlu/SeedWakeWordAndIntentParser.kt`,
      name: "SeedWakeWordAndIntentParser.kt",
      language: "kotlin",
      category: "core",
      description: "تشخیص بیدارباش و دستورات فارسی برای کنترل تمام اپلیکیشن‌ها",
      content: `package ${pkg}.nlu

sealed class SeedIntent {
    data object WakeOnly : SeedIntent()
    data class CallContact(val nameQuery: String) : SeedIntent()
    data object HangUpCall : SeedIntent()
    data class OpenApp(val appQuery: String) : SeedIntent()
    data class PlayMedia(val appQuery: String?) : SeedIntent()
    data object StopMedia : SeedIntent()
    data object NextTrack : SeedIntent()
    data object PrevTrack : SeedIntent()
    data class SendMessage(val appQuery: String, val text: String) : SeedIntent()
    data class SetFlashlight(val on: Boolean) : SeedIntent()
    data object OpenWifi : SeedIntent()
    data object OpenBluetooth : SeedIntent()
    data object GoHome : SeedIntent()
    data object GoBack : SeedIntent()
    data object OpenRecents : SeedIntent()
    data object OpenNotifications : SeedIntent()
    data class Scroll(val forward: Boolean) : SeedIntent()
    data class ClickText(val label: String) : SeedIntent()
    data object VolumeUp : SeedIntent()
    data object VolumeDown : SeedIntent()
    data class Unknown(val text: String) : SeedIntent()
}

object SeedWakeWordAndIntentParser {

    private val wakeRegex = Regex(
        """^(?:سلام|هی|هیی|اوکی)?\\s*(?:سید|سیده|seed|sid|sead|سیت|صید)\\b\\s*""",
        RegexOption.IGNORE_CASE
    )

    fun normalizePersian(raw: String): String {
        return raw.lowercase()
            .replace(Regex("[\\u200c\\u200d]"), " ")
            .replace('ي', 'ی')
            .replace('ك', 'ک')
            .replace('ة', 'ه')
            .replace('ۀ', 'ه')
            .replace(Regex("[أإآؤ]"), "ا")
            .replace(Regex("[\\u064B-\\u065F\\u0670]"), "")
            .replace(Regex("[،,؛;:.!?؟\\"'«»()]"), " ")
            .replace(Regex("\\\\s+"), " ")
            .trim()
    }

    fun parse(rawText: String, isAlreadyAwake: Boolean): Pair<Boolean, SeedIntent?> {
        val norm = normalizePersian(rawText)
        val wakeMatch = wakeRegex.find(norm)
        val hadWake = wakeMatch != null
        val command = if (hadWake) norm.removeRange(wakeMatch!!.range).trim() else norm

        if (!isAlreadyAwake && !hadWake) return false to null
        if (hadWake && command.isEmpty()) return true to SeedIntent.WakeOnly

        if (Regex("(تماس.*قطع|قطع تماس|گوشی.*بذار)").containsMatchIn(command)) {
            return hadWake to SeedIntent.HangUpCall
        }

        val callPatterns = listOf(
            Regex("""به\\s+(.+?)\\s+(?:زنگ بزن|تماس بگیر|بگیر)"""),
            Regex("""(?:زنگ بزن|تماس بگیر)\\s+(?:به|با)\\s+(.+)"""),
            Regex("""(?:تماس با|شماره)\\s+(.+?)(?:\\s+رو بگیر|\\s+بگیر|$)""")
        )
        for (regex in callPatterns) {
            val m = regex.find(command)
            if (m != null) {
                val targetName = m.groupValues[1].replace(Regex("\\\\s+(رو|را)$"), "").trim()
                if (targetName.isNotEmpty()) return hadWake to SeedIntent.CallContact(targetName)
            }
        }

        if (Regex("(صفحه اصلی|برو هوم|هوم)").containsMatchIn(command)) return hadWake to SeedIntent.GoHome
        if (Regex("(برگرد|عقب برو|بک بزن)").containsMatchIn(command)) return hadWake to SeedIntent.GoBack
        if (Regex("(اپ های اخیر|برنامه های باز)").containsMatchIn(command)) return hadWake to SeedIntent.OpenRecents
        if (Regex("(اعلان ها|نوتیفیکیشن)").containsMatchIn(command)) return hadWake to SeedIntent.OpenNotifications
        if (Regex("(اسکرول پایین|برو پایین|بیا پایین)").containsMatchIn(command)) return hadWake to SeedIntent.Scroll(true)
        if (Regex("(اسکرول بالا|برو بالا|بیا بالا)").containsMatchIn(command)) return hadWake to SeedIntent.Scroll(false)

        Regex("""(?:روی|رو)\\s+(.+?)\\s+(?:بزن|کلیک کن)""").find(command)?.let {
            return hadWake to SeedIntent.ClickText(it.groupValues[1].trim())
        }

        val turnOn = Regex("(روشن|فعال|باز کن)").containsMatchIn(command)
        val turnOff = Regex("(خاموش|غیرفعال|ببند)").containsMatchIn(command)
        if (Regex("(چراغ قوه|فلش|فلاش)").containsMatchIn(command)) return hadWake to SeedIntent.SetFlashlight(turnOn && !turnOff)
        if (Regex("(وای فای|وایفای|wifi)").containsMatchIn(command)) return hadWake to SeedIntent.OpenWifi
        if (Regex("(بلوتوث|bluetooth)").containsMatchIn(command)) return hadWake to SeedIntent.OpenBluetooth

        Regex("""(?:تو|در)\\s+(.+?)\\s+(?:پیام بده|بنویس|بفرست)\\s+(.+)""").find(command)?.let {
            return hadWake to SeedIntent.SendMessage(it.groupValues[1].trim(), it.groupValues[2].trim())
        }

        if (Regex("(بعدی|next)").containsMatchIn(command)) return hadWake to SeedIntent.NextTrack
        if (Regex("(قبلی|previous)").containsMatchIn(command)) return hadWake to SeedIntent.PrevTrack
        if (Regex("(صدا.*زیاد|بلند)").containsMatchIn(command)) return hadWake to SeedIntent.VolumeUp
        if (Regex("(صدا.*کم|اروم|آروم)").containsMatchIn(command)) return hadWake to SeedIntent.VolumeDown

        val wantsStop = Regex("(استپ|استاپ|استوپ|قطع|متوقف|توقف|پاز|stop|pause)").containsMatchIn(command)
        val wantsPlay = Regex("(پلی|پخش|شروع|ادامه|play|resume)").containsMatchIn(command)

        if (wantsStop) return hadWake to SeedIntent.StopMedia
        if (wantsPlay) {
            val appName = command.replace(Regex("(رو|را|پلی کن|پخش کن|شروع کن|ادامه بده|پلی|پخش|play|resume)"), "").trim()
            return hadWake to SeedIntent.PlayMedia(appName.ifEmpty { null })
        }

        Regex("""(.+?)\\s*(?:رو|را)?\\s*(?:باز کن|اجرا کن|بیار)""").find(command)?.let {
            return hadWake to SeedIntent.OpenApp(it.groupValues[1].trim())
        }

        return hadWake to SeedIntent.Unknown(command)
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/actions/PhoneAndContactManager.kt`,
      name: "PhoneAndContactManager.kt",
      language: "kotlin",
      category: "core",
      description: "جستجوی فازی مخاطبین فارسی گوشی و تماس مستقیم",
      content: `package ${pkg}.actions

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.telecom.TelecomManager
import ${pkg}.nlu.SeedWakeWordAndIntentParser
import kotlin.math.min

data class ContactEntry(val name: String, val phoneNumber: String)

class PhoneAndContactManager(private val context: Context) {

    fun findBestMatch(queryRaw: String): ContactEntry? {
        val query = SeedWakeWordAndIntentParser.normalizePersian(queryRaw)
        val contacts = loadAllContacts()

        contacts.firstOrNull {
            val n = SeedWakeWordAndIntentParser.normalizePersian(it.name)
            n == query || n.split(" ").firstOrNull() == query || n.contains(query)
        }?.let { return it }

        var best: Pair<ContactEntry, Int>? = null
        for (c in contacts) {
            val full = SeedWakeWordAndIntentParser.normalizePersian(c.name)
            val first = full.split(" ").firstOrNull() ?: full
            val d = min(levenshtein(query, full), levenshtein(query, first))
            val maxAllowed = if (first.length <= 3) 1 else 2
            if (d <= maxAllowed && (best == null || d < best.second)) {
                best = c to d
            }
        }
        return best?.first
    }

    @SuppressLint("MissingPermission")
    fun dial(contact: ContactEntry) {
        val intent = Intent(Intent.ACTION_CALL).apply {
            data = Uri.parse("tel:\${Uri.encode(contact.phoneNumber)}")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        context.startActivity(intent)
    }

    @SuppressLint("MissingPermission")
    fun hangUp(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val telecom = context.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            return runCatching { telecom.endCall() }.getOrDefault(false)
        }
        return false
    }

    private fun loadAllContacts(): List<ContactEntry> {
        val list = mutableListOf<ContactEntry>()
        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        runCatching {
            context.contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
                val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (cursor.moveToNext()) {
                    val name = cursor.getString(nameIdx) ?: continue
                    val num = cursor.getString(numIdx) ?: continue
                    list.add(ContactEntry(name, num))
                }
            }
        }
        return list
    }

    private fun levenshtein(a: String, b: String): Int {
        val dp = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            var prev = dp[0]
            dp[0] = i
            for (j in 1..b.length) {
                val temp = dp[j]
                val cost = if (a[i - 1] == b[j - 1]) 0 else 1
                dp[j] = min(min(dp[j] + 1, dp[j - 1] + 1), prev + cost)
                prev = temp
            }
        }
        return dp[b.length]
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/actions/UniversalAppController.kt`,
      name: "UniversalAppController.kt",
      language: "kotlin",
      category: "core",
      description: "کنترل پویای تمام اپلیکیشن‌های نصب‌شده، مدیا، پیام‌رسانی و چراغ قوه",
      content: `package ${pkg}.actions

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.hardware.camera2.CameraManager
import android.media.AudioManager
import android.os.Build
import android.os.SystemClock
import android.provider.AlarmClock
import android.provider.MediaStore
import android.provider.Settings
import android.view.KeyEvent
import ${pkg}.nlu.SeedWakeWordAndIntentParser
import kotlinx.coroutines.delay

data class InstalledAppInfo(val label: String, val packageName: String)

class UniversalAppController(private val context: Context) {

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager

    private val knownAliases = mapOf(
        "تلگرام" to "org.telegram.messenger",
        "واتساپ" to "com.whatsapp",
        "اینستاگرام" to "com.instagram.android",
        "اینستا" to "com.instagram.android",
        "اسپاتیفای" to "com.spotify.music",
        "یوتیوب" to "com.google.android.youtube",
        "کست باکس" to "fm.castbox.audiobook.radio.podcast",
        "کستباکس" to "fm.castbox.audiobook.radio.podcast",
        "نشان" to "org.neshan.map",
        "بلد" to "ir.balad.app",
        "گوگل مپ" to "com.google.android.apps.maps",
        "اسنپ" to "cab.snapp.passenger",
        "تپسی" to "taxi.tap30.passenger",
        "دیجی کالا" to "com.digikala",
        "کروم" to "com.android.chrome"
    )

    fun listInstalledApps(): List<InstalledAppInfo> {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0))
        } else {
            @Suppress("DEPRECATION")
            pm.queryIntentActivities(intent, 0)
        }
        return resolved.map {
            InstalledAppInfo(
                label = it.loadLabel(pm).toString(),
                packageName = it.activityInfo.packageName
            )
        }
    }

    fun findAppPackage(spokenName: String): String? {
        val norm = SeedWakeWordAndIntentParser.normalizePersian(spokenName)
        knownAliases.entries.firstOrNull {
            norm.contains(SeedWakeWordAndIntentParser.normalizePersian(it.key))
        }?.let { return it.value }

        return listInstalledApps().firstOrNull {
            val labelNorm = SeedWakeWordAndIntentParser.normalizePersian(it.label)
            labelNorm == norm || labelNorm.contains(norm) || norm.contains(labelNorm)
        }?.packageName
    }

    fun openApp(spokenName: String): Boolean {
        val norm = SeedWakeWordAndIntentParser.normalizePersian(spokenName)
        when {
            norm.contains("دوربین") -> {
                context.startActivity(Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            }
            norm.contains("تنظیمات") -> {
                context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            }
            norm.contains("ساعت") || norm.contains("الارم") || norm.contains("آلارم") -> {
                context.startActivity(Intent(AlarmClock.ACTION_SHOW_ALARMS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return true
            }
        }

        val pkgName = findAppPackage(spokenName) ?: return false
        val launchIntent = context.packageManager.getLaunchIntentForPackage(pkgName) ?: return false
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        context.startActivity(launchIntent)
        return true
    }

    suspend fun playInApp(spokenName: String? = null) {
        if (!spokenName.isNullOrBlank()) {
            openApp(spokenName)
            delay(650)
        }
        sendMediaKey(KeyEvent.KEYCODE_MEDIA_PLAY)
    }

    fun pauseOrStop() = sendMediaKey(KeyEvent.KEYCODE_MEDIA_PAUSE)
    fun next() = sendMediaKey(KeyEvent.KEYCODE_MEDIA_NEXT)
    fun previous() = sendMediaKey(KeyEvent.KEYCODE_MEDIA_PREVIOUS)

    fun setFlashlight(enabled: Boolean): Boolean {
        return runCatching {
            val camId = cameraManager.cameraIdList.firstOrNull() ?: return false
            cameraManager.setTorchMode(camId, enabled)
            true
        }.getOrDefault(false)
    }

    fun openWifiPanel() {
        val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            Intent(Settings.Panel.ACTION_WIFI)
        } else {
            Intent(Settings.ACTION_WIFI_SETTINGS)
        }
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun openBluetoothSettings() {
        context.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun shareMessageToApp(appName: String, message: String): Boolean {
        val targetPkg = findAppPackage(appName)
        val sendIntent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, message)
            if (targetPkg != null) setPackage(targetPkg)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(sendIntent)
            true
        }.getOrDefault(false)
    }

    fun volumeUp() {
        audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_RAISE, AudioManager.FLAG_SHOW_UI)
    }

    fun volumeDown() {
        audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_LOWER, AudioManager.FLAG_SHOW_UI)
    }

    private fun sendMediaKey(keyCode: Int) {
        val now = SystemClock.uptimeMillis()
        audioManager.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, keyCode, 0))
        audioManager.dispatchMediaKeyEvent(KeyEvent(now, now + 10, KeyEvent.ACTION_UP, keyCode, 0))
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/actions/PersianTtsManager.kt`,
      name: "PersianTtsManager.kt",
      language: "kotlin",
      category: "core",
      description: usePiperTts
        ? `پاسخ صوتی فارسی ۱۰۰٪ آفلاین با Piper VITS (${rawConfig.ttsVoice}) + fallback سیستمی`
        : "پاسخ صوتی آفلاین فارسی با موتور TTS داخلی گوشی",
      content: usePiperTts
        ? `package ${pkg}.actions

import android.content.Context
import android.content.res.AssetManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.speech.tts.TextToSpeech
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File
import java.io.FileOutputStream
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger

/**
 * موتور پاسخ صوتی فارسی کاملاً آفلاین (بدون نیاز به اینترنت یا پک فارسی گوگل!).
 * مدل عصبی Piper VITS فارسی (${piperModelName}) داخل خود APK بسته‌بندی شده است.
 * در صورت نبود فایل مدل روی دستگاه‌های خاص، خودکار به Android TTS آفلاین fallback می‌کند.
 */
class PersianTtsManager(private val context: Context) : TextToSpeech.OnInitListener {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val speakToken = AtomicInteger(0)

    @Volatile
    private var offlineTts: OfflineTts? = null
    @Volatile
    private var activeTrack: AudioTrack? = null

    private var fallbackTts: TextToSpeech? = null
    @Volatile
    private var fallbackReady = false

    init {
        fallbackTts = TextToSpeech(context, this)
        scope.launch { initBundledPiperVoice() }
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val faLocale = Locale("fa", "IR")
            val result = fallbackTts?.setLanguage(faLocale)
            fallbackReady =
                result != null &&
                    result != TextToSpeech.LANG_MISSING_DATA &&
                    result != TextToSpeech.LANG_NOT_SUPPORTED
            fallbackTts?.setSpeechRate(1.0f)
        }
    }

    private fun initBundledPiperVoice() {
        runCatching {
            val baseDir = File(context.filesDir, "tts")
            val modelFile = File(baseDir, "model.onnx")
            val tokensFile = File(baseDir, "tokens.txt")
            val espeakDir = File(baseDir, "espeak-ng-data")

            if (!modelFile.exists() || modelFile.length() == 0L) {
                copyAssetDir(context.assets, "tts", baseDir)
            }
            if (!modelFile.exists() || !tokensFile.exists()) return

            val vitsConfig = OfflineTtsVitsModelConfig(
                model = modelFile.absolutePath,
                tokens = tokensFile.absolutePath,
                dataDir = if (espeakDir.exists()) espeakDir.absolutePath else "",
                noiseScale = 0.667f,
                noiseScaleW = 0.8f,
                lengthScale = 1.0f
            )
            val ttsConfig = OfflineTtsConfig(
                model = OfflineTtsModelConfig(
                    vits = vitsConfig,
                    numThreads = 2,
                    provider = "cpu",
                    debug = false
                ),
                maxNumSentences = 1
            )
            offlineTts = OfflineTts(assetManager = null, config = ttsConfig)
        }
    }

    fun speak(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return

        val token = speakToken.incrementAndGet()
        stopCurrentAudio()

        val engine = offlineTts
        if (engine != null) {
            scope.launch {
                val audio = runCatching { engine.generate(text = clean, sid = 0, speed = 1.0f) }.getOrNull()
                if (audio == null || audio.samples.isEmpty() || token != speakToken.get()) {
                    if (token == speakToken.get() && fallbackReady) {
                        fallbackTts?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "seed_fb_\$token")
                    }
                    return@launch
                }
                playFloatPcm(audio.samples, audio.sampleRate, token)
            }
        } else if (fallbackReady) {
            fallbackTts?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "seed_fb_\$token")
        }
    }

    private fun playFloatPcm(samples: FloatArray, sampleRate: Int, token: Int) {
        val minBuf = AudioTrack.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_FLOAT
        ).coerceAtLeast(samples.size * 4)

        val track = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                    .setSampleRate(sampleRate)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(minBuf)
            .setTransferMode(AudioTrack.MODE_STATIC)
            .build()

        if (token != speakToken.get()) {
            track.release()
            return
        }

        activeTrack = track
        runCatching {
            track.write(samples, 0, samples.size, AudioTrack.WRITE_BLOCKING)
            track.play()
            val durationMs = (samples.size * 1000L / sampleRate).coerceAtLeast(250L) + 120L
            Thread.sleep(durationMs)
        }
        runCatching {
            track.stop()
            track.release()
        }
        if (activeTrack === track) activeTrack = null
    }

    private fun stopCurrentAudio() {
        runCatching {
            activeTrack?.pause()
            activeTrack?.flush()
            activeTrack?.stop()
            activeTrack?.release()
        }
        activeTrack = null
        fallbackTts?.stop()
    }

    private fun copyAssetDir(assets: AssetManager, assetPath: String, destDir: File) {
        val children = assets.list(assetPath).orEmpty()
        if (children.isEmpty()) {
            destDir.parentFile?.mkdirs()
            assets.open(assetPath).use { input ->
                FileOutputStream(destDir).use { output -> input.copyTo(output) }
            }
            return
        }
        destDir.mkdirs()
        for (name in children) {
            copyAssetDir(assets, "\$assetPath/\$name", File(destDir, name))
        }
    }

    fun shutdown() {
        speakToken.incrementAndGet()
        stopCurrentAudio()
        runCatching { offlineTts?.release() }
        offlineTts = null
        fallbackTts?.shutdown()
        fallbackTts = null
        scope.cancel()
    }
}
`
        : `package ${pkg}.actions

import android.content.Context
import android.speech.tts.TextToSpeech
import java.util.Locale

class PersianTtsManager(context: Context) : TextToSpeech.OnInitListener {

    private val tts = TextToSpeech(context, this)
    private var ready = false

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val faLocale = Locale("fa", "IR")
            val result = tts.setLanguage(faLocale)
            ready = result != TextToSpeech.LANG_MISSING_DATA && result != TextToSpeech.LANG_NOT_SUPPORTED
            tts.setSpeechRate(1.02f)
        }
    }

    fun speak(text: String) {
        if (!ready) return
        tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "seed_reply_\${System.currentTimeMillis()}")
    }

    fun shutdown() {
        tts.stop()
        tts.shutdown()
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/assistant/SeedVoiceInteractionService.kt`,
      name: "SeedVoiceInteractionService.kt",
      language: "kotlin",
      category: "service",
      description: "سرویس دستیار سیستم مثل Samsung Bixby با Overlay شناور روی همه اپ‌ها",
      content: `package ${pkg}.assistant

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import ${pkg}.service.SeedForegroundService

class SeedVoiceInteractionService : VoiceInteractionService() {
    override fun onReady() {
        super.onReady()
        startForegroundService(Intent(this, SeedForegroundService::class.java))
    }
}

class SeedVoiceSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession {
        return SeedOverlaySession(this)
    }
}

class SeedOverlaySession(private val ctx: Context) : VoiceInteractionSession(ctx) {

    override fun onCreateContentView(): View {
        val card = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(48, 40, 48, 52)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#EB111418"))
                cornerRadii = floatArrayOf(64f, 64f, 64f, 64f, 0f, 0f, 0f, 0f)
                setStroke(2, Color.parseColor("#4410B981"))
            }
        }

        val title = TextView(ctx).apply {
            text = "${appNameKt} · ${wakeReplyKt}"
            setTextColor(Color.parseColor("#F3F5F7"))
            textSize = 18f
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(ctx).apply {
            text = "آفلاین · در حال شنیدن دستور..."
            setTextColor(Color.parseColor("#98A2B3"))
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, 12, 0, 0)
        }

        card.addView(title)
        card.addView(subtitle)

        return LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.BOTTOM
            addView(
                card,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
            setOnClickListener { hide() }
        }
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        val wakeIntent = Intent(ctx, SeedForegroundService::class.java).apply {
            action = SeedForegroundService.ACTION_WAKE_FROM_SYSTEM
        }
        ctx.startForegroundService(wakeIntent)
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/assistant/SeedOverlayActivity.kt`,
      name: "SeedOverlayActivity.kt",
      language: "kotlin",
      category: "service",
      description: "روشن کردن صفحه قفل و نمایش نوار شناور روی Lock Screen",
      content: `package ${pkg}.assistant

import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

class SeedOverlayActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        val statusText = intent?.getStringExtra("status_text") ?: "${wakeReplyKt}"
        val isVerified = intent?.getBooleanExtra("verified", true) ?: true

        setContent {
            LaunchedEffect(Unit) {
                delay(4_500)
                finish()
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .clickable { finish() },
                contentAlignment = Alignment.BottomCenter
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 20.dp)
                        .background(Color(0xEB14171B), RoundedCornerShape(24.dp))
                        .padding(horizontal = 20.dp, vertical = 18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        text = if (isVerified) "${appNameKt} · صاحب گوشی تأیید شد" else "${appNameKt} · دسترسی رد شد",
                        color = if (isVerified) Color(0xFF10B981) else Color(0xFFEF4444),
                        fontSize = 12.sp
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = statusText,
                        color = Color(0xFFF3F5F7),
                        fontSize = 18.sp
                    )
                }
            }
        }
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/receiver/BootCompletedReceiver.kt`,
      name: "BootCompletedReceiver.kt",
      language: "kotlin",
      category: "service",
      description: "اجرای خودکار دستیار بعد از روشن شدن گوشی",
      content: `package ${pkg}.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import ${pkg}.service.SeedForegroundService

class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            context.startForegroundService(Intent(context, SeedForegroundService::class.java))
        }
    }
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/service/SeedForegroundService.kt`,
      name: "SeedForegroundService.kt",
      language: "kotlin",
      category: "service",
      description: "سرویس همیشه‌فعال آفلاین، میکروفون گوشی و هندزفری بلوتوثی (SCO)",
      content: `package ${pkg}.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.support.v4.media.session.MediaSessionCompat
import androidx.core.app.NotificationCompat${
        rawConfig.includeAccessibilityControl
          ? `\nimport ${pkg}.accessibility.SeedAccessibilityService`
          : ""
      }
import ${pkg}.actions.PersianTtsManager
import ${pkg}.actions.PhoneAndContactManager
import ${pkg}.actions.UniversalAppController
import ${pkg}.asr.TinyAsrEngine
import ${pkg}.assistant.SeedOverlayActivity
import ${pkg}.auth.SpeakerVerifier
import ${pkg}.nlu.SeedIntent
import ${pkg}.nlu.SeedWakeWordAndIntentParser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class SeedForegroundService : Service() {

    companion object {
        const val ACTION_WAKE_FROM_SYSTEM = "${pkg}.action.WAKE_FROM_SYSTEM"
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var tinyAsr: TinyAsrEngine
    private lateinit var tts: PersianTtsManager
    private lateinit var contacts: PhoneAndContactManager
    private lateinit var apps: UniversalAppController
    private lateinit var verifier: SpeakerVerifier
    private lateinit var audioManager: AudioManager
    private var mediaSession: MediaSessionCompat? = null

    private var isAwake = false
    private var sleepJob: Job? = null
    private var listenJob: Job? = null

    private val scoReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            // تغییر خودکار ورودی صدا هنگام اتصال هندزفری بلوتوثی
        }
    }

    override fun onCreate() {
        super.onCreate()
        tinyAsr = TinyAsrEngine(this)
        tts = PersianTtsManager(this)
        contacts = PhoneAndContactManager(this)
        apps = UniversalAppController(this)
        verifier = SpeakerVerifier(this)
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager

        val filter = IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(scoReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(scoReceiver, filter)
        }
        setupHeadsetButtonSession()
        val initialNotif = buildNotification("${appNameKt} آفلاین در حال بارگذاری مدل TinyASR...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            runCatching {
                startForeground(
                    1001,
                    initialNotif,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                )
            }.onFailure {
                startForeground(1001, initialNotif)
            }
        } else {
            startForeground(1001, initialNotif)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        enableBluetoothHeadsetMic()
        if (listenJob == null) {
            listenJob = scope.launch {
                val ok = tinyAsr.initialize()
                updateNotification(
                    if (ok) "آماده شنیدن آفلاین «سلام سید»" else "خطا در بارگذاری مدل TinyASR (${modelFileBase}.tzf)"
                )
                if (ok) {
                    tinyAsr.listenLoop(
                        onRms = {},
                        onTranscript = { text, pcm -> handleTranscript(text, pcm) },
                        onError = { err -> updateNotification(err) }
                    )
                }
            }
        }
        if (intent?.action == ACTION_WAKE_FROM_SYSTEM) {
            wakeUp()
            showLockOverlay("${wakeReplyKt}", verified = true)
            tts.speak("${wakeReplyKt}")
        }
        return START_STICKY
    }

    private fun handleTranscript(text: String, pcm: FloatArray) {
        val (wakeDetected, intent) = SeedWakeWordAndIntentParser.parse(text, isAwake)
        if (intent == null) return

        val (isOwner, score) = verifier.verifyOwner(pcm)
        if (!isOwner) {
            showLockOverlay("صدای صاحب گوشی شناسایی نشد (\${(score * 100).toInt()}%)", verified = false)
            tts.speak("صدای صاحب گوشی شناسایی نشد")
            goToSleep()
            return
        }

        acquireBriefWakeLock()
        if (wakeDetected) wakeUp()

        when (intent) {
            SeedIntent.WakeOnly -> {
                showLockOverlay("${wakeReplyKt}", verified = true)
                tts.speak("${wakeReplyKt}")
            }
            is SeedIntent.CallContact -> {
                val match = contacts.findBestMatch(intent.nameQuery)
                if (match != null) {
                    showLockOverlay("در حال تماس با \${match.name}", verified = true)
                    tts.speak("در حال تماس با \${match.name}")
                    contacts.dial(match)
                    goToSleep()
                } else {
                    tts.speak("مخاطب \${intent.nameQuery} پیدا نشد")
                }
            }
            SeedIntent.HangUpCall -> {
                contacts.hangUp()
                tts.speak("تماس قطع شد")
                goToSleep()
            }
            is SeedIntent.OpenApp -> {
                val ok = apps.openApp(intent.appQuery)
                val msg = if (ok) "\${intent.appQuery} باز شد" else "اپلیکیشن \${intent.appQuery} پیدا نشد"
                showLockOverlay(msg, verified = true)
                tts.speak(msg)
                goToSleep()
            }
            is SeedIntent.PlayMedia -> {
                val label = intent.appQuery ?: "پخش"
                tts.speak("\$label در حال پخش است")
                scope.launch { apps.playInApp(intent.appQuery) }
                goToSleep()
            }
            SeedIntent.StopMedia -> {
                apps.pauseOrStop()
                tts.speak("پخش متوقف شد")
                goToSleep()
            }
            is SeedIntent.SendMessage -> {
                apps.shareMessageToApp(intent.appQuery, intent.text)
                tts.speak("پیام در \${intent.appQuery} آماده ارسال شد")
                goToSleep()
            }
            is SeedIntent.SetFlashlight -> {
                apps.setFlashlight(intent.on)
                tts.speak(if (intent.on) "چراغ قوه روشن شد" else "چراغ قوه خاموش شد")
            }
            SeedIntent.OpenWifi -> apps.openWifiPanel()
            SeedIntent.OpenBluetooth -> apps.openBluetoothSettings()${
              rawConfig.includeAccessibilityControl
                ? `
            SeedIntent.GoHome -> SeedAccessibilityService.instance?.goHome()
            SeedIntent.GoBack -> SeedAccessibilityService.instance?.goBack()
            SeedIntent.OpenRecents -> SeedAccessibilityService.instance?.openRecents()
            SeedIntent.OpenNotifications -> SeedAccessibilityService.instance?.openNotifications()
            is SeedIntent.Scroll -> SeedAccessibilityService.instance?.scroll(intent.forward)
            is SeedIntent.ClickText -> SeedAccessibilityService.instance?.clickByText(intent.label)`
                : `
            SeedIntent.GoHome,
            SeedIntent.GoBack,
            SeedIntent.OpenRecents,
            SeedIntent.OpenNotifications,
            is SeedIntent.Scroll,
            is SeedIntent.ClickText -> tts.speak("سرویس دسترسی‌پذیری غیرفعال است")`
            }
            SeedIntent.NextTrack -> apps.next()
            SeedIntent.PrevTrack -> apps.previous()
            SeedIntent.VolumeUp -> apps.volumeUp()
            SeedIntent.VolumeDown -> apps.volumeDown()
            is SeedIntent.Unknown -> tts.speak("متوجه دستور نشدم")
        }
    }

    private fun wakeUp() {
        isAwake = true
        sleepJob?.cancel()
        sleepJob = scope.launch {
            delay(10_000)
            isAwake = false
        }
    }

    private fun goToSleep() {
        sleepJob?.cancel()
        isAwake = false
    }

    private fun acquireBriefWakeLock() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "seed:voice_wake")
        lock.acquire(6_000L)
    }

    private fun showLockOverlay(message: String, verified: Boolean) {
        val overlayIntent = Intent(this, SeedOverlayActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("status_text", message)
            putExtra("verified", verified)
        }
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val isLockedOrScreenOff = !pm.isInteractive

        if (isLockedOrScreenOff) {
            // روش رسمی اندروید ۱۰ تا ۱۵ برای بیدار کردن مطمئن صفحه قفل با Full-Screen Intent
            val pi = android.app.PendingIntent.getActivity(
                this,
                2002,
                overlayIntent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )
            val mgr = getSystemService(NotificationManager::class.java)
            mgr.createNotificationChannel(
                NotificationChannel(
                    "seed_wake_channel",
                    "${appNameKt} Lock Screen Wake",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply { lockscreenVisibility = Notification.VISIBILITY_PUBLIC }
            )
            val wakeNotif = NotificationCompat.Builder(this, "seed_wake_channel")
                .setContentTitle("${appNameKt}")
                .setContentText(message)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setFullScreenIntent(pi, true)
                .setAutoCancel(true)
                .setTimeoutAfter(5_000L)
                .build()
            mgr.notify(2002, wakeNotif)
        }

        runCatching { startActivity(overlayIntent) }
    }

    private fun enableBluetoothHeadsetMic() {
        runCatching {
            if (audioManager.isBluetoothScoAvailableOffCall) {
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                audioManager.startBluetoothSco()
                audioManager.isBluetoothScoOn = true
            }
        }
    }

    private fun setupHeadsetButtonSession() {
        mediaSession = MediaSessionCompat(this, "SeedHeadsetSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onMediaButtonEvent(mediaButtonEvent: Intent?): Boolean {
                    wakeUp()
                    showLockOverlay("${wakeReplyKt}", verified = true)
                    tts.speak("${wakeReplyKt}")
                    return true
                }
            })
            isActive = true
        }
    }

    private fun updateNotification(text: String) {
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.notify(1001, buildNotification(text))
    }

    private fun buildNotification(text: String): Notification {
        val channelId = "seed_voice_channel"
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.createNotificationChannel(
            NotificationChannel(channelId, "${appNameKt} Voice Service", NotificationManager.IMPORTANCE_LOW)
        )
        return NotificationCompat.Builder(this, channelId)
            .setContentTitle("${appNameKt} · آفلاین")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        runCatching { unregisterReceiver(scoReceiver) }
        runCatching {
            audioManager.isBluetoothScoOn = false
            audioManager.stopBluetoothSco()
            audioManager.mode = AudioManager.MODE_NORMAL
        }
        mediaSession?.release()
        tinyAsr.release()
        tts.shutdown()
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
`,
    },
    {
      path: `${prefix}app/src/main/java/${pkgPath}/MainActivity.kt`,
      name: "MainActivity.kt",
      language: "kotlin",
      category: "ui",
      description: "ویزارد هوشمند درخواست تمام مجوزهای لازم (قفل و باز، صدا، میکروفون، مخاطبین، هندزفری و کنترل اپ‌ها)",
      content: `package ${pkg}

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.lifecycleScope
import ${pkg}.auth.SpeakerVerifier
import ${pkg}.service.SeedForegroundService${
        enableAutoUpdate
          ? `\nimport ${pkg}.update.GitHubAutoUpdater\nimport ${pkg}.update.ReleaseInfo`
          : ""
      }${
        rawConfig.includeVoiceEnrollment
          ? `\nimport ${pkg}.ui.VoiceEnrollmentActivity`
          : ""
      }
import kotlinx.coroutines.launch

private data class PermissionStatus(
    val runtimeOk: Boolean = false,
    val overlayOk: Boolean = false,
    val fullScreenOk: Boolean = true,
    val batteryOk: Boolean = false,
    val accessibilityOk: Boolean = true,
    val assistantOk: Boolean = false,
    val voiceEnrolled: Boolean = true,
) {
    val totalSteps: Int
        get() = listOf(
            true, // runtime
            true, // overlay
            true, // fullScreen
            true, // battery
            ${rawConfig.includeAccessibilityControl ? "true" : "false"},
            true, // default assistant
            ${rawConfig.includeVoiceEnrollment ? "true" : "false"},
        ).count { it }

    val completedSteps: Int
        get() = listOf(
            runtimeOk,
            overlayOk,
            fullScreenOk,
            batteryOk,
            ${rawConfig.includeAccessibilityControl ? "accessibilityOk" : "true"},
            assistantOk,
            ${rawConfig.includeVoiceEnrollment ? "voiceEnrolled" : "true"},
        ).countIndexedActive()

    private fun List<Boolean>.countIndexedActive(): Int {
        val requiredFlags = listOf(
            true,
            true,
            true,
            true,
            ${rawConfig.includeAccessibilityControl ? "true" : "false"},
            true,
            ${rawConfig.includeVoiceEnrollment ? "true" : "false"},
        )
        var count = 0
        for (i in indices) if (requiredFlags[i] && this[i]) count++
        return count
    }

    val allReady: Boolean get() = completedSteps == totalSteps
}

class MainActivity : ComponentActivity() {

    private var serviceRunning by mutableStateOf(false)
    private var status by mutableStateOf(PermissionStatus())${
      enableAutoUpdate
        ? `
    private lateinit var updater: GitHubAutoUpdater
    private var updateAutoEnabled by mutableStateOf(true)
    private var updateStatus by mutableStateOf("نسخه فعلی: v\${BuildConfig.VERSION_NAME}")
    private var availableRelease by mutableStateOf<ReleaseInfo?>(null)
    private var updateProgress by mutableStateOf<Int?>(null)
    private var checkingUpdate by mutableStateOf(false)`
        : ""
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { granted ->
        refreshStatuses()
        if (granted[Manifest.permission.RECORD_AUDIO] == true) {
            startSeedService()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        refreshStatuses()${
          enableAutoUpdate
            ? `
        updater = GitHubAutoUpdater(this)
        updateAutoEnabled = updater.autoCheckEnabled
        if (updater.shouldRunDailyAutoCheck()) {
            triggerUpdateCheck(silent = true)
        }`
            : ""
        }

        // درخواست خودکار تمام مجوزهای اصلی در اولین ورود به اپلیکیشن
        val prefs = getSharedPreferences("seed_setup_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("initial_runtime_asked", false) && !status.runtimeOk) {
            prefs.edit().putBoolean("initial_runtime_asked", true).apply()
            requestAllRuntimePermissions()
        }

        setContent {
            val s = status
            val progress = if (s.totalSteps > 0) s.completedSteps.toFloat() / s.totalSteps else 0f

            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF0C0E10)) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 20.dp, vertical = 26.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(
                            text = "${appNameKt}",
                            fontSize = 30.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFFF3F5F7)
                        )
                        Text(
                            text = "آفلاین کامل · TinyASR (${modelFileBase}.tzf) + ${usePiperTts ? `صدای فارسی Piper (${rawConfig.ttsVoice})` : "TTS داخلی گوشی"}",
                            fontSize = 12.sp,
                            color = Color(0xFF98A2B3)
                        )

                        // نوار پیشرفت آماده‌سازی کامل
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color(0xFF14171B), RoundedCornerShape(14.dp))
                                .border(1.dp, Color(0xFF23282E), RoundedCornerShape(14.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = if (s.allReady) "تمام دسترسی‌ها کامل است" else "تکمیل دسترسی‌های لازم",
                                    color = Color(0xFFF3F5F7),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Text(
                                    text = "\${s.completedSteps} از \${s.totalSteps}",
                                    color = if (s.allReady) Color(0xFF10B981) else Color(0xFF98A2B3),
                                    fontSize = 12.sp
                                )
                            }
                            LinearProgressIndicator(
                                progress = { progress },
                                color = Color(0xFF10B981),
                                trackColor = Color(0xFF23282E),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(6.dp)
                            )
                        }

                        // دکمه هوشمند گام بعدی یا شروع/توقف سرویس
                        Button(
                            onClick = {
                                if (!s.allReady) {
                                    openNextMissingPermission(s)
                                } else if (!serviceRunning) {
                                    startSeedService()
                                } else {
                                    stopService(Intent(this@MainActivity, SeedForegroundService::class.java))
                                    serviceRunning = false
                                }
                            },
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = if (serviceRunning && s.allReady) Color(0xFFEF4444) else Color(0xFF10B981)
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(52.dp)
                        ) {
                            Text(
                                text = when {
                                    !s.allReady -> "درخواست دسترسی بعدی (\${s.completedSteps}/\${s.totalSteps})"
                                    serviceRunning -> "توقف سرویس دستیار"
                                    else -> "شروع سرویس آفلاین دستیار"
                                },
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF0C0E10)
                            )
                        }

                        SetupPermissionCard(
                            title = "۱. میکروفون، صدا، مخاطبین، تماس و هندزفری",
                            subtitle = "اجازه گوش‌دادن مداوم، پاسخ صوتی، شماره‌گیری و اتصال به بلوتوث",
                            granted = s.runtimeOk,
                            onClick = { requestAllRuntimePermissions() }
                        )

                        SetupPermissionCard(
                            title = "۲. نمایش روی سایر برنامه‌ها (Overlay)",
                            subtitle = "باز شدن نوار شناور دستیار مثل Bixby روی همه اپلیکیشن‌ها",
                            granted = s.overlayOk,
                            onClick = { openOverlaySettings() }
                        )

                        SetupPermissionCard(
                            title = "۳. بیدار شدن روی صفحه قفل (Full-Screen Intent)",
                            subtitle = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                                "روشن شدن و اجرای فرمان هنگام قفل بودن صفحه گوشی (اندروید ۱۴+)"
                            } else {
                                "روی اندروید ۱۰ تا ۱۳ به‌صورت خودکار فعال است"
                            },
                            granted = s.fullScreenOk,
                            onClick = { openFullScreenSettings() }
                        )

                        SetupPermissionCard(
                            title = "۴. عدم محدودیت باتری (Unrestricted)",
                            subtitle = "جلوگیری از بسته‌شدن دستیار پس از خاموش شدن صفحه",
                            granted = s.batteryOk,
                            onClick = { openBatterySettings() }
                        )
${
  rawConfig.includeAccessibilityControl
    ? `
                        SetupPermissionCard(
                            title = "۵. دسترسی‌پذیری برای کنترل تمام اپ‌ها (Accessibility)",
                            subtitle = "کلیک، اسکرول، بازگشت، صفحه اصلی و کنترل داخلی هر اپلیکیشن",
                            granted = s.accessibilityOk,
                            onClick = { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                        )
`
    : ""
}
                        SetupPermissionCard(
                            title = "${rawConfig.includeAccessibilityControl ? "۶" : "۵"}. انتخاب به‌عنوان دستیار پیش‌فرض (جایگزین Bixby)",
                            subtitle = "فعال‌سازی با دکمه کناری گوشی، هندزفری یا عبارت «سلام سید»",
                            granted = s.assistantOk,
                            onClick = { openAssistantSettings() }
                        )
${
  rawConfig.includeVoiceEnrollment
    ? `
                        SetupPermissionCard(
                            title = "${rawConfig.includeAccessibilityControl ? "۷" : "۶"}. ثبت ۳ مرحله‌ای صدای صاحب گوشی",
                            subtitle = "احراز هویت آفلاین برای اجرای دستور فقط توسط صدای شما",
                            granted = s.voiceEnrolled,
                            onClick = {
                                startActivity(Intent(this@MainActivity, VoiceEnrollmentActivity::class.java))
                            }
                        )
`
    : ""
}${
  enableAutoUpdate
    ? `
                        Spacer(Modifier.height(4.dp))
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(Color(0xFF14171B), RoundedCornerShape(14.dp))
                                .border(1.dp, Color(0xFF23282E), RoundedCornerShape(14.dp))
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "آپدیت خودکار از GitHub (${githubRepo})",
                                    color = Color(0xFFF3F5F7),
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold
                                )
                                Switch(
                                    checked = updateAutoEnabled,
                                    onCheckedChange = {
                                        updateAutoEnabled = it
                                        updater.autoCheckEnabled = it
                                    }
                                )
                            }
                            Text(
                                text = updateStatus,
                                color = Color(0xFF98A2B3),
                                fontSize = 11.5.sp
                            )
                            val pct = updateProgress
                            if (pct != null) {
                                LinearProgressIndicator(
                                    progress = { pct / 100f },
                                    color = Color(0xFF10B981),
                                    trackColor = Color(0xFF23282E),
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(6.dp)
                                )
                            }
                            val rel = availableRelease
                            Button(
                                enabled = !checkingUpdate && pct == null,
                                onClick = {
                                    if (rel != null) {
                                        downloadAndInstallUpdate(rel)
                                    } else {
                                        triggerUpdateCheck(silent = false)
                                    }
                                },
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = if (rel != null) Color(0xFF10B981) else Color(0xFF1A1E23)
                                ),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = when {
                                        pct != null -> "در حال دانلود... \${pct}%"
                                        checkingUpdate -> "در حال بررسی..."
                                        rel != null -> "دانلود و نصب \${rel.tagName}"
                                        else -> "بررسی نسخه جدید از گیت‌هاب"
                                    },
                                    color = if (rel != null) Color(0xFF0C0E10) else Color(0xFFF3F5F7),
                                    fontSize = 12.5.sp
                                )
                            }
                        }
`
    : ""
}
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        refreshStatuses()
    }

    private fun requiredRuntimePermissions(): Array<String> {
        val perms = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.READ_CONTACTS,
            Manifest.permission.READ_PHONE_STATE,
            Manifest.permission.CALL_PHONE,
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            perms.add(Manifest.permission.ANSWER_PHONE_CALLS)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms.add(Manifest.permission.BLUETOOTH_CONNECT)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        return perms.toTypedArray()
    }

    private fun requestAllRuntimePermissions() {
        permissionLauncher.launch(requiredRuntimePermissions())
    }

    private fun openNextMissingPermission(s: PermissionStatus) {
        when {
            !s.runtimeOk -> requestAllRuntimePermissions()
            !s.overlayOk -> openOverlaySettings()
            !s.fullScreenOk -> openFullScreenSettings()
            !s.batteryOk -> openBatterySettings()${
              rawConfig.includeAccessibilityControl
                ? `
            !s.accessibilityOk -> startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))`
                : ""
            }
            !s.assistantOk -> openAssistantSettings()${
              rawConfig.includeVoiceEnrollment
                ? `
            !s.voiceEnrolled -> startActivity(Intent(this, VoiceEnrollmentActivity::class.java))`
                : ""
            }
        }
    }

    private fun openOverlaySettings() {
        runCatching {
            startActivity(
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:\$packageName")
                )
            )
        }
    }

    private fun openFullScreenSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            runCatching {
                startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                        Uri.parse("package:\$packageName")
                    )
                )
            }
        } else {
            openOverlaySettings()
        }
    }

    private fun openBatterySettings() {
        runCatching {
            startActivity(
                Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:\$packageName")
                )
            )
        }.onFailure {
            runCatching { startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
        }
    }

    private fun openAssistantSettings() {
        runCatching {
            startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS))
        }.onFailure {
            runCatching {
                startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS))
            }
        }
    }

    private fun refreshStatuses() {
        val runtimeOk = requiredRuntimePermissions().all {
            ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
        }
        val overlayOk = Settings.canDrawOverlays(this)
        val fullScreenOk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.canUseFullScreenIntent()
        } else {
            true
        }
        val pm = getSystemService(PowerManager::class.java)
        val batteryOk = pm.isIgnoringBatteryOptimizations(packageName)

        val enabledAccessibility = Settings.Secure.getString(
            contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ).orEmpty()
        val accessibilityOk = ${
          rawConfig.includeAccessibilityControl
            ? `enabledAccessibility.contains("\$packageName/")`
            : "true"
        }

        // اندروید ۱۰ در برخی رام‌ها (مانند سامسونگ One UI 2) از voice_interaction_service استفاده می‌کند
        val currentAssistant = Settings.Secure.getString(contentResolver, "assistant").orEmpty()
        val currentVoiceService = Settings.Secure.getString(contentResolver, "voice_interaction_service").orEmpty()
        val assistantOk = currentAssistant.contains(packageName) || currentVoiceService.contains(packageName)

        val verifier = SpeakerVerifier(this)
        val voiceEnrolled = ${
          rawConfig.includeVoiceEnrollment
            ? "verifier.hasEnrolledOwner()"
            : "true"
        }

        status = PermissionStatus(
            runtimeOk = runtimeOk,
            overlayOk = overlayOk,
            fullScreenOk = fullScreenOk,
            batteryOk = batteryOk,
            accessibilityOk = accessibilityOk,
            assistantOk = assistantOk,
            voiceEnrolled = voiceEnrolled,
        )
    }

    private fun startSeedService() {
        startForegroundService(Intent(this, SeedForegroundService::class.java))
        serviceRunning = true
    }${
      enableAutoUpdate
        ? `

    private fun triggerUpdateCheck(silent: Boolean) {
        if (checkingUpdate) return
        checkingUpdate = true
        if (!silent) updateStatus = "در حال بررسی Releases مخزن ${githubRepo}..."
        lifecycleScope.launch {
            val result = updater.checkForUpdate()
            checkingUpdate = false
            result.onSuccess { rel ->
                availableRelease = rel
                updateStatus = if (rel != null) {
                    "نسخه جدید \${rel.tagName} آماده دانلود و نصب است!"
                } else {
                    "شما روی آخرین نسخه (v\${BuildConfig.VERSION_NAME}) هستید."
                }
            }.onFailure { err ->
                if (!silent) {
                    updateStatus = "بررسی انجام نشد (اینترنت یا Release در دسترس نیست): \${err.message ?: ""}"
                }
            }
        }
    }

    private fun downloadAndInstallUpdate(rel: ReleaseInfo) {
        if (!updater.canInstallPackages()) {
            updateStatus = "لطفاً مجوز نصب آپدیت (Install unknown apps) را فعال کنید و دوباره بزنید."
            updater.openInstallUnknownAppsSettings()
            return
        }
        updateProgress = 0
        lifecycleScope.launch {
            val res = updater.downloadApk(rel) { pct -> updateProgress = pct }
            updateProgress = null
            res.onSuccess { apk ->
                updateStatus = "دانلود کامل شد؛ در حال باز کردن نصب‌کننده..."
                updater.promptInstall(apk)
            }.onFailure { err ->
                updateStatus = "خطا در دانلود آپدیت: \${err.message ?: ""}"
            }
        }
    }`
        : ""
    }
}

@Composable
private fun SetupPermissionCard(
    title: String,
    subtitle: String,
    granted: Boolean,
    onClick: () -> Unit,
) {
    val borderColor = if (granted) Color(0xFF10B981) else Color(0xFF23282E)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xFF14171B), RoundedCornerShape(14.dp))
            .border(1.dp, borderColor, RoundedCornerShape(14.dp))
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = title,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color(0xFFF3F5F7),
                modifier = Modifier.weight(1f)
            )
            Spacer(Modifier.width(8.dp))
            Text(
                text = if (granted) "فعال ✓" else "تنظیم ←",
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                color = if (granted) Color(0xFF10B981) else Color(0xFFF59E0B)
            )
        }
        Text(
            text = subtitle,
            fontSize = 11.5.sp,
            color = Color(0xFF98A2B3),
            lineHeight = 17.sp
        )
    }
}
`,
    },
  ];

  if (rawConfig.includeAccessibilityControl) {
    files.push(
      {
        path: `${prefix}app/src/main/res/xml/accessibility_service_config.xml`,
        name: "accessibility_service_config.xml",
        language: "xml",
        category: "config",
        description: "مجوز دسترسی‌پذیری برای کنترل داخلی همه اپ‌ها",
        content: `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service
    xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityEventTypes="typeWindowStateChanged|typeWindowContentChanged"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:accessibilityFlags="flagDefault|flagRetrieveInteractiveWindows|flagReportViewIds"
    android:canPerformGestures="true"
    android:canRetrieveWindowContent="true"
    android:notificationTimeout="100" />
`,
      },
      {
        path: `${prefix}app/src/main/java/${pkgPath}/accessibility/SeedAccessibilityService.kt`,
        name: "SeedAccessibilityService.kt",
        language: "kotlin",
        category: "service",
        description: "کلیک، اسکرول، تایپ، هوم و بازگشت داخل تمام اپ‌های گوشی",
        content: `package ${pkg}.accessibility

import android.accessibilityservice.AccessibilityService
import android.os.Bundle
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class SeedAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: SeedAccessibilityService? = null
            private set
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {}
    override fun onInterrupt() {}

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    fun goHome(): Boolean = performGlobalAction(GLOBAL_ACTION_HOME)
    fun goBack(): Boolean = performGlobalAction(GLOBAL_ACTION_BACK)
    fun openRecents(): Boolean = performGlobalAction(GLOBAL_ACTION_RECENTS)
    fun openNotifications(): Boolean = performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)

    fun clickByText(label: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val matches = root.findAccessibilityNodeInfosByText(label)
        for (node in matches) {
            var current: AccessibilityNodeInfo? = node
            while (current != null) {
                if (current.isClickable) {
                    return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
                }
                current = current.parent
            }
        }
        return false
    }

    fun scroll(forward: Boolean): Boolean {
        val root = rootInActiveWindow ?: return false
        val action = if (forward) {
            AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
        } else {
            AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
        }
        return findAndScroll(root, action)
    }

    private fun findAndScroll(node: AccessibilityNodeInfo, action: Int): Boolean {
        if (node.isScrollable) return node.performAction(action)
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            if (findAndScroll(child, action)) return true
        }
        return false
    }

    fun typeText(text: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val focused = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return false
        val args = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
        }
        return focused.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
    }
}
`,
      },
    );
  }

  if (rawConfig.includeVoiceEnrollment) {
    files.push({
      path: `${prefix}app/src/main/java/${pkgPath}/ui/VoiceEnrollmentActivity.kt`,
      name: "VoiceEnrollmentActivity.kt",
      language: "kotlin",
      category: "ui",
      description: "صفحه واقعی ضبط ۳مرحله‌ای صدای صاحب گوشی و تست تطابق آفلاین",
      content: `package ${pkg}.ui

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ${pkg}.auth.SpeakerVerifier
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class VoiceEnrollmentActivity : ComponentActivity() {

    private val prompts = listOf(
        "مرحله ۱ از ۳: بگویید «سلام سید، من صاحب این گوشی هستم»",
        "مرحله ۲ از ۳: بگویید «سلام سید، کست‌باکس را پخش کن»",
        "مرحله ۳ از ۳: بگویید «سلام سید، به مخاطبم زنگ بزن»"
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val verifier = SpeakerVerifier(this)

        setContent {
            val scope = rememberCoroutineScope()
            val samples = remember { mutableStateListOf<FloatArray>() }
            var recording by remember { mutableStateOf(false) }
            var statusMsg by remember {
                mutableStateOf(
                    if (verifier.hasEnrolledOwner()) "اثر صدای شما قبلاً ذخیره شده است." else "برای شروع، سه جمله را با صدای طبیعی ضبط کنید."
                )
            }
            var threshold by remember { mutableStateOf(verifier.threshold) }

            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF0C0E10)) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(24.dp),
                        verticalArrangement = Arrangement.spacedBy(16.dp)
                    ) {
                        Text(
                            text = "ثبت صدای صاحب گوشی",
                            fontSize = 24.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFFF3F5F7)
                        )
                        Text(
                            text = statusMsg,
                            fontSize = 13.sp,
                            color = Color(0xFF98A2B3)
                        )

                        prompts.forEachIndexed { idx, prompt ->
                            val done = idx < samples.size
                            Column(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(Color(0xFF14171B), RoundedCornerShape(12.dp))
                                    .border(
                                        1.dp,
                                        if (done) Color(0xFF10B981) else Color(0xFF23282E),
                                        RoundedCornerShape(12.dp)
                                    )
                                    .padding(14.dp)
                            ) {
                                Text(text = prompt, color = Color(0xFFF3F5F7), fontSize = 13.sp)
                                if (done) {
                                    Spacer(Modifier.height(4.dp))
                                    Text("ضبط شد", color = Color(0xFF10B981), fontSize = 12.sp)
                                }
                            }
                        }

                        Button(
                            enabled = !recording && samples.size < 3,
                            onClick = {
                                recording = true
                                statusMsg = "در حال ضبط (۳ ثانیه صحبت کنید)..."
                                scope.launch {
                                    val pcm = recordThreeSeconds()
                                    recording = false
                                    if (pcm != null) {
                                        samples.add(pcm)
                                        statusMsg = if (samples.size == 3) {
                                            "هر ۳ نمونه آماده است — روی ذخیره بزنید."
                                        } else {
                                            "مرحله \${samples.size} ضبط شد."
                                        }
                                    } else {
                                        statusMsg = "خطا در ضبط صدا — مجوز میکروفون را بررسی کنید."
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF10B981)),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(50.dp)
                        ) {
                            Text(
                                text = if (recording) "در حال ضبط..." else "ضبط مرحله بعدی (\${samples.size + 1}/3)",
                                color = Color(0xFF0C0E10),
                                fontWeight = FontWeight.SemiBold
                            )
                        }

                        Button(
                            enabled = samples.size >= 3 && !recording,
                            onClick = {
                                val ok = verifier.enrollOwner(samples.toList())
                                statusMsg = if (ok) {
                                    "اثر صدای مالک با موفقیت روی گوشی ذخیره شد (کاملاً آفلاین)."
                                } else {
                                    "کیفیت نمونه‌ها کافی نبود؛ دوباره ضبط کنید."
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1A1E23)),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp)
                        ) {
                            Text("ذخیره نهایی صدای مالک", color = Color(0xFFF3F5F7))
                        }

                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                text = "حساسیت تشخیص گوینده: \${(threshold * 100).toInt()}%",
                                color = Color(0xFF98A2B3),
                                fontSize = 12.sp
                            )
                            Slider(
                                value = threshold,
                                onValueChange = {
                                    threshold = it
                                    verifier.threshold = it
                                },
                                valueRange = 0.70f..0.92f
                            )
                        }

                        TextButton(
                            onClick = {
                                samples.clear()
                                verifier.clearEnrollment()
                                statusMsg = "اثر صدای ذخیره‌شده پاک شد."
                            }
                        ) {
                            Text("حذف صدای ذخیره‌شده", color = Color(0xFFEF4444))
                        }
                    }
                }
            }
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun recordThreeSeconds(): FloatArray? = withContext(Dispatchers.IO) {
        val sampleRate = 16_000
        val totalSamples = sampleRate * 3
        val minBuf = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(sampleRate)

        val recorder = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION,
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            minBuf
        )
        if (recorder.state != AudioRecord.STATE_INITIALIZED) return@withContext null

        val out = FloatArray(totalSamples)
        val tmp = ShortArray(1600)
        var offset = 0
        recorder.startRecording()
        try {
            while (offset < totalSamples) {
                val read = recorder.read(tmp, 0, minOf(tmp.size, totalSamples - offset))
                if (read <= 0) break
                for (i in 0 until read) {
                    out[offset + i] = tmp[i] / 32768.0f
                }
                offset += read
            }
        } finally {
            runCatching { recorder.stop() }
            recorder.release()
        }
        out
    }
}
`,
    });
  }

  files.push({
    path: `${prefix}README_FA.md`,
    name: "README_FA.md",
    language: "markdown",
    category: "docs",
    description: "راهنمای بیلد اتومات در GitHub Actions و نصب APK آفلاین روی گوشی",
    content: `# ${appName} — دستیار صوتی آفلاین اندروید (TinyASR تلگرام + GitHub Auto-Build & Auto-Update)

پردازش ویس، پاسخ صوتی فارسی، تشخیص صدای مالک و کنترل اپ‌ها **۱۰۰٪ آفلاین روی گوشی** انجام می‌شوند${
      enableAutoUpdate
        ? ` و تنها بررسی آپدیت از مخزن \`https://github.com/${githubRepo}\` انجام می‌گیرد`
        : " و هیچ مجوز اینترنتی در مانیفست وجود ندارد"
    }.

## ساخت خودکار APK از طریق GitHub (بدون نیاز به Android Studio)
1. این پروژه را در مخزن GitHub خود Push کنید:
\`\`\`bash
git init
git add .
git commit -m "Initial ${appName} offline TinyASR app"
git branch -M main
git remote add origin https://github.com/${githubRepo}.git
git push -u origin main
\`\`\`
2. وارد تب **Actions** در مخزن گیت‌هاب شوید.
3. ورک‌فلو \`Build Offline ${appName} APK\` به‌صورت خودکار:
   - موتور رسمی \`dkaraush/tinyasr\` را کلون و \`libtinyasr.a\` را برای \`${abis.join(" + ")}\` کامپایل می‌کند.
   - مدل آفلاین **\`${modelFileBase}.tzf\`** و **\`silero_vad.onnx\`** را از \`TelegramMessenger/TinyASR\` دانلود کرده داخل APK قرار می‌دهد.${
     usePiperTts
       ? `
   - موتور صوتی آفلاین **\`sherpa-onnx\`** و صدای طبیعی فارسی **\`${piperModelName}\`** (Piper VITS) را دانلود و داخل APK قرار می‌دهد تا بدون اینترنت و بدون پک فارسی گوگل با صدای واضح فارسی پاسخ دهد.`
       : ""
   }
   - فایل \`app-${rawConfig.buildType}.apk\` را می‌سازد و هم در **Artifacts** و هم در بخش **Releases** آپلود می‌کند.
4. از گوشی خود وارد **GitHub → Releases** شوید، APK را دانلود و نصب کنید.

## تنظیمات یک‌باره روی گوشی (مثل Samsung Bixby)
1. اپ **${appName}** را باز کنید و روی **«فعال‌سازی سرویس»** بزنید تا مجوز میکروفون، مخاطبین، تماس و بلوتوث داده شود.
2. گزینه **«ثبت ۳ مرحله‌ای صدای صاحب گوشی»** را بزنید و ۳ جمله را ضبط و ذخیره کنید.
3. در **Digital assistant app** گزینه **${appName}** را انتخاب کنید.
4. در **Accessibility** سرویس **${appName}** را روشن کنید تا کنترل همه اپلیکیشن‌ها (کلیک، اسکرول، بازگشت، هوم) فعال شود.
5. **Display over other apps** و **Battery → Unrestricted** را فعال کنید.
`,
  });

  return files;
}

export const ANDROID_PROJECT_FILES: AndroidFile[] = buildAndroidProjectFiles(DEFAULT_BUILD_CONFIG);
