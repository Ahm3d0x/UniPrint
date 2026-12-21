import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderOpen,
  LayoutGrid,
  Palette,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type { Translations } from '../engine/i18n';
import {
  calculateSheetCount,
  estimateSpoolPayload,
  formatBytes,
  parsePageRange,
} from '../engine/pageRange';
import {
  DEFAULT_IMAGE_ADJUSTMENTS,
  type ColorMode,
  type DitheringAlgorithm,
  type DuplexMode,
  type MarginPreset,
  type MediaType,
  type NUpCount,
  type Orientation,
  type PaperSizeId,
  type PrintDocument,
  type PrintPreset,
  type PrintSettings,
  type PrinterDevice,
  type RotationDeg,
  type ScaleMode,
} from '../engine/types';
import { LivePreviewCanvas } from './LivePreviewCanvas';
import { useFeedback } from './ToastProvider';

interface PrintStudioViewProps {
  t: Translations;
  activeDocument: PrintDocument;
  batchItemCount: number;
  onEditDocuments: () => void;
  onGoToPrinters: () => void;
  printers: PrinterDevice[];
  selectedPrinter: PrinterDevice | null;
  onSelectPrinter: (printerId: string) => void;
  onOpenDriverSettings: (printer: PrinterDevice) => void;
  settings: PrintSettings;
  onChangeSettings: (next: PrintSettings) => void;
  presets: PrintPreset[];
  onApplyPreset: (preset: PrintPreset) => void;
  onSavePreset: (name: string) => void;
  onSendJob: (selectedPages: number[]) => void;
}

type FloatingTab = 'printer' | 'page' | 'layout' | 'quality' | 'editor' | 'presets';

