import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  Loader2,
  Plus,
  Radar,
  SlidersHorizontal,
  Square,
  Star,
  Usb,
  Wifi,
} from 'lucide-react';
import { buildManualPrinterDevice, testTcpHandshake } from '../engine/capacitorBridge';
import type { Translations } from '../engine/i18n';
import { validateIpOrHost } from '../engine/pageRange';
import type {
  DiscoveryMethod,
  HandshakeResult,
  PrinterDevice,
  PrinterProtocol,
} from '../engine/types';
import { useFeedback } from './ToastProvider';

interface PrintersViewProps {
  t: Translations;
  printers: PrinterDevice[];
  selectedPrinterId: string | null;
  isScanning: boolean;
  scanProgressPct: number;
  scanStatusText: string;
  activeMethods: DiscoveryMethod[];
  onToggleMethod: (method: DiscoveryMethod) => void;
  onStartScan: () => void;
  onStopScan: () => void;
  onSelectPrinter: (printerId: string) => void;
  onToggleStar: (printerId: string) => void;
  onAddPrinter: (device: PrinterDevice) => void;
  onOpenDriverSettings: (printer: PrinterDevice) => void;
}

const DISCOVERY_TOGGLE_IDS: DiscoveryMethod[] = [
  'mdns',
  'lan_scan',
  'wifi_direct',
  'bluetooth_spp',
  'usb_otg',
];

