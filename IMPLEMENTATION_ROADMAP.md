# Implementation Roadmap — Universal Mobile Print Engine

## Phase 1: MVP (Receive File -> mDNS / Manual IP -> IPP / RAW 9100 Send)
- Register `ACTION_SEND`, `ACTION_SEND_MULTIPLE`, and `ACTION_VIEW` in `AndroidManifest.xml`.
- Forward incoming file URIs from `MainActivity.kt` into the React normalization queue.
- Implement `NsdManager` discovery for `_ipp._tcp` and `_ipps._tcp` plus Manual IP + TCP handshake probe.
- Deliver direct PDF passthrough over IPP (`631`) and raw stream printing over JetDirect (`9100`).
- **Exit Test:** Share a multi-page PDF from Files/Gmail, discover a LAN printer, print cleanly without vendor apps.

## Phase 2: Capability Detection & Raster Pipeline
- Wire `PrinterDriverPlugin.kt` binary IPP `Get-Printer-Attributes` encoder/parser.
- Implement IEEE 1284 (`MFG`, `MDL`, `CMD`) and SNMP `sysDescr` fallback resolution.
- Integrate Android `PdfRenderer` + downsampled `BitmapFactory` streaming page-by-page.
- Add PWG-Raster / URF encoder and live Canvas preview with N-up, margins, rotation, and dithering.
- **Exit Test:** Print a JPEG photo with Floyd-Steinberg dithering to an IPP-only inkjet and verify output matches preview.

## Phase 3: Portable, Thermal & Direct Hardware Transports
- Enable USB OTG host detection (`class="7"`), runtime permission prompt, IEEE 1284 control transfer, and `bulkTransfer`.
- Enable Bluetooth Classic SPP (`00001101-...`) and BLE scanning for ESC/POS (58mm/80mm) and ZPL/TSPL label printers.
- Add Wi-Fi Direct (`WifiP2pManager`) peer discovery for routerless field printing.
- **Exit Test:** Print an 80mm receipt with barcode over Bluetooth SPP using Atkinson dithering and a 4x6 shipping label over USB OTG.

## Phase 4: Persistent Spooler, Status Monitoring & Polish
- Persist queue, starred printers, and reusable presets in IndexedDB / SQLite with Foreground Service support.
- Support Cancel, Retry, and Pause/Resume across transient Wi-Fi drops.
- Poll IPP `Get-Job-Attributes` and SNMP printer alert OIDs (Out of Paper, Jam, Low Ink, Cover Open).
- **Exit Test:** Disconnect Wi-Fi mid-job, verify job pauses cleanly and resumes to completion upon reconnect.
