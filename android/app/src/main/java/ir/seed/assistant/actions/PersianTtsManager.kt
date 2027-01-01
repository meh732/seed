package ir.seed.assistant.actions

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
 * مدل عصبی Piper VITS فارسی (vits-piper-fa_IR-amir-medium) داخل خود APK بسته‌بندی شده است.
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
                        fallbackTts?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "seed_fb_$token")
                    }
                    return@launch
                }
                playFloatPcm(audio.samples, audio.sampleRate, token)
            }
        } else if (fallbackReady) {
            fallbackTts?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, "seed_fb_$token")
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
            copyAssetDir(assets, "$assetPath/$name", File(destDir, name))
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
