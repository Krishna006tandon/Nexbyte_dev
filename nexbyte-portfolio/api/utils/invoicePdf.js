const zlib = require('zlib');
const { buildCenteredBrandCrestInvoiceHtml, LOGO_DATA_URI } = require('./invoiceTemplate');

const escapePdfText = (text) =>
  String(text ?? '')
    .replace(/[•]/g, '-')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const formatAsciiMoney = (num) =>
  Number(num || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatDisplayDate = (value, fallback = 'N/A') => {
  if (!value) return fallback;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

const wrapLines = (text, maxChars = 62) => {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

/**
 * Decode an 8-bit indexed-palette PNG data URI into a zlib-compressed RGB stream
 * suitable for embedding directly as a PDF /XObject /Image.
 */
let cachedLogoPdfStream = null;
function getLogoPdfXObjectData() {
  if (cachedLogoPdfStream !== undefined && cachedLogoPdfStream !== null) {
    return cachedLogoPdfStream;
  }
  try {
    const b64 = String(LOGO_DATA_URI || '').split(',')[1];
    if (!b64) return null;
    const png = Buffer.from(b64, 'base64');
    if (png.length < 24 || png.toString('ascii', 1, 4) !== 'PNG') return null;

    let offset = 8;
    let width = 0;
    let height = 0;
    let colorType = 0;
    let plte = null;
    let trns = null;
    const idatChunks = [];

    while (offset + 8 <= png.length) {
      const length = png.readUInt32BE(offset);
      const type = png.toString('ascii', offset + 4, offset + 8);
      const dataStart = offset + 8;
      const dataEnd = dataStart + length;
      if (dataEnd > png.length) break;
      const chunk = png.subarray(dataStart, dataEnd);

      if (type === 'IHDR') {
        width = chunk.readUInt32BE(0);
        height = chunk.readUInt32BE(4);
        colorType = chunk[9];
      } else if (type === 'PLTE') {
        plte = chunk;
      } else if (type === 'tRNS') {
        trns = chunk;
      } else if (type === 'IDAT') {
        idatChunks.push(chunk);
      } else if (type === 'IEND') {
        break;
      }
      offset = dataEnd + 4;
    }

    if (colorType !== 3 || !plte || idatChunks.length === 0 || !width || !height) {
      return null;
    }

    const raw = zlib.inflateSync(Buffer.concat(idatChunks));
    const stride = width + 1;
    const prevRow = Buffer.alloc(width, 0);
    const currRow = Buffer.alloc(width, 0);
    const rgb = Buffer.alloc(width * height * 3);

    const paethPredictor = (a, b, c) => {
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      if (pa <= pb && pa <= pc) return a;
      if (pb <= pc) return b;
      return c;
    };

    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * stride;
      const filterType = raw[rowOffset];
      for (let x = 0; x < width; x += 1) {
        const xByte = raw[rowOffset + 1 + x];
        const a = x > 0 ? currRow[x - 1] : 0;
        const b = prevRow[x];
        const c = x > 0 ? prevRow[x - 1] : 0;
        let recon = xByte;
        if (filterType === 1) recon = (xByte + a) & 0xff;
        else if (filterType === 2) recon = (xByte + b) & 0xff;
        else if (filterType === 3) recon = (xByte + ((a + b) >> 1)) & 0xff;
        else if (filterType === 4) recon = (xByte + paethPredictor(a, b, c)) & 0xff;
        currRow[x] = recon;

        const pIdx = recon * 3;
        const r = plte[pIdx] ?? 255;
        const g = plte[pIdx + 1] ?? 255;
        const bl = plte[pIdx + 2] ?? 255;
        const alpha = trns && recon < trns.length ? trns[recon] / 255 : 1;
        const outIdx = (y * width + x) * 3;
        rgb[outIdx] = Math.round(r * alpha + 255 * (1 - alpha));
        rgb[outIdx + 1] = Math.round(g * alpha + 255 * (1 - alpha));
        rgb[outIdx + 2] = Math.round(bl * alpha + 255 * (1 - alpha));
      }
      currRow.copy(prevRow);
    }

    cachedLogoPdfStream = {
      width,
      height,
      compressed: zlib.deflateSync(rgb),
    };
    return cachedLogoPdfStream;
  } catch (err) {
    console.warn('Logo PNG embed failed in fallback PDF:', err.message);
    return null;
  }
}

function estimateTextWidth(text, size, bold = false) {
  const factor = bold ? 0.565 : 0.52;
  let w = 0;
  for (const ch of String(text || '')) {
    if ('iIl1.,|! '.includes(ch)) w += size * 0.28;
    else if ('MW@%'.includes(ch)) w += size * 0.84;
    else if (ch >= 'A' && ch <= 'Z') w += size * (factor + 0.11);
    else if (ch >= '0' && ch <= '9') w += size * (bold ? 0.57 : 0.556);
    else w += size * factor;
  }
  return w;
}

/**
 * Draws rounded-rectangle PDF path operators.
 */
function roundedRectOps(x, y, w, h, r, { fillRgb = null, strokeRgb = null, lineWidth = 0.75 } = {}) {
  const k = 0.5522847498;
  const c = r * k;
  const x2 = x + w;
  const y2 = y + h;
  const path = [
    `${x + r} ${y} m`,
    `${x2 - r} ${y} l`,
    `${x2 - r + c} ${y} ${x2} ${y + r - c} ${x2} ${y + r} c`,
    `${x2} ${y2 - r} l`,
    `${x2} ${y2 - r + c} ${x2 - r + c} ${y2} ${x2 - r} ${y2} c`,
    `${x + r} ${y2} l`,
    `${x + r - c} ${y2} ${x} ${y2 - r + c} ${x} ${y2 - r} c`,
    `${x} ${y + r} l`,
    `${x} ${y + r - c} ${x + r - c} ${y} ${x + r} ${y} c`,
  ].join(' ');
  const prefix = [];
  if (fillRgb) prefix.push(`${fillRgb} rg`);
  if (strokeRgb) prefix.push(`${strokeRgb} RG ${lineWidth} w`);
  const paintOp = fillRgb && strokeRgb ? 'B' : fillRgb ? 'f' : 'S';
  return `${prefix.join(' ')} ${path} ${paintOp}`;
}

/**
 * Draws vector ₹ glyph at (x, baselineY) matching font height `size`.
 */
function rupeeGlyphOps(x, baselineY, size, rgb = '0.06 0.09 0.16') {
  const w = size * 0.56;
  const h = size * 0.72;
  const topY = baselineY + h;
  const midY = baselineY + h * 0.66;
  const curveY = baselineY + h * 0.34;
  const stroke = Math.max(0.6, size * 0.085).toFixed(2);
  return [
    `q ${rgb} RG ${stroke} w 1 J 1 j`,
    `${x.toFixed(2)} ${topY.toFixed(2)} m ${(x + w).toFixed(2)} ${topY.toFixed(2)} l S`,
    `${x.toFixed(2)} ${midY.toFixed(2)} m ${(x + w).toFixed(2)} ${midY.toFixed(2)} l S`,
    `${(x + w * 0.12).toFixed(2)} ${topY.toFixed(2)} m ${(x + w * 0.62).toFixed(2)} ${topY.toFixed(2)} ${(x + w * 0.62).toFixed(2)} ${curveY.toFixed(2)} ${(x + w * 0.08).toFixed(2)} ${curveY.toFixed(2)} c S`,
    `${(x + w * 0.1).toFixed(2)} ${curveY.toFixed(2)} m ${(x + w * 0.66).toFixed(2)} ${baselineY.toFixed(2)} l S Q`,
  ].join('\n');
}

/**
 * Pure-Node zero-dependency PDF 1.4 Centered Brand Crest invoice generator
 * matching the browser html2pdf Centered Brand Crest layout with embedded PNG logo.
 */
function buildFallbackInvoicePdfBuffer({ bill = {}, client = {}, projectName = '', items = null }) {
  const resolvedProject =
    projectName ||
    bill?.project?.projectName ||
    client?.projectName ||
    client?.project ||
    'Nexbyte Core Project';

  const rawStatus = String(bill.status || 'Unpaid').trim();
  const isExplicitUnpaid = rawStatus.toLowerCase() === 'unpaid';

  const totalAmount = Number(bill.amount || 0);
  const totalPaid = isExplicitUnpaid ? 0 : Number(bill.paidAmount || 0);
  const currentPaid = isExplicitUnpaid
    ? 0
    : bill.currentPaid !== undefined && bill.currentPaid !== null
      ? Number(bill.currentPaid || 0)
      : totalPaid;
  const remainingAmount = Math.max(totalAmount - totalPaid, 0);

  const issueDate = formatDisplayDate(bill.billDate || new Date());
  const dueDate = formatDisplayDate(bill.dueDate);
  let statusText = rawStatus;
  if (!isExplicitUnpaid && totalAmount > 0 && remainingAmount <= 0) {
    statusText = 'Paid';
  } else if (totalPaid > 0 && remainingAmount > 0 && isExplicitUnpaid) {
    statusText = 'Partially Paid';
  }
  const statusLower = statusText.toLowerCase();

  let statusFill = '0.996 0.949 0.949';
  let statusStroke = '0.996 0.792 0.792';
  let statusTextRgb = '0.725 0.110 0.110';
  if (statusLower === 'paid') {
    statusFill = '0.925 0.992 0.961';
    statusStroke = '0.655 0.953 0.816';
    statusTextRgb = '0.016 0.471 0.341';
  } else if (statusLower.includes('partial') || statusLower.includes('pending')) {
    statusFill = '1.000 0.984 0.922';
    statusStroke = '0.992 0.902 0.541';
    statusTextRgb = '0.706 0.325 0.035';
  }

  const lineItems =
    Array.isArray(items) && items.length > 0
      ? items
      : Array.isArray(bill.items) && bill.items.length > 0
        ? bill.items
        : [
            {
              description: bill.description || `${resolvedProject} - Milestone / Service Billing`,
              amount: totalAmount,
            },
          ];

  const logoData = getLogoPdfXObjectData();
  const pageWidth = 612;
  const marginX = 44;
  const contentRight = pageWidth - marginX;
  const ops = [];

  const drawText = (x, y, text, { font = 'F1', size = 10, color = '0.06 0.09 0.16' } = {}) => {
    ops.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(text)}) Tj ET`);
  };
  const drawRightText = (rightX, y, text, { font = 'F1', size = 10, color = '0.06 0.09 0.16' } = {}) => {
    const w = estimateTextWidth(text, size, font === 'F2');
    drawText(rightX - w, y, text, { font, size, color });
  };
  const drawRightMoney = (rightX, y, amount, { font = 'F2', size = 10, color = '0.06 0.09 0.16' } = {}) => {
    const numStr = formatAsciiMoney(amount);
    const numW = estimateTextWidth(numStr, size, font === 'F2');
    const glyphW = size * 0.64;
    const totalW = glyphW + numW;
    const startX = rightX - totalW;
    ops.push(rupeeGlyphOps(startX, y, size, color));
    drawText(startX + glyphW, y, numStr, { font, size, color });
  };
  const drawLine = (x1, y1, x2, y2, width = 0.75, color = '0.886 0.910 0.941') => {
    ops.push(`${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };

  // Top Header: Flanking lines + Centered Logo Image
  const logoDrawH = 48;
  const logoDrawW = logoData ? (logoData.width / logoData.height) * logoDrawH : 78;
  const logoX = (pageWidth - logoDrawW) / 2;
  const logoY = 716;
  drawLine(marginX, 740, logoX - 16, 740, 0.75, '0.886 0.910 0.941');
  drawLine(logoX + logoDrawW + 16, 740, contentRight, 740, 0.75, '0.886 0.910 0.941');

  if (logoData) {
    ops.push(`q ${logoDrawW.toFixed(2)} 0 0 ${logoDrawH.toFixed(2)} ${logoX.toFixed(2)} ${logoY.toFixed(2)} cm /Im1 Do Q`);
  } else {
    drawText((pageWidth - estimateTextWidth('NEXBYTE - CORE', 16, true)) / 2, 734, 'NEXBYTE - CORE', {
      font: 'F2',
      size: 16,
      color: '0.12 0.13 0.14',
    });
  }

  // Project Name centered below crest
  const projUpper = resolvedProject.toUpperCase();
  const projW = estimateTextWidth(projUpper, 9.5, false);
  drawText((pageWidth - projW) / 2, 696, projUpper, {
    font: 'F2',
    size: 9.5,
    color: '0.278 0.333 0.412',
  });

  // Official Invoice | ID | Status Pill centered row
  const invoiceNo = bill._id ? String(bill._id) : 'DRAFT';
  const labelLeft = 'OFFICIAL INVOICE';
  const badgeLabel = statusText.toUpperCase();
  const labelLeftW = estimateTextWidth(labelLeft, 9.5, true);
  const invNoW = estimateTextWidth(invoiceNo, 9, true);
  const badgeW = estimateTextWidth(badgeLabel, 8, true) + 20;
  const rowTotalW = labelLeftW + 18 + invNoW + 16 + badgeW;
  const rowStartX = (pageWidth - rowTotalW) / 2;

  drawText(rowStartX, 672, labelLeft, { font: 'F2', size: 9.5, color: '0.059 0.090 0.165' });
  drawLine(rowStartX + labelLeftW + 9, 669, rowStartX + labelLeftW + 9, 681, 0.75, '0.796 0.835 0.882');
  drawText(rowStartX + labelLeftW + 18, 672, invoiceNo, { font: 'F2', size: 9, color: '0.200 0.255 0.333' });

  const pillX = rowStartX + labelLeftW + 18 + invNoW + 14;
  ops.push(roundedRectOps(pillX, 667, badgeW, 17, 8.5, { fillRgb: statusFill, strokeRgb: statusStroke, lineWidth: 0.75 }));
  drawText(pillX + 10, 672.5, badgeLabel, { font: 'F2', size: 8, color: statusTextRgb });

  const vendorLine = 'Trade Name: Nexbyte Core | Proprietor: Krishna Ashutosh Tandon | PAN: CGXPT4349G';
  const vendorW = estimateTextWidth(vendorLine, 7.5, false);
  drawText(Math.max(marginX, (pageWidth - vendorW) / 2), 655, vendorLine, {
    size: 7.5,
    color: '0.278 0.333 0.412',
  });

  const vendorAddress =
    process.env.VENDOR_ADDRESS ||
    'Address: Near Old Power House, P.H. Nagar, Raghuveer Ward, Bagad Khidki Road, Chandrapur, Maharashtra - 442401';
  const vendorAddrW = estimateTextWidth(vendorAddress, 7.2, false);
  drawText(Math.max(marginX, (pageWidth - vendorAddrW) / 2), 643, vendorAddress, {
    size: 7.2,
    color: '0.392 0.455 0.545',
  });

  drawLine(marginX, 633, contentRight, 633, 0.75, '0.886 0.910 0.941');

  // Billed To & Project Logistics Split
  drawText(marginX, 619, 'BILLED TO', { font: 'F2', size: 7.5, color: '0.392 0.455 0.545' });
  drawText(marginX, 601, client?.clientName || client?.name || 'N/A', { font: 'F2', size: 11, color: '0.059 0.090 0.165' });
  const contactLine = [client?.contactPerson, client?.email].filter(Boolean).join(' - ');
  if (contactLine) {
    drawText(marginX, 585, contactLine, { size: 9.5, color: '0.200 0.255 0.333' });
  }
  if (client?.billingAddress) {
    drawText(marginX, 570, client.billingAddress, { size: 8.5, color: '0.392 0.455 0.545' });
  }

  drawRightText(contentRight, 619, 'PROJECT & LOGISTICS', { font: 'F2', size: 7.5, color: '0.392 0.455 0.545' });
  drawRightText(contentRight, 601, resolvedProject, { font: 'F2', size: 10, color: '0.059 0.090 0.165' });
  drawRightText(contentRight, 585, `Issued: ${issueDate}`, { size: 9.5, color: '0.200 0.255 0.333' });
  drawRightText(contentRight, 570, `Due Date: ${dueDate}`, { size: 9.5, color: '0.200 0.255 0.333' });

  drawLine(marginX, 554, contentRight, 554, 0.75, '0.886 0.910 0.941');

  // Itemized Rounded Table
  const tableTop = 532;
  const maxItemsToRender = lineItems.slice(0, 8);
  const rowHeights = maxItemsToRender.map((it) => Math.max(1, wrapLines(it.description || 'Service Deliverable', 54).length) * 14 + 14);
  const headerH = 26;
  const bodyH = rowHeights.reduce((a, b) => a + b, 0);
  const tableH = headerH + bodyH;
  const tableBottom = tableTop - tableH;

  // Rounded outer table container + header strip
  ops.push(roundedRectOps(marginX, tableBottom, contentRight - marginX, tableH, 8, { fillRgb: '1 1 1', strokeRgb: '0.886 0.910 0.941', lineWidth: 0.75 }));
  ops.push(roundedRectOps(marginX, tableTop - headerH, contentRight - marginX, headerH, 6, { fillRgb: '0.973 0.980 0.988', strokeRgb: '0.886 0.910 0.941', lineWidth: 0.75 }));

  drawText(marginX + 12, tableTop - 16, 'ITEM', { font: 'F2', size: 8, color: '0.278 0.333 0.412' });
  drawText(marginX + 54, tableTop - 16, 'DESCRIPTION', { font: 'F2', size: 8, color: '0.278 0.333 0.412' });
  drawRightText(contentRight - 14, tableTop - 16, 'AMOUNT', { font: 'F2', size: 8, color: '0.278 0.333 0.412' });

  let cursorY = tableTop - headerH;
  maxItemsToRender.forEach((item, idx) => {
    const descLines = wrapLines(item.description || 'Service Deliverable', 54);
    const rh = rowHeights[idx];
    const rowTextY = cursorY - 17;
    drawText(marginX + 12, rowTextY, String(idx + 1).padStart(2, '0'), { font: 'F2', size: 9, color: '0.392 0.455 0.545' });
    descLines.forEach((line, lIdx) => {
      drawText(marginX + 54, rowTextY - lIdx * 13, line, { font: 'F2', size: 9.5, color: '0.059 0.090 0.165' });
    });
    drawRightMoney(contentRight - 14, rowTextY, item.amount || 0, { font: 'F2', size: 9.5, color: '0.059 0.090 0.165' });
    cursorY -= rh;
    if (idx < maxItemsToRender.length - 1) {
      drawLine(marginX, cursorY, contentRight, cursorY, 0.5, '0.945 0.961 0.976');
    }
  });

  // Payment Breakdown Summary (Right Aligned)
  const summaryTop = tableBottom - 26;
  const sumLeftX = 326;
  drawLine(sumLeftX, summaryTop, contentRight, summaryTop, 0.75, '0.796 0.835 0.882');

  drawText(sumLeftX, summaryTop - 18, 'Total Bill', { size: 9.5, color: '0.278 0.333 0.412' });
  drawRightMoney(contentRight, summaryTop - 18, totalAmount, { font: 'F2', size: 9.5, color: '0.059 0.090 0.165' });

  drawText(sumLeftX, summaryTop - 36, 'Current Paid', { size: 9.5, color: '0.278 0.333 0.412' });
  drawRightMoney(contentRight, summaryTop - 36, currentPaid, { font: 'F2', size: 9.5, color: '0.008 0.518 0.780' });

  drawText(sumLeftX, summaryTop - 54, 'Total Paid', { size: 9.5, color: '0.278 0.333 0.412' });
  drawRightMoney(contentRight, summaryTop - 54, totalPaid, { font: 'F2', size: 9.5, color: '0.020 0.588 0.412' });

  drawLine(sumLeftX, summaryTop - 66, contentRight, summaryTop - 66, 1.5, '0.059 0.090 0.165');

  drawText(sumLeftX, summaryTop - 86, 'Remaining Amount', { font: 'F2', size: 11.5, color: statusTextRgb });
  drawRightMoney(contentRight, summaryTop - 86, remainingAmount, { font: 'F2', size: 11.5, color: statusTextRgb });

  let footerY = summaryTop - 122;

  const paymentHistory = Array.isArray(bill.paymentHistory)
    ? bill.paymentHistory
    : Array.isArray(bill.payments)
      ? bill.payments
      : [];
  const futurePayments = Array.isArray(bill.futurePayments)
    ? bill.futurePayments
    : Array.isArray(bill.upcomingPayments)
      ? bill.upcomingPayments
      : [];

  const renderScheduleBox = (title, entries, accentColor) => {
    if (!entries || entries.length === 0) return;
    const rows = entries.slice(0, 4);
    const boxH = 28 + rows.length * 16;
    const boxBottom = footerY - boxH;
    ops.push(roundedRectOps(marginX, boxBottom, contentRight - marginX, boxH, 8, { fillRgb: '0.973 0.980 0.988', strokeRgb: '0.886 0.910 0.941', lineWidth: 0.75 }));
    drawText(marginX + 12, boxBottom + boxH - 16, title, { font: 'F2', size: 8, color: '0.278 0.333 0.412' });
    rows.forEach((entry, idx) => {
      const y = boxBottom + boxH - 32 - idx * 16;
      const dateStr = entry.date || entry.dueDate ? formatDisplayDate(entry.date || entry.dueDate) : '';
      const label = [entry.label || entry.description || `Payment ${idx + 1}`, dateStr].filter(Boolean).join(' - ');
      drawText(marginX + 12, y, label.slice(0, 58), { size: 8.5, color: '0.200 0.255 0.333' });
      drawRightMoney(contentRight - 12, y, Number(entry.amount || 0), { font: 'F2', size: 8.5, color: accentColor });
    });
    footerY = boxBottom - 16;
  };

  renderScheduleBox('PAYMENT HISTORY', paymentHistory, '0.020 0.588 0.412');
  renderScheduleBox('FUTURE / UPCOMING PAYMENTS', futurePayments, '0.200 0.255 0.333');

  if (bill.otherDetails) {
    const noteLines = wrapLines(bill.otherDetails, 74).slice(0, 3);
    const boxH = 26 + noteLines.length * 13;
    const boxBottom = footerY - boxH;
    ops.push(roundedRectOps(marginX, boxBottom, contentRight - marginX, boxH, 8, { fillRgb: '0.973 0.980 0.988', strokeRgb: '0.886 0.910 0.941', lineWidth: 0.75 }));
    const odLabel = 'OTHER DETAILS';
    drawText((pageWidth - estimateTextWidth(odLabel, 8, true)) / 2, boxBottom + boxH - 14, odLabel, {
      font: 'F2',
      size: 8,
      color: '0.278 0.333 0.412',
    });
    noteLines.forEach((nl, idx) => {
      drawText((pageWidth - estimateTextWidth(nl, 9, false)) / 2, boxBottom + boxH - 29 - idx * 13, nl, {
        size: 9,
        color: '0.392 0.455 0.545',
      });
    });
    footerY = boxBottom - 24;
  }

  const thanksText = 'Thank you for choosing Nexbyte Core!';
  drawText((pageWidth - estimateTextWidth(thanksText, 9, false)) / 2, Math.max(46, footerY), thanksText, {
    size: 9,
    color: '0.580 0.639 0.722',
  });

  const streamContent = ops.join('\n');
  const streamBuf = Buffer.from(streamContent, 'utf8');

  const parts = [];
  const offsets = [0];
  let bytePos = 0;
  const pushStr = (s) => {
    const b = Buffer.from(s, 'latin1');
    parts.push(b);
    bytePos += b.length;
  };
  const pushBuf = (b) => {
    parts.push(b);
    bytePos += b.length;
  };

  pushStr('%PDF-1.4\n');

  const addObj = (id, bodyFn) => {
    offsets[id] = bytePos;
    pushStr(`${id} 0 obj\n`);
    bodyFn();
    pushStr('\nendobj\n');
  };

  const xobjResource = logoData ? ' /XObject << /Im1 7 0 R >>' : '';
  addObj(1, () => pushStr('<< /Type /Catalog /Pages 2 0 R >>'));
  addObj(2, () => pushStr('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  addObj(3, () =>
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${xobjResource} >> /Contents 6 0 R >>`
    )
  );
  addObj(4, () => pushStr('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'));
  addObj(5, () => pushStr('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'));
  addObj(6, () => {
    pushStr(`<< /Length ${streamBuf.length} >>\nstream\n`);
    pushBuf(streamBuf);
    pushStr('\nendstream');
  });

  if (logoData) {
    addObj(7, () => {
      pushStr(
        `<< /Type /XObject /Subtype /Image /Width ${logoData.width} /Height ${logoData.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${logoData.compressed.length} >>\nstream\n`
      );
      pushBuf(logoData.compressed);
      pushStr('\nendstream');
    });
  }

  const objCount = logoData ? 8 : 7;
  const xrefStart = bytePos;
  pushStr(`xref\n0 ${objCount}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < objCount; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${objCount} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  return Buffer.concat(parts);
}

/**
 * Render the Centered Brand Crest invoice HTML into a PDF Buffer using Puppeteer
 * (or chrome-aws-lambda in serverless environments), automatically falling back
 * to a pure-Node Centered Brand Crest PDF generator if Chromium is unavailable.
 */
async function generateInvoicePdfBuffer({ bill, client, projectName, items }) {
  let browser = null;
  try {
    const html = buildCenteredBrandCrestInvoiceHtml({ bill, client, projectName, items });
    const puppeteer = require('puppeteer');

    let launchOptions = {
      headless: true,
      timeout: 12000,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    };

    if (process.env.AWS_LAMBDA_FUNCTION_VERSION || process.env.VERCEL) {
      try {
        const chromium = require('chrome-aws-lambda');
        const executablePath = await chromium.executablePath;
        if (executablePath) {
          launchOptions = {
            timeout: 12000,
            args: chromium.args,
            defaultViewport: chromium.defaultViewport,
            executablePath,
            headless: chromium.headless,
          };
        }
      } catch (chromiumErr) {
        console.warn('chrome-aws-lambda fallback unavailable:', chromiumErr.message);
      }
    }

    browser = await puppeteer.launch(launchOptions);
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 10000 });
    const pdfUint8 = await page.pdf({
      format: 'letter',
      printBackground: true,
      margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' },
    });
    const buffer = Buffer.from(pdfUint8);
    if (buffer.length > 0) return buffer;
  } catch (err) {
    console.warn('Puppeteer PDF generation failed, using pure-Node PDF fallback:', err.message);
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
  }

  return buildFallbackInvoicePdfBuffer({ bill, client, projectName, items });
}

module.exports = {
  generateInvoicePdfBuffer,
  buildFallbackInvoicePdfBuffer,
};
