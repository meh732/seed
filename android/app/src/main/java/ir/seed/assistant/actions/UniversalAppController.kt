package ir.seed.assistant.actions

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
import ir.seed.assistant.nlu.SeedWakeWordAndIntentParser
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

    fun goHome() {
        val homeIntent = Intent(Intent.ACTION_MAIN).apply {
            addCategory(Intent.CATEGORY_HOME)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(homeIntent) }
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
