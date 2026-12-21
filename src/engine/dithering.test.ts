import test from 'node:test';
import assert from 'node:assert/strict';
import { processImageBuffer } from './dithering';
import { DEFAULT_IMAGE_ADJUSTMENTS } from './types';

function makeGradientRgba(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = Math.round((x / Math.max(1, width - 1)) * 255);
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = Math.round(v * 0.8);
      data[i + 2] = Math.round(v * 0.5);
      data[i + 3] = 255;
    }
  }
  return data;
}

test('grayscale conversion sets R=G=B across all pixels', () => {
  const src = makeGradientRgba(8, 4);
  const out = processImageBuffer(src, 8, 4, 'grayscale', 'threshold', DEFAULT_IMAGE_ADJUSTMENTS);
  for (let i = 0; i < out.length; i += 4) {
    assert.equal(out[i], out[i + 1]);
    assert.equal(out[i + 1], out[i + 2]);
    assert.equal(out[i + 3], 255);
  }
});

test('all 4 dithering algorithms produce strict 1-bit black/white values', () => {
  const src = makeGradientRgba(16, 8);
  const algorithms = ['threshold', 'floyd_steinberg', 'atkinson', 'ordered'] as const;
  for (const algo of algorithms) {
    const out = processImageBuffer(src, 16, 8, 'monochrome', algo, DEFAULT_IMAGE_ADJUSTMENTS);
    for (let i = 0; i < out.length; i += 4) {
      assert.ok(out[i] === 0 || out[i] === 255, `${algo} emitted non-binary value ${out[i]}`);
      assert.equal(out[i], out[i + 1]);
      assert.equal(out[i + 1], out[i + 2]);
    }
  }
});

test('brightness increase raises midtone values in color mode', () => {
  const src = new Uint8ClampedArray([100, 100, 100, 255, 100, 100, 100, 255]);
  const out = processImageBuffer(src, 2, 1, 'color', 'threshold', {
    ...DEFAULT_IMAGE_ADJUSTMENTS,
    brightness: 30,
  });
  assert.ok(out[0] > 100);
});
