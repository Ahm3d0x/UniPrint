package com.uniprint.engine

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.getcapacitor.BridgeActivity
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.uniprint.engine.plugins.PrintJobPlugin
import com.uniprint.engine.plugins.PrinterDiscoveryPlugin
import com.uniprint.engine.plugins.PrinterDriverPlugin

class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(PrinterDiscoveryPlugin::class.java)
        registerPlugin(PrinterDriverPlugin::class.java)
        registerPlugin(PrintJobPlugin::class.java)
        super.onCreate(savedInstanceState)

        // Apply system-bar and cutout insets so the WebView never renders under the status or nav bar
        // on Android 15/16/17 enforced edge-to-edge mode.
        val rootView = findViewById<View>(android.R.id.content)
        rootView.setBackgroundColor(android.graphics.Color.parseColor("#F4F6F9"))
        ViewCompat.setOnApplyWindowInsetsListener(rootView) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }
        WindowCompat.getInsetsController(window, window.decorView)?.apply {
            isAppearanceLightStatusBars = true
            isAppearanceLightNavigationBars = true
        }

        dispatchIncomingPrintIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        dispatchIncomingPrintIntent(intent)
    }

    @Suppress("DEPRECATION")
    private fun dispatchIncomingPrintIntent(intent: Intent?) {
        if (intent == null) return
        val uris = mutableListOf<Uri>()
        when (intent.action) {
            Intent.ACTION_SEND -> {
                intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.add(it) }
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)?.let { uris.addAll(it) }
            }
            Intent.ACTION_VIEW -> {
                intent.data?.let { uris.add(it) }
            }
        }
        if (uris.isEmpty()) return

        val payload = JSObject().apply {
            put("mimeType", intent.type ?: "application/octet-stream")
            put("uris", JSArray(uris.map { it.toString() }))
        }
        bridge?.triggerWindowJSEvent("uniprint:intentFiles", payload.toString())
    }
}
