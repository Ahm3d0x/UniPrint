import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCombinedDocument,
  createBlankPageDocument,
  reorderBatchItems,
  summarizeBatch,
} from './batchComposer.ts';
import type { PrintDocument } from './types.ts';

const sampleImage: PrintDocument = {
  id: 'img-1',
  name: 'photo.jpg',
  mimeType: 'image/jpeg',
  kind: 'image',
  sizeBytes: 1200,
  pageCount: 1,
  createdAt: 1,
  nativePdfPassthrough: false,
  pages: [
    {
      index: 1,
      label: 'Photo',
      widthPx: 800,
      heightPx: 600,
      sourceType: 'image_url',
      dataUrl: 'data:image/jpeg;base64,abc',
    },
  ],
};

const samplePdf: PrintDocument = {
  id: 'pdf-1',
  name: 'invoice.pdf',
  mimeType: 'application/pdf',
  kind: 'pdf',
  sizeBytes: 2400,
  pageCount: 2,
  createdAt: 2,
  nativePdfPassthrough: true,
  pages: [
    { index: 1, label: 'P1', widthPx: 794, heightPx: 1123, sourceType: 'synthetic_invoice' },
    { index: 2, label: 'P2', widthPx: 794, heightPx: 1123, sourceType: 'synthetic_invoice' },
  ],
};

test('createBlankPageDocument creates a single white blank page', () => {
  const blank = createBlankPageDocument('b1', 'Blank');
  assert.equal(blank.kind, 'blank');
  assert.equal(blank.pageCount, 1);
  assert.equal(blank.sizeBytes, 0);
  assert.equal(blank.pages[0].sourceType, 'blank_page');
  assert.equal(blank.nativePdfPassthrough, false);
});

test('reorderBatchItems moves items immutably and ignores out-of-bounds indices', () => {
  const arr = ['a', 'b', 'c', 'd'];
  assert.deepEqual(reorderBatchItems(arr, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorderBatchItems(arr, 3, 1), ['a', 'd', 'b', 'c']);
  assert.deepEqual(reorderBatchItems(arr, -1, 2), arr);
  assert.deepEqual(reorderBatchItems(arr, 1, 9), arr);
  assert.deepEqual(arr, ['a', 'b', 'c', 'd']);
});

test('buildCombinedDocument flattens mixed documents and blank pages with sequential indices', () => {
  const blank = createBlankPageDocument('b1', 'Blank');
  const combined = buildCombinedDocument([sampleImage, blank, samplePdf], 'Batch');

  assert.equal(combined.kind, 'mixed');
  assert.equal(combined.pageCount, 4);
  assert.equal(combined.sizeBytes, 3600);
  assert.equal(combined.nativePdfPassthrough, false);
  assert.deepEqual(
    combined.pages.map((p) => p.index),
    [1, 2, 3, 4],
  );
  assert.equal(combined.pages[0].originName, 'photo.jpg');
  assert.equal(combined.pages[1].sourceType, 'blank_page');
  assert.equal(combined.pages[2].originName, 'invoice.pdf');
  assert.equal(combined.pages[3].originName, 'invoice.pdf');
});

test('buildCombinedDocument preserves native PDF passthrough when all items are PDFs', () => {
  const combined = buildCombinedDocument([samplePdf, { ...samplePdf, id: 'pdf-2' }], 'PDFs');
  assert.equal(combined.kind, 'pdf');
  assert.equal(combined.nativePdfPassthrough, true);
  assert.equal(combined.pageCount, 4);
});

test('summarizeBatch counts types, total pages, and bytes accurately', () => {
  const blank = createBlankPageDocument('b1', 'Blank');
  const summary = summarizeBatch([sampleImage, blank, samplePdf]);
  assert.equal(summary.itemCount, 3);
  assert.equal(summary.pageCount, 4);
  assert.equal(summary.totalBytes, 3600);
  assert.equal(summary.imageCount, 1);
  assert.equal(summary.blankCount, 1);
  assert.equal(summary.pdfCount, 1);
  assert.equal(summary.receiptCount, 0);
});
