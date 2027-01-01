package ir.seed.assistant.asr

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
                plainAsset = "models/en-fa.tzf",
                gzAsset = "models/en-fa.tzf.gz"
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
        val rawJson = nativeTranscribePcm(nativeHandle, pcm, "fa")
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
