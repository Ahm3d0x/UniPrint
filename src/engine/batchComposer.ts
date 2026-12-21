import type { DocumentKind, PrintDocument, PrintDocumentPage } from './types';

export interface BatchSummary {
  itemCount: number;
  pageCount: number;
  totalBytes: number;
  blankCount: number;
  imageCount: number;
  pdfCount: number;
  receiptCount: number;
  distinctKinds: DocumentKind[];
}

export function createBlankPageDocument(id = `doc-blank-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label = 'Blank Page'): PrintDocument {
  return {
    id,
    name: label,
    mimeType: 'application/x-blank-page',
    kind: 'blank',
    sizeBytes: 0,
    pageCount: 1,
    createdAt: Date.now(),
    nativePdfPassthrough: false,
    pages: [
      {
        index: 1,
        label,
        widthPx: 794,
        heightPx: 1123,
        sourceType: 'blank_page',
        originName: label,
        originKind: 'blank',
      },
    ],
  };
}

export function reorderBatchItems<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function summarizeBatch(items: PrintDocument[]): BatchSummary {
  let pageCount = 0;
  let totalBytes = 0;
  let blankCount = 0;
  let imageCount = 0;
  let pdfCount = 0;
  let receiptCount = 0;
  const kindSet = new Set<DocumentKind>();

  for (const item of items) {
    pageCount += item.pages.length || item.pageCount;
    totalBytes += item.sizeBytes;
    kindSet.add(item.kind);
    if (item.kind === 'blank') blankCount += 1;
    else if (item.kind === 'image') imageCount += 1;
    else if (item.kind === 'pdf') pdfCount += 1;
    else receiptCount += 1;
  }

  return {
    itemCount: items.length,
    pageCount,
    totalBytes,
    blankCount,
    imageCount,
    pdfCount,
    receiptCount,
    distinctKinds: Array.from(kindSet),
  };
}

export function buildCombinedDocument(
  items: PrintDocument[],
  fallbackName = 'Print Batch',
): PrintDocument {
  if (items.length === 0) {
    return createBlankPageDocument('batch-empty', fallbackName);
  }

  if (items.length === 1) {
    const single = items[0];
    return {
      ...single,
      pages: single.pages.map((p, idx) => ({
        ...p,
        index: idx + 1,
        originName: p.originName || single.name,
        originKind: p.originKind || single.kind,
      })),
    };
  }

  const combinedPages: PrintDocumentPage[] = [];
  let totalBytes = 0;
  const kinds = new Set<DocumentKind>();

  for (const item of items) {
    totalBytes += item.sizeBytes;
    kinds.add(item.kind);
    for (const page of item.pages) {
      combinedPages.push({
        ...page,
        index: combinedPages.length + 1,
        originName: item.name,
        originKind: item.kind,
      });
    }
  }

  const kind: DocumentKind = kinds.size === 1 ? Array.from(kinds)[0] : 'mixed';
  const batchName = `${fallbackName} (${items.length})`;

  return {
    id: `batch-${items.map((i) => i.id).join('+')}`,
    name: batchName,
    mimeType: kind === 'pdf' ? 'application/pdf' : 'multipart/mixed',
    kind,
    sizeBytes: totalBytes,
    pageCount: combinedPages.length,
    pages: combinedPages,
    createdAt: Date.now(),
    nativePdfPassthrough: kind === 'pdf' && items.every((i) => i.nativePdfPassthrough),
  };
}
