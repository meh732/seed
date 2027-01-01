package ir.seed.assistant.ui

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
import ir.seed.assistant.auth.SpeakerVerifier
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
                                            "مرحله ${samples.size} ضبط شد."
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
                                text = if (recording) "در حال ضبط..." else "ضبط مرحله بعدی (${samples.size + 1}/3)",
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
                                text = "حساسیت تشخیص گوینده: ${(threshold * 100).toInt()}%",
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
