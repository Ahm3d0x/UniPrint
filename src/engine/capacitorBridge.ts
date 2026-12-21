import { DISCOVERABLE_EXTENDED_PRINTERS, SEED_PRINTERS } from './seedData';
import type {
  DiscoveryEvent,
  DiscoveryMethod,
  HandshakeResult,
  PrinterDevice,
  PrinterProtocol,
} from './types';

interface CapacitorRuntime {
  isNativePlatform?: () => boolean;
  Plugins?: Record<string, Record<string, (...args: unknown[]) => Promise<unknown>>>;
}

function getCapacitor(): CapacitorRuntime | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as { Capacitor?: CapacitorRuntime };
  return win.Capacitor || null;
}

export function isNativeAndroid(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.());
}

/**
 * Unified discovery adapter bridging to PrinterDiscoveryPlugin.kt on Android
 * and simulating concurrent multi-protocol streaming in browser preview mode.
 */
export function runPrinterDiscovery(
  methods: DiscoveryMethod[],
  onEvent: (event: DiscoveryEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const cap = getCapacitor();
  if (isNativeAndroid() && cap?.Plugins?.PrinterDiscovery) {
    return cap.Plugins.PrinterDiscovery.startScan({ methods }).then(() => {
      onEvent({ type: 'complete', progressPct: 100, message: 'Scan completed.' });
    });
  }

  return new Promise((resolve) => {
    const pool = [...SEED_PRINTERS, ...DISCOVERABLE_EXTENDED_PRINTERS].filter((p) =>
      methods.includes(p.discoveryMethod),
    );
    const timers: number[] = [];

    const finish = () => {
      timers.forEach((id) => window.clearTimeout(id));
      onEvent({ type: 'progress', progressPct: 100, message: 'Discovery complete' });
      onEvent({ type: 'complete', progressPct: 100 });
      resolve();
    };

    if (signal.aborted) {
      finish();
      return;
    }

    signal.addEventListener('abort', finish, { once: true });

    const stageMessages: Array<[number, string]> = [
      [18, 'Querying mDNS (_ipp._tcp, _ipps._tcp, _pdl-datastream._tcp)…'],
      [44, 'Running async subnet port sweep (631, 9100, 515) & SNMP sysDescr…'],
      [68, 'Checking Wi-Fi Direct P2P peers & Bluetooth SPP/BLE…'],
      [88, 'Inspecting USB OTG host class 0x07 & IEEE 1284 Device ID…'],
    ];

    stageMessages.forEach(([pct, message], idx) => {
      timers.push(
        window.setTimeout(() => {
          if (signal.aborted) return;
          onEvent({ type: 'progress', progressPct: pct, message });
        }, idx * 520 + 120),
      );
    });

    pool.forEach((device, idx) => {
      timers.push(
        window.setTimeout(() => {
          if (signal.aborted) return;
          onEvent({
            type: 'device',
            method: device.discoveryMethod,
            device: { ...device, lastSeenAt: Date.now() },
          });
        }, idx * 360 + 280),
      );
    });

    timers.push(window.setTimeout(finish, Math.max(2400, pool.length * 360 + 500)));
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
  const cap = getCapacitor();
  if (isNativeAndroid() && cap?.Plugins?.PrinterDiscovery) {
    return (await cap.Plugins.PrinterDiscovery.testConnection({
      host,
      port,
      protocol,
    })) as HandshakeResult;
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
