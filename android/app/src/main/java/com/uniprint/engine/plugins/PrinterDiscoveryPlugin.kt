package com.uniprint.engine.plugins

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import android.util.Log
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.snmp4j.CommunityTarget
import org.snmp4j.PDU
import org.snmp4j.Snmp
import org.snmp4j.mp.SnmpConstants
import org.snmp4j.smi.GenericAddress
import org.snmp4j.smi.OID
import org.snmp4j.smi.OctetString
import org.snmp4j.smi.VariableBinding
import org.snmp4j.transport.DefaultUdpTransportMapping
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.util.Collections
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.system.measureTimeMillis

@CapacitorPlugin(name = "PrinterDiscovery")
class PrinterDiscoveryPlugin : Plugin() {

    private val tag = "UniPrintDiscovery"
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var scanJob: Job? = null
    private var nsdManager: NsdManager? = null
    private val activeListeners = Collections.synchronizedList(mutableListOf<NsdManager.DiscoveryListener>())
    private var multicastLock: WifiManager.MulticastLock? = null
    private val usbReceiverRegistered = AtomicBoolean(false)

    // NsdManager only permits one active resolveService() call at a time on many Android versions.
    private val resolveQueue = ConcurrentLinkedQueue<NsdServiceInfo>()
    private val resolving = AtomicBoolean(false)

    private val probeHttpClient = OkHttpClient.Builder()
        .connectTimeout(1500, TimeUnit.MILLISECONDS)
        .readTimeout(2000, TimeUnit.MILLISECONDS)
        .build()

    private val usbPermissionAction = "com.uniprint.engine.USB_PERMISSION"
    private val mdnsServices = listOf(
        "_ipp._tcp.",
        "_ipps._tcp.",
        "_pdl-datastream._tcp.",
        "_printer._tcp."
    )

    @PluginMethod
    fun startScan(call: PluginCall) {
        stopActiveScan()
        val methodsArray = call.getArray("methods")
        val methods = if (methodsArray != null) {
            (0 until methodsArray.length()).mapNotNull { methodsArray.getString(it) }.toSet()
        } else {
            setOf("mdns", "lan_scan", "wifi_direct", "bluetooth_spp", "bluetooth_ble", "usb_otg")
        }

        val foundCount = AtomicInteger(0)
        val emittedHosts = ConcurrentHashMap<String, Boolean>()
        val completedTasks = AtomicInteger(0)
        val activeTaskCount = AtomicInteger(0)

        val scanId = System.currentTimeMillis()
        scanJob = scope.launch {
            emitProgress(10, 0, "starting")

            val jobs = mutableListOf<Job>()

            if ("mdns" in methods) {
                activeTaskCount.incrementAndGet()
                jobs += launch {
                    try {
                        runMdnsDiscovery(foundCount, emittedHosts)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        Log.w(tag, "mDNS discovery error: ${e.message}")
                    } finally {
                        val done = completedTasks.incrementAndGet()
                        emitProgress(
                            calcProgress(done, activeTaskCount.get()),
                            foundCount.get(),
                            "mdns_done"
                        )
                    }
                }
            }

            if ("lan_scan" in methods) {
                activeTaskCount.incrementAndGet()
                jobs += launch {
                    try {
                        runSubnetPortScan(foundCount, emittedHosts)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        Log.w(tag, "LAN subnet scan error: ${e.message}")
                    } finally {
                        val done = completedTasks.incrementAndGet()
                        emitProgress(
                            calcProgress(done, activeTaskCount.get()),
                            foundCount.get(),
                            "lan_done"
                        )
                    }
                }
            }

            if ("usb_otg" in methods) {
                activeTaskCount.incrementAndGet()
                jobs += launch {
                    try {
                        scanUsbPrinters(foundCount)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        Log.w(tag, "USB scan error: ${e.message}")
                    } finally {
                        val done = completedTasks.incrementAndGet()
                        emitProgress(
                            calcProgress(done, activeTaskCount.get()),
                            foundCount.get(),
                            "usb_done"
                        )
                    }
                }
            }

            if ("bluetooth_spp" in methods || "bluetooth_ble" in methods) {
                activeTaskCount.incrementAndGet()
                jobs += launch {
                    try {
                        scanBluetoothPrinters(foundCount)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: SecurityException) {
                        Log.w(tag, "Bluetooth permission missing: ${e.message}")
                    } catch (e: Exception) {
                        Log.w(tag, "Bluetooth scan error: ${e.message}")
                    } finally {
                        val done = completedTasks.incrementAndGet()
                        emitProgress(
                            calcProgress(done, activeTaskCount.get()),
                            foundCount.get(),
                            "bt_done"
                        )
                    }
                }
            }

            if ("wifi_direct" in methods) {
                activeTaskCount.incrementAndGet()
                jobs += launch {
                    try {
                        scanWifiDirectPeers(foundCount)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: SecurityException) {
                        Log.w(tag, "Wi-Fi Direct permission missing: ${e.message}")
                    } catch (e: Exception) {
                        Log.w(tag, "Wi-Fi Direct scan error: ${e.message}")
                    } finally {
                        val done = completedTasks.incrementAndGet()
                        emitProgress(
                            calcProgress(done, activeTaskCount.get()),
                            foundCount.get(),
                            "wfd_done"
                        )
                    }
                }
            }

            try {
                jobs.joinAll()
            } catch (_: CancellationException) {
                return@launch
            }

            notifyListeners(
                "scanComplete",
                JSObject()
                    .put("scanId", scanId)
                    .put("foundCount", foundCount.get())
                    .put("timestamp", System.currentTimeMillis())
            )
        }
        call.resolve(JSObject().put("started", true).put("scanId", scanId))
    }

