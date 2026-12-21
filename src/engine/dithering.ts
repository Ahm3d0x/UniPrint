import type { ColorMode, DitheringAlgorithm, ImageAdjustments } from './types';

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function clampByte(value: number): number {
  if (value < 0) return 0;
  if (value > 255) return 255;
  return Math.round(value);
}

/**
 * Applies brightness, contrast, auto-enhance histogram stretch, optional sharpening,
 * color mode conversion, and dithering on an RGBA pixel buffer (mutating a copy).
 */
export function processImageBuffer(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  colorMode: ColorMode,
  dithering: DitheringAlgorithm,
  adjustments: ImageAdjustments,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const pixelCount = width * height;

  // Contrast factor formula (standard -100..100 mapping)
  const contrastScaled = adjustments.contrast * 2.55;
  const contrastFactor = (259 * (contrastScaled + 255)) / (255 * (259 - contrastScaled));
  const brightnessOffset = adjustments.brightness * 1.6;

  // Optional auto-enhance percentile min/max luminance stretch
  let minLum = 0;
  let maxLum = 255;
  if (adjustments.autoEnhanced && pixelCount > 0) {
    let low = 255;
    let high = 0;
    const step = Math.max(1, Math.floor(pixelCount / 4096));
    for (let p = 0; p < pixelCount; p += step) {
      const i = p * 4;
      const lum = 0.299 * src[i] + 0.587 * src[i + 1] + 0.114 * src[i + 2];
      if (lum < low) low = lum;
      if (lum > high) high = lum;
    }
    if (high - low > 16) {
      minLum = low;
      maxLum = high;
    }
  }
  const stretchRange = maxLum - minLum;

  // Step 1: Tone adjustments
  for (let i = 0; i < src.length; i += 4) {
    let r = src[i];
    let g = src[i + 1];
    let b = src[i + 2];

    if (adjustments.autoEnhanced && stretchRange > 0) {
      r = ((r - minLum) / stretchRange) * 255;
      g = ((g - minLum) / stretchRange) * 255;
      b = ((b - minLum) / stretchRange) * 255;
    }

    if (adjustments.contrast !== 0) {
      r = contrastFactor * (r - 128) + 128;
      g = contrastFactor * (g - 128) + 128;
      b = contrastFactor * (b - 128) + 128;
    }

    if (adjustments.brightness !== 0) {
      r += brightnessOffset;
      g += brightnessOffset;
      b += brightnessOffset;
    }

    out[i] = clampByte(r);
    out[i + 1] = clampByte(g);
    out[i + 2] = clampByte(b);
    out[i + 3] = src[i + 3];
  }

  // Step 2: Lightweight 3x3 unsharp kernel when sharpness > 0
  if (adjustments.sharpness > 0 && width >= 3 && height >= 3) {
    const amount = (adjustments.sharpness / 100) * 0.9;
    const base = new Uint8ClampedArray(out);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = (y * width + x) * 4;
        const up = ((y - 1) * width + x) * 4;
        const down = ((y + 1) * width + x) * 4;
        const left = (y * width + (x - 1)) * 4;
        const right = (y * width + (x + 1)) * 4;
        for (let c = 0; c < 3; c++) {
          const lap = base[idx + c] * 4 - base[up + c] - base[down + c] - base[left + c] - base[right + c];
          out[idx + c] = clampByte(base[idx + c] + lap * amount);
        }
      }
    }
  }

  if (colorMode === 'color') {
    return out;
  }

  // Step 3: Grayscale conversion
  const gray = new Float32Array(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    const i = p * 4;
    const lum = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2];
    gray[p] = lum;
    if (colorMode === 'grayscale') {
      const v = clampByte(lum);
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
    }
  }

  if (colorMode === 'grayscale') {
    return out;
  }

  // Step 4: 1-bit monochrome dithering
  if (dithering === 'threshold') {
    for (let p = 0; p < pixelCount; p++) {
      const v = gray[p] >= 128 ? 255 : 0;
      const i = p * 4;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
    }
  } else if (dithering === 'ordered') {
    for (let y = 0; y < height; y++) {
      const row = BAYER_4X4[y & 3];
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const threshold = ((row[x & 3] + 0.5) / 16) * 255;
        const v = gray[p] >= threshold ? 255 : 0;
        const i = p * 4;
        out[i] = v;
        out[i + 1] = v;
        out[i + 2] = v;
      }
    }
  } else if (dithering === 'floyd_steinberg') {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const oldVal = gray[p];
        const newVal = oldVal >= 128 ? 255 : 0;
        const err = oldVal - newVal;
        const i = p * 4;
        out[i] = newVal;
        out[i + 1] = newVal;
        out[i + 2] = newVal;

        if (x + 1 < width) gray[p + 1] += err * (7 / 16);
        if (y + 1 < height) {
          if (x > 0) gray[p + width - 1] += err * (3 / 16);
          gray[p + width] += err * (5 / 16);
          if (x + 1 < width) gray[p + width + 1] += err * (1 / 16);
        }
      }
    }
  } else {
    // Atkinson dithering preserves crisp highlights and detail for thermal printers.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        const oldVal = gray[p];
        const newVal = oldVal >= 128 ? 255 : 0;
        const err = (oldVal - newVal) / 8;
        const i = p * 4;
        out[i] = newVal;
        out[i + 1] = newVal;
        out[i + 2] = newVal;

        if (x + 1 < width) gray[p + 1] += err;
        if (x + 2 < width) gray[p + 2] += err;
        if (y + 1 < height) {
          if (x > 0) gray[p + width - 1] += err;
          gray[p + width] += err;
          if (x + 1 < width) gray[p + width + 1] += err;
        }
        if (y + 2 < height) {
          gray[p + width * 2] += err;
        }
      }
    }
  }

  return out;
}
