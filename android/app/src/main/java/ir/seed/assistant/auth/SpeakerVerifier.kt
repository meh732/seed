package ir.seed.assistant.auth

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
