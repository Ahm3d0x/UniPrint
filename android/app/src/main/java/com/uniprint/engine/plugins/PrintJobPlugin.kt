package com.uniprint.engine.plugins

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.Context
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbManager
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okio.BufferedSink
import java.io.File
import java.io.FileInputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@CapacitorPlugin(name = "PrintJob")
class PrintJobPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val activeJobs = ConcurrentHashMap<String, Job>()
    private val pausedJobs = ConcurrentHashMap<String, Boolean>()
    private val chunkSize = 64 * 1024 // 64 KB constant streaming buffer.

    @PluginMethod
    fun submitJob(call: PluginCall) {
        val jobId = call.getString("jobId") ?: UUID.randomUUID().toString()
        val filePath = call.getString("filePath").orEmpty()
        val protocol = call.getString("protocol") ?: "ipp"
        val host = call.getString("host").orEmpty()
        val port = call.getInt("port") ?: 9100
        val btAddress = call.getString("bluetoothAddress").orEmpty()
        val usbVendorId = call.getInt("usbVendorId") ?: 0

        val sourceFile = File(filePath)
        if (!sourceFile.exists()) {
            call.reject("Spool file does not exist: $filePath")
            return
        }

        pausedJobs[jobId] = false
        val job = scope.launch {
            try {
                when (protocol) {
                    "raw_9100", "lpd_515" -> streamRawSocket(jobId, sourceFile, host, port)
                    "ipp", "ipps" -> streamIppChunked(jobId, sourceFile, host, port, protocol == "ipps")
                    "usb_bulk" -> streamUsbBulk(jobId, sourceFile, usbVendorId)
                    "bt_spp" -> streamBluetoothSpp(jobId, sourceFile, btAddress)
                    else -> throw IllegalArgumentException("Unsupported protocol: $protocol")
                }
                emitJobState(jobId, "completed", sourceFile.length(), sourceFile.length(), null)
            } catch (_: CancellationException) {
                emitJobState(jobId, "cancelled", 0, sourceFile.length(), "Cancelled by user")
            } catch (e: Exception) {
                emitJobState(jobId, "failed", 0, sourceFile.length(), e.message ?: "Transport error")
            } finally {
                activeJobs.remove(jobId)
                pausedJobs.remove(jobId)
            }
        }
        activeJobs[jobId] = job
        call.resolve(JSObject().put("jobId", jobId).put("status", "printing"))
    }

    @PluginMethod
    fun pauseJob(call: PluginCall) {
        val jobId = call.getString("jobId").orEmpty()
        pausedJobs[jobId] = true
        emitJobState(jobId, "paused", 0, 0, null)
        call.resolve(JSObject().put("paused", true))
    }

    @PluginMethod
    fun resumeJob(call: PluginCall) {
        val jobId = call.getString("jobId").orEmpty()
        pausedJobs[jobId] = false
        call.resolve(JSObject().put("resumed", true))
    }

    @PluginMethod
    fun cancelJob(call: PluginCall) {
        val jobId = call.getString("jobId").orEmpty()
        activeJobs[jobId]?.cancel()
        call.resolve(JSObject().put("cancelled", true))
    }

    private suspend fun streamRawSocket(jobId: String, file: File, host: String, port: Int) {
        val total = file.length()
        var sent = 0L
        val buffer = ByteArray(chunkSize)

        Socket().use { socket ->
            socket.connect(InetSocketAddress(host, port), 4000)
            socket.soTimeout = 10_000
            val out = socket.getOutputStream()
            FileInputStream(file).use { input ->
                while (true) {
                    awaitIfPaused(jobId)
                    currentCoroutineContext().ensureActive()
                    val read = input.read(buffer)
                    if (read == -1) break
                    out.write(buffer, 0, read)
                    out.flush()
                    sent += read
                    emitJobState(jobId, "printing", sent, total, null)
                }
            }
        }
    }

    private fun streamIppChunked(jobId: String, file: File, host: String, port: Int, useTls: Boolean) {
        val total = file.length()
        val scheme = if (useTls) "https" else "http"
        val client = OkHttpClient()

        val streamingBody = object : RequestBody() {
            override fun contentType() = "application/ipp".toMediaType()
            override fun writeTo(sink: BufferedSink) {
                var sent = 0L
                val buffer = ByteArray(chunkSize)
                FileInputStream(file).use { input ->
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        sink.write(buffer, 0, read)
                        sink.flush()
                        sent += read
                        emitJobState(jobId, "printing", sent, total, null)
                    }
                }
            }
        }

        val req = Request.Builder()
            .url("$scheme://$host:$port/ipp/print")
            .post(streamingBody)
            .build()

        client.newCall(req).execute().use { res ->
            if (!res.isSuccessful) {
                throw IllegalStateException("IPP Print-Job rejected: HTTP ${res.code}")
            }
        }
    }

    private suspend fun streamUsbBulk(jobId: String, file: File, vendorId: Int) {
        val usbManager = context.getSystemService(Context.USB_SERVICE) as UsbManager
        val device = usbManager.deviceList.values.firstOrNull { it.vendorId == vendorId }
            ?: throw IllegalStateException("USB printer disconnected")
        val intf = (0 until device.interfaceCount)
            .map { device.getInterface(it) }
            .firstOrNull { it.interfaceClass == UsbConstants.USB_CLASS_PRINTER }
            ?: throw IllegalStateException("No USB Printer Class 0x07 interface found")
        val outEndpoint = (0 until intf.endpointCount)
            .map { intf.getEndpoint(it) }
            .firstOrNull { it.direction == UsbConstants.USB_DIR_OUT }
            ?: throw IllegalStateException("Missing USB bulk OUT endpoint")

        val conn = usbManager.openDevice(device)
            ?: throw IllegalStateException("Failed to open USB device")
        conn.claimInterface(intf, true)
        try {
            val total = file.length()
            var sent = 0L
            val buffer = ByteArray(16 * 1024)
            FileInputStream(file).use { input ->
                while (true) {
                    awaitIfPaused(jobId)
                    currentCoroutineContext().ensureActive()
                    val read = input.read(buffer)
                    if (read == -1) break
                    val written = conn.bulkTransfer(outEndpoint, buffer, read, 5000)
                    if (written < 0) throw IllegalStateException("USB bulkTransfer failed")
                    sent += written
                    emitJobState(jobId, "printing", sent, total, null)
                }
            }
        } finally {
            conn.releaseInterface(intf)
            conn.close()
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun streamBluetoothSpp(jobId: String, file: File, address: String) {
        val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager
        val device = btManager.adapter.getRemoteDevice(address)
        val sppUuid = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
        val socket = device.createRfcommSocketToServiceRecord(sppUuid)
        socket.connect()
        socket.use { sock ->
            val total = file.length()
            var sent = 0L
            val buffer = ByteArray(4 * 1024)
            val out = sock.outputStream
            FileInputStream(file).use { input ->
                while (true) {
                    awaitIfPaused(jobId)
                    currentCoroutineContext().ensureActive()
                    val read = input.read(buffer)
                    if (read == -1) break
                    out.write(buffer, 0, read)
                    out.flush()
                    sent += read
                    emitJobState(jobId, "printing", sent, total, null)
                }
            }
        }
    }

    private suspend fun awaitIfPaused(jobId: String) {
        while (pausedJobs[jobId] == true) {
            delay(200)
            currentCoroutineContext().ensureActive()
        }
    }

    private fun emitJobState(
        jobId: String,
        status: String,
        bytesSent: Long,
        bytesTotal: Long,
        errorReason: String?
    ) {
        notifyListeners("jobProgress", JSObject().apply {
            put("jobId", jobId)
            put("status", status)
            put("bytesSent", bytesSent)
            put("bytesTotal", bytesTotal)
            if (errorReason != null) put("errorReason", errorReason)
        })
    }

    override fun handleOnDestroy() {
        activeJobs.values.forEach { it.cancel() }
        scope.cancel()
        super.handleOnDestroy()
    }
}
