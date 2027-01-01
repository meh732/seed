package ir.seed.assistant.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.support.v4.media.session.MediaSessionCompat
import androidx.core.app.NotificationCompat
import ir.seed.assistant.accessibility.SeedAccessibilityService
import ir.seed.assistant.actions.PersianTtsManager
import ir.seed.assistant.actions.PhoneAndContactManager
import ir.seed.assistant.actions.UniversalAppController
import ir.seed.assistant.asr.TinyAsrEngine
import ir.seed.assistant.assistant.SeedOverlayActivity
import ir.seed.assistant.auth.SpeakerVerifier
import ir.seed.assistant.nlu.SeedIntent
import ir.seed.assistant.nlu.SeedWakeWordAndIntentParser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class SeedForegroundService : Service() {

    companion object {
        const val ACTION_WAKE_FROM_SYSTEM = "ir.seed.assistant.action.WAKE_FROM_SYSTEM"
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var tinyAsr: TinyAsrEngine
    private lateinit var tts: PersianTtsManager
    private lateinit var contacts: PhoneAndContactManager
    private lateinit var apps: UniversalAppController
    private lateinit var verifier: SpeakerVerifier
    private lateinit var audioManager: AudioManager
    private var mediaSession: MediaSessionCompat? = null

    private var isAwake = false
    private var sleepJob: Job? = null
    private var listenJob: Job? = null

    private val scoReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            // تغییر خودکار ورودی صدا هنگام اتصال هندزفری بلوتوثی
        }
    }

    override fun onCreate() {
        super.onCreate()
        tinyAsr = TinyAsrEngine(this)
        tts = PersianTtsManager(this)
        contacts = PhoneAndContactManager(this)
        apps = UniversalAppController(this)
        verifier = SpeakerVerifier(this)
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager

        val filter = IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(scoReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(scoReceiver, filter)
        }
        setupHeadsetButtonSession()
        val initialNotif = buildNotification("Seed آفلاین در حال بارگذاری مدل TinyASR...")
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            runCatching {
                startForeground(
                    1001,
                    initialNotif,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                )
            }.onFailure {
                startForeground(1001, initialNotif)
            }
        } else {
            startForeground(1001, initialNotif)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        enableBluetoothHeadsetMic()
        if (listenJob == null) {
            listenJob = scope.launch {
                val ok = tinyAsr.initialize()
                updateNotification(
                    if (ok) "آماده شنیدن آفلاین «سلام سید»" else "خطا در بارگذاری مدل TinyASR (en-fa.tzf)"
                )
                if (ok) {
                    tinyAsr.listenLoop(
                        onRms = {},
                        onTranscript = { text, pcm -> handleTranscript(text, pcm) },
                        onError = { err -> updateNotification(err) }
                    )
                }
            }
        }
        if (intent?.action == ACTION_WAKE_FROM_SYSTEM) {
            wakeUp()
            showLockOverlay("من در خدمتم", verified = true)
            tts.speak("من در خدمتم")
        }
        return START_STICKY
    }

    private fun handleTranscript(text: String, pcm: FloatArray) {
        val (wakeDetected, intent) = SeedWakeWordAndIntentParser.parse(text, isAwake)
        if (intent == null) return

        val (isOwner, score) = verifier.verifyOwner(pcm)
        if (!isOwner) {
            showLockOverlay("صدای صاحب گوشی شناسایی نشد (${(score * 100).toInt()}%)", verified = false)
            tts.speak("صدای صاحب گوشی شناسایی نشد")
            goToSleep()
            return
        }

        acquireBriefWakeLock()
        if (wakeDetected) wakeUp()

        when (intent) {
            SeedIntent.WakeOnly -> {
                showLockOverlay("من در خدمتم", verified = true)
                tts.speak("من در خدمتم")
            }
            is SeedIntent.CallContact -> {
                val match = contacts.findBestMatch(intent.nameQuery)
                if (match != null) {
                    showLockOverlay("در حال تماس با ${match.name}", verified = true)
                    tts.speak("در حال تماس با ${match.name}")
                    contacts.dial(match)
                    goToSleep()
                } else {
                    tts.speak("مخاطب ${intent.nameQuery} پیدا نشد")
                }
            }
            SeedIntent.HangUpCall -> {
                contacts.hangUp()
                tts.speak("تماس قطع شد")
                goToSleep()
            }
            is SeedIntent.OpenApp -> {
                val ok = apps.openApp(intent.appQuery)
                val msg = if (ok) "${intent.appQuery} باز شد" else "اپلیکیشن ${intent.appQuery} پیدا نشد"
                showLockOverlay(msg, verified = true)
                tts.speak(msg)
                goToSleep()
            }
            is SeedIntent.PlayMedia -> {
                val label = intent.appQuery ?: "پخش"
                tts.speak("$label در حال پخش است")
                scope.launch { apps.playInApp(intent.appQuery) }
                goToSleep()
            }
            SeedIntent.StopMedia -> {
                apps.pauseOrStop()
                tts.speak("پخش متوقف شد")
                goToSleep()
            }
            is SeedIntent.SendMessage -> {
                apps.shareMessageToApp(intent.appQuery, intent.text)
                tts.speak("پیام در ${intent.appQuery} آماده ارسال شد")
                goToSleep()
            }
            is SeedIntent.SetFlashlight -> {
                apps.setFlashlight(intent.on)
                tts.speak(if (intent.on) "چراغ قوه روشن شد" else "چراغ قوه خاموش شد")
            }
            SeedIntent.OpenWifi -> apps.openWifiPanel()
            SeedIntent.OpenBluetooth -> apps.openBluetoothSettings()
            SeedIntent.GoHome -> SeedAccessibilityService.instance?.goHome()
            SeedIntent.GoBack -> SeedAccessibilityService.instance?.goBack()
            SeedIntent.OpenRecents -> SeedAccessibilityService.instance?.openRecents()
            SeedIntent.OpenNotifications -> SeedAccessibilityService.instance?.openNotifications()
            is SeedIntent.Scroll -> SeedAccessibilityService.instance?.scroll(intent.forward)
            is SeedIntent.ClickText -> SeedAccessibilityService.instance?.clickByText(intent.label)
            SeedIntent.NextTrack -> apps.next()
            SeedIntent.PrevTrack -> apps.previous()
            SeedIntent.VolumeUp -> apps.volumeUp()
            SeedIntent.VolumeDown -> apps.volumeDown()
            is SeedIntent.Unknown -> tts.speak("متوجه دستور نشدم")
        }
    }

    private fun wakeUp() {
        isAwake = true
        sleepJob?.cancel()
        sleepJob = scope.launch {
            delay(10_000)
            isAwake = false
        }
    }

    private fun goToSleep() {
        sleepJob?.cancel()
        isAwake = false
    }

    private fun acquireBriefWakeLock() {
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val lock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "seed:voice_wake")
        lock.acquire(6_000L)
    }

    private fun showLockOverlay(message: String, verified: Boolean) {
        val overlayIntent = Intent(this, SeedOverlayActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra("status_text", message)
            putExtra("verified", verified)
        }
        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        val isLockedOrScreenOff = !pm.isInteractive

        if (isLockedOrScreenOff) {
            // روش رسمی اندروید ۱۰ تا ۱۵ برای بیدار کردن مطمئن صفحه قفل با Full-Screen Intent
            val pi = android.app.PendingIntent.getActivity(
                this,
                2002,
                overlayIntent,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE
            )
            val mgr = getSystemService(NotificationManager::class.java)
            mgr.createNotificationChannel(
                NotificationChannel(
                    "seed_wake_channel",
                    "Seed Lock Screen Wake",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply { lockscreenVisibility = Notification.VISIBILITY_PUBLIC }
            )
            val wakeNotif = NotificationCompat.Builder(this, "seed_wake_channel")
                .setContentTitle("Seed")
                .setContentText(message)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setFullScreenIntent(pi, true)
                .setAutoCancel(true)
                .setTimeoutAfter(5_000L)
                .build()
            mgr.notify(2002, wakeNotif)
        }

        runCatching { startActivity(overlayIntent) }
    }

    private fun enableBluetoothHeadsetMic() {
        runCatching {
            if (audioManager.isBluetoothScoAvailableOffCall) {
                audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
                audioManager.startBluetoothSco()
                audioManager.isBluetoothScoOn = true
            }
        }
    }

    private fun setupHeadsetButtonSession() {
        mediaSession = MediaSessionCompat(this, "SeedHeadsetSession").apply {
            setCallback(object : MediaSessionCompat.Callback() {
                override fun onMediaButtonEvent(mediaButtonEvent: Intent?): Boolean {
                    wakeUp()
                    showLockOverlay("من در خدمتم", verified = true)
                    tts.speak("من در خدمتم")
                    return true
                }
            })
            isActive = true
        }
    }

    private fun updateNotification(text: String) {
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.notify(1001, buildNotification(text))
    }

    private fun buildNotification(text: String): Notification {
        val channelId = "seed_voice_channel"
        val mgr = getSystemService(NotificationManager::class.java)
        mgr.createNotificationChannel(
            NotificationChannel(channelId, "Seed Voice Service", NotificationManager.IMPORTANCE_LOW)
        )
        return NotificationCompat.Builder(this, channelId)
            .setContentTitle("Seed · آفلاین")
            .setContentText(text)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()
    }

    override fun onDestroy() {
        runCatching { unregisterReceiver(scoReceiver) }
        runCatching {
            audioManager.isBluetoothScoOn = false
            audioManager.stopBluetoothSco()
            audioManager.mode = AudioManager.MODE_NORMAL
        }
        mediaSession?.release()
        tinyAsr.release()
        tts.shutdown()
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
