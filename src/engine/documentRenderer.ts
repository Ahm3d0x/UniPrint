import type { PrintDocumentPage } from './types';

/**
 * Generates crisp offscreen document canvases for synthetic multi-page PDF invoices
 * and 80mm thermal POS receipts so the Print Studio preview behaves authentically.
 */
export function renderSyntheticPageCanvas(page: PrintDocumentPage): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = page.widthPx;
  canvas.height = page.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (page.sourceType === 'blank_page') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return canvas;
  }

  if (page.sourceType === 'synthetic_receipt') {
    drawReceipt(ctx, canvas.width, canvas.height);
  } else {
    drawInvoicePage(ctx, canvas.width, canvas.height, page.index, page.label);
  }
  return canvas;
}

function drawReceipt(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#fafaf9';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#111827';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px "JetBrains Mono", monospace';
  ctx.fillText('HARBOR ROASTERS', w / 2, 74);

  ctx.font = '18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#374151';
  ctx.fillText('418 Pier Avenue, Portland OR', w / 2, 108);
  ctx.fillText('Order #1084  ·  20 Dec 2026  21:42', w / 2, 138);

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(42, 168);
  ctx.lineTo(w - 42, 168);
  ctx.stroke();
  ctx.setLineDash([]);

  const items: Array<[string, string]> = [
    ['1× Single Origin Pour-Over', '$6.50'],
    ['2× Cardamom Morning Bun', '$11.00'],
    ['1× Ethiopia Yirgacheffe 250g', '$19.00'],
    ['1× Oat Milk Cortado', '$5.25'],
  ];

  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = '20px "JetBrains Mono", monospace';
  let y = 224;
  for (const [label, price] of items) {
    ctx.textAlign = 'left';
    ctx.fillText(label, 42, y);
    ctx.textAlign = 'right';
    ctx.fillText(price, w - 42, y);
    y += 48;
  }

  ctx.strokeStyle = '#111827';
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(42, y + 10);
  ctx.lineTo(w - 42, y + 10);
  ctx.stroke();
  ctx.setLineDash([]);

  y += 58;
  ctx.font = '20px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('Subtotal', 42, y);
  ctx.textAlign = 'right';
  ctx.fillText('$41.75', w - 42, y);

  y += 40;
  ctx.textAlign = 'left';
  ctx.fillText('Tax (0%)', 42, y);
  ctx.textAlign = 'right';
  ctx.fillText('$0.00', w - 42, y);

  y += 54;
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL', 42, y);
  ctx.textAlign = 'right';
  ctx.fillText('$41.75', w - 42, y);

  // Draw deterministic barcode bars for thermal dithering test
  y += 78;
  const barStart = 78;
  const barWidth = w - 156;
  const barHeight = 96;
  let x = barStart;
  let seed = 1084;
  ctx.fillStyle = '#111827';
  while (x < barStart + barWidth - 6) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const width = 2 + (seed % 5);
    const draw = (seed >> 3) % 2 === 0;
    if (draw) {
      ctx.fillRect(x, y, width, barHeight);
    }
    x += width + 2;
  }

  ctx.textAlign = 'center';
  ctx.font = '18px "JetBrains Mono", monospace';
  ctx.fillText('001084 202612 9024', w / 2, y + barHeight + 34);

  ctx.font = '16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#4b5563';
  ctx.fillText('Printed driverless via ESC/POS', w / 2, h - 64);
}

