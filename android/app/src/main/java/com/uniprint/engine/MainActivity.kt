package com.uniprint.engine

import android.content.Intent
import android.net.Uri
import android.os.Bundle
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
        dispatchIncomingPrintIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        dispatchIncomingPrintIntent(intent)
    }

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
