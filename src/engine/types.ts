export type DiscoveryMethod =
  | 'mdns'
  | 'lan_scan'
  | 'manual'
  | 'wifi_direct'
  | 'bluetooth_spp'
  | 'bluetooth_ble'
  | 'usb_otg';

export type PrinterProtocol =
  | 'ipp'
  | 'ipps'
  | 'raw_9100'
  | 'lpd_515'
  | 'usb_bulk'
  | 'bt_spp'
  | 'bt_ble';

export type PdlLanguage =
  | 'pdf'
  | 'pwg_raster'
  | 'urf'
  | 'pcl5'
  | 'pcl6'
  | 'postscript'
  | 'escpos'
  | 'zpl'
  | 'tspl';

export type PrinterStatusCode =
  | 'ready'
  | 'printing'
  | 'low_ink'
  | 'out_of_paper'
  | 'paper_jam'
  | 'cover_open'
  | 'offline'
  | 'unknown';

export type PaperSizeId =
  | 'A4'
  | 'A3'
  | 'Letter'
  | 'Legal'
  | '4x6'
  | 'thermal_58'
  | 'thermal_80'
  | 'custom';

export type Orientation = 'portrait' | 'landscape';
export type MarginPreset = 'default' | 'minimal' | 'borderless';
export type ScaleMode = 'fit' | 'fill' | 'actual' | 'custom';
export type NUpCount = 1 | 2 | 4 | 6 | 9;
export type RotationDeg = 0 | 90 | 180 | 270;
export type ColorMode = 'color' | 'grayscale' | 'monochrome';
export type DitheringAlgorithm = 'threshold' | 'floyd_steinberg' | 'atkinson' | 'ordered';
export type MediaType = 'plain' | 'glossy' | 'matte' | 'envelope' | 'label';
export type DuplexMode = 'off' | 'long_edge' | 'short_edge';

export interface PaperDimensionMm {
  id: PaperSizeId;
  label: string;
  widthMm: number;
  heightMm: number;
}

export interface PrinterCapabilities {
  documentFormatsSupported: string[];
  supportedPdl: PdlLanguage[];
  resolvedPdl: PdlLanguage;
  resolutionPriorityChain: PdlLanguage[];
  supportedPaperSizes: PaperSizeId[];
  supportedDpi: number[];
  supportedColorModes: ColorMode[];
  supportsDuplex: boolean;
  supportedDuplexModes: DuplexMode[];
  inputTrays: string[];
  mediaTypes: MediaType[];
  maxCopies: number;
  isThermal: boolean;
  isLabelPrinter: boolean;
  source: 'ipp_attributes' | 'ieee_1284' | 'snmp_mib' | 'protocol_default';
  rawIeee1284?: string;
}

export interface PrinterSupplyLevel {
  name: string;
  colorHex: string;
  percent: number;
}

export interface PrinterDevice {
  id: string;
  name: string;
  manufacturer: string;
  model: string;
  discoveryMethod: DiscoveryMethod;
  protocol: PrinterProtocol;
  host?: string;
  port?: number;
  resourcePath?: string;
  usbVendorId?: number;
  usbProductId?: number;
  usbInterfaceClass?: number;
  bluetoothAddress?: string;
  latencyMs?: number;
  status: PrinterStatusCode;
  statusMessage?: string;
  supplies?: PrinterSupplyLevel[];
  isStarred: boolean;
  lastSeenAt: number;
  capabilities: PrinterCapabilities;
  overridePdl?: PdlLanguage | null;
  overrideProtocol?: PrinterProtocol | null;
}

export interface ImageAdjustments {
  brightness: number; // -100 to 100
  contrast: number; // -100 to 100
  sharpness: number; // 0 to 100
  autoEnhanced: boolean;
  cropX: number; // 0 to 0.4 inset fraction
  cropY: number; // 0 to 0.4 inset fraction
  cropW: number; // 0.2 to 1.0 fraction
  cropH: number; // 0.2 to 1.0 fraction
}

export interface PrintSettings {
  paperSize: PaperSizeId;
  customWidthMm: number;
  customHeightMm: number;
  orientation: Orientation;
  margins: MarginPreset;
  scaleMode: ScaleMode;
  customScalePct: number;
  nUp: NUpCount;
  pageRange: string;
  rotation: RotationDeg;
  mirror: boolean;
  colorMode: ColorMode;
  dithering: DitheringAlgorithm;
  dpi: number;
  mediaType: MediaType;
  copies: number;
  collate: boolean;
  duplex: DuplexMode;
  inputTray: string;
  adjustments: ImageAdjustments;
}

export interface PrintPreset {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  isBuiltIn?: boolean;
  settings: PrintSettings;
}

export type DocumentKind = 'pdf' | 'image' | 'receipt' | 'text' | 'blank' | 'mixed';

