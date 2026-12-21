import type {
  ColorMode,
  DiscoveryMethod,
  DitheringAlgorithm,
  DuplexMode,
  MarginPreset,
  MediaType,
  PaperSizeId,
  PdlLanguage,
  PrinterProtocol,
  PrinterStatusCode,
  PrintJobStatus,
  ScaleMode,
} from './types';

export type Locale = 'ar' | 'en';
export type ThemeMode = 'light' | 'dark';

export interface Translations {
  // Navigation
  navDocuments: string;
  navStudio: string;
  navPrinters: string;
  navQueue: string;
  navSdk: string;
  navSdkShort: string;
  actionDiscover: string;
  switchToLight: string;
  switchToDark: string;
  switchLangLabel: string;

  // Common
  cancel: string;
  save: string;
  apply: string;
  close: string;
  reset: string;
  delete: string;
  retry: string;
  pause: string;
  resume: string;
  dismiss: string;
  pageShort: string;
  pagesWord: string;
  pageWord: string;
  sheetWord: string;
  sheetsWord: string;
  chunksWord: string;
  fileWord: string;
  filesWord: string;

  // Document Picker / Batch
  addFiles: string;
  addBlankPage: string;
  blankPageLabel: string;
  clearBatch: string;
  libraryTitle: string;
  batchTitle: string;
  batchEmpty: string;
  nextToPreview: string;
  moveUp: string;
  moveDown: string;
  batchName: string;
  addToBatch: string;
  kindImage: string;
  kindPdf: string;
  kindReceipt: string;
  kindBlank: string;
  kindMixed: string;
  editFiles: string;

  // Studio
  documentTitle: string;
  pickFiles: string;
  targetPrinter: string;
  driverSettings: string;
  presets: string;
  savePreset: string;
  tabPrinter: string;
  tabPage: string;
  tabLayout: string;
  tabQuality: string;
  tabImage: string;
  tabPresets: string;
  twoSideShort: string;
  summaryLabel: string;
  paperSize: string;
  customDimensions: string;
  widthMm: string;
  heightMm: string;
  orientation: string;
  portrait: string;
  landscape: string;
  margins: string;
  marginDefault: string;
  marginMinimal: string;
  marginBorderless: string;
  copies: string;
  duplex: string;
  duplexOff: string;
  duplexLong: string;
  duplexShort: string;
  collate: string;
  pageRange: string;
  allPagesPlaceholder: string;
  nUp: string;
  scaleMode: string;
  scaleFit: string;
  scaleFill: string;
  scaleActual: string;
  scaleCustom: string;
  rotation: string;
  mirror: string;
  colorMode: string;
  color: string;
  grayscale: string;
  monochrome: string;
  dithering: string;
  ditherFloyd: string;
  ditherAtkinson: string;
  ditherOrdered: string;
  ditherThreshold: string;
  dpi: string;
  mediaType: string;
  inputTray: string;
  autoEnhance: string;
  brightness: string;
  contrast: string;
  sharpness: string;
  crop: string;
  cropX: string;
  cropY: string;
  sendToPrinter: string;
  sheetCounter: string;
  prevSheet: string;
  nextSheet: string;
  streamPdfNative: string;
  streamRasterPdf: string;
  streamGeneric: string;
  presetName: string;
  presetModalTitle: string;
  presetPlaceholder: string;
  previewError: string;
  manualOverrideTag: string;
  autoTag: string;

  // Printers
  printersTitle: string;
  scanNetwork: string;
  stopScan: string;
  discoveredTitle: string;
  noPrinters: string;
  activeTarget: string;
  selected: string;
  usePrinter: string;
  manualTitle: string;
  printerName: string;
  optional: string;
  ipHost: string;
  port: string;
  protocol: string;
  testHandshake: string;
  addPrinter: string;
  reachable: string;
  scanningStart: string;
  scanStopped: string;
  scanDone: string;

  // Queue
  queueTitle: string;
  statActive: string;
  statCompleted: string;
  statFailed: string;
  alertsTitle: string;
  allReady: string;
  filterAll: string;
  filterActive: string;
  filterCompleted: string;
  filterFailed: string;
  emptyQueue: string;
  openStudio: string;
  cancelJobTitle: string;
  cancelJobAction: string;
  keepPrinting: string;
  deleteJobTitle: string;
  removeAction: string;
  printingPageOf: (current: number, total: number) => string;
  agoSec: (n: number) => string;
  agoMin: (n: number) => string;
  agoHr: (n: number) => string;

