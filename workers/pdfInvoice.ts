import type { Order } from '../src/lib/commerce';

function sanitizePdfAscii(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    // Replace Taka glyph & non-ASCII symbols cleanly for built-in Type1 Helvetica PDF font
    .replace(/৳/g, 'BDT ')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();
  return s;
}

function escapePdfLiteral(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapLine(text: string, maxLen: number): string[] {
  const clean = sanitizePdfAscii(text);
  if (clean.length <= maxLen) return [clean];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w.slice(0, maxLen);
    } else if (current.length + 1 + w.length <= maxLen) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w.slice(0, maxLen);
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fmtBdt(amount: number): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `BDT ${num.toLocaleString('en-US')}`;
}

export function buildOrderInvoicePdfBytes(
  order: Order,
  brand?: {
    brandName?: string;
    contactPhone?: string;
    contactEmail?: string;
    contactAddress?: string;
  }
): Uint8Array {
  const brandName = sanitizePdfAscii(brand?.brandName || 'DP Fashion');
  const invoiceNumber = sanitizePdfAscii(order.invoiceNumber || `INV-${order.orderNumber}`);
  const orderDate = sanitizePdfAscii(
    order.createdAt ? new Date(order.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)
  );

  const ops: string[] = [];
  let y = 782;

  const drawText = (
    text: string,
    x: number,
    yPos: number,
    opts?: { font?: 'F1' | 'F2'; size?: number; r?: number; g?: number; b?: number }
  ) => {
    const font = opts?.font || 'F1';
    const size = opts?.size || 10;
    const r = opts?.r ?? 0.07;
    const g = opts?.g ?? 0.07;
    const b = opts?.b ?? 0.06;
    const safe = escapePdfLiteral(sanitizePdfAscii(text));
    ops.push(`BT /${font} ${size} Tf ${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg 1 0 0 1 ${x} ${yPos} Tm (${safe}) Tj ET`);
  };

  const drawRule = (yPos: number, width = 0.7, rgb: [number, number, number] = [0.78, 0.64, 0.36]) => {
    ops.push(`${rgb[0]} ${rgb[1]} ${rgb[2]} RG ${width} w 44 ${yPos} m 551 ${yPos} l S`);
  };

  // Header band
  ops.push(`0.07 0.07 0.06 rg 44 736 507 62 re f`);
  drawText(brandName, 58, 770, { font: 'F2', size: 17, r: 0.78, g: 0.64, b: 0.36 });
  drawText('OFFICIAL COMMERCIAL INVOICE', 58, 750, { font: 'F1', size: 9, r: 0.95, g: 0.93, b: 0.89 });
  drawText(`Invoice #: ${invoiceNumber}`, 360, 772, { font: 'F2', size: 10, r: 1, g: 1, b: 1 });
  drawText(`Order #: ${order.orderNumber}`, 360, 756, { font: 'F1', size: 9, r: 0.95, g: 0.93, b: 0.89 });
  drawText(`Date: ${orderDate}`, 360, 742, { font: 'F1', size: 9, r: 0.95, g: 0.93, b: 0.89 });

  y = 710;
  drawText('BILL & SHIP TO', 44, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  drawText('PAYMENT & FULFILLMENT', 320, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  y -= 16;

  drawText(order.customerName || 'Valued Guest', 44, y, { font: 'F2', size: 10 });
  drawText(`Order Status: ${String(order.status || 'pending').toUpperCase()}`, 320, y, { font: 'F2', size: 10 });
  y -= 14;

  drawText(`Phone: ${order.customerPhone || '-'}`, 44, y, { size: 9.5 });
  drawText(`Method: ${String(order.paymentMethod || 'cod').toUpperCase()}`, 320, y, { size: 9.5 });
  y -= 14;

  if (order.customerEmail) {
    drawText(`Email: ${order.customerEmail}`, 44, y, { size: 9.5 });
  }
  drawText(
    `Verification: ${String(order.paymentVerificationStatus || 'pending_cod').replace(/_/g, ' ').toUpperCase()}`,
    320,
    y,
    { size: 9.5 }
  );
  y -= 14;

  const addrLines = wrapLine(`${order.address}, ${order.city} (${order.shippingZone})`, 46);
  for (let i = 0; i < addrLines.length; i += 1) {
    drawText(addrLines[i], 44, y, { size: 9.5 });
    if (i === 0 && (order.paymentTxId || order.paymentReference)) {
      drawText(
        `Ref / TxID: ${order.paymentTxId || order.paymentReference}`,
        320,
        y,
        { size: 9.5 }
      );
    }
    y -= 14;
  }

  y -= 6;
  drawRule(y, 1);
  y -= 16;

  // Table header
  drawText('ITEM & VARIATION', 44, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  drawText('SKU', 320, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  drawText('QTY', 402, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  drawText('UNIT', 438, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  drawText('TOTAL', 500, y, { font: 'F2', size: 9, r: 0.56, g: 0.43, b: 0.17 });
  y -= 8;
  drawRule(y, 0.5, [0.8, 0.78, 0.72]);
  y -= 16;

  const items = Array.isArray(order.items) ? order.items : [];
  for (const item of items.slice(0, 18)) {
    const titleLines = wrapLine(item.titleEn || item.titleBn || 'Boutique Item', 44);
    const metaParts = [
      item.variantLabel,
      item.color ? `Color: ${item.color}` : '',
      item.size ? `Size: ${item.size}` : '',
    ].filter(Boolean);
    const metaText = metaParts.join(' | ');

    drawText(titleLines[0] || 'Boutique Item', 44, y, { font: 'F2', size: 9.5 });
    drawText(String(item.sku || '-').slice(0, 14), 320, y, { size: 8.5 });
    drawText(String(item.quantity || 1), 406, y, { size: 9.5 });
    drawText(fmtBdt(item.unitPriceBDT), 438, y, { size: 9 });
    drawText(fmtBdt(item.unitPriceBDT * item.quantity), 495, y, { font: 'F2', size: 9.5 });
    y -= 13;

    if (metaText) {
      drawText(metaText.slice(0, 56), 44, y, { size: 8.2, r: 0.35, g: 0.34, b: 0.31 });
      y -= 13;
    }

    drawRule(y + 4, 0.3, [0.9, 0.88, 0.84]);
    y -= 4;
    if (y < 140) break;
  }

  y -= 8;
  drawRule(y + 10, 0.8);

  const labelX = 355;
  const valX = 485;

  drawText('Subtotal:', labelX, y, { size: 9.5 });
  drawText(fmtBdt(order.subtotalBDT), valX, y, { size: 9.5 });
  y -= 15;

  if (order.discountBDT && order.discountBDT > 0) {
    drawText(`Discount${order.promoCode ? ` (${order.promoCode})` : ''}:`, labelX, y, { size: 9.5 });
    drawText(`-${fmtBdt(order.discountBDT)}`, valX, y, { size: 9.5 });
    y -= 15;
  }

  drawText('Delivery Charge:', labelX, y, { size: 9.5 });
  drawText(order.deliveryFeeBDT === 0 ? 'Complimentary' : fmtBdt(order.deliveryFeeBDT), valX, y, { size: 9.5 });
  y -= 18;

  drawRule(y + 12, 1);
  drawText('GRAND TOTAL:', labelX, y - 2, { font: 'F2', size: 11 });
  drawText(fmtBdt(order.totalBDT), valX, y - 2, { font: 'F2', size: 11, r: 0.56, g: 0.43, b: 0.17 });
  y -= 28;

  if (order.notes) {
    drawText(`Customer Note: ${String(order.notes).slice(0, 75)}`, 44, y, { size: 8.5, r: 0.35, g: 0.34, b: 0.31 });
    y -= 16;
  }

  // Footer
  const footerLine = [
    brandName,
    brand?.contactPhone || '+880 1700-000000',
    brand?.contactEmail || 'hello@dpfashion.example',
  ]
    .filter(Boolean)
    .join('  |  ');
  drawRule(66, 0.5, [0.85, 0.82, 0.75]);
  drawText(footerLine, 44, 52, { size: 8, r: 0.4, g: 0.38, b: 0.35 });
  drawText('Thank you for choosing DP Fashion — New Digital Point.', 44, 39, {
    size: 8.5,
    r: 0.56,
    g: 0.43,
    b: 0.17,
  });

  const streamContent = ops.join('\n');
  const encoder = new TextEncoder();
  const streamBytes = encoder.encode(streamContent);

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes.length} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).length);
    pdf += obj;
  }
  const xrefStart = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return encoder.encode(pdf);
}
