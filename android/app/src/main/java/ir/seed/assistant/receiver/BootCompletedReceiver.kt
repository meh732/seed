package ir.seed.assistant.receiver

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import ir.seed.assistant.service.SeedForegroundService

class BootCompletedReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED ||
            intent.action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            context.startForegroundService(Intent(context, SeedForegroundService::class.java))
        }
    }
}
