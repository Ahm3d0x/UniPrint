package com.uniprint.engine.plugins

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.util.concurrent.TimeUnit

@CapacitorPlugin(name = "PrinterDriver")
class PrinterDriverPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(4, TimeUnit.SECONDS)
        .readTimeout(6, TimeUnit.SECONDS)
        .build()

    @PluginMethod
    fun getPrinterAttributes(call: PluginCall) {
        val host = call.getString("host")?.trim().orEmpty()
        val port = call.getInt("port") ?: 631
        val path = call.getString("resourcePath") ?: "/ipp/print"
        val useTls = call.getBoolean("useTls") ?: (port == 443)
        if (host.isEmpty()) {
            call.reject("Host is required for IPP attribute query.")
            return
        }

        scope.launch {
            try {
                val scheme = if (useTls) "https" else "http"
                val ippUri = "ipp://$host:$port$path"
                val payload = buildIppGetAttributesRequest(ippUri, requestId = 1)
                val request = Request.Builder()
                    .url("$scheme://$host:$port$path")
                    .post(payload.toRequestBody("application/ipp".toMediaType()))
                    .build()

                httpClient.newCall(request).execute().use { response ->
                    val bytes = response.body?.bytes() ?: ByteArray(0)
                    val parsed = parseIppResponseTags(bytes)
                    val resolvedPdl = resolvePriorityChain(parsed.formats)
                    call.resolve(JSObject().apply {
                        put("statusCode", response.code)
                        put("documentFormatsSupported", JSArray(parsed.formats))
                        put("supportedPdl", JSArray(parsed.pdls))
                        put("resolvedPdl", resolvedPdl)
                        put("printerState", parsed.printerState)
                        put("source", "ipp_attributes")
                    })
                }
            } catch (e: Exception) {
                call.reject("IPP query failed: ${e.message}")
            }
        }
    }

    @PluginMethod
    fun parseIeee1284(call: PluginCall) {
        val raw = call.getString("raw").orEmpty()
        val fields = mutableMapOf<String, String>()
        raw.split(";").forEach { segment ->
            val idx = segment.indexOf(':')
            if (idx > 0) {
                fields[segment.substring(0, idx).trim().uppercase()] =
                    segment.substring(idx + 1).trim()
            }
        }
        val commands = (fields["CMD"] ?: fields["COMMAND SET"] ?: "")
            .split(",")
            .map { it.trim().uppercase() }
            .filter { it.isNotEmpty() }

        call.resolve(JSObject().apply {
            put("manufacturer", fields["MFG"] ?: fields["MANUFACTURER"] ?: "Generic")
            put("model", fields["MDL"] ?: fields["MODEL"] ?: "Unknown Printer")
            put("commands", JSArray(commands))
            put("resolvedPdl", resolvePriorityFromCommands(commands))
            put("source", "ieee_1284")
        })
    }

    /**
     * Encodes an RFC 8011 IPP/2.0 Get-Printer-Attributes binary request.
     */
    private fun buildIppGetAttributesRequest(printerUri: String, requestId: Int): ByteArray {
        val baos = ByteArrayOutputStream()
        val out = DataOutputStream(baos)
        out.writeByte(0x02) // IPP major version 2
        out.writeByte(0x00) // IPP minor version 0
        out.writeShort(0x000B) // Get-Printer-Attributes operation ID
        out.writeInt(requestId)
        out.writeByte(0x01) // operation-attributes-tag

        writeIppAttr(out, 0x47, "attributes-charset", "utf-8")
        writeIppAttr(out, 0x48, "attributes-natural-language", "en")
        writeIppAttr(out, 0x45, "printer-uri", printerUri)
        out.writeByte(0x03) // end-of-attributes-tag
        return baos.toByteArray()
    }

    private fun writeIppAttr(out: DataOutputStream, tag: Int, name: String, value: String) {
        val nameBytes = name.toByteArray(Charsets.UTF_8)
        val valBytes = value.toByteArray(Charsets.UTF_8)
        out.writeByte(tag)
        out.writeShort(nameBytes.size)
        out.write(nameBytes)
        out.writeShort(valBytes.size)
        out.write(valBytes)
    }

    private data class IppSummary(
        val formats: List<String>,
        val pdls: List<String>,
        val printerState: String
    )

    private fun parseIppResponseTags(bytes: ByteArray): IppSummary {
        val formats = mutableListOf<String>()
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
            if (nameLen > 0) {
                currentName = String(bytes, idx, nameLen, Charsets.UTF_8)
            }
            idx += nameLen
            if (idx + 2 > bytes.size) break
            val valLen = ((bytes[idx].toInt() and 0xFF) shl 8) or (bytes[idx + 1].toInt() and 0xFF)
            idx += 2
            if (idx + valLen > bytes.size) break
            val valueStr = String(bytes, idx, valLen, Charsets.UTF_8)
            idx += valLen
            if (currentName == "document-format-supported" && valueStr.isNotBlank()) {
                formats.add(valueStr)
            }
        }
        val pdls = mapFormatsToPdl(formats)
        return IppSummary(formats, pdls, "ready")
    }

    private fun mapFormatsToPdl(formats: List<String>): List<String> {
        val set = linkedSetOf<String>()
        formats.map { it.lowercase() }.forEach { f ->
            if (f.contains("pdf")) set.add("pdf")
            if (f.contains("pwg-raster")) set.add("pwg_raster")
            if (f.contains("urf")) set.add("urf")
            if (f.contains("pclxl")) set.add("pcl6")
            if (f.contains("postscript")) set.add("postscript")
        }
        if (set.isEmpty()) set.add("pwg_raster")
        return set.toList()
    }

    private fun resolvePriorityChain(formats: List<String>): String {
        val pdls = mapFormatsToPdl(formats)
        val priority = listOf("pdf", "pwg_raster", "urf", "pcl6", "pcl5", "postscript", "escpos", "zpl", "tspl")
        return priority.firstOrNull { it in pdls } ?: "pwg_raster"
    }

    private fun resolvePriorityFromCommands(commands: List<String>): String {
        return when {
            commands.any { it == "PDF" } -> "pdf"
            commands.any { it == "PCLXL" || it == "PCL6" } -> "pcl6"
            commands.any { it == "PCL" || it == "PCL5" } -> "pcl5"
            commands.any { it == "PS" || it == "POSTSCRIPT" } -> "postscript"
            commands.any { it.contains("ESC/POS") || it == "ESCPOS" } -> "escpos"
            commands.any { it.contains("ZPL") } -> "zpl"
            commands.any { it.contains("TSPL") } -> "tspl"
            else -> "pcl6"
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }
}
