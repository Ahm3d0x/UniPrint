package com.uniprint.engine.plugins

import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Rect
import android.graphics.pdf.PdfDocument
import android.graphics.pdf.PdfRenderer
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbManager
import android.os.ParcelFileDescriptor
import android.util.Base64
import android.util.Log
import com.getcapacitor.JSArray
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
import okhttp3.RequestBody.Companion.toRequestBody
import okio.BufferedSink
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

@CapacitorPlugin(name = "PrintJob")
class PrintJobPlugin : Plugin() {

    private val tag = "UniPrintJob"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val activeJobs = ConcurrentHashMap<String, Job>()
    private val pausedJobs = ConcurrentHashMap<String, Boolean>()
    private val uploadFiles = ConcurrentHashMap<String, File>()
    private val pdfRenderLock = Any()
    private val chunkSize = 64 * 1024

    private val ippClient = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private fun ensureDir(name: String): File {
        val dir = File(context.cacheDir, name)
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    @PluginMethod
    fun beginFileUpload(call: PluginCall) {
        val fileName = (call.getString("fileName") ?: "document.pdf")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val uploadId = UUID.randomUUID().toString()
        val file = File(ensureDir("uniprint_files"), "${uploadId}_${fileName}")
        try {
            if (file.exists()) file.delete()
            file.createNewFile()
            uploadFiles[uploadId] = file
            call.resolve(JSObject().put("uploadId", uploadId).put("filePath", file.absolutePath))
        } catch (e: Exception) {
            call.reject("Failed to initialize upload file: ${e.message}")
        }
    }

    @PluginMethod
    fun appendFileChunk(call: PluginCall) {
        val uploadId = call.getString("uploadId").orEmpty()
        val base64Chunk = call.getString("base64Chunk").orEmpty()
        val file = uploadFiles[uploadId]
        if (file == null) {
            call.reject("Unknown uploadId: $uploadId")
            return
        }
        try {
            val bytes = Base64.decode(base64Chunk, Base64.DEFAULT)
            FileOutputStream(file, true).use { out ->
                out.write(bytes)
            }
            call.resolve(JSObject().put("bytesWritten", bytes.size))
        } catch (e: Exception) {
            call.reject("Failed to append chunk: ${e.message}")
        }
    }

    @PluginMethod
    fun finalizePdfUpload(call: PluginCall) {
        val uploadId = call.getString("uploadId").orEmpty()
        val file = uploadFiles.remove(uploadId)
        if (file == null || !file.exists()) {
            call.reject("Uploaded PDF file not found.")
            return
        }

        scope.launch {
            try {
                val pagesArr = JSArray()
                var pageCount = 0
                synchronized(pdfRenderLock) {
                    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                        PdfRenderer(pfd).use { renderer ->
                            pageCount = renderer.pageCount
                            for (i in 0 until pageCount) {
                                renderer.openPage(i).use { page ->
                                    pagesArr.put(
                                        JSObject()
                                            .put("index", i + 1)
                                            .put("pdfPageIndex", i)
                                            .put("widthPx", page.width)
                                            .put("heightPx", page.height)
                                    )
                                }
                            }
                        }
                    }
                }
                call.resolve(
                    JSObject()
                        .put("filePath", file.absolutePath)
                        .put("sizeBytes", file.length())
                        .put("pageCount", pageCount)
                        .put("pages", pagesArr)
                )
            } catch (e: Exception) {
                call.reject("Failed to open PDF with Android PdfRenderer: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun renderPdfPage(call: PluginCall) {
        val filePath = call.getString("filePath").orEmpty()
        val pageIndex = call.getInt("pageIndex") ?: 0
        val maxEdge = (call.getInt("maxEdge") ?: 1200).coerceIn(200, 2400)
        val file = File(filePath)
        if (!file.exists()) {
            call.reject("PDF file not found: $filePath")
            return
        }

        scope.launch {
            try {
                val (dataUrl, width, height) = synchronized(pdfRenderLock) {
                    ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
                        PdfRenderer(pfd).use { renderer ->
                            if (pageIndex < 0 || pageIndex >= renderer.pageCount) {
                                throw IllegalArgumentException("Page index $pageIndex out of range (0..${renderer.pageCount - 1})")
                            }
                            renderer.openPage(pageIndex).use { page ->
                                val scale = maxEdge.toFloat() / maxOf(page.width, page.height).coerceAtLeast(1)
                                val bmpW = (page.width * scale).roundToInt().coerceAtLeast(64)
                                val bmpH = (page.height * scale).roundToInt().coerceAtLeast(64)
                                val bitmap = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888)
                                bitmap.eraseColor(Color.WHITE)
                                page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)

                                val baos = ByteArrayOutputStream()
                                bitmap.compress(Bitmap.CompressFormat.JPEG, 90, baos)
                                bitmap.recycle()
                                val b64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP)
                                Triple("data:image/jpeg;base64,$b64", bmpW, bmpH)
                            }
                        }
                    }
                }
                call.resolve(
                    JSObject()
                        .put("dataUrl", dataUrl)
                        .put("widthPx", width)
                        .put("heightPx", height)
                )
            } catch (e: Exception) {
                call.reject("Failed to render PDF page $pageIndex: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun buildPdfFromImages(call: PluginCall) {
        val fileName = (call.getString("fileName") ?: "print_job.pdf")
            .replace(Regex("[^a-zA-Z0-9._-]"), "_")
        val pages = call.getArray("pages")
        if (pages == null || pages.length() == 0) {
            call.reject("At least one rendered page is required.")
            return
        }

        scope.launch {
            val pdfDoc = PdfDocument()
            try {
                for (i in 0 until pages.length()) {
                    val obj = pages.getJSONObject(i)
                    val dataUrl = obj.getString("dataUrl")
                    val widthMm = obj.optDouble("widthMm", 210.0)
                    val heightMm = obj.optDouble("heightMm", 297.0)
                    // 1 inch = 25.4 mm, PDF points = 72 pt/in
                    val pageWpt = ((widthMm / 25.4) * 72.0).roundToInt().coerceAtLeast(100)
                    val pageHpt = ((heightMm / 25.4) * 72.0).roundToInt().coerceAtLeast(100)

                    val commaIdx = dataUrl.indexOf(',')
                    val b64 = if (commaIdx >= 0) dataUrl.substring(commaIdx + 1) else dataUrl
                    val imgBytes = Base64.decode(b64, Base64.DEFAULT)
                    val bmp = BitmapFactory.decodeByteArray(imgBytes, 0, imgBytes.size)
                        ?: throw IllegalStateException("Failed to decode sheet image $i")

                    val pageInfo = PdfDocument.PageInfo.Builder(pageWpt, pageHpt, i + 1).create()
                    val page = pdfDoc.startPage(pageInfo)
                    val canvas = page.canvas
                    canvas.drawColor(Color.WHITE)
                    canvas.drawBitmap(bmp, null, Rect(0, 0, pageWpt, pageHpt), null)
                    pdfDoc.finishPage(page)
                    bmp.recycle()
                }

                val outFile = File(ensureDir("uniprint_spool"), "${UUID.randomUUID()}_${fileName}.pdf")
                FileOutputStream(outFile).use { out ->
                    pdfDoc.writeTo(out)
                }
                call.resolve(
                    JSObject()
                        .put("filePath", outFile.absolutePath)
                        .put("sizeBytes", outFile.length())
                )
            } catch (e: Exception) {
                call.reject("Failed to generate spool PDF: ${e.message}")
            } finally {
                pdfDoc.close()
            }
        }
    }

    @PluginMethod
    fun submitJob(call: PluginCall) {
        val jobId = call.getString("jobId") ?: UUID.randomUUID().toString()
        val filePath = call.getString("filePath").orEmpty()
        val protocol = call.getString("protocol") ?: "ipp"
        val host = call.getString("host")?.trim().orEmpty()
        val port = call.getInt("port") ?: 631
        val resourcePath = call.getString("resourcePath")?.takeIf { it.isNotBlank() } ?: "/ipp/print"
        val documentFormat = call.getString("documentFormat") ?: "application/pdf"
        val jobName = call.getString("jobName") ?: "UniPrint Document"
        val copies = (call.getInt("copies") ?: 1).coerceIn(1, 99)
        val duplex = call.getString("duplex") ?: "off"
        val colorMode = call.getString("colorMode") ?: "color"
        val orientation = call.getString("orientation") ?: "portrait"
        val btAddress = call.getString("bluetoothAddress").orEmpty()
        val usbVendorId = call.getInt("usbVendorId") ?: 0

        val sourceFile = File(filePath)
        if (!sourceFile.exists() || sourceFile.length() == 0L) {
            call.reject("Spool file does not exist or is empty: $filePath")
            return
        }

        pausedJobs[jobId] = false
        val totalSize = sourceFile.length()

        val job = scope.launch {
            try {
                emitJobState(jobId, "printing", 0, totalSize, null)
                when (protocol) {
                    "raw_9100" -> streamRawSocket(jobId, sourceFile, host, port)
                    "lpd_515" -> streamLpd515(jobId, sourceFile, host, port, jobName)
                    "ipp", "ipps" -> streamIppPrintJob(
                        jobId = jobId,
                        file = sourceFile,
                        host = host,
                        port = port,
                        useTls = protocol == "ipps",
                        initialPath = resourcePath,
                        documentFormat = documentFormat,
                        jobName = jobName,
                        copies = copies,
                        duplex = duplex,
                        colorMode = colorMode,
                        orientation = orientation
                    )
                    "usb_bulk" -> streamUsbBulk(jobId, sourceFile, usbVendorId)
                    "bt_spp" -> streamBluetoothSpp(jobId, sourceFile, btAddress)
                    else -> throw IllegalArgumentException("Unsupported protocol: $protocol")
                }
                emitJobState(jobId, "completed", totalSize, totalSize, null)
            } catch (_: CancellationException) {
                emitJobState(jobId, "cancelled", 0, totalSize, "Cancelled by user")
            } catch (e: Exception) {
                Log.w(tag, "Job $jobId failed: ${e.message}", e)
                emitJobState(jobId, "failed", 0, totalSize, e.message ?: "Transport error")
            } finally {
                activeJobs.remove(jobId)
                pausedJobs.remove(jobId)
            }
        }
        activeJobs[jobId] = job
        call.resolve(JSObject().put("jobId", jobId).put("status", "printing").put("bytesTotal", totalSize))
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

    private data class IppEndpoint(val httpUrl: String, val printerUri: String, val path: String)

    /**
     * Quickly probes candidate IPP endpoints & printer-uri variants with a tiny Get-Printer-Attributes
     * request so we discover the exact path/URI a printer (e.g. Ricoh Aficio MP C305) accepts before
     * streaming a large PDF payload.
     */
    private fun resolveIppCandidates(
        host: String,
        port: Int,
        useTls: Boolean,
        initialPath: String
    ): List<IppEndpoint> {
        val scheme = if (useTls) "https" else "http"
        val paths = linkedSetOf<String>().apply {
            add(if (initialPath.startsWith("/")) initialPath else "/$initialPath")
            add("/printer")
            add("/ipp/print")
            add("/ipp")
            add("/ipp/printer")
            add("/ipp/port1")
            add("/printers/lp")
            add("/")
        }.toList()

        val found = mutableListOf<IppEndpoint>()
        val probeResults = linkedSetOf<IppEndpoint>()

        for (path in paths) {
            val httpUrl = "$scheme://$host:$port$path"
            val uris = linkedSetOf<String>().apply {
                add("ipp://$host:$port$path")
                if (port == 631) add("ipp://$host$path")
                add("$scheme://$host:$port$path")
                if (port == 631) add("$scheme://$host$path")
            }

            var accepted = false
            for (uri in uris) {
                try {
                    val probeReqBytes = buildIppGetAttributesProbe(uri)
                    val req = Request.Builder()
                        .url(httpUrl)
                        .post(probeReqBytes.toRequestBody("application/ipp".toMediaType()))
                        .build()
                    ippClient.newCall(req).execute().use { res ->
                        if (!res.isSuccessful) {
                            if (res.code == 404 || res.code == 405) {
                                return@use
                            }
                            return@use
                        }
                        val bytes = res.body?.bytes() ?: return@use
                        if (bytes.size >= 4) {
                            val status = ((bytes[2].toInt() and 0xFF) shl 8) or (bytes[3].toInt() and 0xFF)
                            if (status in 0x0000..0x00FF) {
                                val advertisedUri = parseIppPrinterUriSupported(bytes)
                                if (advertisedUri != null) {
                                    found.add(IppEndpoint(httpUrl, advertisedUri, path))
                                }
                                found.add(IppEndpoint(httpUrl, uri, path))
                                accepted = true
                            }
                        }
                    }
                    if (accepted) break
                } catch (_: Exception) {
                    // Try next URI/path.
                }
            }
            if (accepted) break

            // Keep as fallback candidate even if Get-Printer-Attributes was rejected.
            probeResults.add(IppEndpoint(httpUrl, "ipp://$host:$port$path", path))
            if (port == 631) probeResults.add(IppEndpoint(httpUrl, "ipp://$host$path", path))
        }

        if (found.isNotEmpty()) {
            Log.i(tag, "Resolved IPP endpoint: ${found.first().httpUrl} (printer-uri=${found.first().printerUri})")
            return (found + probeResults).distinctBy { "${it.httpUrl}|${it.printerUri}" }
        }
        return probeResults.toList()
    }

    private fun buildIppGetAttributesProbe(printerUri: String): ByteArray {
        val baos = ByteArrayOutputStream()
        val out = DataOutputStream(baos)
        out.writeByte(0x01)
        out.writeByte(0x01)
        out.writeShort(0x000B) // Get-Printer-Attributes
        out.writeInt(1)
        out.writeByte(0x01)
        writeIppString(out, 0x47, "attributes-charset", "utf-8")
        writeIppString(out, 0x48, "attributes-natural-language", "en")
        writeIppString(out, 0x45, "printer-uri", printerUri)
        out.writeByte(0x03)
        return baos.toByteArray()
    }

    private fun parseIppPrinterUriSupported(bytes: ByteArray): String? {
        var idx = 8
        var currentName = ""
        while (idx < bytes.size) {
            val tag = bytes[idx].toInt() and 0xFF
            idx++
            if (tag == 0x03) break
            if (tag <= 0x0F) continue
            if (idx + 2 > bytes.size) break
            val nameLen = ((bytes[idx].toInt() and 0xFF) shl 8) or (bytes[idx + 1].toInt() and 0xFF)
            idx += 2
            if (idx + nameLen > bytes.size) break
            if (nameLen > 0) currentName = String(bytes, idx, nameLen, Charsets.UTF_8)
            idx += nameLen
            if (idx + 2 > bytes.size) break
            val valLen = ((bytes[idx].toInt() and 0xFF) shl 8) or (bytes[idx + 1].toInt() and 0xFF)
            idx += 2
            if (idx + valLen > bytes.size) break
            val valueStr = String(bytes, idx, valLen, Charsets.UTF_8).trim()
            idx += valLen
            if (currentName == "printer-uri-supported" && valueStr.isNotEmpty()) {
                return valueStr
            }
        }
        return null
    }

    /**
     * Real RFC 8011 IPP/1.1 Print-Job (0x0002) request streaming header + document bytes.
     * Pre-resolves the working endpoint/printer-uri via Get-Printer-Attributes, checks the binary
     * IPP status code inside HTTP 200 bodies, retries on 0x0406 across paths/URIs, and retries
     * without optional job attributes on 0x040B.
     */
    private suspend fun streamIppPrintJob(
        jobId: String,
        file: File,
        host: String,
        port: Int,
        useTls: Boolean,
        initialPath: String,
        documentFormat: String,
        jobName: String,
        copies: Int,
        duplex: String,
        colorMode: String,
        orientation: String
    ) {
        if (host.isBlank()) throw IllegalArgumentException("Printer host/IP is missing.")
        val candidates = resolveIppCandidates(host, port, useTls, initialPath)

        var lastError: Exception? = null
        val triedSummary = mutableListOf<String>()

        for (endpoint in candidates) {
            currentCoroutineContext().ensureActive()
            triedSummary.add("${endpoint.path}")

            val attempts = listOf(true, false) // First with optional job attributes, then minimal.
            var moveToNextEndpoint = false

            for (includeJobAttrs in attempts) {
                val header = buildIppPrintJobHeader(
                    printerUri = endpoint.printerUri,
                    jobName = jobName,
                    documentFormat = documentFormat,
                    copies = copies,
                    duplex = duplex,
                    colorMode = colorMode,
                    orientation = orientation,
                    includeJobAttributes = includeJobAttrs
                )
                val totalFileBytes = file.length()
                val streamingBody = object : RequestBody() {
                    override fun contentType() = "application/ipp".toMediaType()
                    override fun contentLength(): Long = header.size.toLong() + totalFileBytes
                    override fun writeTo(sink: BufferedSink) {
                        sink.write(header)
                        var sent = 0L
                        val buffer = ByteArray(chunkSize)
                        FileInputStream(file).use { input ->
                            while (true) {
                                val read = input.read(buffer)
                                if (read == -1) break
                                sink.write(buffer, 0, read)
                                sink.flush()
                                sent += read
                                emitJobState(jobId, "printing", sent, totalFileBytes, null)
                            }
                        }
                    }
                }

                val req = Request.Builder()
                    .url(endpoint.httpUrl)
                    .post(streamingBody)
                    .build()

                try {
                    var retryMinimal = false
                    ippClient.newCall(req).execute().use { res ->
                        if (res.code == 404 || res.code == 405) {
                            lastError = IllegalStateException("IPP endpoint ${endpoint.path} returned HTTP ${res.code}")
                            moveToNextEndpoint = true
                            return@use
                        }
                        if (!res.isSuccessful) {
                            throw IllegalStateException("IPP HTTP error ${res.code} (${res.message}) at ${endpoint.path}")
                        }
                        val bodyBytes = res.body?.bytes() ?: ByteArray(0)
                        if (bodyBytes.size < 4) {
                            throw IllegalStateException("Invalid/empty IPP response from ${endpoint.httpUrl}")
                        }
                        val statusCode = ((bodyBytes[2].toInt() and 0xFF) shl 8) or (bodyBytes[3].toInt() and 0xFF)
                        if (statusCode in 0x0000..0x00FF) {
                            Log.i(tag, "IPP Print-Job accepted by ${endpoint.httpUrl} uri=${endpoint.printerUri} (status=0x${statusCode.toString(16)})")
                            return // Genuine success!
                        }
                        val statusMsg = parseIppStatusMessage(bodyBytes)
                        if (statusCode == 0x0406) {
                            Log.w(tag, "IPP 0x0406 (not-found) at ${endpoint.httpUrl} uri=${endpoint.printerUri}, trying next candidate")
                            lastError = IllegalStateException("IPP 0x0406 at ${endpoint.path} (${endpoint.printerUri})")
                            moveToNextEndpoint = true
                            return@use
                        }
                        if (statusCode == 0x040B && includeJobAttrs) {
                            Log.w(tag, "Printer rejected optional IPP job attributes (0x040B), retrying minimal header")
                            lastError = IllegalStateException("IPP 0x040B: ${statusMsg ?: "attributes-or-values-not-supported"}")
                            retryMinimal = true
                            return@use
                        }
                        throw IllegalStateException(
                            "Printer rejected IPP job (0x${statusCode.toString(16).padStart(4, '0')}): ${statusMsg ?: describeIppStatus(statusCode)}"
                        )
                    }
                    if (moveToNextEndpoint) break
                    if (!retryMinimal) break
                } catch (e: Exception) {
                    if (e.message?.startsWith("Printer rejected IPP job") == true ||
                        e.message?.startsWith("IPP HTTP error") == true
                    ) {
                        throw e
                    }
                    lastError = e
                    moveToNextEndpoint = true
                    break
                }
            }
        }
        val tried = triedSummary.distinct().joinToString(", ")
        throw IllegalStateException(
            "${lastError?.message ?: "IPP endpoint not found"} [tried: $tried]. Try switching Protocol to RAW JetDirect (9100) in Driver Settings."
        )
    }

    private fun buildIppPrintJobHeader(
        printerUri: String,
        jobName: String,
        documentFormat: String,
        copies: Int,
        duplex: String,
        colorMode: String,
        orientation: String,
        includeJobAttributes: Boolean
    ): ByteArray {
        val baos = ByteArrayOutputStream()
        val out = DataOutputStream(baos)

        // IPP/1.1 Print-Job (broadest support across older Ricoh Aficio & modern AirPrint/IPP Everywhere)
        out.writeByte(0x01)
        out.writeByte(0x01)
        out.writeShort(0x0002) // Print-Job
        out.writeInt(1)        // request-id

        // Operation attributes (tag 0x01)
        out.writeByte(0x01)
        writeIppString(out, 0x47, "attributes-charset", "utf-8")
        writeIppString(out, 0x48, "attributes-natural-language", "en")
        writeIppString(out, 0x45, "printer-uri", printerUri)
        writeIppString(out, 0x42, "requesting-user-name", "UniPrint")
        writeIppString(out, 0x42, "job-name", jobName.take(127))
        writeIppString(out, 0x49, "document-format", documentFormat)

        if (includeJobAttributes) {
            out.writeByte(0x02) // job-attributes-tag
            writeIppInt(out, 0x21, "copies", copies)
            val sides = when (duplex) {
                "long_edge" -> "two-sided-long-edge"
                "short_edge" -> "two-sided-short-edge"
                else -> "one-sided"
            }
            writeIppString(out, 0x44, "sides", sides)
            val orientVal = if (orientation == "landscape") 4 else 3
            writeIppEnum(out, 0x23, "orientation-requested", orientVal)
            val ippColor = if (colorMode == "color") "color" else "monochrome"
            writeIppString(out, 0x44, "print-color-mode", ippColor)
        }

        out.writeByte(0x03) // end-of-attributes-tag
        return baos.toByteArray()
    }

    private fun writeIppString(out: DataOutputStream, tag: Int, name: String, value: String) {
        val n = name.toByteArray(Charsets.UTF_8)
        val v = value.toByteArray(Charsets.UTF_8)
        out.writeByte(tag)
        out.writeShort(n.size)
        out.write(n)
        out.writeShort(v.size)
        out.write(v)
    }

    private fun writeIppInt(out: DataOutputStream, tag: Int, name: String, value: Int) {
        val n = name.toByteArray(Charsets.UTF_8)
        out.writeByte(tag)
        out.writeShort(n.size)
        out.write(n)
        out.writeShort(4)
        out.writeInt(value)
    }

    private fun writeIppEnum(out: DataOutputStream, tag: Int, name: String, value: Int) =
        writeIppInt(out, tag, name, value)

    private fun parseIppStatusMessage(bytes: ByteArray): String? {
        var idx = 8
        var currentName = ""
        while (idx < bytes.size) {
            val tag = bytes[idx].toInt() and 0xFF
            idx++
            if (tag == 0x03) break
            if (tag <= 0x0F) continue
            if (idx + 2 > bytes.size) break
            val nameLen = ((bytes[idx].toInt() and 0xFF) shl 8) or (bytes[idx + 1].toInt() and 0xFF)
            idx += 2
            if (idx + nameLen > bytes.size) break
            if (nameLen > 0) currentName = String(bytes, idx, nameLen, Charsets.UTF_8)
            idx += nameLen
            if (idx + 2 > bytes.size) break
            val valLen = ((bytes[idx].toInt() and 0xFF) shl 8) or (bytes[idx + 1].toInt() and 0xFF)
            idx += 2
            if (idx + valLen > bytes.size) break
            val valueStr = String(bytes, idx, valLen, Charsets.UTF_8).trim()
            idx += valLen
            if (currentName == "status-message" && valueStr.isNotEmpty()) return valueStr
        }
        return null
    }

    private fun describeIppStatus(code: Int): String = when (code) {
        0x0400 -> "bad-request"
        0x0401 -> "forbidden"
        0x0402 -> "not-authenticated"
        0x0403 -> "not-authorized"
        0x0404 -> "not-possible"
        0x0406 -> "not-found"
        0x040A -> "document-format-not-supported"
        0x040B -> "attributes-or-values-not-supported"
        0x0500 -> "internal-error"
        0x0507 -> "server-error-busy"
        else -> "IPP error"
    }

    private suspend fun streamRawSocket(jobId: String, file: File, host: String, port: Int) {
        if (host.isBlank()) throw IllegalArgumentException("Printer host/IP is missing.")
        val total = file.length()
        var sent = 0L
        val buffer = ByteArray(chunkSize)

        Socket().use { socket ->
            socket.connect(InetSocketAddress(host, port), 5000)
            socket.soTimeout = 15_000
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

    /**
     * Minimal RFC 1179 LPD (port 515) job submission.
     */
    private suspend fun streamLpd515(jobId: String, file: File, host: String, port: Int, jobName: String) {
        if (host.isBlank()) throw IllegalArgumentException("Printer host/IP is missing.")
        val queue = "lp"
        val jobNum = ((System.currentTimeMillis() / 1000) % 999).toString().padStart(3, '0')
        val hostTag = "android"
        val safeName = jobName.replace(Regex("[^a-zA-Z0-9._-]"), "_").take(32)
        val cfName = "cfA$jobNum$hostTag"
        val dfName = "dfA$jobNum$hostTag"
        val control = "H$hostTag\nPUniPrint\nJ$safeName\nl$dfName\nU$dfName\nN$safeName\n".toByteArray(Charsets.US_ASCII)
        val total = file.length()

        Socket().use { socket ->
            socket.connect(InetSocketAddress(host, port), 5000)
            socket.soTimeout = 15_000
            val out = socket.getOutputStream()
            val input = socket.getInputStream()

            fun expectAck(step: String) {
                val b = input.read()
                if (b != 0) throw IllegalStateException("LPD $step rejected (code=$b)")
            }

            // 1. Receive job command
            out.write("\u0002$queue\n".toByteArray(Charsets.US_ASCII))
            out.flush()
            expectAck("receive-job")

            // 2. Control file
            out.write("\u0002${control.size} $cfName\n".toByteArray(Charsets.US_ASCII))
            out.flush()
            expectAck("control-header")
            out.write(control)
            out.write(0)
            out.flush()
            expectAck("control-body")

            // 3. Data file
            out.write("\u0003$total $dfName\n".toByteArray(Charsets.US_ASCII))
            out.flush()
            expectAck("data-header")

            var sent = 0L
            val buf = ByteArray(chunkSize)
            FileInputStream(file).use { fis ->
                while (true) {
                    awaitIfPaused(jobId)
                    currentCoroutineContext().ensureActive()
                    val r = fis.read(buf)
                    if (r == -1) break
                    out.write(buf, 0, r)
                    sent += r
                    emitJobState(jobId, "printing", sent, total, null)
                }
            }
            out.write(0)
            out.flush()
            expectAck("data-body")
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
        uploadFiles.values.forEach { try { it.delete() } catch (_: Exception) {} }
        uploadFiles.clear()
        scope.cancel()
        super.handleOnDestroy()
    }
}
