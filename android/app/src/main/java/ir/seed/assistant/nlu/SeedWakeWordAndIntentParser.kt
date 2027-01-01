package ir.seed.assistant.nlu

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
        """^(?:سلام|هی|هیی|اوکی)?\s*(?:سید|سیده|seed|sid|sead|سیت|صید)\b\s*""",
        RegexOption.IGNORE_CASE
    )

    fun normalizePersian(raw: String): String {
        return raw.lowercase()
            .replace(Regex("[\u200c\u200d]"), " ")
            .replace('ي', 'ی')
            .replace('ك', 'ک')
            .replace('ة', 'ه')
            .replace('ۀ', 'ه')
            .replace(Regex("[أإآؤ]"), "ا")
            .replace(Regex("[\u064B-\u065F\u0670]"), "")
            .replace(Regex("[،,؛;:.!?؟\"'«»()]"), " ")
            .replace(Regex("\\s+"), " ")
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
            Regex("""به\s+(.+?)\s+(?:زنگ بزن|تماس بگیر|بگیر)"""),
            Regex("""(?:زنگ بزن|تماس بگیر)\s+(?:به|با)\s+(.+)"""),
            Regex("""(?:تماس با|شماره)\s+(.+?)(?:\s+رو بگیر|\s+بگیر|$)""")
        )
        for (regex in callPatterns) {
            val m = regex.find(command)
            if (m != null) {
                val targetName = m.groupValues[1].replace(Regex("\\s+(رو|را)$"), "").trim()
                if (targetName.isNotEmpty()) return hadWake to SeedIntent.CallContact(targetName)
            }
        }

        if (Regex("(صفحه اصلی|برو هوم|هوم)").containsMatchIn(command)) return hadWake to SeedIntent.GoHome
        if (Regex("(برگرد|عقب برو|بک بزن)").containsMatchIn(command)) return hadWake to SeedIntent.GoBack
        if (Regex("(اپ های اخیر|برنامه های باز)").containsMatchIn(command)) return hadWake to SeedIntent.OpenRecents
        if (Regex("(اعلان ها|نوتیفیکیشن)").containsMatchIn(command)) return hadWake to SeedIntent.OpenNotifications
        if (Regex("(اسکرول پایین|برو پایین|بیا پایین)").containsMatchIn(command)) return hadWake to SeedIntent.Scroll(true)
        if (Regex("(اسکرول بالا|برو بالا|بیا بالا)").containsMatchIn(command)) return hadWake to SeedIntent.Scroll(false)

        Regex("""(?:روی|رو)\s+(.+?)\s+(?:بزن|کلیک کن)""").find(command)?.let {
            return hadWake to SeedIntent.ClickText(it.groupValues[1].trim())
        }

        val turnOn = Regex("(روشن|فعال|باز کن)").containsMatchIn(command)
        val turnOff = Regex("(خاموش|غیرفعال|ببند)").containsMatchIn(command)
        if (Regex("(چراغ قوه|فلش|فلاش)").containsMatchIn(command)) return hadWake to SeedIntent.SetFlashlight(turnOn && !turnOff)
        if (Regex("(وای فای|وایفای|wifi)").containsMatchIn(command)) return hadWake to SeedIntent.OpenWifi
        if (Regex("(بلوتوث|bluetooth)").containsMatchIn(command)) return hadWake to SeedIntent.OpenBluetooth

        Regex("""(?:تو|در)\s+(.+?)\s+(?:پیام بده|بنویس|بفرست)\s+(.+)""").find(command)?.let {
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

        Regex("""(.+?)\s*(?:رو|را)?\s*(?:باز کن|اجرا کن|بیار)""").find(command)?.let {
            return hadWake to SeedIntent.OpenApp(it.groupValues[1].trim())
        }

        return hadWake to SeedIntent.Unknown(command)
    }
}