  // Driver Modal
  driverModalTitle: string;
  fallbackChain: string;
  mimeFormats: string;
  ieee1284: string;
  pdlLabel: string;
  transportLabel: string;

  // Android SDK
  sdkTitle: string;
  tree: string;
  copy: string;
  copied: string;
  download: string;

  // Toasts & validation
  toastSelectPrinter: string;
  toastPresetName: string;
  toastPresetSaved: (name: string) => string;
  toastPresetApplied: (name: string) => string;
  toastPrinterSelected: (name: string) => string;
  toastPinned: (name: string) => string;
  toastUnpinned: (name: string) => string;
  toastPrinterAdded: (name: string) => string;
  toastDriverSaved: string;
  toastEnableProtocol: string;
  toastImported: (n: number) => string;
  toastQueued: (doc: string, printer: string) => string;
  toastPaused: string;
  toastResumed: string;
  toastCancelled: string;
  toastRetried: string;
  toastRemoved: string;
  toastCopied: (file: string) => string;
  toastCopyFailed: string;
  toastDownloaded: (file: string) => string;
  toastHandshakeOk: (ms: number) => string;
  toastHandshakeFail: string;
  toastBlankAdded: string;
  toastBatchCleared: string;
  toastEmptyBatch: string;
  toastRemovedFromBatch: string;
  noPrinterSelected: string;
  noPresetsYet: string;
  errInvalidHost: string;
  errInvalidPort: string;
  errRangeFormat: string;
  errRangeOutOfBounds: (page: number, total: number) => string;

  // Dynamic enums
  paperLabels: Record<PaperSizeId, string>;
  mediaLabels: Record<MediaType, string>;
  statusLabels: Record<PrinterStatusCode, string>;
  jobStatusLabels: Record<PrintJobStatus, string>;
  discoveryLabels: Record<DiscoveryMethod, string>;
  protocolLabels: Record<PrinterProtocol, string>;
  pdlLabels: Record<PdlLanguage, string>;
  duplexLabels: Record<DuplexMode, string>;
  marginLabels: Record<MarginPreset, string>;
  colorLabels: Record<ColorMode, string>;
  scaleLabels: Record<ScaleMode, string>;
  ditherLabels: Record<DitheringAlgorithm, string>;
}

