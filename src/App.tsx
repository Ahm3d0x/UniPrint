import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FolderOpen, ListOrdered, Moon, Printer, Radar, Sun } from 'lucide-react';
import { DocumentPickerView } from './components/DocumentPickerView';
import { DriverOverrideModal } from './components/DriverOverrideModal';
import { PrintersView } from './components/PrintersView';
import { PrintStudioView } from './components/PrintStudioView';
import { QueueView } from './components/QueueView';
import { FeedbackProvider, useFeedback } from './components/ToastProvider';
import {
  buildCombinedDocument,
  createBlankPageDocument,
  reorderBatchItems,
} from './engine/batchComposer';
import {
  buildNativePdfFromSheets,
  cancelNativeJob,
  importRealPdfFile,
  isNativeAndroid,
  pauseNativeJob,
  renderTextToDataUrl,
  resumeNativeJob,
  runPrinterDiscovery,
  submitNativePrintJob,
} from './engine/capacitorBridge';
import { renderSheetToDataUrl } from './components/LivePreviewCanvas';
import { printDb } from './engine/db';
import { getTranslations, type Locale, type ThemeMode } from './engine/i18n';
import { calculateSheetCount } from './engine/pageRange';
import {
  LEGACY_SEED_JOB_IDS,
  LEGACY_SEED_PRESET_IDS,
  LEGACY_SEED_PRINTER_IDS,
} from './engine/seedData';
import {
  DEFAULT_PRINT_SETTINGS,
  type DiscoveryMethod,
  type PdlLanguage,
  type PrintDocument,
  type PrintJob,
  type PrintPreset,
  type PrintSettings,
  type PrinterDevice,
  type PrinterProtocol,
} from './engine/types';

type ActiveTab = 'documents' | 'studio' | 'printers' | 'queue';

