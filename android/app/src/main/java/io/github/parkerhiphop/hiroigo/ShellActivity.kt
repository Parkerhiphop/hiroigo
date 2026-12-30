package io.github.parkerhiphop.hiroigo

import android.app.AlertDialog
import com.google.androidbrowserhelper.trusted.LauncherActivity
import com.google.androidbrowserhelper.trusted.TwaProviderPicker

/** Opens the website full screen in Chrome as a Trusted Web Activity. */
class ShellActivity : LauncherActivity() {
    override fun shouldLaunchImmediately(): Boolean {
        val mode = TwaProviderPicker.pickProvider(packageManager).launchMode
        if (mode == TwaProviderPicker.LaunchMode.TRUSTED_WEB_ACTIVITY) return true
        AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert)
            .setTitle(R.string.chrome_required_title)
            .setMessage(R.string.chrome_required_message)
            .setPositiveButton(R.string.close, null)
            .setOnDismissListener { finish() }
            .show()
        return false
    }
}
