package ir.seed.assistant.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.Settings
import androidx.core.content.FileProvider
import ir.seed.assistant.BuildConfig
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
 * آپدیتر خودکار از GitHub Releases (meh732/seed).
 * هیچ صوت یا داده کاربری به اینترنت ارسال نمی‌شود؛ فقط در صورت اتصال به اینترنت،
 * آخرین Release گیت‌هاب را بررسی می‌کند و در صورت وجود نسخه جدیدتر، APK را دانلود و آماده نصب می‌کند.
 */
class GitHubAutoUpdater(private val context: Context) {

    private val repo = "meh732/seed"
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
            val url = URL("https://api.github.com/repos/$repo/releases/latest")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 10_000
                requestMethod = "GET"
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "Seed-Android-Updater")
            }
            val code = conn.responseCode
            if (code == 404) return@runCatching null
            if (code !in 200..299) error("خطای گیت‌هاب: HTTP $code")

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
            val outFile = File(dir, "seed-update-${release.remoteVersionCode}.apk")
            if (outFile.exists()) outFile.delete()

            val conn = (URL(release.apkUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("User-Agent", "Seed-Android-Updater")
            }
            if (conn.responseCode !in 200..299) error("خطا در دانلود APK: HTTP ${conn.responseCode}")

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
                        Uri.parse("package:${context.packageName}")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                )
            }
        }
    }

    fun promptInstall(apkFile: File) {
        val uri = FileProvider.getUriForFile(
            context,
            "${context.packageName}.fileprovider",
            apkFile
        )
        val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(installIntent)
    }

    private fun parseBuildNumber(tag: String): Int {
        val match = Regex("(\\d+)\\s*$").find(tag)
        return match?.groupValues?.get(1)?.toIntOrNull() ?: 0
    }
}