function UniPrintShell() {
  const { toast } = useFeedback();

  // Default to Arabic RTL and snowy frosty light theme, persisted locally.
  const [locale, setLocale] = useState<Locale>(() => {
    try {
      const saved = window.localStorage.getItem('uniprint_locale');
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('uniprint_theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const t = getTranslations(locale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    try {
      window.localStorage.setItem('uniprint_locale', locale);
    } catch {
      // Ignore storage failures.
    }
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem('uniprint_theme', theme);
    } catch {
      // Ignore storage failures.
    }
  }, [theme]);

  // Start completely empty until the user adds files, printers, or jobs.
  const [tab, setTab] = useState<ActiveTab>('documents');
  const [printers, setPrinters] = useState<PrinterDevice[]>([]);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string>('');
  const [library, setLibrary] = useState<PrintDocument[]>([]);
  const [batch, setBatch] = useState<PrintDocument[]>([]);
  const [settings, setSettings] = useState<PrintSettings>(() => ({
    ...DEFAULT_PRINT_SETTINGS,
    colorMode: 'grayscale',
    dpi: 300,
    inputTray: 'Auto Select',
  }));
  const [presets, setPresets] = useState<PrintPreset[]>([]);
  const [jobs, setJobs] = useState<PrintJob[]>([]);

  const [isScanning, setIsScanning] = useState(false);
  const [scanProgressPct, setScanProgressPct] = useState(0);
  const [scanStatusText, setScanStatusText] = useState('');
  const [activeMethods, setActiveMethods] = useState<DiscoveryMethod[]>([
    'mdns',
    'lan_scan',
    'wifi_direct',
    'bluetooth_spp',
    'usb_otg',
  ]);
  const scanAbortRef = useRef<AbortController | null>(null);
  const [driverModalPrinter, setDriverModalPrinter] = useState<PrinterDevice | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        if (window.localStorage.getItem('uniprint_seeds_purged_v1') !== '1') {
          await printDb.purgeLegacyIds(
            LEGACY_SEED_PRINTER_IDS,
            LEGACY_SEED_JOB_IDS,
            LEGACY_SEED_PRESET_IDS,
          );
          window.localStorage.setItem('uniprint_seeds_purged_v1', '1');
        }
      } catch {
        // Ignore storage errors.
      }

      const [storedPrinters, storedPresets, storedJobs] = await Promise.all([
        printDb.getPrinters(),
        printDb.getPresets(),
        printDb.getJobs(),
      ]);
      if (!active) return;

      if (storedPrinters.length > 0) {
        setPrinters(storedPrinters);
        setSelectedPrinterId((prev) =>
          storedPrinters.some((p) => p.id === prev) ? prev : storedPrinters[0].id,
        );
      }
      if (storedPresets.length > 0) setPresets(storedPresets);
      if (storedJobs.length > 0) setJobs(storedJobs);
    })();
    return () => {
      active = false;
    };
  }, []);

  const spoolFileMapRef = useRef<
    Map<
      string,
      {
        filePath: string;
        documentFormat: string;
        printer: PrinterDevice;
        protocol: PrinterProtocol;
        settings: PrintSettings;
        jobName: string;
      }
    >
  >(new Map());

  const selectedPrinter = printers.find((p) => p.id === selectedPrinterId) || printers[0] || null;
  const combinedDocument = useMemo(
    () => buildCombinedDocument(batch, t.batchName),
    [batch, t.batchName],
  );

  const handleSelectPrinter = useCallback(
    (printerId: string) => {
      setSelectedPrinterId(printerId);
      const found = printers.find((p) => p.id === printerId);
      if (!found) return;
      setSettings((prev) => ({
        ...prev,
        paperSize: found.capabilities.supportedPaperSizes.includes(prev.paperSize)
          ? prev.paperSize
          : found.capabilities.supportedPaperSizes[0] || 'A4',
        colorMode: found.capabilities.supportedColorModes.includes(prev.colorMode)
          ? prev.colorMode
          : found.capabilities.supportedColorModes[0] || 'grayscale',
        dpi: found.capabilities.supportedDpi.includes(prev.dpi)
          ? prev.dpi
          : found.capabilities.supportedDpi[0] || 300,
        duplex: found.capabilities.supportsDuplex ? prev.duplex : 'off',
        inputTray: found.capabilities.inputTrays[0] || 'Auto Select',
      }));
      toast(t.toastPrinterSelected(found.name), 'info');
    },
    [printers, toast, t],
  );

  const handleToggleStar = (printerId: string) => {
    setPrinters((prev) =>
      prev.map((p) => {
        if (p.id !== printerId) return p;
        const updated = { ...p, isStarred: !p.isStarred };
        void printDb.savePrinter(updated);
        toast(updated.isStarred ? t.toastPinned(p.name) : t.toastUnpinned(p.name), 'info');
        return updated;
      }),
    );
  };

  const handleAddPrinter = (device: PrinterDevice) => {
    setPrinters((prev) => {
      const exists = prev.some((p) => p.id === device.id);
      return exists ? prev.map((p) => (p.id === device.id ? device : p)) : [device, ...prev];
    });
    setSelectedPrinterId(device.id);
    void printDb.savePrinter(device);
  };

  const handleSaveDriverOverrides = (
    printerId: string,
    overridePdl: PdlLanguage | null,
    overrideProtocol: PrinterProtocol | null,
  ) => {
    setPrinters((prev) =>
      prev.map((p) => {
        if (p.id !== printerId) return p;
        const updated = { ...p, overridePdl, overrideProtocol };
        void printDb.savePrinter(updated);
        return updated;
      }),
    );
    toast(t.toastDriverSaved, 'success');
  };

  const handleStartScan = () => {
    if (activeMethods.length === 0) {
      toast(t.toastEnableProtocol, 'error');
      return;
    }
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    setIsScanning(true);
    setScanProgressPct(8);
    setScanStatusText(t.scanningStart);

    void runPrinterDiscovery(
      activeMethods,
      (ev) => {
        if (ev.type === 'progress') {
          if (typeof ev.progressPct === 'number') setScanProgressPct(ev.progressPct);
          if (ev.message && locale === 'en') setScanStatusText(ev.message);
        } else if (ev.type === 'device' && ev.device) {
          const dev = ev.device;
          setPrinters((prev) => {
            const matchIdx = prev.findIndex(
              (p) => p.id === dev.id || (dev.host && p.host === dev.host),
            );
            if (matchIdx === -1) {
              void printDb.savePrinter(dev);
              return [...prev, dev];
            }
            const existing = prev[matchIdx];
            const existingGeneric = existing.name.startsWith('Network Printer (');
            const incomingGeneric = dev.name.startsWith('Network Printer (');
            const shouldUpgradeName = existingGeneric && !incomingGeneric;
            const shouldUpgradeIpp =
              existing.protocol !== 'ipp' &&
              existing.protocol !== 'ipps' &&
              (dev.protocol === 'ipp' || dev.protocol === 'ipps');
            const merged: PrinterDevice = {
              ...existing,
              name: shouldUpgradeName ? dev.name : existing.name,
              manufacturer:
                existing.manufacturer === 'Network Device' && dev.manufacturer !== 'Network Device'
                  ? dev.manufacturer
                  : existing.manufacturer,
              model: shouldUpgradeName ? dev.model : existing.model,
              protocol: shouldUpgradeIpp ? dev.protocol : existing.protocol,
              port: shouldUpgradeIpp ? dev.port : existing.port,
              resourcePath: existing.resourcePath || dev.resourcePath,
              latencyMs: existing.latencyMs ?? dev.latencyMs,
              lastSeenAt: Date.now(),
              capabilities:
                dev.capabilities.source === 'ipp_attributes' &&
                existing.capabilities.source !== 'ipp_attributes'
                  ? dev.capabilities
                  : existing.capabilities,
            };
            void printDb.savePrinter(merged);
            const next = [...prev];
            next[matchIdx] = merged;
            return next;
          });
        } else if (ev.type === 'complete') {
          setIsScanning(false);
          setScanProgressPct(100);
          setScanStatusText(t.scanDone);
        }
      },
      controller.signal,
    );
  };

  const handleStopScan = () => {
    scanAbortRef.current?.abort();
    setIsScanning(false);
    setScanStatusText(t.scanStopped);
  };

  const handleToggleMethod = (method: DiscoveryMethod) => {
    setActiveMethods((prev) =>
      prev.includes(method) ? prev.filter((m) => m !== method) : [...prev, method],
    );
  };

  const handleImportFiles = (files: FileList) => {
    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    void (async () => {
      const created: PrintDocument[] = [];
      for (let idx = 0; idx < fileArray.length; idx++) {
        const file = fileArray[idx];
        const isImage = file.type.startsWith('image/');
        const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
        const id = `doc-upload-${Date.now()}-${idx}`;

        if (isImage) {
          const dataUrl = await new Promise<string | undefined>((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve(typeof reader.result === 'string' ? reader.result : undefined);
            reader.onerror = () => resolve(undefined);
            reader.readAsDataURL(file);
          });
          if (!dataUrl) {
            toast(`${file.name}: فشل قراءة الصورة`, 'error');
            continue;
          }
          created.push({
            id,
            name: file.name,
            mimeType: file.type || 'image/jpeg',
            kind: 'image',
            sizeBytes: file.size,
            pageCount: 1,
            createdAt: Date.now(),
            nativePdfPassthrough: false,
            pages: [
              {
                index: 1,
                label: 'Image',
                widthPx: 1200,
                heightPx: 900,
                sourceType: 'uploaded_file',
                dataUrl,
                originName: file.name,
                originKind: 'image',
              },
            ],
          });
        } else if (isPdf) {
          if (isNativeAndroid()) {
            try {
              const imported = await importRealPdfFile(file);
              created.push({
                id,
                name: file.name,
                mimeType: 'application/pdf',
                kind: 'pdf',
                sizeBytes: imported.sizeBytes || file.size,
                pageCount: imported.pageCount,
                createdAt: Date.now(),
                nativePdfPassthrough: true,
                nativeFilePath: imported.filePath,
                pages: imported.pages.map((p) => ({
                  index: p.index,
                  label: `PDF ${p.index}`,
                  widthPx: p.widthPx,
                  heightPx: p.heightPx,
                  sourceType: 'native_pdf_page',
                  nativeFilePath: imported.filePath,
                  pdfPageIndex: p.pdfPageIndex,
                  originName: file.name,
                  originKind: 'pdf',
                })),
              });
            } catch (err) {
              toast(
                `${file.name}: ${err instanceof Error ? err.message : 'تعذر قراءة ملف PDF'}`,
                'error',
              );
            }
          } else {
            // Browser preview fallback cannot use Android PdfRenderer.
            const placeholderUrl = renderTextToDataUrl(
              `File: ${file.name}\nSize: ${(file.size / 1024).toFixed(1)} KB\n\nReal PDF preview & printing run inside the Android APK via native PdfRenderer.`,
              file.name,
            );
            created.push({
              id,
              name: file.name,
              mimeType: 'application/pdf',
              kind: 'pdf',
              sizeBytes: file.size,
              pageCount: 1,
              createdAt: Date.now(),
              nativePdfPassthrough: true,
              pages: [
                {
                  index: 1,
                  label: 'PDF 1',
                  widthPx: 794,
                  heightPx: 1123,
                  sourceType: 'uploaded_file',
                  dataUrl: placeholderUrl,
                  originName: file.name,
                  originKind: 'pdf',
                },
              ],
            });
          }
        } else {
          try {
            const text = await file.text();
            const dataUrl = renderTextToDataUrl(text, file.name);
            created.push({
              id,
              name: file.name,
              mimeType: file.type || 'text/plain',
              kind: 'text',
              sizeBytes: file.size,
              pageCount: 1,
              createdAt: Date.now(),
              nativePdfPassthrough: false,
              pages: [
                {
                  index: 1,
                  label: 'Text',
                  widthPx: 794,
                  heightPx: 1123,
                  sourceType: 'uploaded_file',
                  dataUrl,
                  originName: file.name,
                  originKind: 'text',
                },
              ],
            });
          } catch {
            toast(`${file.name}: تعذر قراءة الملف`, 'error');
          }
        }
      }

      if (created.length > 0) {
        setLibrary((prev) => [...created, ...prev]);
        setBatch((prev) => [...prev, ...created]);
        setSettings((prev) => ({ ...prev, pageRange: '' }));
        toast(t.toastImported(created.length), 'success');
      }
    })();
  };

  const handleAddFromLibrary = (doc: PrintDocument) => {
    const clone: PrintDocument = {
      ...doc,
      id: `${doc.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    };
    setBatch((prev) => [...prev, clone]);
    setSettings((prev) => ({ ...prev, pageRange: '' }));
    toast(t.toastImported(1), 'info');
  };

  const handleAddBlankPage = () => {
    const blank = createBlankPageDocument(
      `doc-blank-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      t.blankPageLabel,
    );
    setBatch((prev) => [...prev, blank]);
    setSettings((prev) => ({ ...prev, pageRange: '' }));
    toast(t.toastBlankAdded, 'success');
  };

  const handleReorderBatch = (fromIndex: number, toIndex: number) => {
    setBatch((prev) => reorderBatchItems(prev, fromIndex, toIndex));
  };

  const handleRemoveFromBatch = (index: number) => {
    setBatch((prev) => prev.filter((_, idx) => idx !== index));
    setSettings((prev) => ({ ...prev, pageRange: '' }));
    toast(t.toastRemovedFromBatch, 'info');
  };

  const handleClearBatch = () => {
    setBatch([]);
    setSettings((prev) => ({ ...prev, pageRange: '' }));
    toast(t.toastBatchCleared, 'info');
  };

  const handleProceedToPreview = () => {
    if (batch.length === 0) {
      toast(t.toastEmptyBatch, 'error');
      return;
    }
    setTab('studio');
  };

  const handleSavePreset = (name: string) => {
    const preset: PrintPreset = {
      id: `preset-${Date.now()}`,
      name,
      description: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      settings: JSON.parse(JSON.stringify(settings)) as PrintSettings,
    };
    setPresets((prev) => [...prev, preset]);
    void printDb.savePreset(preset);
    toast(t.toastPresetSaved(name), 'success');
  };

  const handleApplyPreset = (preset: PrintPreset) => {
    setSettings(JSON.parse(JSON.stringify(preset.settings)) as PrintSettings);
    toast(t.toastPresetApplied(preset.name), 'info');
  };

  const startNativeJobStream = (
    jobId: string,
    filePath: string,
    documentFormat: string,
    printer: PrinterDevice,
    protocol: PrinterProtocol,
    jobSettings: PrintSettings,
    jobName: string,
    totalPages: number,
  ) => {
    spoolFileMapRef.current.set(jobId, {
      filePath,
      documentFormat,
      printer,
      protocol,
      settings: jobSettings,
      jobName,
    });

    void submitNativePrintJob(
      {
        jobId,
        filePath,
        protocol,
        host: printer.host,
        port: printer.port,
        resourcePath: printer.resourcePath,
        documentFormat,
        jobName,
        copies: jobSettings.copies,
        duplex: jobSettings.duplex,
        colorMode: jobSettings.colorMode,
        orientation: jobSettings.orientation,
        bluetoothAddress: printer.bluetoothAddress,
        usbVendorId: printer.usbVendorId,
      },
      (ev) => {
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== ev.jobId) return j;
            const total = ev.bytesTotal > 0 ? ev.bytesTotal : j.bytesTotal;
            const sent = ev.status === 'completed' ? total : Math.max(0, ev.bytesSent);
            const ratio = total > 0 ? Math.min(1, sent / total) : 0;
            const chunkCount = Math.max(1, Math.ceil(total / (64 * 1024)));
            const chunksSent = ev.status === 'completed' ? chunkCount : Math.floor(ratio * chunkCount);
            const pagesSent = ev.status === 'completed' ? totalPages : Math.floor(ratio * totalPages);
            const updated: PrintJob = {
              ...j,
              status: ev.status,
              bytesTotal: total,
              bytesSent: sent,
              chunkCount,
              chunksSent,
              pagesSent,
              startedAt: j.startedAt || Date.now(),
              completedAt: ev.status === 'completed' ? Date.now() : j.completedAt,
              errorReason: ev.errorReason,
            };
            void printDb.saveJob(updated);
            return updated;
          }),
        );
        if (ev.status === 'completed') {
          toast(`${jobName}: ${printer.name} ✓`, 'success');
        } else if (ev.status === 'failed') {
          toast(`${jobName}: ${ev.errorReason || 'فشل إرسال الطباعة'}`, 'error');
        }
      },
    ).catch((err) => {
      const msg = err instanceof Error ? err.message : 'فشل إرسال المهمة للطابعة';
      setJobs((prev) =>
        prev.map((j) => {
          if (j.id !== jobId) return j;
          const failed: PrintJob = { ...j, status: 'failed', errorReason: msg };
          void printDb.saveJob(failed);
          return failed;
        }),
      );
      toast(msg, 'error');
    });
  };

  const handleSendJob = (selectedPages: number[]) => {
    if (!selectedPrinter) return;
    if (batch.length === 0) {
      toast(t.toastEmptyBatch, 'error');
      setTab('documents');
      return;
    }

    const pdl = selectedPrinter.overridePdl || selectedPrinter.capabilities.resolvedPdl;
    const protocol = selectedPrinter.overrideProtocol || selectedPrinter.protocol;
    const totalSheets = calculateSheetCount(selectedPages.length, settings.nUp, settings.copies);
    const totalPages = selectedPages.length * settings.copies;
    const settingsSnapshot = JSON.parse(JSON.stringify(settings)) as PrintSettings;
    const jobId = `job-${Date.now()}`;
    const docSnapshot = combinedDocument;
    const printerSnapshot = selectedPrinter;

    if (!isNativeAndroid()) {
      const failedJob: PrintJob = {
        id: jobId,
        documentId: docSnapshot.id,
        documentName: docSnapshot.name,
        documentKind: docSnapshot.kind,
        printerId: printerSnapshot.id,
        printerName: printerSnapshot.name,
        protocol,
        pdlUsed: pdl,
        settingsSnapshot,
        status: 'failed',
        totalPages,
        pagesSent: 0,
        totalSheets,
        bytesTotal: docSnapshot.sizeBytes,
        bytesSent: 0,
        chunkCount: 1,
        chunksSent: 0,
        createdAt: Date.now(),
        errorReason: 'الطباعة الفعلية تعمل داخل تطبيق Android APK فقط.',
        retryCount: 0,
      };
      setJobs((prev) => [failedJob, ...prev]);
      void printDb.saveJob(failedJob);
      setTab('queue');
      toast('الطباعة الفعلية تعمل داخل تطبيق Android APK فقط.', 'error');
      return;
    }

    const initialJob: PrintJob = {
      id: jobId,
      documentId: docSnapshot.id,
      documentName: docSnapshot.name,
      documentKind: docSnapshot.kind,
      printerId: printerSnapshot.id,
      printerName: printerSnapshot.name,
      protocol,
      pdlUsed: pdl,
      settingsSnapshot,
      status: 'queued',
      totalPages,
      pagesSent: 0,
      totalSheets,
      bytesTotal: Math.max(1, docSnapshot.sizeBytes),
      bytesSent: 0,
      chunkCount: Math.max(1, Math.ceil(Math.max(1, docSnapshot.sizeBytes) / (64 * 1024))),
      chunksSent: 0,
      createdAt: Date.now(),
      retryCount: 0,
    };

    setJobs((prev) => [initialJob, ...prev]);
    void printDb.saveJob(initialJob);
    setTab('queue');
    toast(t.toastQueued(initialJob.documentName, printerSnapshot.name), 'info');

    const adj = settingsSnapshot.adjustments;
    const isDefaultAdj =
      adj.brightness === 0 &&
      adj.contrast === 0 &&
      adj.sharpness === 0 &&
      !adj.autoEnhanced &&
      adj.cropX === 0 &&
      adj.cropY === 0 &&
      adj.cropW === 1 &&
      adj.cropH === 1;
    const isFullOrder =
      selectedPages.length === docSnapshot.pageCount &&
      selectedPages.every((p, i) => p === i + 1);
    const canPassthroughPdf =
      docSnapshot.kind === 'pdf' &&
      Boolean(docSnapshot.nativeFilePath) &&
      isFullOrder &&
      settingsSnapshot.nUp === 1 &&
      settingsSnapshot.rotation === 0 &&
      !settingsSnapshot.mirror &&
      settingsSnapshot.colorMode !== 'monochrome' &&
      isDefaultAdj;

    void (async () => {
      try {
        let spoolPath: string;
        if (canPassthroughPdf && docSnapshot.nativeFilePath) {
          spoolPath = docSnapshot.nativeFilePath;
        } else {
          // Render the exact WYSIWYG sheets shown in LivePreviewCanvas and wrap into a real PDF.
          const sheetCount = Math.max(1, Math.ceil(selectedPages.length / settingsSnapshot.nUp));
          const renderedPages: Array<{ dataUrl: string; widthMm: number; heightMm: number }> = [];
          for (let s = 0; s < sheetCount; s++) {
            const sheet = await renderSheetToDataUrl(
              docSnapshot,
              settingsSnapshot,
              selectedPages,
              s,
              1600,
            );
            renderedPages.push(sheet);
          }
          const built = await buildNativePdfFromSheets(docSnapshot.name, renderedPages);
          spoolPath = built.filePath;
          setJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    bytesTotal: built.sizeBytes,
                    chunkCount: Math.max(1, Math.ceil(built.sizeBytes / (64 * 1024))),
                  }
                : j,
            ),
          );
        }

        startNativeJobStream(
          jobId,
          spoolPath,
          'application/pdf',
          printerSnapshot,
          protocol,
          settingsSnapshot,
          docSnapshot.name,
          totalPages,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'فشل تجهيز ملف الطباعة';
        setJobs((prev) =>
          prev.map((j) => {
            if (j.id !== jobId) return j;
            const failed: PrintJob = { ...j, status: 'failed', errorReason: msg };
            void printDb.saveJob(failed);
            return failed;
          }),
        );
        toast(msg, 'error');
      }
    })();
  };

  const handlePauseJob = (jobId: string) => {
    void pauseNativeJob(jobId).catch(() => {});
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const updated = { ...j, status: 'paused' as const };
        void printDb.saveJob(updated);
        return updated;
      }),
    );
    toast(t.toastPaused, 'info');
  };

  const handleResumeJob = (jobId: string) => {
    void resumeNativeJob(jobId).catch(() => {});
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const updated = { ...j, status: 'printing' as const };
        void printDb.saveJob(updated);
        return updated;
      }),
    );
    toast(t.toastResumed, 'info');
  };

  const handleCancelJob = (jobId: string) => {
    void cancelNativeJob(jobId).catch(() => {});
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const updated = { ...j, status: 'cancelled' as const, errorReason: undefined };
        void printDb.saveJob(updated);
        return updated;
      }),
    );
    toast(t.toastCancelled, 'info');
  };

  const handleRetryJob = (jobId: string) => {
    const saved = spoolFileMapRef.current.get(jobId);
    if (!saved) {
      toast('اختر الملف وأعد إرساله للطباعة من جديد.', 'error');
      return;
    }
    const existing = jobs.find((j) => j.id === jobId);
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        const updated: PrintJob = {
          ...j,
          status: 'queued',
          bytesSent: 0,
          chunksSent: 0,
          pagesSent: 0,
          errorReason: undefined,
          retryCount: j.retryCount + 1,
        };
        void printDb.saveJob(updated);
        return updated;
      }),
    );
    toast(t.toastRetried, 'info');
    startNativeJobStream(
      jobId,
      saved.filePath,
      saved.documentFormat,
      saved.printer,
      saved.protocol,
      saved.settings,
      saved.jobName,
      existing?.totalPages || 1,
    );
  };

  const handleDeleteJob = (jobId: string) => {
    spoolFileMapRef.current.delete(jobId);
    setJobs((prev) => prev.filter((j) => j.id !== jobId));
    void printDb.deleteJob(jobId);
    toast(t.toastRemoved, 'info');
  };

  const activeJobsCount = jobs.filter(
    (j) => j.status === 'queued' || j.status === 'printing' || j.status === 'paused',
  ).length;

  const navItems: Array<{ id: ActiveTab; label: string; shortLabel: string; icon: typeof Eye }> = [
    {
      id: 'documents',
      label: batch.length > 0 ? `${t.navDocuments} (${batch.length})` : t.navDocuments,
      shortLabel: batch.length > 0 ? `${t.navDocuments} (${batch.length})` : t.navDocuments,
      icon: FolderOpen,
    },
    { id: 'studio', label: t.navStudio, shortLabel: t.navStudio, icon: Eye },
    { id: 'printers', label: t.navPrinters, shortLabel: t.navPrinters, icon: Radar },
    {
      id: 'queue',
      label: activeJobsCount > 0 ? `${t.navQueue} (${activeJobsCount})` : t.navQueue,
      shortLabel: activeJobsCount > 0 ? `${t.navQueue} (${activeJobsCount})` : t.navQueue,
      icon: ListOrdered,
    },
  ];

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#F4F6F9] text-slate-900 transition-colors duration-200 dark:bg-[#0A0D12] dark:text-slate-100">
      <header className="z-30 h-12 shrink-0 border-b border-slate-200/90 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0A0D12]/90">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-3 sm:gap-8 sm:px-5">
          <button
            type="button"
            dir="ltr"
            onClick={() => setTab('documents')}
            className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 sm:text-base dark:text-slate-100"
          >
            UniPrint
          </button>

          <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-${item.id}`}
                  onClick={() => setTab(item.id)}
                  className={`relative py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-sky-700 dark:text-sky-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span className="absolute right-0 -bottom-[13px] left-0 h-0.5 rounded-full bg-sky-600 dark:bg-sky-400" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 shrink-0 sm:gap-2">
            <button
              type="button"
              onClick={() => setLocale((l) => (l === 'ar' ? 'en' : 'ar'))}
              aria-label={locale === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              className="flex h-8 min-w-[34px] items-center justify-center rounded-lg border border-slate-200 bg-[#F4F6F9] px-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200/70 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t.switchLangLabel}
            </button>
            <button
              type="button"
              onClick={() => setTheme((m) => (m === 'light' ? 'dark' : 'light'))}
              aria-label={theme === 'light' ? t.switchToDark : t.switchToLight}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-[#F4F6F9] text-slate-700 transition-colors hover:bg-slate-200/70 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setTab('printers')}
              className="hidden h-8 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-sky-500 whitespace-nowrap sm:inline-flex dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Printer className="h-3.5 w-3.5" />
              {t.actionDiscover}
            </button>
          </div>
        </div>
      </header>

      {tab === 'documents' && (
        <main className="min-h-0 flex-1 overflow-hidden pb-[56px] md:pb-0">
          <DocumentPickerView
            t={t}
            library={library}
            batch={batch}
            onImportFiles={handleImportFiles}
            onAddFromLibrary={handleAddFromLibrary}
            onAddBlankPage={handleAddBlankPage}
            onReorderBatch={handleReorderBatch}
            onRemoveFromBatch={handleRemoveFromBatch}
            onClearBatch={handleClearBatch}
            onProceed={handleProceedToPreview}
          />
        </main>
      )}

      {tab === 'studio' && (
        <main className="min-h-0 flex-1 overflow-hidden pb-[56px] md:pb-0">
          <PrintStudioView
            t={t}
            activeDocument={combinedDocument}
            batchItemCount={batch.length}
            onEditDocuments={() => setTab('documents')}
            onGoToPrinters={() => setTab('printers')}
            printers={printers}
            selectedPrinter={selectedPrinter}
            onSelectPrinter={handleSelectPrinter}
            onOpenDriverSettings={setDriverModalPrinter}
            settings={settings}
            onChangeSettings={setSettings}
            presets={presets}
            onApplyPreset={handleApplyPreset}
            onSavePreset={handleSavePreset}
            onSendJob={handleSendJob}
          />
        </main>
      )}

      {(tab === 'printers' || tab === 'queue') && (
        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-20 sm:px-6 md:pb-8">
          <div className="mx-auto max-w-7xl">
            {tab === 'printers' && (
              <PrintersView
                t={t}
                printers={printers}
                selectedPrinterId={selectedPrinter?.id || null}
                isScanning={isScanning}
                scanProgressPct={scanProgressPct}
                scanStatusText={scanStatusText}
                activeMethods={activeMethods}
                onToggleMethod={handleToggleMethod}
                onStartScan={handleStartScan}
                onStopScan={handleStopScan}
                onSelectPrinter={(id) => {
                  handleSelectPrinter(id);
                  setTab('studio');
                }}
                onToggleStar={handleToggleStar}
                onAddPrinter={handleAddPrinter}
                onOpenDriverSettings={setDriverModalPrinter}
              />
            )}

            {tab === 'queue' && (
              <QueueView
                t={t}
                jobs={jobs}
                printers={printers}
                onPauseJob={handlePauseJob}
                onResumeJob={handleResumeJob}
                onCancelJob={handleCancelJob}
                onRetryJob={handleRetryJob}
                onDeleteJob={handleDeleteJob}
                onGoToStudio={() => setTab('documents')}
              />
            )}
          </div>
        </main>
      )}

      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 grid h-[56px] grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden dark:border-slate-800/90 dark:bg-[#0A0D12]/95"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              onClick={() => setTab(item.id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="whitespace-nowrap">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {driverModalPrinter && (
        <DriverOverrideModal
          printer={driverModalPrinter}
          t={t}
          onClose={() => setDriverModalPrinter(null)}
          onSave={handleSaveDriverOverrides}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <FeedbackProvider>
      <UniPrintShell />
    </FeedbackProvider>
  );
}