    @PluginMethod
    fun stopScan(call: PluginCall) {
        stopActiveScan()
        call.resolve(JSObject().put("stopped", true))
    }

    @PluginMethod
    fun testConnection(call: PluginCall) {
        val host = call.getString("host")?.trim().orEmpty()
        val port = call.getInt("port") ?: 631
        val protocol = call.getString("protocol") ?: "ipp"
        if (host.isEmpty()) {
            call.reject("Host or IP address is required.")
            return
        }

        scope.launch {
            var reachable = false
            var errorMsg: String? = null
            val latencyMs = measureTimeMillis {
                try {
                    Socket().use { socket ->
                        socket.connect(InetSocketAddress(host, port), 3000)
                        reachable = true
                    }
                } catch (e: Exception) {
                    errorMsg = e.message ?: "Connection failed"
                }
            }
            val result = JSObject().apply {
                put("reachable", reachable)
                put("latencyMs", if (reachable) latencyMs else 0)
                put("host", host)
                put("port", port)
                put("protocol", protocol)
                if (errorMsg != null) put("error", errorMsg)
            }
            call.resolve(result)
        }
    }

    private fun calcProgress(done: Int, total: Int): Int {
        if (total <= 0) return 95
        return (12 + ((done.toFloat() / total.toFloat()) * 84f).toInt()).coerceIn(12, 96)
    }

    private fun emitProgress(pct: Int, foundCount: Int, stage: String) {
        notifyListeners(
            "scanProgress",
            JSObject()
                .put("progressPct", pct)
                .put("foundCount", foundCount)
                .put("stage", stage)
        )
    }