export interface PrintDocumentPage {
  index: number; // 1-based
  label: string;
  widthPx: number;
  heightPx: number;
  sourceType:
    | 'image_url'
    | 'synthetic_invoice'
    | 'synthetic_receipt'
    | 'uploaded_file'
    | 'native_pdf_page'
    | 'blank_page';
  dataUrl?: string;
  nativeFilePath?: string;
  pdfPageIndex?: number; // 0-based index inside nativeFilePath PDF
  originName?: string;
  originKind?: DocumentKind;
}

export interface PrintDocument {
  id: string;
  name: string;
  mimeType: string;
  kind: DocumentKind;
  sizeBytes: number;
  pageCount: number;
  pages: PrintDocumentPage[];
  createdAt: number;
  nativePdfPassthrough: boolean;
  nativeFilePath?: string;
  note?: string;
}

export type PrintJobStatus =
  | 'queued'
  | 'printing'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface PrintJob {
  id: string;
  documentId: string;
  documentName: string;
  documentKind: DocumentKind;
  printerId: string;
  printerName: string;
  protocol: PrinterProtocol;
  pdlUsed: PdlLanguage;
  settingsSnapshot: PrintSettings;
  status: PrintJobStatus;
  totalPages: number;
  pagesSent: number;
  totalSheets: number;
  bytesTotal: number;
  bytesSent: number;
  chunkCount: number;
  chunksSent: number;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  errorReason?: string;
  retryCount: number;
}

export interface HandshakeResult {
  reachable: boolean;
  latencyMs: number;
  host: string;
  port: number;
  protocol: PrinterProtocol;
  banner?: string;
  error?: string;
}

export interface DiscoveryEvent {
  type: 'device' | 'progress' | 'complete';
  method?: DiscoveryMethod;
  progressPct?: number;
  device?: PrinterDevice;
  message?: string;
}

export const PAPER_DIMENSIONS: Record<Exclude<PaperSizeId, 'custom'>, PaperDimensionMm> = {
  A4: { id: 'A4', label: 'A4 (210 × 297 mm)', widthMm: 210, heightMm: 297 },
  A3: { id: 'A3', label: 'A3 (297 × 420 mm)', widthMm: 297, heightMm: 420 },
  Letter: { id: 'Letter', label: 'Letter (216 × 279 mm)', widthMm: 215.9, heightMm: 279.4 },
  Legal: { id: 'Legal', label: 'Legal (216 × 356 mm)', widthMm: 215.9, heightMm: 355.6 },
  '4x6': { id: '4x6', label: '4×6 Photo (102 × 152 mm)', widthMm: 101.6, heightMm: 152.4 },
  thermal_58: { id: 'thermal_58', label: '58 mm Thermal Roll', widthMm: 58, heightMm: 160 },
  thermal_80: { id: 'thermal_80', label: '80 mm Thermal Roll', widthMm: 80, heightMm: 180 },
};

export const DEFAULT_IMAGE_ADJUSTMENTS: ImageAdjustments = {
  brightness: 0,
  contrast: 0,
  sharpness: 0,
  autoEnhanced: false,
  cropX: 0,
  cropY: 0,
  cropW: 1,
  cropH: 1,
};

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  paperSize: 'A4',
  customWidthMm: 210,
  customHeightMm: 297,
  orientation: 'portrait',
  margins: 'default',
  scaleMode: 'fit',
  customScalePct: 100,
  nUp: 1,
  pageRange: '',
  rotation: 0,
  mirror: false,
  colorMode: 'color',
  dithering: 'floyd_steinberg',
  dpi: 300,
  mediaType: 'plain',
  copies: 1,
  collate: true,
  duplex: 'off',
  inputTray: 'Auto Select',
  adjustments: { ...DEFAULT_IMAGE_ADJUSTMENTS },
};

export const PDL_LABELS: Record<PdlLanguage, string> = {
  pdf: 'PDF Direct',
  pwg_raster: 'PWG-Raster',
  urf: 'Apple URF',
  pcl5: 'PCL 5',
  pcl6: 'PCL 6 (PCL-XL)',
  postscript: 'PostScript L3',
  escpos: 'ESC/POS',
  zpl: 'Zebra ZPL',
  tspl: 'TSPL',
};

export const PROTOCOL_LABELS: Record<PrinterProtocol, string> = {
  ipp: 'IPP (631)',
  ipps: 'IPPS TLS (631)',
  raw_9100: 'RAW JetDirect (9100)',
  lpd_515: 'LPD (515)',
  usb_bulk: 'USB OTG Bulk',
  bt_spp: 'Bluetooth SPP',
  bt_ble: 'Bluetooth LE',
};

export const DISCOVERY_LABELS: Record<DiscoveryMethod, string> = {
  mdns: 'mDNS / DNS-SD',
  lan_scan: 'Subnet Scan',
  manual: 'Manual IP',
  wifi_direct: 'Wi-Fi Direct',
  bluetooth_spp: 'Bluetooth SPP',
  bluetooth_ble: 'Bluetooth LE',
  usb_otg: 'USB OTG',
};
