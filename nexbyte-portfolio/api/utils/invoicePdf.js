const { buildCenteredBrandCrestInvoiceHtml, formatINR } = require('./invoiceTemplate');

const escapePdfText = (text) =>
  String(text ?? '')
    // Replace non-Latin-1 / rupee symbols with ASCII equivalents safe for built-in Type1 Helvetica
    .replace(/₹/g, 'INR ')
    .replace(/[—–]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const wrapLines = (text, maxChars = 76) => {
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
 * Pure-Node zero-dependency PDF 1.4 invoice generator used when headless Chromium
 * is unavailable (e.g. serverless environments like Vercel or missing Chrome binaries).
 */
function buildFallbackInvoicePdfBuffer({ bill = {}, client = {}, projectName = '', items = null }) {
  const resolvedProject =
    projectName ||
    bill?.project?.projectName ||
    client?.projectName ||
    client?.project ||
    'Nexbyte Core Project';

  const totalAmount = Number(bill.amount || 0);
  const totalPaid = Number(bill.paidAmount || 0);
  const currentPaid =
    bill.currentPaid !== undefined && bill.currentPaid !== null
      ? Number(bill.currentPaid || 0)
      : totalPaid;
  const remainingAmount = Math.max(totalAmount - totalPaid, 0);

  const issueDate = bill.billDate
    ? new Date(bill.billDate).toLocaleDateString('en-IN')
    : new Date().toLocaleDateString('en-IN');
  const dueDate = bill.dueDate
    ? new Date(bill.dueDate).toLocaleDateString('en-IN')
    : 'N/A';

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

  const ops = [];
  const drawText = (x, y, text, { font = 'F1', size = 10, color = '0.09 0.09 0.11' } = {}) => {
    ops.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm (${escapePdfText(text)}) Tj ET`);
  };
  const drawLine = (x1, y1, x2, y2, width = 0.75, color = '0.86 0.88 0.91') => {
    ops.push(`${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`);
  };
  const drawRect = (x, y, w, h, fill = '0.96 0.97 0.98', stroke = '0.86 0.88 0.91') => {
    ops.push(`${fill} rg ${stroke} RG 0.75 w ${x} ${y} ${w} ${h} re B`);
  };

  // Top Header (Centered Brand Crest style)
  drawText(220, 790, 'NEXBYTE - CORE', { font: 'F2', size: 18, color: '0.12 0.13 0.14' });
  drawText(195, 772, resolvedProject.toUpperCase(), { font: 'F1', size: 10, color: '0.37 0.38 0.40' });
  drawText(185, 752, `OFFICIAL INVOICE  |  ${bill._id ? String(bill._id) : 'DRAFT'}  |  ${bill.status || 'Unpaid'}`, {
    font: 'F2',
    size: 10,
    color: '0.09 0.09 0.11',
  });
  drawLine(45, 740, 550, 740, 1, '0.82 0.85 0.88');

  // Client & Invoice Meta Box
  drawRect(45, 650, 505, 78, '0.98 0.98 0.99');
  drawText(58, 712, 'BILLED TO', { font: 'F2', size: 8, color: '0.42 0.45 0.50' });
  drawText(58, 697, client?.clientName || client?.name || 'N/A', { font: 'F2', size: 11 });
  if (client?.contactPerson) {
    drawText(58, 683, `Attn: ${client.contactPerson}`, { size: 9, color: '0.30 0.33 0.38' });
  }
  if (client?.email) {
    drawText(58, 670, client.email, { size: 9, color: '0.30 0.33 0.38' });
  }

  drawText(340, 712, 'INVOICE DETAILS', { font: 'F2', size: 8, color: '0.42 0.45 0.50' });
  drawText(340, 697, `Issue Date: ${issueDate}`, { size: 9 });
  drawText(340, 683, `Due Date: ${dueDate}`, { size: 9 });
  drawText(340, 669, `Status: ${bill.status || 'Unpaid'}`, { font: 'F2', size: 9 });

  // Line items header
  let y = 620;
  drawRect(45, y - 4, 505, 20, '0.94 0.95 0.97');
  drawText(55, y + 2, '#', { font: 'F2', size: 9, color: '0.30 0.33 0.38' });
  drawText(85, y + 2, 'DESCRIPTION', { font: 'F2', size: 9, color: '0.30 0.33 0.38' });
  drawText(455, y + 2, 'AMOUNT', { font: 'F2', size: 9, color: '0.30 0.33 0.38' });
  y -= 24;

  for (let i = 0; i < lineItems.length && y > 220; i += 1) {
    const item = lineItems[i];
    const descLines = wrapLines(item.description || 'Service Deliverable', 60);
    drawText(55, y, String(i + 1).padStart(2, '0'), { font: 'F2', size: 9, color: '0.40 0.43 0.48' });
    drawText(455, y, formatINR(item.amount || 0), { font: 'F2', size: 9 });
    for (const dl of descLines) {
      if (y <= 210) break;
      drawText(85, y, dl, { size: 9.5 });
      y -= 14;
    }
    drawLine(45, y + 4, 550, y + 4, 0.5, '0.92 0.93 0.95');
    y -= 10;
  }

  // Payment Summary Box
  const summaryTop = Math.min(y - 8, 220);
  drawRect(290, summaryTop - 92, 260, 92, '0.97 0.98 0.99');
  drawText(304, summaryTop - 20, 'Total Amount:', { size: 10, color: '0.30 0.33 0.38' });
  drawText(445, summaryTop - 20, formatINR(totalAmount), { font: 'F2', size: 10 });

  drawText(304, summaryTop - 38, 'Current Paid:', { size: 10, color: '0.30 0.33 0.38' });
  drawText(445, summaryTop - 38, formatINR(currentPaid), { font: 'F2', size: 10 });

  drawText(304, summaryTop - 56, 'Total Paid:', { size: 10, color: '0.30 0.33 0.38' });
  drawText(445, summaryTop - 56, formatINR(totalPaid), { font: 'F2', size: 10, color: '0.02 0.47 0.34' });

  drawLine(302, summaryTop - 65, 538, summaryTop - 65, 0.75, '0.82 0.85 0.88');
  drawText(304, summaryTop - 82, 'Remaining Amount:', { font: 'F2', size: 10 });
  drawText(445, summaryTop - 82, formatINR(remainingAmount), { font: 'F2', size: 10.5 });

  if (bill.otherDetails) {
    const noteLines = wrapLines(`Notes: ${bill.otherDetails}`, 38).slice(0, 4);
    noteLines.forEach((nl, idx) => {
      drawText(48, summaryTop - 20 - idx * 14, nl, { size: 8.5, color: '0.37 0.38 0.40' });
    });
  }

  // Footer
  drawLine(45, 58, 550, 58, 0.5, '0.86 0.88 0.91');
  drawText(155, 42, 'Nexbyte Core  |  Official Computer-Generated Invoice', {
    size: 8.5,
    color: '0.45 0.48 0.53',
  });

  const streamContent = ops.join('\n');
  const streamLen = Buffer.byteLength(streamContent, 'utf8');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}

/**
 * Render the Centered Brand Crest invoice HTML into a PDF Buffer using Puppeteer
 * (or chrome-aws-lambda in serverless environments), automatically falling back
 * to a pure-Node PDF generator if Chromium is unavailable so email attachments
 * are never dropped.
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