    private suspend fun runMdnsDiscovery(
        foundCount: AtomicInteger,
        emittedHosts: ConcurrentHashMap<String, Boolean>
    ) {
        val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        if (wifi != null) {
            try {
                multicastLock = wifi.createMulticastLock("uniprint-mdns").apply {
                    setReferenceCounted(false)
                    acquire()
                }
            } catch (e: Exception) {
                Log.w(tag, "Failed to acquire multicast lock: ${e.message}")
            }
        }

        val manager = context.getSystemService(Context.NSD_SERVICE) as? NsdManager ?: return
        nsdManager = manager
        resolveQueue.clear()
        resolving.set(false)

        for (serviceType in mdnsServices) {
            val listener = object : NsdManager.DiscoveryListener {
                override fun onDiscoveryStarted(regType: String) {}
                override fun onServiceLost(service: NsdServiceInfo) {}
                override fun onDiscoveryStopped(serviceType: String) {}
                override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                    Log.w(tag, "mDNS start failed for $serviceType: code=$errorCode")
                }
                override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}

                override fun onServiceFound(service: NsdServiceInfo) {
                    resolveQueue.add(service)
                    drainResolveQueue(manager, foundCount, emittedHosts)
                }
            }
            activeListeners.add(listener)
            try {
                manager.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener)
            } catch (e: Exception) {
                Log.w(tag, "discoverServices failed for $serviceType: ${e.message}")
            }
        }

        // Wait for multicast responses before tearing down discovery listeners.
        try {
            delay(5500)
        } finally {
            stopMdnsListeners()
        }
    }

    @Suppress("DEPRECATION")
    private fun drainResolveQueue(
        manager: NsdManager,
        foundCount: AtomicInteger,
        emittedHosts: ConcurrentHashMap<String, Boolean>
    ) {
        if (!resolving.compareAndSet(false, true)) return
        val next = resolveQueue.poll()
        if (next == null) {
            resolving.set(false)
            return
        }

        try {
            manager.resolveService(next, object : NsdManager.ResolveListener {
                override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {
                    resolving.set(false)
                    drainResolveQueue(manager, foundCount, emittedHosts)
                }

                override fun onServiceResolved(info: NsdServiceInfo) {
                    try {
                        val hostAddr = info.host ?: return
                        val hostIp = hostAddr.hostAddress ?: return
                        if (hostIp.contains(":")) return // Skip IPv6 link-local for TCP IPv4 endpoints.

                        val proto = when {
                            info.serviceType.contains("ipps") -> "ipps"
                            info.serviceType.contains("ipp") -> "ipp"
                            info.serviceType.contains("pdl-datastream") -> "raw_9100"
                            else -> "lpd_515"
                        }

                        val attrs = info.attributes ?: emptyMap()
                        fun txt(key: String): String? =
                            attrs[key]?.let { String(it, Charsets.UTF_8).trim() }?.takeIf { it.isNotEmpty() }

                        val modelFromTxt = txt("ty") ?: txt("product")?.trim('(', ')')
                        val mfgFromTxt = txt("usb_MFG") ?: txt("mfg")
                        val rpFromTxt = txt("rp")?.let { if (it.startsWith("/")) it else "/$it" }
                        val pdlTxt = txt("pdl")
                        val displayName = modelFromTxt ?: info.serviceName ?: "Network Printer ($hostIp)"

                        emittedHosts[hostIp] = true
                        foundCount.incrementAndGet()

                        val extra = JSObject().apply {
                            if (rpFromTxt != null) put("resourcePath", rpFromTxt)
                            if (mfgFromTxt != null) put("manufacturer", mfgFromTxt)
                            if (modelFromTxt != null) put("model", modelFromTxt)
                            if (pdlTxt != null) {
                                put("documentFormatsSupported", JSArray(pdlTxt.split(",").map { it.trim() }.filter { it.isNotEmpty() }))
                            }
                        }

                        emitDevice(
                            id = "net-${hostIp.replace('.', '-')}-${info.port}",
                            name = displayName,
                            discoveryMethod = "mdns",
                            protocol = proto,
                            host = hostIp,
                            port = info.port,
                            extra = extra
                        )
                    } finally {
                        resolving.set(false)
                        drainResolveQueue(manager, foundCount, emittedHosts)
                    }
                }
            })
        } catch (e: Exception) {
            Log.w(tag, "resolveService threw: ${e.message}")
            resolving.set(false)
            drainResolveQueue(manager, foundCount, emittedHosts)
        }
    }

    private suspend fun runSubnetPortScan(
        foundCount: AtomicInteger,
        emittedHosts: ConcurrentHashMap<String, Boolean>
    ) = coroutineScope {
        val subnets = resolveLocalSubnets()
        if (subnets.isEmpty()) {
            Log.w(tag, "No local IPv4 Wi-Fi/LAN subnet detected")
            return@coroutineScope
        }

        val ports = listOf(631 to "ipp", 9100 to "raw_9100", 515 to "lpd_515")
        val semaphore = Semaphore(40)
        val scanned = AtomicInteger(0)
        val totalHosts = subnets.size * 254

        for ((subnetPrefix, localIp) in subnets) {
            (1..254).map { octet ->
                async {
                    semaphore.withPermit {
                        val ip = "$subnetPrefix.$octet"
                        try {
                            if (ip == localIp) return@withPermit
                            val openPorts = mutableListOf<Pair<Int, String>>()
                            var firstLatency = 0L

                            for ((port, proto) in ports) {
                                try {
                                    val elapsed = measureTimeMillis {
                                        Socket().use { socket ->
                                            socket.connect(InetSocketAddress(ip, port), 500)
                                        }
                                    }
                                    if (openPorts.isEmpty()) firstLatency = elapsed
                                    openPorts.add(port to proto)
                                } catch (_: Exception) {
                                    // Port closed or unreachable.
                                }
                            }

                            if (openPorts.isNotEmpty() && !emittedHosts.containsKey(ip)) {
                                // Prefer IPP (631) if open, else RAW (9100), else LPD (515).
                                val (bestPort, bestProto) = openPorts.first()
                                val probed = probePrinterDetails(ip, openPorts.any { it.first == 631 })

                                // If mDNS resolved the exact same IP while we were probing, keep the richer entry.
                                emittedHosts[ip] = true
                                foundCount.incrementAndGet()

                                val extra = JSObject().apply {
                                    put("latencyMs", firstLatency)
                                    if (probed.manufacturer != null) put("manufacturer", probed.manufacturer)
                                    if (probed.model != null) put("model", probed.model)
                                    if (probed.resourcePath != null) put("resourcePath", probed.resourcePath)
                                    if (probed.formats.isNotEmpty()) {
                                        put("documentFormatsSupported", JSArray(probed.formats))
                                    }
                                }

                                emitDevice(
                                    id = "net-${ip.replace('.', '-')}-$bestPort",
                                    name = probed.displayName ?: "Network Printer ($ip)",
                                    discoveryMethod = "lan_scan",
                                    protocol = bestProto,
                                    host = ip,
                                    port = bestPort,
                                    extra = extra
                                )
                            }
                        } finally {
                            val count = scanned.incrementAndGet()
                            if (count % 32 == 0) {
                                val pct = (15 + ((count.toFloat() / totalHosts.toFloat()) * 75f).toInt()).coerceIn(15, 90)
                                emitProgress(pct, foundCount.get(), "lan_scanning")
                            }
                        }
                    }
                }
            }.awaitAll()
        }
    }

    private data class ProbedPrinterInfo(
        val displayName: String? = null,
        val manufacturer: String? = null,
        val model: String? = null,
        val resourcePath: String? = null,
        val formats: List<String> = emptyList()
    )

    private fun probePrinterDetails(ip: String, hasIppPort: Boolean): ProbedPrinterInfo {
        var displayName: String? = null
        var manufacturer: String? = null
        var model: String? = null
        var resourcePath: String? = null
        var formats: List<String> = emptyList()

        // 1. Try IPP Get-Printer-Attributes on common paths (Ricoh/HP/Epson/Brother/Canon).
        if (hasIppPort) {
            val ippPaths = listOf("/printer", "/ipp/print", "/ipp", "/ipp/printer", "/ipp/port1", "/")
            for (path in ippPaths) {
                val uris = listOf("ipp://$ip:631$path", "ipp://$ip$path")
                var foundValid = false
                for (uri in uris) {
                    try {
                        val ippReq = buildIppInfoRequest(uri)
                        val req = Request.Builder()
                            .url("http://$ip:631$path")
                            .post(ippReq.toRequestBody("application/ipp".toMediaType()))
                            .build()
                        probeHttpClient.newCall(req).execute().use { res ->
                            if (res.isSuccessful) {
                                val bytes = res.body?.bytes() ?: ByteArray(0)
                                val statusOk = bytes.size >= 4 &&
                                    (((bytes[2].toInt() and 0xFF) shl 8) or (bytes[3].toInt() and 0xFF)) in 0x0000..0x00FF
                                if (statusOk) {
                                    val parsed = parseIppInfo(bytes)
                                    if (parsed.formats.isNotEmpty() || parsed.model != null || parsed.displayName != null) {
                                        displayName = parsed.displayName ?: parsed.model
                                        model = parsed.model
                                        formats = parsed.formats
                                        resourcePath = path
                                        foundValid = true
                                    }
                                }
                            }
                        }
                        if (foundValid) break
                    } catch (_: Exception) {
                        // Try next URI/path.
                    }
                }
                if (foundValid) break
            }
        }

        // 2. Try SNMP v1/v2c GET for hrDeviceDescr / sysDescr (returns e.g. "RICOH Aficio MP C305").
        if (displayName == null) {
            val snmpInfo = querySnmpPrinterInfo(ip)
            if (snmpInfo != null) {
                displayName = snmpInfo.displayName
                manufacturer = snmpInfo.manufacturer
                model = snmpInfo.model
            }
        }

        // 3. Fallback to reverse DNS hostname if meaningful.
        if (displayName == null) {
            try {
                val hostName = InetAddress.getByName(ip).canonicalHostName
                if (!hostName.isNullOrBlank() && hostName != ip) {
                    displayName = hostName
                }
            } catch (_: Exception) {}
        }

        return ProbedPrinterInfo(
            displayName = displayName,
            manufacturer = manufacturer,
            model = model,
            resourcePath = resourcePath,
            formats = formats
        )
    }

    private fun querySnmpPrinterInfo(ip: String): ProbedPrinterInfo? {
        var snmp: Snmp? = null
        return try {
            val transport = DefaultUdpTransportMapping()
            transport.listen()
            snmp = Snmp(transport)

            val target = CommunityTarget<org.snmp4j.smi.Address>().apply {
                community = OctetString("public")
                address = GenericAddress.parse("udp:$ip/161")
                retries = 0
                timeout = 700
                version = SnmpConstants.version1
            }

            val hrDeviceDescrOid = OID("1.3.6.1.2.1.25.3.2.1.3.1")
            val sysDescrOid = OID("1.3.6.1.2.1.1.1.0")
            val sysNameOid = OID("1.3.6.1.2.1.1.5.0")

            val pdu = PDU().apply {
                type = PDU.GET
                add(VariableBinding(hrDeviceDescrOid))
                add(VariableBinding(sysDescrOid))
                add(VariableBinding(sysNameOid))
            }

            val response = snmp.send(pdu, target)?.response ?: return null
            var hrDescr: String? = null
            var sysDescr: String? = null
            var sysName: String? = null

            for (vb in response.variableBindings) {
                val valStr = vb.variable?.toString()?.trim().orEmpty()
                if (valStr.isEmpty() || valStr.equals("noSuchInstance", true) || valStr.equals("noSuchObject", true) || valStr.equals("Null", true)) {
                    continue
                }
                when (vb.oid) {
                    hrDeviceDescrOid -> hrDescr = valStr
                    sysDescrOid -> sysDescr = valStr
                    sysNameOid -> sysName = valStr
                }
            }

            val chosen = hrDescr
                ?: sysDescr?.substringBefore(";")?.substringBefore(",")?.trim()
                ?: sysName
                ?: return null

            val mfg = chosen.split(" ").firstOrNull()?.takeIf { it.length >= 2 }
            ProbedPrinterInfo(
                displayName = chosen.take(80),
                manufacturer = mfg,
                model = chosen.take(80)
            )
        } catch (_: Exception) {
            null
        } finally {
            try { snmp?.close() } catch (_: Exception) {}
        }
    }

    private fun buildIppInfoRequest(printerUri: String): ByteArray {
        val baos = ByteArrayOutputStream()
        val out = DataOutputStream(baos)
        out.writeByte(0x01) // IPP 1.1 (widest compatibility including older Ricoh Aficio printers)
        out.writeByte(0x01)
        out.writeShort(0x000B) // Get-Printer-Attributes
        out.writeInt(1)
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

    private fun parseIppInfo(bytes: ByteArray): ProbedPrinterInfo {
        val formats = mutableListOf<String>()
        var makeAndModel: String? = null
        var printerName: String? = null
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
            val valueStr = String(bytes, idx, valLen, Charsets.UTF_8).trim()
            idx += valLen
            when (currentName) {
                "document-format-supported" -> if (valueStr.isNotBlank()) formats.add(valueStr)
                "printer-make-and-model" -> if (valueStr.isNotBlank() && makeAndModel == null) makeAndModel = valueStr
                "printer-name", "printer-info" -> if (valueStr.isNotBlank() && printerName == null) printerName = valueStr
            }
        }
        return ProbedPrinterInfo(
            displayName = makeAndModel ?: printerName,
            model = makeAndModel,
            formats = formats
        )
    }

    private fun scanUsbPrinters(foundCount: AtomicInteger) {
        val usbManager = context.getSystemService(Context.USB_SERVICE) as? UsbManager ?: return
        usbManager.deviceList.values.forEach { device ->
            val hasPrinterInterface = (0 until device.interfaceCount).any { idx ->
                device.getInterface(idx).interfaceClass == UsbConstants.USB_CLASS_PRINTER
            }
            if (!hasPrinterInterface) return@forEach

            if (!usbManager.hasPermission(device)) {
                val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    PendingIntent.FLAG_MUTABLE
                } else 0
                val intent = PendingIntent.getBroadcast(context, 0, Intent(usbPermissionAction), flags)
                if (usbReceiverRegistered.compareAndSet(false, true)) {
                    try {
                        ContextCompat.registerReceiver(
                            context,
                            usbReceiver,
                            IntentFilter(usbPermissionAction),
                            ContextCompat.RECEIVER_NOT_EXPORTED
                        )
                    } catch (_: Exception) {
                        usbReceiverRegistered.set(false)
                    }
                }
                usbManager.requestPermission(device, intent)
                return@forEach
            }
            foundCount.incrementAndGet()
            readIeee1284OverUsb(usbManager, device)
        }
    }

    private fun readIeee1284OverUsb(usbManager: UsbManager, device: UsbDevice) {
        val conn = usbManager.openDevice(device) ?: return
        val buffer = ByteArray(1024)
        val length = conn.controlTransfer(0xA1, 0x00, 0, 0, buffer, buffer.size, 1500)
        val rawId = if (length > 2) String(buffer, 2, length - 2, Charsets.UTF_8) else ""
        conn.close()

        emitDevice(
            id = "usb-${device.vendorId}-${device.productId}",
            name = device.productName ?: "USB Printer ${device.deviceId}",
            discoveryMethod = "usb_otg",
            protocol = "usb_bulk",
            extra = JSObject()
                .put("usbVendorId", device.vendorId)
                .put("usbProductId", device.productId)
                .put("usbInterfaceClass", UsbConstants.USB_CLASS_PRINTER)
                .put("rawIeee1284", rawId)
        )
    }

    private fun hasBluetoothPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun scanBluetoothPrinters(foundCount: AtomicInteger) {
        if (!hasBluetoothPermission()) {
            Log.w(tag, "Skipping Bluetooth scan: runtime permission not granted")
            return
        }
        val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager ?: return
        val adapter = btManager.adapter ?: return
        if (!adapter.isEnabled) return

        adapter.bondedDevices?.forEach { dev ->
            foundCount.incrementAndGet()
            emitDevice(
                id = "bt-${dev.address}",
                name = dev.name ?: "Bluetooth Printer",
                discoveryMethod = "bluetooth_spp",
                protocol = "bt_spp",
                extra = JSObject().put("bluetoothAddress", dev.address)
            )
        }

        val scanner = adapter.bluetoothLeScanner ?: return
        val seen = ConcurrentHashMap<String, Boolean>()
        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val dev = result.device
                val devName = dev.name ?: return
                if (seen.putIfAbsent(dev.address, true) != null) return
                foundCount.incrementAndGet()
                emitDevice(
                    id = "ble-${dev.address}",
                    name = devName,
                    discoveryMethod = "bluetooth_ble",
                    protocol = "bt_ble",
                    extra = JSObject().put("bluetoothAddress", dev.address)
                )
            }
        }
        try {
            scanner.startScan(callback)
            delay(4000)
        } finally {
            try {
                scanner.stopScan(callback)
            } catch (_: Exception) {}
        }
    }

    private fun hasWifiDirectPermission(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.NEARBY_WIFI_DEVICES) == PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        }
    }

    @SuppressLint("MissingPermission")
    private fun scanWifiDirectPeers(foundCount: AtomicInteger) {
        if (!hasWifiDirectPermission()) {
            Log.w(tag, "Skipping Wi-Fi Direct scan: runtime permission not granted")
            return
        }
        val p2p = context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager ?: return
        val channel = p2p.initialize(context, context.mainLooper, null)
        p2p.discoverPeers(channel, object : WifiP2pManager.ActionListener {
            override fun onSuccess() {
                p2p.requestPeers(channel) { list ->
                    list.deviceList.forEach { dev ->
                        foundCount.incrementAndGet()
                        emitDevice(
                            id = "wfd-${dev.deviceAddress}",
                            name = dev.deviceName,
                            discoveryMethod = "wifi_direct",
                            protocol = "ipp"
                        )
                    }
                }
            }
            override fun onFailure(reason: Int) {}
        })
    }

    @Suppress("DEPRECATION")
    private val usbReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            if (intent.action != usbPermissionAction) return
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE)
            if (device != null && intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) {
                val usbManager = ctx.getSystemService(Context.USB_SERVICE) as? UsbManager
                if (usbManager != null) {
                    readIeee1284OverUsb(usbManager, device)
                }
            }
            if (usbReceiverRegistered.compareAndSet(true, false)) {
                try { ctx.unregisterReceiver(this) } catch (_: Exception) {}
            }
        }
    }

    private fun emitDevice(
        id: String,
        name: String,
        discoveryMethod: String,
        protocol: String,
        host: String? = null,
        port: Int? = null,
        extra: JSObject? = null
    ) {
        val obj = JSObject().apply {
            put("id", id)
            put("name", name)
            put("discoveryMethod", discoveryMethod)
            put("protocol", protocol)
            if (host != null) put("host", host)
            if (port != null) put("port", port)
            extra?.keys()?.forEach { k -> extra.opt(k)?.let { put(k, it) } }
        }
        notifyListeners("printerFound", obj)
    }

    /**
     * Resolves active local IPv4 LAN/Wi-Fi subnets as (prefix, localIp) pairs.
     * Prioritizes Wi-Fi via ConnectivityManager to avoid scanning cellular VoLTE interfaces.
     */
    private fun resolveLocalSubnets(): List<Pair<String, String>> {
        val results = linkedSetOf<Pair<String, String>>()

        // 1. Prefer Wi-Fi LinkProperties from ConnectivityManager.
        try {
            val cm = context.applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            if (cm != null) {
                @Suppress("DEPRECATION")
                val networks = cm.allNetworks
                for (net in networks) {
                    val caps = cm.getNetworkCapabilities(net) ?: continue
                    if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
                        !caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                    ) {
                        continue
                    }
                    val linkProps = cm.getLinkProperties(net) ?: continue
                    for (la in linkProps.linkAddresses) {
                        val addr = la.address
                        if (addr is Inet4Address && !addr.isLoopbackAddress) {
                            val ip = addr.hostAddress ?: continue
                            val parts = ip.split(".")
                            if (parts.size == 4) {
                                results.add("${parts[0]}.${parts[1]}.${parts[2]}" to ip)
                            }
                        }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(tag, "ConnectivityManager lookup failed: ${e.message}")
        }

        if (results.isNotEmpty()) return results.toList()

        // 2. Fallback: enumerate NetworkInterfaces, preferring wlan/eth/RFC1918 and skipping cellular/tun.
        val skipPrefixes = listOf("rmnet", "ccmni", "pdp", "tun", "tap", "ppp", "dummy", "lo")
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
            for (intf in interfaces) {
                val ifName = intf.name?.lowercase().orEmpty()
                if (!intf.isUp || intf.isLoopback) continue
                if (skipPrefixes.any { ifName.startsWith(it) }) continue
                for (addr in intf.inetAddresses) {
                    if (addr is Inet4Address && !addr.isLoopbackAddress && addr.isSiteLocalAddress) {
                        val ip = addr.hostAddress ?: continue
                        val parts = ip.split(".")
                        if (parts.size == 4) {
                            results.add("${parts[0]}.${parts[1]}.${parts[2]}" to ip)
                        }
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(tag, "NetworkInterface lookup failed: ${e.message}")
        }

        return results.toList()
    }

    private fun stopMdnsListeners() {
        val snapshot = synchronized(activeListeners) {
            val copy = activeListeners.toList()
            activeListeners.clear()
            copy
        }
        snapshot.forEach { listener ->
            try { nsdManager?.stopServiceDiscovery(listener) } catch (_: Exception) {}
        }
        resolveQueue.clear()
        resolving.set(false)
        try {
            multicastLock?.takeIf { it.isHeld }?.release()
        } catch (_: Exception) {}
    }

    private fun stopActiveScan() {
        scanJob?.cancel()
        scanJob = null
        stopMdnsListeners()
    }

    override fun handleOnDestroy() {
        stopActiveScan()
        if (usbReceiverRegistered.compareAndSet(true, false)) {
            try { context.unregisterReceiver(usbReceiver) } catch (_: Exception) {}
        }
        scope.cancel()
        super.handleOnDestroy()
    }
}
