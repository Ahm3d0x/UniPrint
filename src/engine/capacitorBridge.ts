import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type {
  DiscoveryEvent,
  DiscoveryMethod,
  HandshakeResult,
  PdlLanguage,
  PrinterCapabilities,
  PrinterDevice,
  PrinterProtocol,
} from './types';

interface RawNativePrinter {
  id: string;
  name?: string;
  manufacturer?: string;
  model?: string;
  discoveryMethod?: DiscoveryMethod;
  protocol?: PrinterProtocol;
  host?: string;
  port?: number;
  resourcePath?: string;
  usbVendorId?: number;
  usbProductId?: number;
  usbInterfaceClass?: number;
  bluetoothAddress?: string;
  latencyMs?: number;
  rawIeee1284?: string;
  documentFormatsSupported?: string[];
}

interface PrinterDiscoveryNativePlugin {
  startScan(options: { methods: DiscoveryMethod[] }): Promise<{ started: boolean; scanId?: number }>;
  stopScan(): Promise<{ stopped: boolean }>;
  testConnection(options: {
    host: string;
    port: number;
    protocol: PrinterProtocol;
  }): Promise<HandshakeResult>;
  addListener(
    eventName: 'printerFound',
    listenerFunc: (data: RawNativePrinter) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'scanProgress',
    listenerFunc: (data: { progressPct?: number; foundCount?: number; stage?: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'scanComplete',
    listenerFunc: (data: { scanId?: number; foundCount?: number; timestamp?: number }) => void,
  ): Promise<PluginListenerHandle>;
}

const nativePrinterDiscovery = registerPlugin<PrinterDiscoveryNativePlugin>('PrinterDiscovery');

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function mapFormatsToPdls(formats: string[]): PdlLanguage[] {
  const lower = formats.map((f) => f.toLowerCase());
  const set = new Set<PdlLanguage>();
  for (const f of lower) {
    if (f.includes('pdf')) set.add('pdf');
    if (f.includes('pwg-raster')) set.add('pwg_raster');
    if (f.includes('urf')) set.add('urf');
    if (f.includes('pclxl') || f.includes('pcl6')) set.add('pcl6');
    if (f.includes('pcl') && !f.includes('pclxl')) set.add('pcl5');
    if (f.includes('postscript') || f.includes('ps')) set.add('postscript');
  }
  return Array.from(set);
}

function buildCapabilitiesFromNative(raw: RawNativePrinter): PrinterCapabilities {
  const proto: PrinterProtocol = raw.protocol || 'ipp';
  const formats = Array.isArray(raw.documentFormatsSupported)
    ? raw.documentFormatsSupported
    : [];
  const isThermal = proto === 'bt_spp' || proto === 'bt_ble';
  const isIpp = proto === 'ipp' || proto === 'ipps';

  let supportedPdl: PdlLanguage[] = mapFormatsToPdls(formats);
  if (supportedPdl.length === 0) {
    if (isThermal) {
      supportedPdl = ['escpos'];
    } else if (isIpp) {
      supportedPdl = ['pdf', 'pwg_raster', 'urf'];
    } else {
      supportedPdl = ['pcl6', 'pcl5', 'postscript'];
    }
  }

  const priorityOrder: PdlLanguage[] = [
    'pdf',
    'pwg_raster',
    'urf',
    'pcl6',
    'pcl5',
    'postscript',
    'escpos',
    'zpl',
    'tspl',
  ];
  const resolvedPdl = priorityOrder.find((p) => supportedPdl.includes(p)) || supportedPdl[0];

  return {
    documentFormatsSupported:
      formats.length > 0
        ? formats
        : isIpp
          ? ['application/pdf', 'image/pwg-raster', 'image/urf']
          : ['application/octet-stream'],
    supportedPdl,
    resolvedPdl,
    resolutionPriorityChain: supportedPdl,
    supportedPaperSizes: isThermal
      ? ['thermal_58', 'thermal_80']
      : ['A4', 'A3', 'Letter', 'Legal', '4x6', 'custom'],
    supportedDpi: isThermal ? [203] : [300, 600],
    supportedColorModes: isThermal ? ['monochrome'] : ['color', 'grayscale', 'monochrome'],
    supportsDuplex: !isThermal,
    supportedDuplexModes: isThermal ? ['off'] : ['off', 'long_edge', 'short_edge'],
    inputTrays: isThermal ? ['Roll'] : ['Auto Select', 'Tray 1'],
    mediaTypes: isThermal ? ['plain', 'label'] : ['plain', 'matte', 'glossy'],
    maxCopies: 99,
    isThermal,
    isLabelPrinter: false,
    source:
      raw.rawIeee1284
        ? 'ieee_1284'
        : formats.length > 0
          ? 'ipp_attributes'
          : 'protocol_default',
    rawIeee1284: raw.rawIeee1284,
  };
}

function normalizeNativePrinter(raw: RawNativePrinter): PrinterDevice {
  const protocol: PrinterProtocol = raw.protocol || 'ipp';
  const discoveryMethod: DiscoveryMethod = raw.discoveryMethod || 'lan_scan';
  const name = raw.name?.trim() || (raw.host ? `Network Printer (${raw.host})` : 'Printer');
  const isIpp = protocol === 'ipp' || protocol === 'ipps';

  return {
    id: raw.id || `net-${raw.host || name}-${raw.port || 0}`,
    name,
    manufacturer: raw.manufacturer || 'Network Device',
    model: raw.model || name,
    discoveryMethod,
    protocol,
    host: raw.host,
    port: raw.port,
    resourcePath: raw.resourcePath || (isIpp ? '/ipp/print' : undefined),
    usbVendorId: raw.usbVendorId,
    usbProductId: raw.usbProductId,
    usbInterfaceClass: raw.usbInterfaceClass,
    bluetoothAddress: raw.bluetoothAddress,
    latencyMs: raw.latencyMs,
    status: 'ready',
    statusMessage: raw.latencyMs ? `Online · ${raw.latencyMs} ms` : 'Online',
    isStarred: false,
    lastSeenAt: Date.now(),
    capabilities: buildCapabilitiesFromNative(raw),
  };
}

/**
 * Unified discovery adapter bridging to PrinterDiscoveryPlugin.kt on Android.
 * Subscribes to native `printerFound`, `scanProgress`, and `scanComplete` events
 * BEFORE invoking `startScan`, ensuring asynchronous mDNS/LAN/BT/USB results are received.
 */
export function runPrinterDiscovery(
  methods: DiscoveryMethod[],
  onEvent: (event: DiscoveryEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  if (isNativeAndroid()) {
    return new Promise((resolve) => {
      const handles: PluginListenerHandle[] = [];
      let settled = false;
      let safetyTimer: number | undefined;

      const cleanupAndResolve = () => {
        if (settled) return;
        settled = true;
        if (safetyTimer !== undefined) window.clearTimeout(safetyTimer);
        signal.removeEventListener('abort', onAbort);
        handles.forEach((h) => {
          void h.remove().catch(() => {});
        });
        resolve();
      };

      const onAbort = () => {
        void nativePrinterDiscovery.stopScan().catch(() => {});
        cleanupAndResolve();
      };

      if (signal.aborted) {
        resolve();
        return;
      }

      signal.addEventListener('abort', onAbort, { once: true });

      safetyTimer = window.setTimeout(() => {
        onEvent({ type: 'complete', progressPct: 100 });
        cleanupAndResolve();
      }, 25000);

      void (async () => {
        try {
          handles.push(
            await nativePrinterDiscovery.addListener('printerFound', (raw) => {
              if (settled) return;
              const device = normalizeNativePrinter(raw);
              onEvent({ type: 'device', device });
            }),
          );
          handles.push(
            await nativePrinterDiscovery.addListener('scanProgress', (data) => {
              if (settled) return;
              onEvent({
                type: 'progress',
                progressPct: typeof data.progressPct === 'number' ? data.progressPct : undefined,
                message:
                  typeof data.foundCount === 'number' && data.foundCount > 0
                    ? `${data.foundCount} found`
                    : undefined,
              });
            }),
          );
          handles.push(
            await nativePrinterDiscovery.addListener('scanComplete', (data) => {
              if (settled) return;
              onEvent({
                type: 'complete',
                progressPct: 100,
                message:
                  typeof data.foundCount === 'number' ? `${data.foundCount} found` : undefined,
              });
              cleanupAndResolve();
            }),
          );

          await nativePrinterDiscovery.startScan({ methods });
        } catch (err) {
          if (!settled) {
            onEvent({
              type: 'complete',
              progressPct: 100,
              message: err instanceof Error ? err.message : 'Scan error',
            });
            cleanupAndResolve();
          }
        }
      })();
    });
  }

  // Web browser preview fallback (no native sockets/mDNS available in browser sandbox).
  return new Promise((resolve) => {
    const timers: number[] = [];

    const finish = () => {
      timers.forEach((id) => window.clearTimeout(id));
      onEvent({ type: 'progress', progressPct: 100, message: '0 found' });
      onEvent({ type: 'complete', progressPct: 100 });
      resolve();
    };

    if (signal.aborted) {
      finish();
      return;
    }

    signal.addEventListener('abort', finish, { once: true });

    timers.push(
      window.setTimeout(() => {
        if (signal.aborted) return;
        onEvent({ type: 'progress', progressPct: 45 });
      }, 280),
    );
    timers.push(
      window.setTimeout(() => {
        if (signal.aborted) return;
        onEvent({ type: 'progress', progressPct: 82 });
      }, 620),
    );
    timers.push(window.setTimeout(finish, 900));
  });
}

/**
 * Performs a TCP socket handshake probe via native Kotlin plugin on Android,
 * or deterministic latency simulation in the web preview.
 */
export async function testTcpHandshake(
  host: string,
  port: number,
  protocol: PrinterProtocol,
): Promise<HandshakeResult> {
  if (isNativeAndroid()) {
    return await nativePrinterDiscovery.testConnection({
      host,
      port,
      protocol,
    });
  }

  await new Promise((r) => window.setTimeout(r, 420));
  const trimmed = host.trim();
  const isUnreachable = trimmed.endsWith('.254') || trimmed === '0.0.0.0';
  if (isUnreachable) {
    return {
      reachable: false,
      latencyMs: 0,
      host: trimmed,
      port,
      protocol,
      error: `TCP connect timed out on ${trimmed}:${port} (EHOSTUNREACH)`,
    };
  }

  const hash = Array.from(trimmed).reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const latencyMs = 4 + ((hash + port) % 24);
  const banner =
    protocol === 'ipp' || protocol === 'ipps'
      ? 'HTTP/1.1 200 OK · IPP/2.0 Get-Printer-Attributes ready'
      : protocol === 'raw_9100'
        ? 'TCP 9100 ACK · JetDirect stream socket open'
        : 'LPD 515 ACK · RFC 1179 daemon ready';

  return {
    reachable: true,
    latencyMs,
    host: trimmed,
    port,
    protocol,
    banner,
  };
}

/**
 * Builds a manual PrinterDevice record after TCP probe and capability normalization.
 */
export function buildManualPrinterDevice(
  name: string,
  host: string,
  port: number,
  protocol: PrinterProtocol,
  latencyMs: number,
): PrinterDevice {
  const isIpp = protocol === 'ipp' || protocol === 'ipps';
  return {
    id: `manual-${host.replace(/[^a-zA-Z0-9]/g, '-')}-${port}`,
    name: name.trim() || `${host}:${port}`,
    manufacturer: 'Network Device',
    model: isIpp ? 'IPP Everywhere Endpoint' : `RAW ${port} Endpoint`,
    discoveryMethod: 'manual',
    protocol,
    host: host.trim(),
    port,
    resourcePath: isIpp ? '/ipp/print' : undefined,
    latencyMs,
    status: 'ready',
    statusMessage: `Connected manually · ${latencyMs} ms`,
    isStarred: false,
    lastSeenAt: Date.now(),
    capabilities: {
      documentFormatsSupported: isIpp
        ? ['application/pdf', 'image/pwg-raster', 'image/urf']
        : ['application/octet-stream'],
      supportedPdl: isIpp ? ['pdf', 'pwg_raster', 'urf'] : ['pcl6', 'pcl5', 'postscript'],
      resolvedPdl: isIpp ? 'pdf' : 'pcl6',
      resolutionPriorityChain: isIpp ? ['pdf', 'pwg_raster', 'urf'] : ['pcl6', 'pcl5', 'postscript'],
      supportedPaperSizes: ['A4', 'Letter', 'Legal', '4x6', 'custom'],
      supportedDpi: [300, 600],
      supportedColorModes: ['color', 'grayscale', 'monochrome'],
      supportsDuplex: true,
      supportedDuplexModes: ['off', 'long_edge', 'short_edge'],
      inputTrays: ['Auto Select', 'Tray 1'],
      mediaTypes: ['plain', 'matte', 'glossy'],
      maxCopies: 99,
      isThermal: false,
      isLabelPrinter: false,
      source: isIpp ? 'ipp_attributes' : 'protocol_default',
    },
  };
}
