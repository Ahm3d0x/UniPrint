import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSheetCount,
  estimateSpoolPayload,
  formatBytes,
  getNUpGrid,
  parsePageRange,
  validateIpOrHost,
} from './pageRange';
import { DEFAULT_PRINT_SETTINGS } from './types';

test('parsePageRange handles empty, single, ranges, deduplication, and sorting', () => {
  assert.deepEqual(parsePageRange('', 4), { pages: [1, 2, 3, 4], error: null });
  assert.deepEqual(parsePageRange('4, 1-2, 2', 5), { pages: [1, 2, 4], error: null });
});

test('parsePageRange catches invalid and out-of-bounds input', () => {
  assert.ok(parsePageRange('3-1', 5).error);
  assert.ok(parsePageRange('1-9', 4).error);
  assert.ok(parsePageRange('abc', 4).error);
  assert.ok(parsePageRange('0', 4).error);
});

test('getNUpGrid and calculateSheetCount return accurate layouts', () => {
  assert.deepEqual(getNUpGrid(1), { cols: 1, rows: 1 });
  assert.deepEqual(getNUpGrid(2), { cols: 2, rows: 1 });
  assert.deepEqual(getNUpGrid(4), { cols: 2, rows: 2 });
  assert.deepEqual(getNUpGrid(6), { cols: 3, rows: 2 });
  assert.deepEqual(getNUpGrid(9), { cols: 3, rows: 3 });

  assert.equal(calculateSheetCount(5, 2, 1), 3);
  assert.equal(calculateSheetCount(5, 2, 3), 9);
});

test('estimateSpoolPayload returns valid chunk metrics and smaller mono payload', () => {
  const colorEst = estimateSpoolPayload(4, { ...DEFAULT_PRINT_SETTINGS, colorMode: 'color' }, false);
  const monoEst = estimateSpoolPayload(4, { ...DEFAULT_PRINT_SETTINGS, colorMode: 'monochrome' }, false);
  assert.ok(monoEst.bytesTotal < colorEst.bytesTotal);
  assert.ok(colorEst.chunkCount >= 1);
  assert.equal(formatBytes(1536), '1.5 KB');
});

test('validateIpOrHost accepts valid IPv4/hostnames and rejects malformed input', () => {
  assert.equal(validateIpOrHost('192.168.1.42'), true);
  assert.equal(validateIpOrHost('printer.local'), true);
  assert.equal(validateIpOrHost('999.1.1.1'), false);
  assert.equal(validateIpOrHost(''), false);
  assert.equal(validateIpOrHost('http://192.168.1.1'), false);
});