export function PrintStudioView({
  t,
  activeDocument,
  batchItemCount,
  onEditDocuments,
  onGoToPrinters,
  printers,
  selectedPrinter,
  onSelectPrinter,
  onOpenDriverSettings,
  settings,
  onChangeSettings,
  presets,
  onApplyPreset,
  onSavePreset,
  onSendJob,
}: PrintStudioViewProps) {
  const { toast } = useFeedback();
  const [activePopover, setActivePopover] = useState<FloatingTab | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [presetName, setPresetName] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (presetModalOpen) setPresetModalOpen(false);
        else setActivePopover(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presetModalOpen]);

  const parsedRange = parsePageRange(settings.pageRange, activeDocument.pageCount);
  const effectivePages = parsedRange.error ? [1] : parsedRange.pages;
  const sheetsPerCopy = Math.max(1, Math.ceil(effectivePages.length / settings.nUp));
  const clampedSheetIdx = Math.min(sheetIndex, sheetsPerCopy - 1);
  const totalSheets = calculateSheetCount(effectivePages.length, settings.nUp, settings.copies);

  const activePdl = selectedPrinter
    ? selectedPrinter.overridePdl || selectedPrinter.capabilities.resolvedPdl
    : 'pdf';
  const activeProtocol = selectedPrinter
    ? selectedPrinter.overrideProtocol || selectedPrinter.protocol
    : 'ipp';

  const isNativePdf = activeDocument.nativePdfPassthrough && activePdl === 'pdf';
  const estimate = estimateSpoolPayload(effectivePages.length, settings, isNativePdf);

  const firstPageOfSheetNum = effectivePages[clampedSheetIdx * settings.nUp] || 1;
  const firstPageOfSheet =
    activeDocument.pages.find((p) => p.index === firstPageOfSheetNum) || activeDocument.pages[0];
  const currentOriginLabel =
    firstPageOfSheet?.sourceType === 'blank_page'
      ? t.blankPageLabel
      : firstPageOfSheet?.originName || activeDocument.name;

  const update = <K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) => {
    onChangeSettings({ ...settings, [key]: value });
    if (key === 'nUp' || key === 'pageRange') {
      setSheetIndex(0);
    }
  };

  const updateAdj = <K extends keyof PrintSettings['adjustments']>(
    key: K,
    value: PrintSettings['adjustments'][K],
  ) => {
    onChangeSettings({
      ...settings,
      adjustments: { ...settings.adjustments, [key]: value },
    });
  };

  const handleSavePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!presetName.trim()) {
      toast(t.toastPresetName, 'error');
      return;
    }
    onSavePreset(presetName.trim());
    setPresetName('');
    setPresetModalOpen(false);
  };

  const handleSendClick = () => {
    if (!selectedPrinter) {
      toast(t.toastSelectPrinter, 'error');
      setActivePopover('printer');
      return;
    }
    if (parsedRange.error) {
      toast(parsedRange.error, 'error');
      setActivePopover('layout');
      return;
    }
    setActivePopover(null);
    onSendJob(parsedRange.pages);
  };

  const togglePopover = (tab: FloatingTab) => {
    setActivePopover((prev) => (prev === tab ? null : tab));
  };

  const supportedPaperSizes = selectedPrinter?.capabilities.supportedPaperSizes || [
    'A4',
    'A3',
    'Letter',
    'Legal',
    '4x6',
    'thermal_58',
    'thermal_80',
    'custom',
  ];
  const supportedColorModes = selectedPrinter?.capabilities.supportedColorModes || [
    'color',
    'grayscale',
    'monochrome',
  ];
  const supportedDpi = selectedPrinter?.capabilities.supportedDpi || [203, 300, 600, 1200];
  const supportedDuplex = selectedPrinter?.capabilities.supportedDuplexModes || [
    'off',
    'long_edge',
    'short_edge',
  ];
  const mediaTypes = selectedPrinter?.capabilities.mediaTypes || [
    'plain',
    'glossy',
    'matte',
    'envelope',
    'label',
  ];
  const inputTrays = selectedPrinter?.capabilities.inputTrays || ['Auto Select', 'Tray 1'];

  const presetLabel = (preset: PrintPreset) => {
    if (preset.id === 'preset-draft-bw-2up') return t.paperLabels.A4.split(' ')[0] + ' · 2-up';
    if (preset.id === 'preset-glossy-photo') return t.paperLabels['4x6'];
    if (preset.id === 'preset-thermal-80mm') return t.paperLabels.thermal_80;
    return preset.name;
  };

  const streamLabel = isNativePdf
    ? t.streamPdfNative
    : activePdl === 'pdf'
      ? t.streamRasterPdf
      : t.pdlLabels[activePdl];

  const shortPaper =
    settings.paperSize === 'thermal_80'
      ? '80 mm'
      : settings.paperSize === 'thermal_58'
        ? '58 mm'
        : t.paperLabels[settings.paperSize].split(' ')[0];

  const tabItems: Array<{ id: FloatingTab; label: string; icon: typeof Printer }> = [
    { id: 'printer', label: t.tabPrinter, icon: Printer },
    { id: 'page', label: t.tabPage, icon: FileText },
    { id: 'layout', label: t.tabLayout, icon: LayoutGrid },
    { id: 'quality', label: t.tabQuality, icon: Palette },
    { id: 'editor', label: t.tabImage, icon: Sparkles },
    { id: 'presets', label: t.tabPresets, icon: Bookmark },
  ];

  const activeTabMeta = tabItems.find((item) => item.id === activePopover);

  const statusDotClass = !selectedPrinter
    ? 'bg-slate-400'
    : selectedPrinter.status === 'ready'
      ? 'bg-emerald-500'
      : selectedPrinter.status === 'low_ink'
        ? 'bg-amber-500'
        : 'bg-rose-500';

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {/* Top Horizontal Settings Tab Bar */}
      <div
        role="tablist"
        aria-label="Print settings"
        className="shrink-0 border-b border-slate-200/90 bg-white/90 px-3 py-1.5 backdrop-blur-md sm:px-5 dark:border-slate-800/80 dark:bg-[#0D1117]/90"
      >
        <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto">
          <button
            type="button"
            onClick={onEditDocuments}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-[#F4F6F9] px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/70 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FolderOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>{t.editFiles}</span>
            <span dir="ltr" className="num-tabular font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {batchItemCount}
            </span>
          </button>

          <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

          {tabItems.map((item) => {
            const Icon = item.icon;
            const active = activePopover === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={active}
                data-testid={`settings-tab-${item.id}`}
                onClick={() => togglePopover(item.id)}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors whitespace-nowrap sm:px-3 ${
                  active
                    ? 'border-sky-600 bg-sky-600 text-white shadow-sm dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                    : 'border-transparent bg-transparent text-slate-600 hover:bg-[#EDF1F6] hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main No-Scroll Live Preview Stage */}
      <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden bg-[#EDF1F6] px-3 py-2.5 sm:px-6 sm:py-4 dark:bg-[#0D1117]">
        {batchItemCount === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 text-center">
            <FolderOpen className="h-9 w-9 text-slate-400 dark:text-slate-500" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {t.batchEmpty}
            </p>
            <button
              type="button"
              onClick={onEditDocuments}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              {t.navDocuments}
            </button>
          </div>
        ) : (
          <>
            {/* Top subtle preview info line */}
            <div className="mb-2 flex w-full max-w-5xl shrink-0 items-center justify-between gap-2 text-[11px] text-slate-500 sm:text-xs dark:text-slate-400">
              <span
                dir={firstPageOfSheet?.sourceType === 'blank_page' ? undefined : 'ltr'}
                className="min-w-0 truncate font-medium text-slate-700 dark:text-slate-200"
              >
                {currentOriginLabel}
              </span>
              <span dir="ltr" className="num-tabular shrink-0 font-mono font-semibold text-sky-700 dark:text-sky-300">
                {streamLabel}
              </span>
            </div>

            {/* Centered Canvas Sheet */}
            <div className="flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden">
              <LivePreviewCanvas
                document={activeDocument}
                settings={settings}
                selectedPages={effectivePages}
                sheetIndex={clampedSheetIdx}
              />
            </div>

            {/* Compact Sheet Stepper */}
            <div className="mt-2.5 flex shrink-0 items-center gap-2 rounded-full border border-slate-200/90 bg-white/90 px-2 py-1 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
              <button
                type="button"
                disabled={clampedSheetIdx === 0}
                onClick={() => setSheetIndex((i) => Math.max(0, i - 1))}
                aria-label={t.prevSheet}
                data-testid="prev-sheet-btn"
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4 ltr:rotate-180" />
              </button>
              <span
                dir="ltr"
                data-testid="sheet-counter"
                className="num-tabular min-w-[48px] text-center font-mono text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                {clampedSheetIdx + 1} / {sheetsPerCopy}
              </span>
              <button
                type="button"
                disabled={clampedSheetIdx >= sheetsPerCopy - 1}
                onClick={() => setSheetIndex((i) => Math.min(sheetsPerCopy - 1, i + 1))}
                aria-label={t.nextSheet}
                data-testid="next-sheet-btn"
                className="flex h-7 w-7 items-center justify-center rounded-full text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4 ltr:rotate-180" />
              </button>
            </div>
          </>
        )}

        {/* Floating Control Window (Popover) */}
        {activePopover && activeTabMeta && (
          <>
            <div
              className="absolute inset-0 z-20 bg-slate-900/15 backdrop-blur-[1px] dark:bg-black/45"
              onClick={() => setActivePopover(null)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="false"
              aria-label={activeTabMeta.label}
              data-testid={`floating-panel-${activePopover}`}
              className="glass-panel absolute top-2.5 right-3 left-3 z-30 mx-auto flex max-h-[calc(100%-20px)] w-auto max-w-md flex-col overflow-hidden rounded-2xl shadow-[0_20px_50px_rgba(15,23,42,0.18)] sm:right-auto sm:left-auto sm:w-[380px] dark:shadow-[0_24px_64px_rgba(0,0,0,0.72)]"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-slate-200/90 px-4 py-2.5 dark:border-slate-800">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <activeTabMeta.icon className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  <span>{activeTabMeta.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  aria-label={t.close}
                  data-testid="close-floating-panel-btn"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3.5 overflow-y-auto p-4">
                {activePopover === 'printer' && (
                  <>
                    {printers.length === 0 ? (
                      <div className="flex flex-col items-center gap-3 py-4 text-center">
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {t.noPrinters}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setActivePopover(null);
                            onGoToPrinters();
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-semibold text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {t.navPrinters}
                        </button>
                      </div>
                    ) : (
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="target-printer-select"
                            className="text-xs font-medium text-slate-700 dark:text-slate-300"
                          >
                            {t.targetPrinter}
                          </label>
                          {selectedPrinter && (
                            <button
                              type="button"
                              onClick={() => {
                                setActivePopover(null);
                                onOpenDriverSettings(selectedPrinter);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-600 dark:text-sky-400 dark:hover:text-sky-300"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              {t.driverSettings}
                            </button>
                          )}
                        </div>
                        <select
                          id="target-printer-select"
                          value={selectedPrinter?.id || ''}
                          onChange={(e) => onSelectPrinter(e.target.value)}
                          dir="ltr"
                          className="mt-2 min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                        >
                          {printers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.isStarred ? '★ ' : ''}
                              {p.name}
                            </option>
                          ))}
                        </select>
                        {selectedPrinter && (
                          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                            <span dir="ltr" className="font-mono">
                              {t.protocolLabels[activeProtocol]} · {t.pdlLabels[activePdl]}
                            </span>
                            <span>({selectedPrinter.overridePdl ? t.manualOverrideTag : t.autoTag})</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                selectedPrinter.status === 'ready'
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : selectedPrinter.status === 'low_ink'
                                    ? 'text-amber-700 dark:text-amber-400'
                                    : 'text-rose-700 dark:text-rose-400'
                              }
                            >
                              {t.statusLabels[selectedPrinter.status]}
                            </span>
                          </p>
                        )}
                      </div>
                    )}
                  </>
                )}

                {activePopover === 'page' && (
                  <>
                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.paperSize}
                      </span>
                      <select
                        value={settings.paperSize}
                        onChange={(e) => update('paperSize', e.target.value as PaperSizeId)}
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                      >
                        {supportedPaperSizes.map((size) => (
                          <option key={size} value={size}>
                            {t.paperLabels[size]}
                          </option>
                        ))}
                      </select>
                    </label>

                    {settings.paperSize === 'custom' && (
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <span className="mb-1 block text-xs text-slate-600 dark:text-slate-400">
                            {t.widthMm}
                          </span>
                          <input
                            type="number"
                            min={40}
                            max={600}
                            value={settings.customWidthMm}
                            onChange={(e) => update('customWidthMm', Number(e.target.value) || 210)}
                            className="num-tabular min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs text-slate-600 dark:text-slate-400">
                            {t.heightMm}
                          </span>
                          <input
                            type="number"
                            min={40}
                            max={1000}
                            value={settings.customHeightMm}
                            onChange={(e) => update('customHeightMm', Number(e.target.value) || 297)}
                            className="num-tabular min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                          />
                        </label>
                      </div>
                    )}

                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.orientation}
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {(['portrait', 'landscape'] as Orientation[]).map((ori) => (
                          <button
                            key={ori}
                            type="button"
                            onClick={() => update('orientation', ori)}
                            className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors ${
                              settings.orientation === ori
                                ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                                : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            {ori === 'portrait' ? t.portrait : t.landscape}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.margins}
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(['default', 'minimal', 'borderless'] as MarginPreset[]).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => update('margins', m)}
                            className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors ${
                              settings.margins === m
                                ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                                : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            {t.marginLabels[m]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {activePopover === 'layout' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t.copies}
                        </span>
                        <input
                          type="number"
                          min={1}
                          max={selectedPrinter?.capabilities.maxCopies || 99}
                          value={settings.copies}
                          onChange={(e) =>
                            update('copies', Math.max(1, Math.min(999, Number(e.target.value) || 1)))
                          }
                          className="num-tabular min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t.duplex}
                        </span>
                        <select
                          value={settings.duplex}
                          disabled={!selectedPrinter?.capabilities.supportsDuplex}
                          onChange={(e) => update('duplex', e.target.value as DuplexMode)}
                          className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none disabled:opacity-45 dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                        >
                          {supportedDuplex.map((d) => (
                            <option key={d} value={d}>
                              {t.duplexLabels[d]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-[#EDF1F6]/60 px-3 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-200">
                      <span>{t.collate}</span>
                      <input
                        type="checkbox"
                        checked={settings.collate}
                        onChange={(e) => update('collate', e.target.checked)}
                        className="h-4 w-4 rounded accent-sky-600 dark:accent-sky-400"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.pageRange}
                      </span>
                      <input
                        type="text"
                        dir={settings.pageRange ? 'ltr' : undefined}
                        placeholder={`${t.allPagesPlaceholder} (1-${activeDocument.pageCount})`}
                        value={settings.pageRange}
                        onChange={(e) => update('pageRange', e.target.value)}
                        className="num-tabular min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                      />
                      {parsedRange.error && (
                        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                          {parsedRange.error}
                        </p>
                      )}
                    </label>

                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.nUp}
                      </span>
                      <div className="grid grid-cols-5 gap-1.5">
                        {([1, 2, 4, 6, 9] as NUpCount[]).map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => update('nUp', n)}
                            className={`num-tabular min-h-[38px] rounded-xl border font-mono text-xs font-semibold transition-colors ${
                              settings.nUp === n
                                ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                                : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400'
                            }`}
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.scaleMode}
                      </span>
                      <select
                        value={settings.scaleMode}
                        onChange={(e) => update('scaleMode', e.target.value as ScaleMode)}
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                      >
                        <option value="fit">{t.scaleFit}</option>
                        <option value="fill">{t.scaleFill}</option>
                        <option value="actual">{t.scaleActual}</option>
                        <option value="custom">{t.scaleCustom}</option>
                      </select>
                    </label>

                    {settings.scaleMode === 'custom' && (
                      <label className="block">
                        <div className="mb-1 flex justify-between text-xs text-slate-700 dark:text-slate-300">
                          <span>{t.scaleCustom}</span>
                          <span className="num-tabular font-mono">{settings.customScalePct}%</span>
                        </div>
                        <input
                          type="range"
                          min={25}
                          max={200}
                          value={settings.customScalePct}
                          onChange={(e) => update('customScalePct', Number(e.target.value))}
                          className="w-full"
                        />
                      </label>
                    )}

                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.rotation}
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        {([0, 90, 180, 270] as RotationDeg[]).map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            onClick={() => update('rotation', deg)}
                            dir="ltr"
                            className={`num-tabular min-h-[38px] rounded-xl border font-mono text-xs font-medium transition-colors ${
                              settings.rotation === deg
                                ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                                : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400'
                            }`}
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex min-h-[38px] cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-[#EDF1F6]/60 px-3 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-200">
                      <span>{t.mirror}</span>
                      <input
                        type="checkbox"
                        checked={settings.mirror}
                        onChange={(e) => update('mirror', e.target.checked)}
                        className="h-4 w-4 rounded accent-sky-600 dark:accent-sky-400"
                      />
                    </label>
                  </>
                )}

                {activePopover === 'quality' && (
                  <>
                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.colorMode}
                      </span>
                      <div className="grid grid-cols-3 gap-2">
                        {(['color', 'grayscale', 'monochrome'] as ColorMode[]).map((mode) => {
                          const supported = supportedColorModes.includes(mode);
                          return (
                            <button
                              key={mode}
                              type="button"
                              disabled={!supported}
                              onClick={() => update('colorMode', mode)}
                              className={`min-h-[40px] rounded-xl border text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                                settings.colorMode === mode
                                  ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                                  : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-600 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-400'
                              }`}
                            >
                              {t.colorLabels[mode]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {settings.colorMode === 'monochrome' && (
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t.dithering}
                        </span>
                        <select
                          value={settings.dithering}
                          onChange={(e) => update('dithering', e.target.value as DitheringAlgorithm)}
                          className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                        >
                          <option value="floyd_steinberg">{t.ditherFloyd}</option>
                          <option value="atkinson">{t.ditherAtkinson}</option>
                          <option value="ordered">{t.ditherOrdered}</option>
                          <option value="threshold">{t.ditherThreshold}</option>
                        </select>
                      </label>
                    )}

                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t.dpi}
                        </span>
                        <select
                          value={settings.dpi}
                          onChange={(e) => update('dpi', Number(e.target.value))}
                          dir="ltr"
                          className="num-tabular min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                        >
                          {supportedDpi.map((dpi) => (
                            <option key={dpi} value={dpi}>
                              {dpi} DPI
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block">
                        <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          {t.mediaType}
                        </span>
                        <select
                          value={settings.mediaType}
                          onChange={(e) => update('mediaType', e.target.value as MediaType)}
                          className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                        >
                          {mediaTypes.map((m) => (
                            <option key={m} value={m}>
                              {t.mediaLabels[m]}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.inputTray}
                      </span>
                      <select
                        value={settings.inputTray}
                        onChange={(e) => update('inputTray', e.target.value)}
                        className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
                      >
                        {inputTrays.map((tray) => (
                          <option key={tray} value={tray}>
                            {tray}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}

                {activePopover === 'editor' && (
                  <>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => updateAdj('autoEnhanced', !settings.adjustments.autoEnhanced)}
                        className={`inline-flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-xl border text-xs font-medium transition-colors ${
                          settings.adjustments.autoEnhanced
                            ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                            : 'border-slate-200 bg-[#EDF1F6]/60 text-slate-700 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-300'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {t.autoEnhance}
                      </button>
                      <button
                        type="button"
                        onClick={() => update('adjustments', { ...DEFAULT_IMAGE_ADJUSTMENTS })}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-[#EDF1F6]/60 px-3.5 text-xs font-medium text-slate-700 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-300"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {t.reset}
                      </button>
                    </div>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-xs text-slate-700 dark:text-slate-300">
                        <span>{t.brightness}</span>
                        <span className="num-tabular font-mono">{settings.adjustments.brightness}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={settings.adjustments.brightness}
                        onChange={(e) => updateAdj('brightness', Number(e.target.value))}
                        className="w-full"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-xs text-slate-700 dark:text-slate-300">
                        <span>{t.contrast}</span>
                        <span className="num-tabular font-mono">{settings.adjustments.contrast}</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        value={settings.adjustments.contrast}
                        onChange={(e) => updateAdj('contrast', Number(e.target.value))}
                        className="w-full"
                      />
                    </label>

                    <label className="block">
                      <div className="mb-1 flex justify-between text-xs text-slate-700 dark:text-slate-300">
                        <span>{t.sharpness}</span>
                        <span className="num-tabular font-mono">{settings.adjustments.sharpness}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={settings.adjustments.sharpness}
                        onChange={(e) => updateAdj('sharpness', Number(e.target.value))}
                        className="w-full"
                      />
                    </label>

                    <div className="border-t border-slate-200 pt-3 dark:border-slate-800/80">
                      <span className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t.crop}
                      </span>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <div className="mb-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{t.cropX}</span>
                            <span className="num-tabular font-mono">
                              {Math.round(settings.adjustments.cropW * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={40}
                            max={100}
                            value={Math.round(settings.adjustments.cropW * 100)}
                            onChange={(e) => {
                              const w = Number(e.target.value) / 100;
                              onChangeSettings({
                                ...settings,
                                adjustments: {
                                  ...settings.adjustments,
                                  cropW: w,
                                  cropX: (1 - w) / 2,
                                },
                              });
                            }}
                            className="w-full"
                          />
                        </label>

                        <label className="block">
                          <div className="mb-1 flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                            <span>{t.cropY}</span>
                            <span className="num-tabular font-mono">
                              {Math.round(settings.adjustments.cropH * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={40}
                            max={100}
                            value={Math.round(settings.adjustments.cropH * 100)}
                            onChange={(e) => {
                              const h = Number(e.target.value) / 100;
                              onChangeSettings({
                                ...settings,
                                adjustments: {
                                  ...settings.adjustments,
                                  cropH: h,
                                  cropY: (1 - h) / 2,
                                },
                              });
                            }}
                            className="w-full"
                          />
                        </label>
                      </div>
                    </div>
                  </>
                )}

                {activePopover === 'presets' && (
                  <>
                    {presets.length === 0 ? (
                      <p className="py-2 text-center text-xs text-slate-500 dark:text-slate-400">
                        {t.noPresetsYet}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {presets.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              onApplyPreset(preset);
                              setActivePopover(null);
                            }}
                            className="min-h-[38px] rounded-xl border border-slate-200 bg-[#EDF1F6]/70 px-3.5 text-xs font-medium text-slate-700 transition-colors hover:border-sky-500/60 hover:bg-sky-50 hover:text-sky-700 dark:border-slate-800 dark:bg-[#0D1117] dark:text-slate-300 dark:hover:text-sky-200"
                          >
                            {presetLabel(preset)}
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setActivePopover(null);
                        setPresetModalOpen(true);
                      }}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-sky-400/70 bg-sky-50/70 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100/70 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300"
                    >
                      <BookmarkPlus className="h-4 w-4" />
                      {t.savePreset}
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Concise Print Settings Summary & Print CTA Bar */}
      <div
        data-testid="print-summary-bar"
        className="shrink-0 border-t border-slate-200/90 bg-white/95 px-3 py-2 backdrop-blur-md sm:px-5 sm:py-2.5 dark:border-slate-800/80 dark:bg-[#0A0D12]/95"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={() => togglePopover('printer')}
              className="flex max-w-full items-center gap-1.5 text-start text-xs font-semibold text-slate-900 hover:text-sky-700 dark:text-slate-100 dark:hover:text-sky-300"
            >
              <span className={`h-2 w-2 shrink-0 rounded-full ${statusDotClass}`} />
              <span dir={selectedPrinter ? 'ltr' : undefined} className="truncate">
                {selectedPrinter?.name || t.noPrinterSelected}
              </span>
            </button>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              <span>
                {shortPaper} {settings.orientation === 'portrait' ? t.portrait : t.landscape}
              </span>
              <span aria-hidden="true">·</span>
              <span>{t.colorLabels[settings.colorMode]}</span>
              <span aria-hidden="true">·</span>
              <span>{settings.duplex === 'off' ? t.duplexOff : t.twoSideShort}</span>
              <span aria-hidden="true">·</span>
              <span dir="ltr" className="num-tabular font-mono">
                {settings.copies}×
              </span>
              {settings.nUp > 1 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr" className="num-tabular font-mono">
                    {settings.nUp}-up
                  </span>
                </>
              )}
              {batchItemCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="num-tabular">
                    {totalSheets} {totalSheets === 1 ? t.sheetWord : t.sheetsWord}
                  </span>
                  <span aria-hidden="true" className="hidden sm:inline">
                    ·
                  </span>
                  <span dir="ltr" className="num-tabular hidden font-mono sm:inline">
                    {formatBytes(estimate.bytesTotal)}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            data-testid="print-now-btn"
            disabled={batchItemCount === 0}
            onClick={handleSendClick}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white transition-all hover:bg-sky-500 active:scale-[0.98] disabled:opacity-40 sm:px-6 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Printer className="h-4 w-4" />
            <span>{t.sendToPrinter}</span>
          </button>
        </div>
      </div>

      {/* Preset Save Modal */}
      {presetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-preset-title"
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-sm sm:items-center dark:bg-black/70"
          onClick={() => setPresetModalOpen(false)}
        >
          <form
            onSubmit={handleSavePresetSubmit}
            className="glass-panel w-full max-w-sm rounded-2xl p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="save-preset-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {t.presetModalTitle}
            </h2>
            <label className="mt-4 block">
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.presetName}
              </span>
              <input
                type="text"
                autoFocus
                placeholder={t.presetPlaceholder}
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-[#0D1117] dark:text-slate-100"
              />
            </label>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPresetModalOpen(false)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="min-h-[42px] rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                {t.save}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