function drawInvoicePage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pageIndex: number,
  label: string,
) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Subtle top bar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(56, 56, w - 112, 6);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.font = 'bold 30px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('NORTHWEST FIELD SYSTEMS', 56, 114);

  ctx.font = '15px "Plus Jakarta Sans", sans-serif';
  ctx.fillStyle = '#64748b';
  ctx.fillText(`Q4 Service Invoice · INV-2026-0418 · ${label}`, 56, 144);

  ctx.textAlign = 'right';
  ctx.font = 'bold 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#0284c7';
  ctx.fillText(`PAGE ${pageIndex} / 4`, w - 56, 114);

  // Divider
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(56, 174);
  ctx.lineTo(w - 56, 174);
  ctx.stroke();

  if (pageIndex === 1) {
    // Summary boxes
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(56, 204, 320, 118);
    ctx.fillRect(w - 376, 204, 320, 118);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('BILLED TO', 78, 236);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 17px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('Cascade Logistics Co.', 78, 266);
    ctx.font = '14px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.fillText('2200 Dockside Way, Seattle WA', 78, 292);

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('AMOUNT DUE', w - 354, 236);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.fillText('$4,860.00', w - 354, 282);
    ctx.font = '13px "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#0284c7';
    ctx.fillText('Net 30 · Due Jan 19, 2027', w - 354, 306);
  }

  // Table header
  const tableY = pageIndex === 1 ? 372 : 224;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(56, tableY, w - 112, 42);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ITEM DESCRIPTION', 74, tableY + 26);
  ctx.textAlign = 'right';
  ctx.fillText('QTY', w - 210, tableY + 26);
  ctx.fillText('AMOUNT', w - 74, tableY + 26);

  const rowSets: Array<Array<[string, string, string]>> = [
    [
      ['IPP Everywhere Print Server Audit', '1', '$1,250.00'],
      ['Zebra ZD421 Thermal Printhead Calibration', '4', '$840.00'],
      ['Wi-Fi Direct Field Tablet Provisioning', '6', '$1,470.00'],
      ['USB OTG Industrial Harness Kit', '10', '$650.00'],
      ['SNMP Fleet Diagnostics & Report', '1', '$650.00'],
    ],
    [
      ['High-Duty Roller Kit (M404dn)', '2', '$310.00'],
      ['Label Media Roll 4×6 Direct Thermal', '12', '$288.00'],
      ['80mm BPA-Free Receipt Stock (Case)', '4', '$220.00'],
      ['Shielded USB-C Host Adapter', '8', '$192.00'],
    ],
    [
      ['Color Density Target — ΔE < 1.8', 'Pass', 'Verified'],
      ['Grayscale Ramp 16-Step Linearity', 'Pass', 'Verified'],
      ['Duplex Long-Edge Registration Offset', '0.4 mm', 'Nominal'],
      ['Thermal Darkness Level Setting', '14 / 30', 'Balanced'],
    ],
    [
      ['Warranty Period (Labor & Parts)', '12 mo', 'Included'],
      ['Remote Firmware Escalation Window', '24 hr', 'Active'],
      ['On-Site Replacement SLA', '48 hr', 'Standard'],
    ],
  ];

  const rows = rowSets[(pageIndex - 1) % rowSets.length];
  let y = tableY + 42;
  rows.forEach(([desc, qty, amt], idx) => {
    ctx.fillStyle = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(56, y, w - 112, 56);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(56, y + 56);
    ctx.lineTo(w - 56, y + 56);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'left';
    ctx.font = '15px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(desc, 74, y + 34);

    ctx.textAlign = 'right';
    ctx.font = '15px "JetBrains Mono", monospace';
    ctx.fillStyle = '#475569';
    ctx.fillText(qty, w - 210, y + 34);
    ctx.fillStyle = '#0f172a';
    ctx.fillText(amt, w - 74, y + 34);
    y += 56;
  });

  // Graphic proof bars / accent block
  y += 56;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(56, y, w - 112, 160);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 14px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('CMYK Proofing Swatch & Halftone Check', 78, y + 38);

  const swatches = ['#0f172a', '#0284c7', '#e11d48', '#eab308', '#64748b', '#94a3b8', '#cbd5e1'];
  swatches.forEach((hex, idx) => {
    ctx.fillStyle = hex;
    ctx.fillRect(78 + idx * 88, y + 60, 74, 62);
  });

  // Footer
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(56, h - 86);
  ctx.lineTo(w - 56, h - 86);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748b';
  ctx.font = '13px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('UniPrint Driverless PDF Passthrough Proof Sheet', 56, h - 54);
  ctx.textAlign = 'right';
  ctx.font = '13px "JetBrains Mono", monospace';
  ctx.fillText(`SHEET ${pageIndex} OF 4`, w - 56, h - 54);
}
