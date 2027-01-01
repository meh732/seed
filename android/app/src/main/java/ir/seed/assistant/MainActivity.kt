package ir.seed.assistant

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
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
import ir.seed.assistant.auth.SpeakerVerifier
import ir.seed.assistant.service.SeedForegroundService
import ir.seed.assistant.ui.VoiceEnrollmentActivity

class MainActivity : ComponentActivity() {

    private var serviceRunning by mutableStateOf(false)

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { granted ->
        if (granted[Manifest.permission.RECORD_AUDIO] == true) {
            startSeedService()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val verifier = SpeakerVerifier(this)

        setContent {
            var ownerEnrolled by remember { mutableStateOf(verifier.hasEnrolledOwner()) }

            LaunchedEffect(serviceRunning) {
                ownerEnrolled = verifier.hasEnrolledOwner()
            }

            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
                Surface(modifier = Modifier.fillMaxSize(), color = Color(0xFF0C0E10)) {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 20.dp, vertical = 28.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp)
                    ) {
                        Text(
                            text = "Seed",
                            fontSize = 32.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color(0xFFF3F5F7)
                        )
                        Text(
                            text = "آفلاین کامل · TinyASR (en-fa.tzf) + صدای فارسی Piper (amir)",
                            fontSize = 13.sp,
                            color = Color(0xFF98A2B3)
                        )

                        Spacer(Modifier.height(6.dp))

                        Button(
                            onClick = {
                                if (!serviceRunning) {
                                    requestAllPermissions()
                                } else {
                                    stopService(Intent(this@MainActivity, SeedForegroundService::class.java))
                                    serviceRunning = false
                                }
                            },
                            shape = RoundedCornerShape(14.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = if (serviceRunning) Color(0xFFEF4444) else Color(0xFF10B981)
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(54.dp)
                        ) {
                            Text(
                                text = if (serviceRunning) "توقف سرویس پس‌زمینه" else "فعال‌سازی سرویس و شروع گوش‌دادن",
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF0C0E10)
                            )
                        }

                        SetupCard(
                            title = "۱. ثبت ۳ مرحله‌ای صدای صاحب گوشی",
                            subtitle = if (ownerEnrolled) "اثر صدا ثبت شده است · برای بازبینی یا تغییر لمس کنید" else "برای جلوگیری از اجرای دستور توسط دیگران روی صفحه قفل",
                            onClick = {
                                startActivity(Intent(this@MainActivity, VoiceEnrollmentActivity::class.java))
                            }
                        )

                        SetupCard(
                            title = "۲. انتخاب به‌عنوان دستیار پیش‌فرض (جایگزین Bixby)",
                            subtitle = "بازکردن تنظیمات Digital assistant app برای اجرای شناور روی همه اپ‌ها",
                            onClick = {
                                startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS))
                            }
                        )

                        SetupCard(
                            title = "۳. فعال‌سازی Accessibility (کنترل همه اپ‌ها)",
                            subtitle = "برای کلیک، اسکرول، بازگشت و کنترل داخلی تلگرام، اسپاتیفای و سایر اپ‌ها",
                            onClick = {
                                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                            }
                        )

                        SetupCard(
                            title = "۴. اجازه نمایش روی صفحه قفل و سایر اپ‌ها",
                            subtitle = "نمایش نوار شناور پایین صفحه هنگام بیدارشدن با هندزفری یا صدا",
                            onClick = {
                                val intent = Intent(
                                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                                    Uri.parse("package:$packageName")
                                )
                                startActivity(intent)
                            }
                        )

                        SetupCard(
                            title = "۵. آزادسازی باتری در پس‌زمینه (Unrestricted)",
                            subtitle = "تا اندروید سرویس گوش‌دادن آفلاین را پس از خاموش شدن صفحه نبندد",
                            onClick = {
                                val intent = Intent(
                                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                                    Uri.parse("package:$packageName")
                                )
                                startActivity(intent)
                            }
                        )
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
    }

    private fun requestAllPermissions() {
        val perms = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.READ_CONTACTS,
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
        permissionLauncher.launch(perms.toTypedArray())
    }

    private fun startSeedService() {
        startForegroundService(Intent(this, SeedForegroundService::class.java))
        serviceRunning = true
    }
}

@Composable
private fun SetupCard(title: String, subtitle: String, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(Color(0xFF14171B), RoundedCornerShape(14.dp))
            .border(1.dp, Color(0xFF23282E), RoundedCornerShape(14.dp))
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(text = title, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFFF3F5F7))
        Text(text = subtitle, fontSize = 12.sp, color = Color(0xFF98A2B3), lineHeight = 18.sp)
    }
}
