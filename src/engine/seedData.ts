import type { PrintDocument, PrintJob, PrintPreset, PrinterDevice } from './types';

// Keep legacy seeded IDs solely to purge previously cached demo records from IndexedDB once.
export const LEGACY_SEED_PRINTER_IDS = [
  'ipp-hp-m404dn',
  'ipp-epson-et8550',
  'bt-star-tsp100',
  'lan-brother-hl5200',
  'usb-zebra-zd421',
  'wfd-canon-pixma',
];

export const LEGACY_SEED_JOB_IDS = ['job-seed-completed', 'job-seed-failed'];

export const LEGACY_SEED_PRESET_IDS = [
  'preset-draft-bw-2up',
  'preset-glossy-photo',
  'preset-thermal-80mm',
];

export const SEED_PRINTERS: PrinterDevice[] = [];
export const DISCOVERABLE_EXTENDED_PRINTERS: PrinterDevice[] = [];
export const SEED_DOCUMENTS: PrintDocument[] = [];
export const SEED_PRESETS: PrintPreset[] = [];
export const SEED_JOBS: PrintJob[] = [];