const AR: Translations = {
  navDocuments: 'المستندات',
  navStudio: 'المعاينة',
  navPrinters: 'الطابعات',
  navQueue: 'الانتظار',
  navSdk: 'ملفات Android',
  navSdkShort: 'SDK',
  actionDiscover: 'بحث',
  switchToLight: 'الوضع الفاتح',
  switchToDark: 'الوضع الداكن',
  switchLangLabel: 'EN',

  cancel: 'إلغاء',
  save: 'حفظ',
  apply: 'تطبيق',
  close: 'إغلاق',
  reset: 'إعادة',
  delete: 'حذف',
  retry: 'إعادة',
  pause: 'إيقاف',
  resume: 'استئناف',
  dismiss: 'إغلاق',
  pageShort: 'ص',
  pagesWord: 'صفحات',
  pageWord: 'صفحة',
  sheetWord: 'ورقة',
  sheetsWord: 'أوراق',
  chunksWord: 'حزمة',
  fileWord: 'ملف',
  filesWord: 'ملفات',

  addFiles: 'إضافة ملفات',
  addBlankPage: 'صفحة فارغة',
  blankPageLabel: 'صفحة فارغة',
  clearBatch: 'مسح الكل',
  libraryTitle: 'نماذج جاهزة',
  batchTitle: 'ملفات الطباعة',
  batchEmpty: 'أضف ملفات أو صفحة فارغة',
  nextToPreview: 'المعاينة والطباعة',
  moveUp: 'تحريك لأعلى',
  moveDown: 'تحريك لأسفل',
  batchName: 'دفعة طباعة',
  addToBatch: 'إضافة',
  kindImage: 'صورة',
  kindPdf: 'PDF',
  kindReceipt: 'إيصال',
  kindBlank: 'فارغة',
  kindMixed: 'متعدد',
  editFiles: 'الملفات',

  documentTitle: 'المستند',
  pickFiles: 'اختر ملف',
  targetPrinter: 'الطابعة',
  driverSettings: 'التعريف',
  presets: 'محفوظة',
  savePreset: 'حفظ',
  tabPrinter: 'الطابعة',
  tabPage: 'الورق',
  tabLayout: 'التخطيط',
  tabQuality: 'الجودة',
  tabImage: 'الصورة',
  tabPresets: 'محفوظة',
  twoSideShort: 'وجهين',
  summaryLabel: 'الملخص',
  paperSize: 'المقاس',
  customDimensions: 'مخصص (مم)',
  widthMm: 'العرض (مم)',
  heightMm: 'الارتفاع (مم)',
  orientation: 'الاتجاه',
  portrait: 'عمودي',
  landscape: 'أفقي',
  margins: 'الهوامش',
  marginDefault: 'عادي',
  marginMinimal: 'ضيق',
  marginBorderless: 'بلا حواف',
  copies: 'النسخ',
  duplex: 'الوجهين',
  duplexOff: 'وجه واحد',
  duplexLong: 'حافة طويلة',
  duplexShort: 'حافة قصيرة',
  collate: 'فرز النسخ',
  pageRange: 'النطاق',
  allPagesPlaceholder: 'الكل',
  nUp: 'صفحات بالورقة',
  scaleMode: 'التحجيم',
  scaleFit: 'ملاءمة',
  scaleFill: 'ملء',
  scaleActual: 'الحجم الفعلي',
  scaleCustom: 'نسبة مخصصة',
  rotation: 'التدوير',
  mirror: 'عكس أفقي',
  colorMode: 'الألوان',
  color: 'ملون',
  grayscale: 'رمادي',
  monochrome: 'أبيض/أسود',
  dithering: 'خوارزمية التدرج',
  ditherFloyd: 'Floyd-Steinberg',
  ditherAtkinson: 'Atkinson',
  ditherOrdered: 'Ordered 4×4',
  ditherThreshold: 'حد مباشر',
  dpi: 'الدقة',
  mediaType: 'الوسيط',
  inputTray: 'الدرج',
  autoEnhance: 'تحسين تلقائي',
  brightness: 'السطوع',
  contrast: 'التباين',
  sharpness: 'الحدة',
  crop: 'القص',
  cropX: 'أفقي',
  cropY: 'عمودي',
  sendToPrinter: 'طباعة',
  sheetCounter: 'ورقة',
  prevSheet: 'السابقة',
  nextSheet: 'التالية',
  streamPdfNative: 'PDF مباشر',
  streamRasterPdf: 'تحويل PDF',
  streamGeneric: 'بث',
  presetName: 'الاسم',
  presetModalTitle: 'حفظ إعداد',
  presetPlaceholder: 'مثال: مسودة A4 رمادي',
  previewError: 'تعذر عرض المعاينة',
  manualOverrideTag: 'يدوي',
  autoTag: 'تلقائي',

  printersTitle: 'اكتشاف الطابعات',
  scanNetwork: 'بحث الآن',
  stopScan: 'إيقاف',
  discoveredTitle: 'الطابعات',
  noPrinters: 'لا توجد طابعات',
  activeTarget: 'النشطة',
  selected: 'محددة',
  usePrinter: 'اختيار',
  manualTitle: 'اتصال يدوي',
  printerName: 'الاسم',
  optional: 'اختياري',
  ipHost: 'العنوان (IP)',
  port: 'المنفذ',
  protocol: 'البروتوكول',
  testHandshake: 'فحص الاتصال',
  addPrinter: 'إضافة',
  reachable: 'متصل',
  scanningStart: 'جاري البحث…',
  scanStopped: 'تم الإيقاف',
  scanDone: 'انتهى البحث',

  queueTitle: 'قائمة الانتظار',
  statActive: 'نشطة',
  statCompleted: 'مكتملة',
  statFailed: 'فشلت',
  alertsTitle: 'حالة الطابعات',
  allReady: 'جميع الطابعات جاهزة',
  filterAll: 'الكل',
  filterActive: 'نشطة',
  filterCompleted: 'مكتملة',
  filterFailed: 'فشلت',
  emptyQueue: 'لا توجد مهام',
  openStudio: 'الاستوديو',
  cancelJobTitle: 'إلغاء المهمة؟',
  cancelJobAction: 'إلغاء المهمة',
  keepPrinting: 'متابعة',
  deleteJobTitle: 'حذف من السجل؟',
  removeAction: 'حذف',
  printingPageOf: (c, t) => `${c}/${t}`,
  agoSec: (n) => `منذ ${n} ث`,
  agoMin: (n) => `منذ ${n} د`,
  agoHr: (n) => `منذ ${n} س`,

  driverModalTitle: 'إعدادات التعريف',
  fallbackChain: 'أولوية اللغة',
  mimeFormats: 'الصيغ',
  ieee1284: 'IEEE 1284',
  pdlLabel: 'اللغة (PDL)',
  transportLabel: 'البروتوكول',

  sdkTitle: 'ملفات Android',
  tree: 'الشجرة',
  copy: 'نسخ',
  copied: 'تم النسخ',
  download: 'تحميل',

  toastSelectPrinter: 'اختر طابعة أولاً',
  toastPresetName: 'أدخل اسم الإعداد',
  toastPresetSaved: (name) => `تم حفظ "${name}"`,
  toastPresetApplied: (name) => `تم تطبيق "${name}"`,
  toastPrinterSelected: (name) => `الطابعة: ${name}`,
  toastPinned: (name) => `تم تثبيت ${name}`,
  toastUnpinned: (name) => `تم إلغاء تثبيت ${name}`,
  toastPrinterAdded: (name) => `تمت إضافة ${name}`,
  toastDriverSaved: 'تم تحديث التعريف',
  toastEnableProtocol: 'فعّل بروتوكولاً واحداً على الأقل',
  toastImported: (n) => `تمت إضافة ${n} ملف`,
  toastQueued: (doc) => `أُرسل "${doc}"`,
  toastPaused: 'إيقاف مؤقت',
  toastResumed: 'استئناف الإرسال',
  toastCancelled: 'تم الإلغاء',
  toastRetried: 'إعادة الإرسال',
  toastRemoved: 'تم الحذف',
  toastCopied: (f) => `تم نسخ ${f}`,
  toastCopyFailed: 'تعذر النسخ',
  toastDownloaded: (f) => `تم تحميل ${f}`,
  toastHandshakeOk: (ms) => `متصل · ${ms} ms`,
  toastHandshakeFail: 'تعذر الاتصال',
  toastBlankAdded: 'تمت إضافة صفحة فارغة',
  toastBatchCleared: 'تم مسح الدفعة',
  toastEmptyBatch: 'اختر ملفاً واحداً على الأقل',
  toastRemovedFromBatch: 'تم الحذف من الدفعة',
  noPrinterSelected: 'لا توجد طابعة',
  noPresetsYet: 'لا توجد إعدادات محفوظة',
  errInvalidHost: 'عنوان IP غير صالح',
  errInvalidPort: 'المنفذ بين 1 و 65535',
  errRangeFormat: 'صيغة غير صحيحة (مثال: 1-3, 5)',
  errRangeOutOfBounds: (p, t) => `الصفحة ${p} خارج النطاق (${t})`,

  paperLabels: {
    A4: 'A4 (210×297 مم)',
    A3: 'A3 (297×420 مم)',
    Letter: 'Letter',
    Legal: 'Legal',
    '4x6': '4×6 صور',
    thermal_58: 'رول 58 مم',
    thermal_80: 'رول 80 مم',
    custom: 'مخصص',
  },
  mediaLabels: {
    plain: 'عادي',
    glossy: 'لامع',
    matte: 'مطفي',
    envelope: 'ظرف',
    label: 'ملصق',
  },
  statusLabels: {
    ready: 'جاهزة',
    printing: 'تطبع',
    low_ink: 'حبر منخفض',
    out_of_paper: 'نفد الورق',
    paper_jam: 'انحشار ورق',
    cover_open: 'غطاء مفتوح',
    offline: 'غير متصلة',
    unknown: 'غير معروف',
  },
  jobStatusLabels: {
    queued: 'بالانتظار',
    printing: 'جاري الطباعة',
    paused: 'متوقف',
    completed: 'مكتمل',
    failed: 'فشل',
    cancelled: 'ملغي',
  },
  discoveryLabels: {
    mdns: 'mDNS',
    lan_scan: 'LAN',
    manual: 'يدوي',
    wifi_direct: 'Wi-Fi Direct',
    bluetooth_spp: 'Bluetooth',
    bluetooth_ble: 'BLE',
    usb_otg: 'USB OTG',
  },
  protocolLabels: {
    ipp: 'IPP 631',
    ipps: 'IPPS 631',
    raw_9100: 'RAW 9100',
    lpd_515: 'LPD 515',
    usb_bulk: 'USB Bulk',
    bt_spp: 'BT SPP',
    bt_ble: 'BT LE',
  },
  pdlLabels: {
    pdf: 'PDF',
    pwg_raster: 'PWG',
    urf: 'URF',
    pcl5: 'PCL 5',
    pcl6: 'PCL 6',
    postscript: 'PS',
    escpos: 'ESC/POS',
    zpl: 'ZPL',
    tspl: 'TSPL',
  },
  duplexLabels: {
    off: 'وجه واحد',
    long_edge: 'حافة طويلة',
    short_edge: 'حافة قصيرة',
  },
  marginLabels: {
    default: 'عادي',
    minimal: 'ضيق',
    borderless: 'بلا حواف',
  },
  colorLabels: {
    color: 'ملون',
    grayscale: 'رمادي',
    monochrome: '1-bit',
  },
  scaleLabels: {
    fit: 'ملاءمة',
    fill: 'ملء',
    actual: 'فعلي',
    custom: 'مخصص',
  },
  ditherLabels: {
    threshold: 'حد مباشر',
    floyd_steinberg: 'Floyd-Steinberg',
    atkinson: 'Atkinson',
    ordered: 'Ordered 4×4',
  },
};

