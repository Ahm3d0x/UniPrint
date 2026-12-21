import { useEffect, useRef, useState } from 'react';
import { processImageBuffer } from '../engine/dithering';
import { renderSyntheticPageCanvas } from '../engine/documentRenderer';
import { getNUpGrid } from '../engine/pageRange';
import {
  PAPER_DIMENSIONS,
  type PrintDocument,
  type PrintDocumentPage,
  type PrintSettings,
} from '../engine/types';

interface LivePreviewCanvasProps {
  document: PrintDocument;
  settings: PrintSettings;
  selectedPages: number[];
  sheetIndex: number; // 0-based index of the displayed sheet
}

const imageCache = new Map<string, HTMLImageElement>();

function loadImage(url: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(url);
  if (cached && cached.complete) return Promise.resolve(cached);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = (err) => reject(err);
    img.src = url;
  });
}

async function resolvePageSource(page: PrintDocumentPage): Promise<HTMLCanvasElement | HTMLImageElement> {
  if ((page.sourceType === 'image_url' || page.sourceType === 'uploaded_file') && page.dataUrl) {
    return loadImage(page.dataUrl);
  }
  return renderSyntheticPageCanvas(page);
}

export function LivePreviewCanvas({
  document,
  settings,
  selectedPages,
  sheetIndex,
}: LivePreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [renderCount, setRenderCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const basePaper =
      settings.paperSize === 'custom'
        ? { widthMm: Math.max(40, settings.customWidthMm), heightMm: Math.max(40, settings.customHeightMm) }
        : PAPER_DIMENSIONS[settings.paperSize];

    const isLandscape = settings.orientation === 'landscape';
    const sheetWmm = isLandscape ? basePaper.heightMm : basePaper.widthMm;
    const sheetHmm = isLandscape ? basePaper.widthMm : basePaper.heightMm;

    // Fit paper sheet smoothly into a crisp high-res preview buffer
    const maxEdge = 680;
    const aspect = sheetWmm / sheetHmm;
    const canvasW = aspect >= 1 ? maxEdge : Math.round(maxEdge * aspect);
    const canvasH = aspect >= 1 ? Math.round(maxEdge / aspect) : maxEdge;

    canvas.width = canvasW;
    canvas.height = canvasH;

    // Fill crisp white paper stock
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Compute margins proportional to physical mm
    const marginMm =
      settings.margins === 'borderless' ? 0 : settings.margins === 'minimal' ? 4 : 12;
    const marginX = (marginMm / sheetWmm) * canvasW;
    const marginY = (marginMm / sheetHmm) * canvasH;
    const printableW = Math.max(20, canvasW - marginX * 2);
    const printableH = Math.max(20, canvasH - marginY * 2);

    // Faint dashed printable safe-area guide (preview aid)
    if (marginMm > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(marginX + 0.5, marginY + 0.5, printableW - 1, printableH - 1);
      ctx.restore();
    }

    const { cols, rows } = getNUpGrid(settings.nUp);
    const gap = settings.nUp > 1 ? 10 : 0;
    const cellW = (printableW - gap * (cols - 1)) / cols;
    const cellH = (printableH - gap * (rows - 1)) / rows;

    const startPageOffset = sheetIndex * settings.nUp;
    const slice = selectedPages.slice(startPageOffset, startPageOffset + settings.nUp);

    (async () => {
      try {
        setRenderError(null);
        for (let slot = 0; slot < slice.length; slot++) {
          const pageNum = slice[slot];
          const page = document.pages.find((p) => p.index === pageNum) || document.pages[0];
          if (!page) continue;
          const source = await resolvePageSource(page);
          if (cancelled) return;

          const col = slot % cols;
          const row = Math.floor(slot / cols);
          const cellX = marginX + col * (cellW + gap);
          const cellY = marginY + row * (cellH + gap);

          // Apply crop inset fractions to source dimensions
          const rawW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
          const rawH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
          const sx = Math.round(rawW * settings.adjustments.cropX);
          const sy = Math.round(rawH * settings.adjustments.cropY);
          const sw = Math.max(16, Math.round(rawW * settings.adjustments.cropW));
          const sh = Math.max(16, Math.round(rawH * settings.adjustments.cropH));

          // Clamp crop safely inside bounds
          const safeSx = Math.min(rawW - 16, Math.max(0, sx));
          const safeSy = Math.min(rawH - 16, Math.max(0, sy));
          const safeSw = Math.min(rawW - safeSx, sw);
          const safeSh = Math.min(rawH - safeSy, sh);

          const rotated90 = settings.rotation === 90 || settings.rotation === 270;
          const effW = rotated90 ? safeSh : safeSw;
          const effH = rotated90 ? safeSw : safeSh;

          // Compute destination size according to scaleMode
          let drawW = cellW;
          let drawH = cellH;
          const srcAspect = effW / effH;
          const cellAspect = cellW / cellH;

          if (settings.scaleMode === 'fit') {
            if (srcAspect > cellAspect) {
              drawW = cellW;
              drawH = cellW / srcAspect;
            } else {
              drawH = cellH;
              drawW = cellH * srcAspect;
            }
          } else if (settings.scaleMode === 'fill') {
            if (srcAspect > cellAspect) {
              drawH = cellH;
              drawW = cellH * srcAspect;
            } else {
              drawW = cellW;
              drawH = cellW / srcAspect;
            }
          } else if (settings.scaleMode === 'actual') {
            const scale = 0.72;
            drawW = Math.min(cellW * 1.4, effW * scale);
            drawH = Math.min(cellH * 1.4, effH * scale);
          } else {
            const factor = Math.max(0.2, Math.min(2.0, settings.customScalePct / 100));
            const baseW = srcAspect > cellAspect ? cellW : cellH * srcAspect;
            const baseH = srcAspect > cellAspect ? cellW / srcAspect : cellH;
            drawW = baseW * factor;
            drawH = baseH * factor;
          }

          // Render cell into offscreen raster for accurate pixel adjustments & dithering
          const off = window.document.createElement('canvas');
          const offW = Math.max(16, Math.round(cellW));
          const offH = Math.max(16, Math.round(cellH));
          off.width = offW;
          off.height = offH;
          const offCtx = off.getContext('2d');
          if (!offCtx) continue;

          offCtx.fillStyle = '#ffffff';
          offCtx.fillRect(0, 0, offW, offH);
          offCtx.save();
          offCtx.translate(offW / 2, offH / 2);
          if (settings.mirror) offCtx.scale(-1, 1);
          offCtx.rotate((settings.rotation * Math.PI) / 180);
          const targetW = rotated90 ? drawH : drawW;
          const targetH = rotated90 ? drawW : drawH;
          offCtx.drawImage(
            source,
            safeSx,
            safeSy,
            safeSw,
            safeSh,
            -targetW / 2,
            -targetH / 2,
            targetW,
            targetH,
          );
          offCtx.restore();

          // Apply real brightness/contrast/sharpness/grayscale/dithering pixel pipeline
          const imgData = offCtx.getImageData(0, 0, offW, offH);
          const processed = processImageBuffer(
            imgData.data,
            offW,
            offH,
            settings.colorMode,
            settings.dithering,
            settings.adjustments,
          );
          imgData.data.set(processed);
          offCtx.putImageData(imgData, 0, 0);

          ctx.drawImage(off, cellX, cellY, cellW, cellH);

          // Draw subtle hairline cell frame for multi-page N-up grids
          if (settings.nUp > 1) {
            ctx.strokeStyle = 'rgba(15, 23, 42, 0.2)';
            ctx.lineWidth = 1;
            ctx.strokeRect(cellX + 0.5, cellY + 0.5, cellW - 1, cellH - 1);
          }
        }

        if (!cancelled) {
          setRenderCount((n) => n + 1);
        }
      } catch {
        if (!cancelled) {
          setRenderError('Preview asset could not be rendered.');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [document, settings, selectedPages, sheetIndex]);

  return (
    <div className="relative flex h-full w-full min-h-0 min-w-0 items-center justify-center p-2">
      {renderError ? (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-8 text-center text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/30 dark:text-rose-200">
          {renderError}
        </div>
      ) : (
        <div className="relative flex max-h-full max-w-full items-center justify-center rounded-md bg-white shadow-[0_12px_32px_rgba(15,23,42,0.14)] ring-1 ring-slate-200/90 dark:shadow-[0_20px_50px_rgba(0,0,0,0.65)] dark:ring-white/10">
          <canvas
            ref={canvasRef}
            data-testid="preview-canvas"
            data-render-count={renderCount}
            data-color-mode={settings.colorMode}
            data-dithering={settings.dithering}
            data-nup={settings.nUp}
            className="block max-h-[calc(100dvh-305px)] max-w-full rounded-sm object-contain md:max-h-[calc(100dvh-258px)]"
            aria-label={`Live print preview for ${document.name}, ${settings.orientation} ${settings.paperSize}, ${settings.colorMode} mode`}
          />
        </div>
      )}
    </div>
  );
}