export function PrintersView({
  t,
  printers,
  selectedPrinterId,
  isScanning,
  scanProgressPct,
  scanStatusText,
  activeMethods,
  onToggleMethod,
  onStartScan,
  onStopScan,
  onSelectPrinter,
  onToggleStar,
  onAddPrinter,
  onOpenDriverSettings,
}: PrintersViewProps) {
  const { toast } = useFeedback();

  const [host, setHost] = useState('');
  const [port, setPort] = useState('631');
  const [protocol, setProtocol] = useState<PrinterProtocol>('ipp');
  const [label, setLabel] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [handshake, setHandshake] = useState<HandshakeResult | null>(null);
  const [hostError, setHostError] = useState<string | null>(null);

  const sortedPrinters = [...printers].sort((a, b) => {
    if (a.isStarred !== b.isStarred) return a.isStarred ? -1 : 1;
    return b.lastSeenAt - a.lastSeenAt;
  });

  const handleProtocolChange = (next: PrinterProtocol) => {
    setProtocol(next);
    setHandshake(null);
    if (next === 'ipp' || next === 'ipps') setPort('631');
    if (next === 'raw_9100') setPort('9100');
    if (next === 'lpd_515') setPort('515');
  };

  const handleHandshakeTest = async () => {
    if (!validateIpOrHost(host)) {
      setHostError(t.errInvalidHost);
      return;
    }
    const portNum = Number(port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setHostError(t.errInvalidPort);
      return;
    }
    setHostError(null);
    setIsTesting(true);
    try {
      const result = await testTcpHandshake(host.trim(), portNum, protocol);
      setHandshake(result);
      toast(
        result.reachable ? t.toastHandshakeOk(result.latencyMs) : t.toastHandshakeFail,
        result.reachable ? 'success' : 'error',
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateIpOrHost(host)) {
      setHostError(t.errInvalidHost);
      return;
    }
    const portNum = Number(port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      setHostError(t.errInvalidPort);
      return;
    }
    setHostError(null);
    const device = buildManualPrinterDevice(
      label || `${host.trim()}:${portNum}`,
      host.trim(),
      portNum,
      protocol,
      handshake?.reachable ? handshake.latencyMs : 9,
    );
    onAddPrinter(device);
    setLabel('');
    setHandshake(null);
    toast(t.toastPrinterAdded(device.name), 'success');
  };

  const renderTransportIcon = (method: DiscoveryMethod) => {
    if (method === 'usb_otg') return <Usb className="h-4 w-4 text-sky-600 dark:text-sky-400" />;
    if (method === 'bluetooth_spp' || method === 'bluetooth_ble') {
      return <Bluetooth className="h-4 w-4 text-sky-600 dark:text-sky-400" />;
    }
    return <Wifi className="h-4 w-4 text-sky-600 dark:text-sky-400" />;
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      <div className="space-y-4 lg:col-span-7 xl:col-span-8">
        <section className="glass-panel rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.printersTitle}
            </h1>
            {isScanning ? (
              <button
                type="button"
                onClick={onStopScan}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-semibold text-rose-700 hover:bg-rose-100 whitespace-nowrap dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                {t.stopScan}
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartScan}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                <Radar className="h-4 w-4" />
                {t.scanNetwork}
              </button>
            )}
          </div>

          <div className="mt-3.5 flex flex-wrap gap-2">
            {DISCOVERY_TOGGLE_IDS.map((id) => {
              const active = activeMethods.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onToggleMethod(id)}
                  className={`min-h-[36px] rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'border-sky-500/70 bg-sky-50 text-sky-800 dark:border-sky-400/60 dark:bg-sky-500/15 dark:text-sky-100'
                      : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {t.discoveryLabels[id]}
                </button>
              );
            })}
          </div>

          {(isScanning || scanProgressPct > 0) && (
            <div className="mt-4">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{scanStatusText}</span>
                <span className="num-tabular font-mono text-slate-700 dark:text-slate-300">
                  {scanProgressPct}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all duration-300 dark:bg-sky-400"
                  style={{ width: `${scanProgressPct}%` }}
                />
              </div>
            </div>
          )}
        </section>

        <section className="glass-panel rounded-2xl p-4 sm:p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.discoveredTitle} ({sortedPrinters.length})
          </h2>

          {sortedPrinters.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {t.noPrinters}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
              {sortedPrinters.map((printer) => {
                const isSelected = printer.id === selectedPrinterId;
                const pdl = printer.overridePdl || printer.capabilities.resolvedPdl;
                const proto = printer.overrideProtocol || printer.protocol;
                return (
                  <div
                    key={printer.id}
                    className={`flex flex-col gap-3 rounded-xl px-3 py-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                      isSelected ? 'bg-sky-50/80 dark:bg-sky-500/[0.08]' : ''
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-[#EDF1F6] dark:border-slate-800 dark:bg-[#0D1117]">
                        {renderTransportIcon(printer.discoveryMethod)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span dir="ltr" className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {printer.name}
                          </span>
                          {isSelected && (
                            <span className="text-xs font-medium text-sky-700 dark:text-sky-400">
                              {t.activeTarget}
                            </span>
                          )}
                        </div>
                        <p dir="ltr" className="mt-0.5 text-start text-xs text-slate-500 dark:text-slate-400">
                          {t.discoveryLabels[printer.discoveryMethod] === t.protocolLabels[proto]
                            ? t.protocolLabels[proto]
                            : `${t.discoveryLabels[printer.discoveryMethod]} · ${t.protocolLabels[proto]}`}{' '}
                          · {t.pdlLabels[pdl]}
                          {printer.host ? ` · ${printer.host}:${printer.port}` : ''}
                          {printer.bluetoothAddress ? ` · ${printer.bluetoothAddress}` : ''}
                        </p>
                        <p className="mt-1 flex items-center gap-1.5 text-xs">
                          {printer.status === 'ready' && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          )}
                          {(printer.status === 'low_ink' || printer.status === 'out_of_paper') && (
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          )}
                          <span
                            className={
                              printer.status === 'ready'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-amber-700 dark:text-amber-300'
                            }
                          >
                            {t.statusLabels[printer.status]}
                          </span>
                        </p>
                        {printer.supplies && printer.supplies.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-3">
                            {printer.supplies.map((sup) => (
                              <div key={sup.name} className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                                <span>{sup.name}</span>
                                <div className="h-1.5 w-11 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                                  <div
                                    className="h-full rounded-full"
                                    style={{ width: `${sup.percent}%`, backgroundColor: sup.colorHex }}
                                  />
                                </div>
                                <span className="num-tabular font-mono">{sup.percent}%</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2 sm:ps-3">
                      <button
                        type="button"
                        onClick={() => onToggleStar(printer.id)}
                        aria-label={`Star ${printer.name}`}
                        className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                          printer.isStarred
                            ? 'border-amber-400 bg-amber-50 text-amber-600 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-300'
                            : 'border-slate-200 bg-white text-slate-500 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400 dark:hover:text-slate-100'
                        }`}
                      >
                        <Star className={`h-4 w-4 ${printer.isStarred ? 'fill-current' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenDriverSettings(printer)}
                        aria-label={`${t.driverSettings} ${printer.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <SlidersHorizontal className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectPrinter(printer.id)}
                        className={`min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                          isSelected
                            ? 'border border-sky-500/60 bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200'
                            : 'bg-slate-900 text-white hover:bg-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {isSelected ? t.selected : t.usePrinter}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Manual IP Connection */}
      <aside className="glass-panel rounded-2xl p-4 sm:p-5 lg:col-span-5 xl:col-span-4">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {t.manualTitle}
        </h2>

        <form onSubmit={handleManualAdd} className="mt-4 space-y-3.5">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.printerName} ({t.optional})
            </span>
            <input
              type="text"
              placeholder="HP Floor 2"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="col-span-2 block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.ipHost}
              </span>
              <input
                type="text"
                dir="ltr"
                placeholder="192.168.1.55"
                value={host}
                onChange={(e) => {
                  setHost(e.target.value);
                  setHostError(null);
                  setHandshake(null);
                }}
                className="num-tabular min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.port}
              </span>
              <input
                type="number"
                dir="ltr"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => {
                  setPort(e.target.value);
                  setHandshake(null);
                }}
                className="num-tabular min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t.protocol}
            </span>
            <select
              value={protocol}
              onChange={(e) => handleProtocolChange(e.target.value as PrinterProtocol)}
              dir="ltr"
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
            >
              <option value="ipp">IPP (631)</option>
              <option value="ipps">IPPS TLS (631)</option>
              <option value="raw_9100">RAW JetDirect (9100)</option>
              <option value="lpd_515">LPD (515)</option>
            </select>
          </label>

          {hostError && <p className="text-xs text-rose-600 dark:text-rose-400">{hostError}</p>}

          <button
            type="button"
            disabled={isTesting}
            onClick={handleHandshakeTest}
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:hover:bg-slate-700/80"
          >
            {isTesting ? (
              <Loader2 className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
            ) : (
              <Activity className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            )}
            {t.testHandshake}
          </button>

          {handshake && (
            <div
              className={`rounded-xl border p-3 text-xs ${
                handshake.reachable
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200'
              }`}
            >
              {handshake.reachable ? (
                <p className="font-semibold">
                  {t.reachable} · <span className="num-tabular font-mono">{handshake.latencyMs} ms</span>
                </p>
              ) : (
                <p>{handshake.error}</p>
              )}
            </div>
          )}

          <button
            type="submit"
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Plus className="h-4 w-4" />
            {t.addPrinter}
          </button>
        </form>
      </aside>
    </div>
  );
}
