import type {
  ColorMode,
  DuplexMode,
  MediaType,
  PaperSizeId,
  PdlLanguage,
  PrinterCapabilities,
  PrinterProtocol,
} from './types';

export interface ParsedIeee1284 {
  manufacturer: string;
  model: string;
  commands: string[];
  serialNumber?: string;
  classType?: string;
  raw: string;
}

/**
 * Parses an IEEE 1284 Device ID string returned by USB control transfer or SNMP.
 * Example: "MFG:HP;MDL:LaserJet Pro M404dn;CMD:PCL,PCLXL,POSTSCRIPT,PDF,PJL;CLS:PRINTER;"
 */
export function parseIeee1284DeviceId(raw: string): ParsedIeee1284 {
  const fields: Record<string, string> = {};
  const parts = raw.split(';');
  for (const part of parts) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim().toUpperCase();
    const value = part.slice(idx + 1).trim();
    if (key && value) {
      fields[key] = value;
    }
  }

  const manufacturer = fields['MFG'] || fields['MANUFACTURER'] || 'Generic';
  const model = fields['MDL'] || fields['MODEL'] || 'Unknown Printer';
  const cmdString = fields['CMD'] || fields['COMMAND SET'] || '';
  const commands = cmdString
    .split(',')
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);

  return {
    manufacturer,
    model,
    commands,
    serialNumber: fields['SN'] || fields['SERN'],
    classType: fields['CLS'] || fields['CLASS'],
    raw,
  };
}

/**
 * Maps MIME document-format-supported tokens or IEEE 1284 CMD strings to canonical PDL identifiers.
 */
export function detectSupportedPdls(
  documentFormats: string[],
  ieeeCommands: string[] = [],
  protocol?: PrinterProtocol,
): PdlLanguage[] {
  const found = new Set<PdlLanguage>();

  const normFormats = documentFormats.map((f) => f.toLowerCase());
  const normCmds = ieeeCommands.map((c) => c.toUpperCase());

  if (normFormats.some((f) => f.includes('application/pdf')) || normCmds.includes('PDF')) {
    found.add('pdf');
  }
  if (normFormats.some((f) => f.includes('pwg-raster'))) {
    found.add('pwg_raster');
  }
  if (normFormats.some((f) => f.includes('image/urf') || f.includes('urf'))) {
    found.add('urf');
  }
  if (
    normCmds.some((c) => c === 'PCLXL' || c === 'PCL6' || c === 'PCL-XL') ||
    normFormats.some((f) => f.includes('pclxl'))
  ) {
    found.add('pcl6');
  }
  if (normCmds.some((c) => c === 'PCL' || c === 'PCL5' || c === 'PCL5E' || c === 'PCL5C')) {
    found.add('pcl5');
  }
  if (
    normCmds.some((c) => c === 'POSTSCRIPT' || c === 'PS' || c === 'PS3') ||
    normFormats.some((f) => f.includes('postscript'))
  ) {
    found.add('postscript');
  }
  if (normCmds.some((c) => c.includes('ESC/POS') || c === 'ESCPOS' || c === 'ESC')) {
    found.add('escpos');
  }
  if (normCmds.some((c) => c.includes('ZPL') || c === 'ZPL2' || c === 'ZPLII')) {
    found.add('zpl');
  }
  if (normCmds.some((c) => c.includes('TSPL') || c === 'TSPL2')) {
    found.add('tspl');
  }

  // Fallback heuristics based on transport protocol when printer reports no command tokens.
  if (found.size === 0) {
    if (protocol === 'bt_spp' || protocol === 'bt_ble') {
      found.add('escpos');
    } else if (protocol === 'ipp' || protocol === 'ipps') {
      found.add('pwg_raster');
    } else {
      found.add('pcl6');
      found.add('pcl5');
    }
  }

  return sortByPriorityChain(Array.from(found));
}

/**
 * Driverless auto fallback priority chain:
 * Priority 1: Direct PDF passthrough
 * Priority 2: PWG-Raster / Apple URF
 * Priority 3: PCL6 / PCL5 / PostScript
 * Priority 4: ESC/POS / ZPL / TSPL
 */
const PDL_PRIORITY_ORDER: PdlLanguage[] = [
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

export function sortByPriorityChain(pdls: PdlLanguage[]): PdlLanguage[] {
  const unique = Array.from(new Set(pdls));
  return unique.sort((a, b) => PDL_PRIORITY_ORDER.indexOf(a) - PDL_PRIORITY_ORDER.indexOf(b));
}

export function resolveBestPdl(
  supportedPdls: PdlLanguage[],
  overridePdl?: PdlLanguage | null,
): PdlLanguage {
  if (overridePdl) return overridePdl;
  const sorted = sortByPriorityChain(supportedPdls);
  return sorted[0] || 'pwg_raster';
}

export function buildCapabilitiesFromIeee1284(
  raw: string,
  protocol: PrinterProtocol,
): PrinterCapabilities {
  const parsed = parseIeee1284DeviceId(raw);
  const supportedPdl = detectSupportedPdls([], parsed.commands, protocol);
  const resolvedPdl = resolveBestPdl(supportedPdl);
  const isThermal = supportedPdl.includes('escpos');
  const isLabelPrinter = supportedPdl.includes('zpl') || supportedPdl.includes('tspl');

  const supportedPaperSizes: PaperSizeId[] = isThermal
    ? ['thermal_80', 'thermal_58', 'custom']
    : isLabelPrinter
      ? ['4x6', 'custom']
      : ['A4', 'Letter', 'Legal', 'A3', '4x6', 'custom'];

  const supportedColorModes: ColorMode[] =
    isThermal || isLabelPrinter ? ['monochrome'] : ['color', 'grayscale', 'monochrome'];

  const supportedDpi = isThermal ? [203, 180] : isLabelPrinter ? [203, 300] : [300, 600, 1200];

  const supportsDuplex =
    !isThermal && !isLabelPrinter && (supportedPdl.includes('pcl6') || supportedPdl.includes('postscript') || supportedPdl.includes('pdf'));

  const supportedDuplexModes: DuplexMode[] = supportsDuplex
    ? ['off', 'long_edge', 'short_edge']
    : ['off'];

  const mediaTypes: MediaType[] = isThermal || isLabelPrinter
    ? ['label', 'plain']
    : ['plain', 'matte', 'glossy', 'envelope'];

  return {
    documentFormatsSupported: isThermal
      ? ['application/vnd.escpos']
      : isLabelPrinter
        ? ['application/vnd.zebra-zpl']
        : ['application/octet-stream'],
    supportedPdl,
    resolvedPdl,
    resolutionPriorityChain: sortByPriorityChain(supportedPdl),
    supportedPaperSizes,
    supportedDpi,
    supportedColorModes,
    supportsDuplex,
    supportedDuplexModes,
    inputTrays: isThermal ? ['Thermal Roll'] : isLabelPrinter ? ['Label Roll'] : ['Auto Select', 'Tray 1', 'Manual Feed'],
    mediaTypes,
    maxCopies: isThermal || isLabelPrinter ? 99 : 999,
    isThermal,
    isLabelPrinter,
    source: 'ieee_1284',
    rawIeee1284: raw,
  };
}
