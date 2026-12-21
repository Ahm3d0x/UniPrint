import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Translations } from '../engine/i18n';
import type { PdlLanguage, PrinterDevice, PrinterProtocol } from '../engine/types';

interface DriverOverrideModalProps {
  printer: PrinterDevice;
  t: Translations;
  onClose: () => void;
  onSave: (printerId: string, overridePdl: PdlLanguage | null, overrideProtocol: PrinterProtocol | null) => void;
}

const ALL_PDLS: PdlLanguage[] = [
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

const ALL_PROTOCOLS: PrinterProtocol[] = [
  'ipp',
  'ipps',
  'raw_9100',
  'lpd_515',
  'usb_bulk',
  'bt_spp',
  'bt_ble',
];

export function DriverOverrideModal({ printer, t, onClose, onSave }: DriverOverrideModalProps) {
  const [overridePdl, setOverridePdl] = useState<string>(printer.overridePdl || 'auto');
  const [overrideProtocol, setOverrideProtocol] = useState<string>(printer.overrideProtocol || 'auto');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleSave = () => {
    onSave(
      printer.id,
      overridePdl === 'auto' ? null : (overridePdl as PdlLanguage),
      overrideProtocol === 'auto' ? null : (overrideProtocol as PrinterProtocol),
    );
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="driver-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center dark:bg-black/70"
      onClick={onClose}
    >
      <div
        className="glass-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="driver-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.driverModalTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{printer.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-[#EDF1F6] p-3.5 text-xs dark:border-slate-800 dark:bg-[#0D1117]">
            <p className="font-medium text-slate-700 dark:text-slate-300">{t.fallbackChain}</p>
            <p dir="ltr" className="mt-1.5 font-mono text-sky-700 dark:text-sky-300">
              {printer.capabilities.resolutionPriorityChain
                .map((pdl) => t.pdlLabels[pdl])
                .join(' → ')}
            </p>
            <p className="mt-2.5 text-slate-500 dark:text-slate-400">
              {t.mimeFormats}:{' '}
              <span dir="ltr" className="font-mono text-slate-800 dark:text-slate-200">
                {printer.capabilities.documentFormatsSupported.join(', ')}
              </span>
            </p>
            {printer.capabilities.rawIeee1284 && (
              <p className="mt-1.5 break-all text-slate-500 dark:text-slate-400">
                {t.ieee1284}:{' '}
                <span dir="ltr" className="font-mono text-slate-700 dark:text-slate-300">
                  {printer.capabilities.rawIeee1284}
                </span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.pdlLabel}
              </span>
              <select
                value={overridePdl}
                onChange={(e) => setOverridePdl(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
              >
                <option value="auto">
                  {t.autoTag} ({t.pdlLabels[printer.capabilities.resolvedPdl]})
                </option>
                {ALL_PDLS.map((pdl) => (
                  <option key={pdl} value={pdl}>
                    {t.pdlLabels[pdl]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.transportLabel}
              </span>
              <select
                value={overrideProtocol}
                onChange={(e) => setOverrideProtocol(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
              >
                <option value="auto">
                  {t.autoTag} ({t.protocolLabels[printer.protocol]})
                </option>
                {ALL_PROTOCOLS.map((proto) => (
                  <option key={proto} value={proto}>
                    {t.protocolLabels[proto]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {t.cancel}
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="min-h-[42px] rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500 whitespace-nowrap dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            {t.save}
          </button>
        </div>
      </div>
    </div>
  );
}
