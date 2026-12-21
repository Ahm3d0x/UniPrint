import type { NUpCount, PrintSettings } from './types';

export interface ParsedPageRange {
  pages: number[];
  error: string | null;
}

/**
 * Parses a page range expression like "1-3, 5" against a document's total page count.
 * Empty input selects all pages.
 */
export function parsePageRange(input: string, totalPages: number): ParsedPageRange {
  const safeTotal = Math.max(1, Math.floor(totalPages));
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      pages: Array.from({ length: safeTotal }, (_, i) => i + 1),
      error: null,
    };
  }

  const selected = new Set<number>();
  const tokens = trimmed.split(',').map((t) => t.trim()).filter(Boolean);

  for (const token of tokens) {
    if (token.includes('-')) {
      const parts = token.split('-').map((p) => p.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        return { pages: [], error: `Invalid range "${token}". Use format like 1-3, 5.` };
      }
      const start = Number(parts[0]);
      const end = Number(parts[1]);
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1) {
        return { pages: [], error: `Range "${token}" must use positive whole numbers.` };
      }
      if (start > end) {
        return { pages: [], error: `Range start cannot exceed end in "${token}".` };
      }
      if (end > safeTotal) {
        return {
          pages: [],
          error: `Page ${end} exceeds document length (${safeTotal}).`,
        };
      }
      for (let p = start; p <= end; p++) selected.add(p);
    } else {
      const page = Number(token);
      if (!Number.isInteger(page) || page < 1) {
        return { pages: [], error: `Invalid page number "${token}".` };
      }
      if (page > safeTotal) {
        return {
          pages: [],
          error: `Page ${page} exceeds document length (${safeTotal}).`,
        };
      }
      selected.add(page);
    }
  }

  const pages = Array.from(selected).sort((a, b) => a - b);
  return { pages, error: pages.length > 0 ? null : 'Select at least one page.' };
}

export function getNUpGrid(nUp: NUpCount): { cols: number; rows: number } {
  switch (nUp) {
    case 2:
      return { cols: 2, rows: 1 };
    case 4:
      return { cols: 2, rows: 2 };
    case 6:
      return { cols: 3, rows: 2 };
    case 9:
      return { cols: 3, rows: 3 };
    default:
      return { cols: 1, rows: 1 };
  }
}

export function calculateSheetCount(selectedPageCount: number, nUp: NUpCount, copies: number): number {
  const safePages = Math.max(0, selectedPageCount);
  const safeCopies = Math.max(1, Math.floor(copies));
  const sheetsPerCopy = Math.ceil(safePages / nUp);
  return sheetsPerCopy * safeCopies;
}

export interface SpoolEstimate {
  bytesTotal: number;
  chunkCount: number;
  chunkSizeBytes: number;
}

/**
 * Estimates chunked spool payload size in bytes for UI feedback and transfer simulation.
 */
export function estimateSpoolPayload(
  selectedPageCount: number,
  settings: PrintSettings,
  isNativePdfPassthrough: boolean,
): SpoolEstimate {
  const chunkSizeBytes = 64 * 1024; // 64 KB chunks
  let bytesPerPage: number;

  if (isNativePdfPassthrough) {
    bytesPerPage = 148 * 1024;
  } else {
    const dpiScale = Math.pow(settings.dpi / 300, 1.4);
    const baseBytes =
      settings.colorMode === 'monochrome'
        ? 46 * 1024
        : settings.colorMode === 'grayscale'
          ? 210 * 1024
          : 540 * 1024;
    bytesPerPage = Math.round(baseBytes * dpiScale);
  }

  const sheets = calculateSheetCount(selectedPageCount, settings.nUp, settings.copies);
  const bytesTotal = Math.max(chunkSizeBytes, sheets * bytesPerPage);
  const chunkCount = Math.max(1, Math.ceil(bytesTotal / chunkSizeBytes));
  return { bytesTotal, chunkCount, chunkSizeBytes };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateIpOrHost(host: string): boolean {
  const trimmed = host.trim();
  if (!trimmed) return false;
  const ipv4Regex = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
  // Dotted numeric strings must be valid IPv4 addresses, not fall through to hostname regex.
  if (/^\d+(\.\d+)*$/.test(trimmed)) {
    return ipv4Regex.test(trimmed);
  }
  const hostRegex = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
  return hostRegex.test(trimmed);
}
