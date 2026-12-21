import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCapabilitiesFromIeee1284,
  detectSupportedPdls,
  parseIeee1284DeviceId,
  resolveBestPdl,
  sortByPriorityChain,
} from './pdlResolver';

test('parseIeee1284DeviceId parses HP LaserJet fields cleanly', () => {
  const raw = 'MFG:HP;MDL:LaserJet Pro M404dn;CMD:PCL,PCLXL,POSTSCRIPT,PDF,PJL;CLS:PRINTER;SN:VNB3R12345;';
  const parsed = parseIeee1284DeviceId(raw);
  assert.equal(parsed.manufacturer, 'HP');
  assert.equal(parsed.model, 'LaserJet Pro M404dn');
  assert.deepEqual(parsed.commands, ['PCL', 'PCLXL', 'POSTSCRIPT', 'PDF', 'PJL']);
  assert.equal(parsed.serialNumber, 'VNB3R12345');
  assert.equal(parsed.classType, 'PRINTER');
});

test('sortByPriorityChain enforces PDF > PWG > URF > PCL6 > PCL5 > PS > ESC/POS > ZPL', () => {
  const ordered = sortByPriorityChain(['zpl', 'pcl5', 'escpos', 'urf', 'pdf', 'pcl6', 'pwg_raster']);
  assert.deepEqual(ordered, ['pdf', 'pwg_raster', 'urf', 'pcl6', 'pcl5', 'escpos', 'zpl']);
});

test('detectSupportedPdls resolves IPP MIME types and fallback heuristics', () => {
  const ipp = detectSupportedPdls(['image/urf', 'image/pwg-raster', 'application/pdf'], [], 'ipp');
  assert.equal(ipp[0], 'pdf');
  const btFallback = detectSupportedPdls([], [], 'bt_spp');
  assert.deepEqual(btFallback, ['escpos']);
});

test('resolveBestPdl respects manual override over auto-detected chain', () => {
  assert.equal(resolveBestPdl(['pdf', 'pcl6'], null), 'pdf');
  assert.equal(resolveBestPdl(['pdf', 'pcl6'], 'pcl5'), 'pcl5');
});

test('buildCapabilitiesFromIeee1284 configures thermal and label profiles accurately', () => {
  const thermal = buildCapabilitiesFromIeee1284('MFG:Epson;MDL:TM-T88VI;CMD:ESC/POS;CLS:PRINTER;', 'bt_spp');
  assert.equal(thermal.isThermal, true);
  assert.equal(thermal.resolvedPdl, 'escpos');
  assert.deepEqual(thermal.supportedColorModes, ['monochrome']);
  assert.equal(thermal.supportsDuplex, false);

  const label = buildCapabilitiesFromIeee1284('MFG:Zebra;MDL:ZD421;CMD:ZPL,TSPL;CLS:PRINTER;', 'usb_bulk');
  assert.equal(label.isLabelPrinter, true);
  assert.equal(label.resolvedPdl, 'zpl');
  assert.deepEqual(label.supportedPaperSizes, ['4x6', 'custom']);
});
