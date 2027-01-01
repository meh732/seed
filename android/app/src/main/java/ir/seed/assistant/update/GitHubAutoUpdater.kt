package ir.seed.assistant.update

import android.content.Context
import android.content.Intent
import android.net.Uri
import ir.seed.assistant.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class ReleaseInfo(
    val tagName: String,
    val remoteVersionCode: Int,
    val apkUrl: String,
    val releasePageUrl: String,
    val notes: String,
)

/**
 * بررسی خودکار نسخه جدید از GitHub Releases (meh732/seed).
 * بدون مجوز پرخطر REQUEST_INSTALL_PACKAGES (برای عبور امن از Google Play Protect)؛
 * در صورت وجود نسخه جدید، لینک مستقیم APK را در مرورگر گوشی باز می‌کند.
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
            val releasePageUrl = json.optString("html_url", "https://github.com/$repo/releases/latest").trim()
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
                    releasePageUrl = releasePageUrl,
                    notes = notes,
                )
            } else {
                null
            }
        }
    }

    fun openReleaseDownload(release: ReleaseInfo) {
        val target = release.apkUrl.ifBlank { release.releasePageUrl }
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(target)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(intent) }
    }

    private fun parseBuildNumber(tag: String): Int {
        val match = Regex("(\\d+)\\s*$").find(tag)
        return match?.groupValues?.get(1)?.toIntOrNull() ?: 0
    }
}
