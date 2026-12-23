package com.uniprint.engine.plugins

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.net.wifi.p2p.WifiP2pManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import kotlin.system.measureTimeMillis

@CapacitorPlugin(name = "PrinterDiscovery")
class PrinterDiscoveryPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var scanJob: Job? = null
    private var nsdManager: NsdManager? = null
    private val activeListeners = mutableListOf<NsdManager.DiscoveryListener>()
    private var multicastLock: WifiManager.MulticastLock? = null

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

        scanJob = scope.launch {
            val tasks = mutableListOf<Job>()
            if ("mdns" in methods) tasks += launch { startMdnsDiscovery() }
            if ("lan_scan" in methods) tasks += launch { runSubnetPortScan() }
            if ("usb_otg" in methods) tasks += launch { scanUsbPrinters() }
            if ("bluetooth_spp" in methods || "bluetooth_ble" in methods) {
                tasks += launch { scanBluetoothPrinters() }
            }
            if ("wifi_direct" in methods) tasks += launch { scanWifiDirectPeers() }
            tasks.joinAll()
            notifyListeners("scanComplete", JSObject().put("timestamp", System.currentTimeMillis()))
        }
        call.resolve(JSObject().put("started", true))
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
                        socket.connect(InetSocketAddress(host, port), 2500)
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

    private fun startMdnsDiscovery() {
        val wifi = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
        multicastLock = wifi.createMulticastLock("uniprint-mdns").apply {
            setReferenceCounted(false)
            acquire()
        }
        nsdManager = context.getSystemService(Context.NSD_SERVICE) as NsdManager

        for (serviceType in mdnsServices) {
            val listener = object : NsdManager.DiscoveryListener {
                override fun onDiscoveryStarted(regType: String) {}
                override fun onServiceLost(service: NsdServiceInfo) {}
                override fun onDiscoveryStopped(serviceType: String) {}
                override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {}
                override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}

                override fun onServiceFound(service: NsdServiceInfo) {
                    nsdManager?.resolveService(service, object : NsdManager.ResolveListener {
                        override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {}
                        override fun onServiceResolved(info: NsdServiceInfo) {
                            val hostIp = info.host?.hostAddress ?: return
                            val proto = when {
                                info.serviceType.contains("ipps") -> "ipps"
                                info.serviceType.contains("ipp") -> "ipp"
                                info.serviceType.contains("pdl-datastream") -> "raw_9100"
                                else -> "lpd_515"
                            }
                            emitDevice(
                                id = "mdns-$hostIp-${info.port}",
                                name = info.serviceName,
                                discoveryMethod = "mdns",
                                protocol = proto,
                                host = hostIp,
                                port = info.port
                            )
                        }
                    })
                }
            }
            activeListeners.add(listener)
            nsdManager?.discoverServices(serviceType, NsdManager.PROTOCOL_DNS_SD, listener)
        }
    }

    private suspend fun runSubnetPortScan() = coroutineScope {
        val subnetPrefix = resolveLocalSubnetPrefix() ?: return@coroutineScope
        val ports = listOf(631 to "ipp", 9100 to "raw_9100", 515 to "lpd_515")
        val semaphore = Semaphore(28) // Bounded concurrency prevents FD exhaustion.

        (1..254).map { octet ->
            async {
                semaphore.withPermit {
                    val ip = "$subnetPrefix.$octet"
                    for ((port, proto) in ports) {
                        try {
                            Socket().use { socket ->
                                socket.connect(InetSocketAddress(ip, port), 260)
                                emitDevice(
                                    id = "lan-$ip-$port",
                                    name = "Network Printer ($ip)",
                                    discoveryMethod = "lan_scan",
                                    protocol = proto,
                                    host = ip,
                                    port = port
                                )
                            }
                            break
                        } catch (_: Exception) {
                            // Host closed or unreachable on this port.
                        }
                    }
                }
            }
        }.awaitAll()
    }

    private fun scanUsbPrinters() {
        val usbManager = context.getSystemService(Context.USB_SERVICE) as UsbManager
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
                ContextCompat.registerReceiver(context, usbReceiver, IntentFilter(usbPermissionAction), ContextCompat.RECEIVER_NOT_EXPORTED)
                usbManager.requestPermission(device, intent)
                return@forEach
            }
            readIeee1284OverUsb(usbManager, device)
        }
    }

    private fun readIeee1284OverUsb(usbManager: UsbManager, device: UsbDevice) {
        val conn = usbManager.openDevice(device) ?: return
        val buffer = ByteArray(1024)
        // IEEE 1284 GET_DEVICE_ID class-specific control transfer (bRequest = 0x00).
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

    @SuppressLint("MissingPermission")
    private fun scanBluetoothPrinters() {
        val btManager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager ?: return
        val adapter = btManager.adapter ?: return
        if (!adapter.isEnabled) return

        // Report bonded Classic SPP devices first for thermal receipt printers.
        adapter.bondedDevices?.forEach { dev ->
            emitDevice(
                id = "bt-${dev.address}",
                name = dev.name ?: "Bluetooth Printer",
                discoveryMethod = "bluetooth_spp",
                protocol = "bt_spp",
                extra = JSObject().put("bluetoothAddress", dev.address)
            )
        }

        // Start short BLE scan window for modern portable printers.
        val scanner = adapter.bluetoothLeScanner ?: return
        val callback = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val dev = result.device
                val devName = dev.name ?: return
                emitDevice(
                    id = "ble-${dev.address}",
                    name = devName,
                    discoveryMethod = "bluetooth_ble",
                    protocol = "bt_ble",
                    extra = JSObject().put("bluetoothAddress", dev.address)
                )
            }
        }
        scanner.startScan(callback)
        scope.launch {
            delay(5000)
            scanner.stopScan(callback)
        }
    }

    @SuppressLint("MissingPermission")
    private fun scanWifiDirectPeers() {
        val p2p = context.getSystemService(Context.WIFI_P2P_SERVICE) as? WifiP2pManager ?: return
        val channel = p2p.initialize(context, context.mainLooper, null)
        p2p.discoverPeers(channel, object : WifiP2pManager.ActionListener {
            override fun onSuccess() {
                p2p.requestPeers(channel) { list ->
                    list.deviceList.forEach { dev ->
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

    private val usbReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            if (intent.action != usbPermissionAction) return
            val device = intent.getParcelableExtra<UsbDevice>(UsbManager.EXTRA_DEVICE) ?: return
            if (intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)) {
                val usbManager = ctx.getSystemService(Context.USB_SERVICE) as UsbManager
                readIeee1284OverUsb(usbManager, device)
            }
            ctx.unregisterReceiver(this)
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

    private fun resolveLocalSubnetPrefix(): String? {
        val interfaces = NetworkInterface.getNetworkInterfaces() ?: return null
        for (intf in interfaces) {
            if (!intf.isUp || intf.isLoopback) continue
            for (addr in intf.inetAddresses) {
                if (addr is Inet4Address && !addr.isLoopbackAddress) {
                    val parts = addr.hostAddress?.split(".") ?: continue
                    if (parts.size == 4) return "${parts[0]}.${parts[1]}.${parts[2]}"
                }
            }
        }
        return null
    }

    private fun stopActiveScan() {
        scanJob?.cancel()
        activeListeners.forEach { listener ->
            try { nsdManager?.stopServiceDiscovery(listener) } catch (_: Exception) {}
        }
        activeListeners.clear()
        multicastLock?.takeIf { it.isHeld }?.release()
    }

    override fun handleOnDestroy() {
        stopActiveScan()
        scope.cancel()
        super.handleOnDestroy()
    }
}
