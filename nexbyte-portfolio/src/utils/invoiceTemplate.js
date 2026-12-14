const LOGO_DATA_URI =
  'data:image/png;base64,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';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatINR = (num) =>
  '₹' +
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

const getStatusStyle = (status) => {
  const s = String(status || 'Unpaid').trim();
  const lower = s.toLowerCase();
  if (lower === 'paid') {
    return {
      label: s,
      pill: 'background:#ecfdf5; color:#047857; border:1px solid #a7f3d0;',
      dueText: '#047857',
    };
  }
  if (lower.includes('partial') || lower.includes('pending')) {
    return {
      label: s,
      pill: 'background:#fffbeb; color:#b45309; border:1px solid #fde68a;',
      dueText: '#b45309',
    };
  }
  return {
    label: s,
    pill: 'background:#fef2f2; color:#b91c1c; border:1px solid #fecaca;',
    dueText: '#b91c1c',
  };
};

/**
 * Build Centered Brand Crest white-theme invoice HTML for PDF export / download.
 * Uses Project Name directly beneath the centered Nexbyte Core logo, and displays
 * Total Bill Amount, Current Paid, Total Paid, and Remaining Amount.
 */
export function buildCenteredBrandCrestInvoiceHtml({ bill = {}, client = {}, projectName = '', items = null }) {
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

  let statusText = rawStatus;
  if (!isExplicitUnpaid && totalAmount > 0 && remainingAmount <= 0) {
    statusText = 'Paid';
  } else if (totalPaid > 0 && remainingAmount > 0 && isExplicitUnpaid) {
    statusText = 'Partially Paid';
  }
  const st = getStatusStyle(statusText);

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

  const renderScheduleHtml = (title, entries, accentColor) => {
    if (!entries || entries.length === 0) return '';
    const rows = entries
      .map((entry, idx) => {
        const d = entry.date || entry.dueDate ? formatDisplayDate(entry.date || entry.dueDate) : '';
        const label = [entry.label || entry.description || `Payment ${idx + 1}`, d].filter(Boolean).join(' • ');
        return `
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 12px; padding: 4px 0; border-top: ${idx > 0 ? '1px solid #e2e8f0' : 'none'};">
            <span style="color: #334155;">${escapeHtml(label)}</span>
            <strong style="color: ${accentColor}; font-variant-numeric: tabular-nums;">${formatINR(entry.amount || 0)}</strong>
          </div>
        `;
      })
      .join('');
    return `
      <div style="margin-top: 16px; padding: 12px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px;">
        <div style="font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; margin-bottom: 6px;">${title}</div>
        ${rows}
      </div>
    `;
  };

  const lineItems =
    Array.isArray(items) && items.length > 0
      ? items
      : Array.isArray(bill.items) && bill.items.length > 0
        ? bill.items
        : [
            {
              description: bill.description || `${resolvedProject} — Milestone / Service Billing`,
              amount: totalAmount,
            },
          ];

  const rowsHtml = lineItems
    .map(
      (item, idx) => `
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 13px 12px; font-size: 12.5px; color: #64748b; font-weight: 600; vertical-align: top;">
          ${String(idx + 1).padStart(2, '0')}
        </td>
        <td style="padding: 13px 12px; font-size: 13px; color: #0f172a; font-weight: 500; line-height: 1.45;">
          ${escapeHtml(item.description || 'Service Deliverable')}
        </td>
        <td style="padding: 13px 12px; font-size: 13px; color: #0f172a; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; vertical-align: top;">
          ${formatINR(item.amount)}
        </td>
      </tr>
    `
    )
    .join('');

  const clientCompany = client?.clientName || client?.name || 'N/A';
  const clientContact = client?.contactPerson || '';
  const clientEmail = client?.email || '';
  const clientAddress = client?.billingAddress || '';
  const issueDate = formatDisplayDate(bill.billDate || new Date());
  const dueDate = formatDisplayDate(bill.dueDate);
  const invoiceNo = bill._id ? String(bill._id) : 'DRAFT';

  return `
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 0;
        background-color: #ffffff;
        color: #0f172a;
        font-family: 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      @media print {
        @page { size: A4; margin: 10mm; }
        body { background: #ffffff; }
      }
    </style>
    <div style="max-width: 780px; margin: 0 auto; padding: 34px 40px; background: #ffffff; color: #0f172a; font-family: 'Plus Jakarta Sans', 'Segoe UI', Arial, sans-serif;">
      <!-- Centered Brand Crest Header -->
      <div style="text-align: center; padding-bottom: 22px; border-bottom: 1px solid #e2e8f0;">
        <div style="display: flex; align-items: center; gap: 20px; justify-content: center;">
          <div style="flex: 1; height: 1px; background: #e2e8f0;"></div>
          <img src="${LOGO_DATA_URI}" alt="Nexbyte Core" style="height: 64px; width: auto; display: block;" />
          <div style="flex: 1; height: 1px; background: #e2e8f0;"></div>
        </div>
        <div style="font-size: 12.5px; font-weight: 600; color: #475569; margin-top: 8px; letter-spacing: 0.08em; text-transform: uppercase;">
          ${escapeHtml(resolvedProject)}
        </div>
        <div style="margin-top: 14px; display: inline-flex; align-items: center; gap: 12px; flex-wrap: wrap; justify-content: center;">
          <span style="font-size: 13px; font-weight: 700; letter-spacing: 0.14em; color: #0f172a; text-transform: uppercase;">Official Invoice</span>
          <span style="color: #cbd5e1;">|</span>
          <span style="font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; color: #334155; font-weight: 600;">${escapeHtml(invoiceNo)}</span>
          <span style="display: inline-block; padding: 3px 11px; border-radius: 999px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; ${st.pill}">
            ${escapeHtml(st.label)}
          </span>
        </div>
        <div style="margin-top: 10px; font-size: 11.5px; color: #475569; line-height: 1.55;">
          <div>
            <strong>Trade Name:</strong> Nexbyte Core &nbsp;•&nbsp;
            <strong>Proprietor:</strong> Krishna Ashutosh Tandon &nbsp;•&nbsp;
            <strong>PAN:</strong> CGXPT4349G
          </div>
          <div style="margin-top: 2px; font-size: 11px; color: #64748b;">
            <strong>Address:</strong> ${escapeHtml(process.env.REACT_APP_VENDOR_ADDRESS || 'Near Old Power House, P.H. Nagar, Raghuveer Ward, Bagad Khidki Road, Chandrapur, Maharashtra - 442401')}
          </div>
        </div>
      </div>

      <!-- Billed To & Logistics Split -->
      <div style="display: flex; justify-content: space-between; gap: 28px; padding: 22px 0; border-bottom: 1px solid #e2e8f0;">
        <div style="width: 54%;">
          <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #64748b; margin-bottom: 8px;">Billed To</div>
          <div style="font-size: 14.5px; font-weight: 700; color: #0f172a;">${escapeHtml(clientCompany)}</div>
          ${clientContact || clientEmail ? `
            <div style="font-size: 12.5px; color: #334155; margin-top: 4px;">
              ${escapeHtml([clientContact, clientEmail].filter(Boolean).join(' • '))}
            </div>
          ` : ''}
          ${clientAddress ? `
            <div style="font-size: 12px; color: #64748b; margin-top: 4px; line-height: 1.45;">
              ${escapeHtml(clientAddress)}
            </div>
          ` : ''}
        </div>
        <div style="width: 44%; text-align: right;">
          <div style="font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; color: #64748b; margin-bottom: 8px;">Project &amp; Logistics</div>
          <div style="font-size: 13px; font-weight: 600; color: #0f172a;">${escapeHtml(resolvedProject)}</div>
          <div style="font-size: 12.5px; color: #475569; margin-top: 6px;">Issued: <strong style="color: #0f172a;">${escapeHtml(issueDate)}</strong></div>
          <div style="font-size: 12.5px; color: #475569; margin-top: 4px;">Due Date: <strong style="color: #0f172a;">${escapeHtml(dueDate)}</strong></div>
        </div>
      </div>

      <!-- Itemized Table -->
      <table style="width: 100%; border-collapse: collapse; margin-top: 20px; page-break-inside: avoid;">
        <thead>
          <tr style="background: #f8fafc; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;">
            <th style="padding: 11px 12px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; text-align: left; width: 56px;">Item</th>
            <th style="padding: 11px 12px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; text-align: left;">Description</th>
            <th style="padding: 11px 12px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; text-align: right; width: 150px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <!-- Payment Breakdown Summary -->
      <div style="display: flex; justify-content: flex-end; margin-top: 22px;">
        <div style="width: 320px; border-top: 1px solid #cbd5e1; padding-top: 12px;">
          <div style="display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; color: #475569;">
            <span>Total Bill</span>
            <strong style="color: #0f172a; font-variant-numeric: tabular-nums;">${formatINR(totalAmount)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; color: #475569;">
            <span>Current Paid</span>
            <strong style="color: #0284c7; font-variant-numeric: tabular-nums;">${formatINR(currentPaid)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; color: #475569;">
            <span>Total Paid</span>
            <strong style="color: #059669; font-variant-numeric: tabular-nums;">${formatINR(totalPaid)}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; font-size: 15.5px; font-weight: 700; padding: 10px 0 0 0; margin-top: 6px; border-top: 2px solid #0f172a; color: ${st.dueText};">
            <span>Remaining Amount</span>
            <span style="font-variant-numeric: tabular-nums;">${formatINR(remainingAmount)}</span>
          </div>
        </div>
      </div>

      ${renderScheduleHtml('Payment History', paymentHistory, '#059669')}
      ${renderScheduleHtml('Future / Upcoming Payments', futurePayments, '#334155')}

      ${bill.otherDetails ? `
        <div style="margin-top: 26px; padding: 14px 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; text-align: center;">
          <div style="font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #475569; margin-bottom: 4px;">Other Details</div>
          <div style="font-size: 12px; color: #64748b; white-space: pre-wrap; line-height: 1.55;">${escapeHtml(bill.otherDetails)}</div>
        </div>
      ` : ''}

      <div style="text-align: center; margin-top: 24px; font-size: 12px; color: #94a3b8;">
        Thank you for choosing Nexbyte Core!
      </div>
    </div>
  `;
}
