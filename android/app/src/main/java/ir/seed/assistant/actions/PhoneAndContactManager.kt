package ir.seed.assistant.actions

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.telecom.TelecomManager
import ir.seed.assistant.nlu.SeedWakeWordAndIntentParser
import kotlin.math.min

data class ContactEntry(val name: String, val phoneNumber: String)

class PhoneAndContactManager(private val context: Context) {

    fun findBestMatch(queryRaw: String): ContactEntry? {
        val query = SeedWakeWordAndIntentParser.normalizePersian(queryRaw)
        val contacts = loadAllContacts()

        contacts.firstOrNull {
            val n = SeedWakeWordAndIntentParser.normalizePersian(it.name)
            n == query || n.split(" ").firstOrNull() == query || n.contains(query)
        }?.let { return it }

        var best: Pair<ContactEntry, Int>? = null
        for (c in contacts) {
            val full = SeedWakeWordAndIntentParser.normalizePersian(c.name)
            val first = full.split(" ").firstOrNull() ?: full
            val d = min(levenshtein(query, full), levenshtein(query, first))
            val maxAllowed = if (first.length <= 3) 1 else 2
            if (d <= maxAllowed && (best == null || d < best.second)) {
                best = c to d
            }
        }
        return best?.first
    }

    @SuppressLint("MissingPermission")
    fun dial(contact: ContactEntry) {
        val intent = Intent(Intent.ACTION_CALL).apply {
            data = Uri.parse("tel:${Uri.encode(contact.phoneNumber)}")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK
        }
        context.startActivity(intent)
    }

    @SuppressLint("MissingPermission")
    fun hangUp(): Boolean {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val telecom = context.getSystemService(Context.TELECOM_SERVICE) as TelecomManager
            return runCatching { telecom.endCall() }.getOrDefault(false)
        }
        return false
    }

    private fun loadAllContacts(): List<ContactEntry> {
        val list = mutableListOf<ContactEntry>()
        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        runCatching {
            context.contentResolver.query(uri, projection, null, null, null)?.use { cursor ->
                val nameIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME)
                val numIdx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (cursor.moveToNext()) {
                    val name = cursor.getString(nameIdx) ?: continue
                    val num = cursor.getString(numIdx) ?: continue
                    list.add(ContactEntry(name, num))
                }
            }
        }
        return list
    }

    private fun levenshtein(a: String, b: String): Int {
        val dp = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            var prev = dp[0]
            dp[0] = i
            for (j in 1..b.length) {
                val temp = dp[j]
                val cost = if (a[i - 1] == b[j - 1]) 0 else 1
                dp[j] = min(min(dp[j] + 1, dp[j - 1] + 1), prev + cost)
                prev = temp
            }
        }
        return dp[b.length]
    }
}
