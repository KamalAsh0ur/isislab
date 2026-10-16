import type { Invoice, Payment } from '../types/billing';

export interface InvoicePdfOptions {
  patientName?: string;
  patientId?: string;
  physician?: string;
  notes?: string;
}

export function generateInvoiceReceiptPdf(
  invoice: Invoice,
  options?: InvoicePdfOptions
): void {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to view and print the Invoice & Receipt.');
    return;
  }

  const now = new Date();
  const printDateStr = now.toLocaleDateString('en-GB') + ' ' + now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const invoiceDateStr = invoice.created_at
    ? new Date(invoice.created_at * 1000).toLocaleDateString('en-GB')
    : now.toLocaleDateString('en-GB');

  const patientName = invoice.patient_name || options?.patientName || 'Outpatient / General Patient';
  const patientId = invoice.patient_id || options?.patientId || 'N/A';
  const physician = options?.physician || 'Attending Clinical Pathologist';

  const statusColors: Record<string, { bg: string; text: string; label: string; ar: string }> = {
    PAID: { bg: '#ecfdf5', text: '#065f46', label: 'PAID IN FULL', ar: 'مدفوع بالكامل' },
    PARTIALLY_PAID: { bg: '#eff6ff', text: '#1e40af', label: 'PARTIALLY PAID', ar: 'مدفوع جزئياً' },
    UNPAID: { bg: '#fffbeb', text: '#92400e', label: 'UNPAID', ar: 'غير مدفوع' },
    DRAFT: { bg: '#f1f5f9', text: '#475569', label: 'DRAFT', ar: 'مسودة' },
    CANCELLED: { bg: '#fef2f2', text: '#991b1b', label: 'CANCELLED', ar: 'ملغى' },
  };

  const statusMeta = statusColors[invoice.status] || statusColors.UNPAID;

  const payments = invoice.payments || [];

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Invoice & Receipt — ${invoice.invoice_number} — ISIS Lab</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 15mm 18mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #1e293b;
      line-height: 1.45;
      font-size: 10.5pt;
      background: #ffffff;
    }
    .header {
      border-bottom: 2px solid #0f766e;
      padding-bottom: 12px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
    }
    .logo-container {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .brand-mark {
      width: 44px;
      height: 44px;
      background: linear-gradient(135deg, #0f766e, #0d9488);
      color: #ffffff;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 20px;
      letter-spacing: -1px;
    }
    .brand-title {
      font-size: 18pt;
      font-weight: 800;
      color: #0f766e;
      letter-spacing: -0.5px;
    }
    .brand-sub {
      font-size: 8pt;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 1px;
      font-weight: 600;
    }
    .meta-box {
      text-align: right;
      font-size: 8.5pt;
      color: #475569;
    }
    .doc-control {
      font-weight: 700;
      color: #0f766e;
    }
    .badge-status {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 6px;
      font-size: 9pt;
      font-weight: 800;
      text-transform: uppercase;
      margin-top: 4px;
      background: ${statusMeta.bg};
      color: ${statusMeta.text};
      border: 1px solid ${statusMeta.text}44;
    }
    .title-banner {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #0f766e;
      padding: 10px 14px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .title-banner h1 {
      font-size: 13pt;
      font-weight: 700;
      color: #0f172a;
    }
    .title-banner .arabic-title {
      font-size: 11pt;
      color: #0f766e;
      font-weight: 600;
      direction: rtl;
    }
    .info-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 16px;
    }
    .info-card {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 12px;
      background: #ffffff;
    }
    .info-card-header {
      font-size: 8pt;
      text-transform: uppercase;
      font-weight: 700;
      color: #64748b;
      margin-bottom: 6px;
      letter-spacing: 0.5px;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 4px;
    }
    .info-row {
      display: flex;
      justify-content: space-between;
      margin-bottom: 4px;
      font-size: 9pt;
    }
    .info-row:last-child {
      margin-bottom: 0;
    }
    .info-label {
      color: #64748b;
    }
    .info-val {
      font-weight: 600;
      color: #0f172a;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
      font-size: 9pt;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      text-transform: uppercase;
      font-size: 8pt;
      letter-spacing: 0.5px;
      padding: 8px 10px;
      border: 1px solid #e2e8f0;
      text-align: left;
    }
    th.text-right, td.text-right {
      text-align: right;
    }
    th.text-center, td.text-center {
      text-align: center;
    }
    td {
      padding: 8px 10px;
      border: 1px solid #e2e8f0;
      color: #1e293b;
    }
    tr:nth-child(even) td {
      background: #fafafa;
    }
    .financial-totals {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 16px;
    }
    .totals-box {
      width: 320px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
    }
    .totals-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 12px;
      font-size: 9pt;
      border-bottom: 1px solid #f1f5f9;
    }
    .totals-row:last-child {
      border-bottom: none;
    }
    .totals-row.highlight {
      background: #f8fafc;
      font-weight: 700;
    }
    .totals-row.balance-due {
      background: ${invoice.balance > 0 ? '#fff1f2' : '#f0fdf4'};
      color: ${invoice.balance > 0 ? '#991b1b' : '#166534'};
      font-size: 11pt;
      font-weight: 800;
      border-top: 2px solid ${invoice.balance > 0 ? '#f43f5e' : '#22c55e'};
    }
    .section-title {
      font-size: 9.5pt;
      font-weight: 700;
      color: #0f766e;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 8px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .payments-table {
      margin-bottom: 16px;
    }
    .footer-note {
      font-size: 8pt;
      color: #64748b;
      margin-bottom: 24px;
      line-height: 1.4;
      border-left: 2px solid #cbd5e1;
      padding-left: 8px;
    }
    .signatures {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 20px;
      margin-top: 20px;
      padding-top: 10px;
    }
    .sig-box {
      border-top: 1px dashed #94a3b8;
      text-align: center;
      padding-top: 6px;
      font-size: 8pt;
      color: #475569;
    }
    .sig-role {
      font-weight: 700;
      color: #0f172a;
    }
    .stamp-box {
      border: 1px dashed #cbd5e1;
      height: 60px;
      border-radius: 4px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #94a3b8;
      font-size: 8pt;
      margin-bottom: 4px;
      text-transform: uppercase;
    }
    @media print {
      body {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>

  <!-- Header -->
  <div class="header">
    <div class="logo-container">
      <div class="brand-mark">IS</div>
      <div>
        <div class="brand-title">ISIS LAB</div>
        <div class="brand-sub">Clinical Laboratory Information Management System</div>
      </div>
    </div>
    <div class="meta-box">
      <div class="doc-control">ISO 15189:2022 ACCREDITED</div>
      <div>Doc Ref: <strong>ISIS-FIN-INV-001</strong></div>
      <div>Printed: ${printDateStr}</div>
      <div class="badge-status">${statusMeta.label} — ${statusMeta.ar}</div>
    </div>
  </div>

  <!-- Title Banner -->
  <div class="title-banner">
    <div>
      <h1>MEDICAL INVOICE & OFFICIAL RECEIPT</h1>
      <div style="font-size: 8.5pt; color: #64748b;">Laboratory Diagnostics & Pathology Services</div>
    </div>
    <div class="arabic-title">فاتورة وسند قبض مالي معتمد</div>
  </div>

  <!-- Info Grid -->
  <div class="info-grid">
    <div class="info-card">
      <div class="info-card-header">Patient Details / بيانات المريض</div>
      <div class="info-row">
        <span class="info-label">Patient Name:</span>
        <span class="info-val">${patientName}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Patient MRN / ID:</span>
        <span class="info-val">${patientId}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Attending Physician:</span>
        <span class="info-val">${physician}</span>
      </div>
    </div>

    <div class="info-card">
      <div class="info-card-header">Invoice Information / بيانات الفاتورة</div>
      <div class="info-row">
        <span class="info-label">Invoice Number:</span>
        <span class="info-val" style="font-family: monospace; color: #0f766e;">${invoice.invoice_number}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Issue Date:</span>
        <span class="info-val">${invoiceDateStr}</span>
      </div>
      <div class="info-row">
        <span class="info-label">Visit / Case ID:</span>
        <span class="info-val">${invoice.visit_id ? 'VIS-' + invoice.visit_id : 'Outpatient Order'}</span>
      </div>
    </div>
  </div>

  <!-- Itemized Clinical Services Table -->
  <div class="section-title">
    <span>Itemized Diagnostic Services / الخدمات المخبرية</span>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width: 8%;">#</th>
        <th style="width: 52%;">Service Description / التحليل الطبي</th>
        <th class="text-center" style="width: 10%;">Qty</th>
        <th class="text-right" style="width: 15%;">Unit Price (EGP)</th>
        <th class="text-right" style="width: 15%;">Total Amount (EGP)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td style="color: #64748b;">1</td>
        <td>
          <div style="font-weight: 600;">Clinical Laboratory Investigations Panel</div>
          <div style="font-size: 7.5pt; color: #64748b;">Comprehensive pathology & diagnostic testing for Visit #${invoice.visit_id || 1}</div>
        </td>
        <td class="text-center">1</td>
        <td class="text-right">${invoice.subtotal.toFixed(2)} EGP</td>
        <td class="text-right">${invoice.subtotal.toFixed(2)} EGP</td>
      </tr>
    </tbody>
  </table>

  <!-- Financial Totals Section -->
  <div class="financial-totals">
    <div class="totals-box">
      <div class="totals-row">
        <span class="info-label">Subtotal (Gross):</span>
        <span class="info-val">${invoice.subtotal.toFixed(2)} EGP</span>
      </div>
      ${invoice.discount_value > 0 ? `
      <div class="totals-row">
        <span class="info-label">Discount (${invoice.discount_type}):</span>
        <span class="info-val" style="color: #059669;">
          -${invoice.discount_type === 'PERCENTAGE' ? invoice.discount_value + '% ' : ''}(${(invoice.subtotal - invoice.net_total).toFixed(2)} EGP)
        </span>
      </div>
      ` : ''}
      <div class="totals-row highlight">
        <span>Net Total Payable:</span>
        <span>${invoice.net_total.toFixed(2)} EGP</span>
      </div>
      <div class="totals-row">
        <span class="info-label">Total Amount Paid:</span>
        <span class="info-val" style="color: #0f766e;">${invoice.paid.toFixed(2)} EGP</span>
      </div>
      <div class="totals-row balance-due">
        <span>${invoice.balance > 0 ? 'Remaining Balance Due:' : 'Balance Outstanding:'}</span>
        <span>${invoice.balance.toFixed(2)} EGP</span>
      </div>
    </div>
  </div>

  <!-- Payment History / Audit Trail -->
  <div class="section-title">
    <span>Payment History & Audit Trail / سجل المدفوعات والمعاملات</span>
  </div>
  ${payments.length === 0 ? `
    <div style="border: 1px dashed #cbd5e1; padding: 12px; border-radius: 6px; text-align: center; color: #64748b; font-size: 8.5pt; margin-bottom: 16px;">
      No payments recorded yet. Remaining balance is due upon sample collection.
    </div>
  ` : `
    <table class="payments-table">
      <thead>
        <tr>
          <th style="width: 25%;">Transaction Date</th>
          <th style="width: 25%;">Payment Method</th>
          <th style="width: 30%;">Reference / Authorization #</th>
          <th class="text-right" style="width: 20%;">Amount Paid (EGP)</th>
        </tr>
      </thead>
      <tbody>
        ${payments.map((p) => `
          <tr>
            <td>${new Date(p.created_at * 1000).toLocaleDateString('en-GB') + ' ' + new Date(p.created_at * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</td>
            <td><strong style="color: #0f766e;">${p.method.replace('_', ' ')}</strong></td>
            <td><span style="font-family: monospace;">${p.reference || 'N/A'}</span></td>
            <td class="text-right" style="font-weight: 700; color: #047857;">${p.amount.toFixed(2)} EGP</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `}

  <!-- Compliance Note -->
  <div class="footer-note">
    <strong>ISO 15189:2022 Financial Integrity Declaration:</strong>
    This document constitutes an official laboratory receipt. All fees comply with standard medical tariff guidelines. Results will be released in accordance with the laboratory result validation policy. Electronic verification code: <code>ISIS-VER-${invoice.id}-${Math.floor(invoice.created_at)}</code>.
  </div>

  <!-- Signatures -->
  <div class="signatures">
    <div>
      <div class="stamp-box">Official Lab Stamp</div>
      <div class="sig-box">
        <div class="sig-role">ISIS Lab Validation</div>
        <div>Clinical Pathology Unit</div>
      </div>
    </div>
    <div>
      <div style="height: 60px;"></div>
      <div class="sig-box">
        <div class="sig-role">Cashier / Finance Officer</div>
        <div>Signature & Date</div>
      </div>
    </div>
    <div>
      <div style="height: 60px;"></div>
      <div class="sig-box">
        <div class="sig-role">Patient / Representative</div>
        <div>Acknowledgement Signature</div>
      </div>
    </div>
  </div>

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 350);
    };
  </script>
</body>
</html>`;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
