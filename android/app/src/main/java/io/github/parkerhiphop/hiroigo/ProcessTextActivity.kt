package io.github.parkerhiphop.hiroigo

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.widget.Toast

/** The 拾い語 item in other apps' text-selection menu. Has no screen of its own. */
class ProcessTextActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val lookup =
            selectionLookup(
                BuildConfig.SITE_ORIGIN,
                intent.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT),
            )
        if (lookup != null) {
            if (lookup.truncated) {
                Toast.makeText(applicationContext, R.string.selection_truncated, Toast.LENGTH_SHORT)
                    .show()
            }
            startActivity(
                Intent(Intent.ACTION_VIEW, Uri.parse(lookup.url), this, ShellActivity::class.java)
                    // This activity runs inside the other app's task. The app keeps its own.
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    // Android only brings an existing task forward when the intent equals the one
                    // that started it. Looking up A, B, then A again would keep showing B.
                    .addCategory("lookup.${SystemClock.elapsedRealtimeNanos()}"),
            )
        }
        finish()
    }
}
