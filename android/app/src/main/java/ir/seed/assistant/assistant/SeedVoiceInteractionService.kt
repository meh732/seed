package ir.seed.assistant.assistant

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.view.Gravity
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import ir.seed.assistant.service.SeedForegroundService

class SeedVoiceInteractionService : VoiceInteractionService() {
    override fun onReady() {
        super.onReady()
        startForegroundService(Intent(this, SeedForegroundService::class.java))
    }
}

class SeedVoiceSessionService : VoiceInteractionSessionService() {
    override fun onNewSession(args: Bundle?): VoiceInteractionSession {
        return SeedOverlaySession(this)
    }
}

class SeedOverlaySession(private val ctx: Context) : VoiceInteractionSession(ctx) {

    override fun onCreateContentView(): View {
        val card = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(48, 40, 48, 52)
            background = GradientDrawable().apply {
                setColor(Color.parseColor("#EB111418"))
                cornerRadii = floatArrayOf(64f, 64f, 64f, 64f, 0f, 0f, 0f, 0f)
                setStroke(2, Color.parseColor("#4410B981"))
            }
        }

        val title = TextView(ctx).apply {
            text = "Seed · من در خدمتم"
            setTextColor(Color.parseColor("#F3F5F7"))
            textSize = 18f
            gravity = Gravity.CENTER
        }

        val subtitle = TextView(ctx).apply {
            text = "آفلاین · در حال شنیدن دستور..."
            setTextColor(Color.parseColor("#98A2B3"))
            textSize = 13f
            gravity = Gravity.CENTER
            setPadding(0, 12, 0, 0)
        }

        card.addView(title)
        card.addView(subtitle)

        return LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.BOTTOM
            addView(
                card,
                LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                )
            )
            setOnClickListener { hide() }
        }
    }

    override fun onShow(args: Bundle?, showFlags: Int) {
        super.onShow(args, showFlags)
        val wakeIntent = Intent(ctx, SeedForegroundService::class.java).apply {
            action = SeedForegroundService.ACTION_WAKE_FROM_SYSTEM
        }
        ctx.startForegroundService(wakeIntent)
    }
}
