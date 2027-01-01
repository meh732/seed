package ir.seed.assistant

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
import ir.seed.assistant.auth.SpeakerVerifier
import ir.seed.assistant.service.SeedForegroundService
import ir.seed.assistant.update.GitHubAutoUpdater
import ir.seed.assistant.update.ReleaseInfo
import ir.seed.assistant.ui.VoiceEnrollmentActivity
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
            true,
            true, // default assistant
            true,
        ).count { it }

    val completedSteps: Int
        get() = listOf(
            runtimeOk,
            overlayOk,
            fullScreenOk,
            batteryOk,
            accessibilityOk,
            assistantOk,
            voiceEnrolled,
        ).countIndexedActive()

    private fun List<Boolean>.countIndexedActive(): Int {
        val requiredFlags = listOf(
            true,
            true,
            true,
            true,
            true,
            true,
            true,
        )
        var count = 0
        for (i in indices) if (requiredFlags[i] && this[i]) count++
        return count
    }

    val allReady: Boolean get() = completedSteps == totalSteps
}

class MainActivity : ComponentActivity() {

    private var serviceRunning by mutableStateOf(false)
    private var status by mutableStateOf(PermissionStatus())
    private lateinit var updater: GitHubAutoUpdater
    private var updateAutoEnabled by mutableStateOf(true)
    private var updateStatus by mutableStateOf("نسخه فعلی: v${BuildConfig.VERSION_NAME}")
    private var availableRelease by mutableStateOf<ReleaseInfo?>(null)
    private var updateProgress by mutableStateOf<Int?>(null)
    private var checkingUpdate by mutableStateOf(false)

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
        refreshStatuses()
        updater = GitHubAutoUpdater(this)
        updateAutoEnabled = updater.autoCheckEnabled
        if (updater.shouldRunDailyAutoCheck()) {
            triggerUpdateCheck(silent = true)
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
                            text = "Seed",
                            fontSize = 30.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFFF3F5F7)
                        )
                        Text(
                            text = "آفلاین کامل · TinyASR (en-fa.tzf) + صدای فارسی Piper (amir)",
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
                                    text = "${s.completedSteps} از ${s.totalSteps}",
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
                                    !s.allReady -> "درخواست دسترسی بعدی (${s.completedSteps}/${s.totalSteps})"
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

                        SetupPermissionCard(
                            title = "۵. دسترسی‌پذیری برای کنترل تمام اپ‌ها (Accessibility)",
                            subtitle = "کلیک، اسکرول، بازگشت، صفحه اصلی و کنترل داخلی هر اپلیکیشن",
                            granted = s.accessibilityOk,
                            onClick = { startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
                        )

                        SetupPermissionCard(
                            title = "۶. انتخاب به‌عنوان دستیار پیش‌فرض (جایگزین Bixby)",
                            subtitle = "فعال‌سازی با دکمه کناری گوشی، هندزفری یا عبارت «سلام سید»",
                            granted = s.assistantOk,
                            onClick = { openAssistantSettings() }
                        )

                        SetupPermissionCard(
                            title = "۷. ثبت ۳ مرحله‌ای صدای صاحب گوشی",
                            subtitle = "احراز هویت آفلاین برای اجرای دستور فقط توسط صدای شما",
                            granted = s.voiceEnrolled,
                            onClick = {
                                startActivity(Intent(this@MainActivity, VoiceEnrollmentActivity::class.java))
                            }
                        )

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
                                    text = "آپدیت خودکار از GitHub (meh732/seed)",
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
                                        pct != null -> "در حال دانلود... ${pct}%"
                                        checkingUpdate -> "در حال بررسی..."
                                        rel != null -> "دانلود و نصب ${rel.tagName}"
                                        else -> "بررسی نسخه جدید از گیت‌هاب"
                                    },
                                    color = if (rel != null) Color(0xFF0C0E10) else Color(0xFFF3F5F7),
                                    fontSize = 12.5.sp
                                )
                            }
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
            !s.batteryOk -> openBatterySettings()
            !s.accessibilityOk -> startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            !s.assistantOk -> openAssistantSettings()
            !s.voiceEnrolled -> startActivity(Intent(this, VoiceEnrollmentActivity::class.java))
        }
    }

    private fun openOverlaySettings() {
        runCatching {
            startActivity(
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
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
                        Uri.parse("package:$packageName")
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
                    Uri.parse("package:$packageName")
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
        val accessibilityOk = enabledAccessibility.contains("$packageName/")

        // اندروید ۱۰ در برخی رام‌ها (مانند سامسونگ One UI 2) از voice_interaction_service استفاده می‌کند
        val currentAssistant = Settings.Secure.getString(contentResolver, "assistant").orEmpty()
        val currentVoiceService = Settings.Secure.getString(contentResolver, "voice_interaction_service").orEmpty()
        val assistantOk = currentAssistant.contains(packageName) || currentVoiceService.contains(packageName)

        val verifier = SpeakerVerifier(this)
        val voiceEnrolled = verifier.hasEnrolledOwner()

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
    }

    private fun triggerUpdateCheck(silent: Boolean) {
        if (checkingUpdate) return
        checkingUpdate = true
        if (!silent) updateStatus = "در حال بررسی Releases مخزن meh732/seed..."
        lifecycleScope.launch {
            val result = updater.checkForUpdate()
            checkingUpdate = false
            result.onSuccess { rel ->
                availableRelease = rel
                updateStatus = if (rel != null) {
                    "نسخه جدید ${rel.tagName} آماده دانلود و نصب است!"
                } else {
                    "شما روی آخرین نسخه (v${BuildConfig.VERSION_NAME}) هستید."
                }
            }.onFailure { err ->
                if (!silent) {
                    updateStatus = "بررسی انجام نشد (اینترنت یا Release در دسترس نیست): ${err.message ?: ""}"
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
                updateStatus = "خطا در دانلود آپدیت: ${err.message ?: ""}"
            }
        }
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