const EN: Translations = {
  navDocuments: 'Files',
  navStudio: 'Preview',
  navPrinters: 'Printers',
  navQueue: 'Queue',
  navSdk: 'Android SDK',
  navSdkShort: 'SDK',
  actionDiscover: 'Discover',
  switchToLight: 'Light mode',
  switchToDark: 'Dark mode',
  switchLangLabel: 'ع',

  cancel: 'Cancel',
  save: 'Save',
  apply: 'Apply',
  close: 'Close',
  reset: 'Reset',
  delete: 'Delete',
  retry: 'Retry',
  pause: 'Pause',
  resume: 'Resume',
  dismiss: 'Dismiss',
  pageShort: 'p',
  pagesWord: 'pages',
  pageWord: 'page',
  sheetWord: 'sheet',
  sheetsWord: 'sheets',
  chunksWord: 'chunks',
  fileWord: 'file',
  filesWord: 'files',

  addFiles: 'Add Files',
  addBlankPage: 'Blank Page',
  blankPageLabel: 'Blank Page',
  clearBatch: 'Clear',
  libraryTitle: 'Samples',
  batchTitle: 'Print Queue Batch',
  batchEmpty: 'Add files or a blank page',
  nextToPreview: 'Preview & Print',
  moveUp: 'Move up',
  moveDown: 'Move down',
  batchName: 'Print Batch',
  addToBatch: 'Add',
  kindImage: 'Image',
  kindPdf: 'PDF',
  kindReceipt: 'Receipt',
  kindBlank: 'Blank',
  kindMixed: 'Mixed',
  editFiles: 'Files',

  documentTitle: 'Document',
  pickFiles: 'Pick Files',
  targetPrinter: 'Printer',
  driverSettings: 'Driver',
  presets: 'Presets',
  savePreset: 'Save',
  tabPrinter: 'Printer',
  tabPage: 'Page',
  tabLayout: 'Layout',
  tabQuality: 'Quality',
  tabImage: 'Image',
  tabPresets: 'Presets',
  twoSideShort: '2-sided',
  summaryLabel: 'Summary',
  paperSize: 'Paper',
  customDimensions: 'Custom (mm)',
  widthMm: 'Width (mm)',
  heightMm: 'Height (mm)',
  orientation: 'Orientation',
  portrait: 'Portrait',
  landscape: 'Landscape',
  margins: 'Margins',
  marginDefault: 'Default',
  marginMinimal: 'Minimal',
  marginBorderless: 'None',
  copies: 'Copies',
  duplex: 'Duplex',
  duplexOff: '1-sided',
  duplexLong: 'Long-edge',
  duplexShort: 'Short-edge',
  collate: 'Collate',
  pageRange: 'Range',
  allPagesPlaceholder: 'All',
  nUp: 'N-up',
  scaleMode: 'Scale',
  scaleFit: 'Fit',
  scaleFill: 'Fill',
  scaleActual: 'Actual',
  scaleCustom: 'Custom %',
  rotation: 'Rotate',
  mirror: 'Mirror',
  colorMode: 'Color',
  color: 'Color',
  grayscale: 'Gray',
  monochrome: '1-bit',
  dithering: 'Dithering',
  ditherFloyd: 'Floyd-Steinberg',
  ditherAtkinson: 'Atkinson',
  ditherOrdered: 'Ordered 4×4',
  ditherThreshold: 'Threshold',
  dpi: 'DPI',
  mediaType: 'Media',
  inputTray: 'Tray',
  autoEnhance: 'Auto-Enhance',
  brightness: 'Brightness',
  contrast: 'Contrast',
  sharpness: 'Sharpness',
  crop: 'Crop',
  cropX: 'Horizontal',
  cropY: 'Vertical',
  sendToPrinter: 'Print',
  sheetCounter: 'Sheet',
  prevSheet: 'Prev',
  nextSheet: 'Next',
  streamPdfNative: 'PDF Direct',
  streamRasterPdf: 'Raster → PDF',
  streamGeneric: 'Stream',
  presetName: 'Name',
  presetModalTitle: 'Save Preset',
  presetPlaceholder: 'Draft A4 Gray',
  previewError: 'Preview error',
  manualOverrideTag: 'manual',
  autoTag: 'auto',

  printersTitle: 'Discovery',
  scanNetwork: 'Scan',
  stopScan: 'Stop',
  discoveredTitle: 'Printers',
  noPrinters: 'No printers',
  activeTarget: 'Active',
  selected: 'Selected',
  usePrinter: 'Use',
  manualTitle: 'Manual IP',
  printerName: 'Name',
  optional: 'optional',
  ipHost: 'IP / Host',
  port: 'Port',
  protocol: 'Protocol',
  testHandshake: 'Test TCP',
  addPrinter: 'Add',
  reachable: 'Reachable',
  scanningStart: 'Scanning…',
  scanStopped: 'Stopped',
  scanDone: 'Done',

  queueTitle: 'Queue',
  statActive: 'Active',
  statCompleted: 'Done',
  statFailed: 'Failed',
  alertsTitle: 'Status',
  allReady: 'All ready',
  filterAll: 'All',
  filterActive: 'Active',
  filterCompleted: 'Done',
  filterFailed: 'Failed',
  emptyQueue: 'No jobs',
  openStudio: 'Studio',
  cancelJobTitle: 'Cancel job?',
  cancelJobAction: 'Cancel',
  keepPrinting: 'Keep',
  deleteJobTitle: 'Remove job?',
  removeAction: 'Remove',
  printingPageOf: (c, t) => `${c}/${t}`,
  agoSec: (n) => `${n}s`,
  agoMin: (n) => `${n}m`,
  agoHr: (n) => `${n}h`,

  driverModalTitle: 'Driver Settings',
  fallbackChain: 'Priority Chain',
  mimeFormats: 'Formats',
  ieee1284: 'IEEE 1284',
  pdlLabel: 'PDL',
  transportLabel: 'Protocol',

  sdkTitle: 'Android Files',
  tree: 'Tree',
  copy: 'Copy',
  copied: 'Copied',
  download: 'Download',

  toastSelectPrinter: 'Select a printer',
  toastPresetName: 'Enter preset name',
  toastPresetSaved: (name) => `Saved "${name}"`,
  toastPresetApplied: (name) => `Applied "${name}"`,
  toastPrinterSelected: (name) => name,
  toastPinned: (name) => `Pinned ${name}`,
  toastUnpinned: (name) => `Unpinned ${name}`,
  toastPrinterAdded: (name) => `Added ${name}`,
  toastDriverSaved: 'Driver updated',
  toastEnableProtocol: 'Select a protocol',
  toastImported: (n) => `Added ${n} file(s)`,
  toastQueued: (doc) => `Queued "${doc}"`,
  toastPaused: 'Paused',
  toastResumed: 'Resumed',
  toastCancelled: 'Cancelled',
  toastRetried: 'Retried',
  toastRemoved: 'Removed',
  toastCopied: (f) => `Copied ${f}`,
  toastCopyFailed: 'Copy failed',
  toastDownloaded: (f) => `Saved ${f}`,
  toastHandshakeOk: (ms) => `OK · ${ms} ms`,
  toastHandshakeFail: 'Unreachable',
  toastBlankAdded: 'Blank page added',
  toastBatchCleared: 'Batch cleared',
  toastEmptyBatch: 'Add at least one file',
  toastRemovedFromBatch: 'Removed',
  noPrinterSelected: 'No printer',
  noPresetsYet: 'No saved presets',
  errInvalidHost: 'Invalid IP or host',
  errInvalidPort: 'Port 1–65535',
  errRangeFormat: 'Use format 1-3, 5',
  errRangeOutOfBounds: (p, t) => `Page ${p} > ${t}`,

  paperLabels: {
    A4: 'A4 (210×297 mm)',
    A3: 'A3 (297×420 mm)',
    Letter: 'Letter',
    Legal: 'Legal',
    '4x6': '4×6 Photo',
    thermal_58: '58 mm Roll',
    thermal_80: '80 mm Roll',
    custom: 'Custom',
  },
  mediaLabels: {
    plain: 'Plain',
    glossy: 'Glossy',
    matte: 'Matte',
    envelope: 'Envelope',
    label: 'Label',
  },
  statusLabels: {
    ready: 'Ready',
    printing: 'Printing',
    low_ink: 'Low Ink',
    out_of_paper: 'No Paper',
    paper_jam: 'Jam',
    cover_open: 'Cover Open',
    offline: 'Offline',
    unknown: 'Unknown',
  },
  jobStatusLabels: {
    queued: 'Queued',
    printing: 'Printing',
    paused: 'Paused',
    completed: 'Done',
    failed: 'Failed',
    cancelled: 'Cancelled',
  },
  discoveryLabels: {
    mdns: 'mDNS',
    lan_scan: 'LAN',
    manual: 'Manual',
    wifi_direct: 'Wi-Fi Direct',
    bluetooth_spp: 'Bluetooth',
    bluetooth_ble: 'BLE',
    usb_otg: 'USB OTG',
  },
  protocolLabels: {
    ipp: 'IPP 631',
    ipps: 'IPPS 631',
    raw_9100: 'RAW 9100',
    lpd_515: 'LPD 515',
    usb_bulk: 'USB Bulk',
    bt_spp: 'BT SPP',
    bt_ble: 'BT LE',
  },
  pdlLabels: {
    pdf: 'PDF',
    pwg_raster: 'PWG',
    urf: 'URF',
    pcl5: 'PCL 5',
    pcl6: 'PCL 6',
    postscript: 'PS',
    escpos: 'ESC/POS',
    zpl: 'ZPL',
    tspl: 'TSPL',
  },
  duplexLabels: {
    off: '1-sided',
    long_edge: 'Long-edge',
    short_edge: 'Short-edge',
  },
  marginLabels: {
    default: 'Default',
    minimal: 'Minimal',
    borderless: 'None',
  },
  colorLabels: {
    color: 'Color',
    grayscale: 'Gray',
    monochrome: '1-bit',
  },
  scaleLabels: {
    fit: 'Fit',
    fill: 'Fill',
    actual: 'Actual',
    custom: 'Custom',
  },
  ditherLabels: {
    threshold: 'Threshold',
    floyd_steinberg: 'Floyd-Steinberg',
    atkinson: 'Atkinson',
    ordered: 'Ordered 4×4',
  },
};

export function getTranslations(locale: Locale): Translations {
  return locale === 'ar' ? AR : EN;
}
