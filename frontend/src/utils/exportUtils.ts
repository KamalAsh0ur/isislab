/**
 * Utility functions for exporting clinical records to Excel (CSV compatible) and PDF.
 * Adheres to ISO 15189 compliance with laboratory headers and timestamps.
 */

export interface ExportColumn<T> {
  header: string;
  accessor: (item: T) => string | number;
}

/**
 * Export data records to Excel (UTF-8 CSV format with Excel BOM)
 */
export function exportToExcel<T>(
  filename: string,
  columns: ExportColumn<T>[],
  data: T[]
): void {
  const headerRow = columns.map(c => `"${c.header.replace(/"/g, '""')}"`).join(',');
  const dataRows = data.map(item =>
    columns
      .map(c => {
        const val = c.accessor(item);
        const str = val !== undefined && val !== null ? String(val) : '';
        return `"${str.replace(/"/g, '""')}"`;
      })
      .join(',')
  );

  // UTF-8 BOM \uFEFF ensures Excel interprets Arabic, German, and special characters properly
  const csvContent = '\uFEFF' + [headerRow, ...dataRows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export data records to printable PDF report with ISIS Lab header
 */
export function exportToPdf<T>(
  reportTitle: string,
  columns: ExportColumn<T>[],
  data: T[],
  options?: {
    subtitle?: string;
    filterInfo?: string;
  }
): void {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to generate the PDF report.');
    return;
  }

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  const rowsHtml = data
    .map(
      (item, idx) => `
      <tr style="background-color: ${idx % 2 === 1 ? '#f8fafc' : '#ffffff'};">
        <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-size: 11px; color: #64748b;">${idx + 1}</td>
        ${columns
          .map(
            c => `
          <td style="padding: 6px 10px; border-bottom: 1px solid #e2e8f0; font-size: 11px; color: #1e293b;">
            ${String(c.accessor(item) ?? '')}
          </td>`
          )
          .join('')}
      </tr>`
    )
    .join('');

  const headersHtml = `
    <tr style="background-color: #0f172a; color: #ffffff;">
      <th style="padding: 8px 10px; text-align: left; font-size: 11px; text-transform: uppercase;">#</th>
      ${columns
        .map(
          c => `
        <th style="padding: 8px 10px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px;">
          ${c.header}
        </th>`
        )
        .join('')}
    </tr>`;

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${reportTitle} - ISIS Lab</title>
      <style>
        @page { size: A4 landscape; margin: 15mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0055ff; padding-bottom: 12px; margin-bottom: 16px; }
        .logo-title { display: flex; align-items: center; gap: 12px; }
        .brand-name { font-size: 22px; font-weight: 800; color: #0f172a; letter-spacing: -0.5px; }
        .brand-sub { font-size: 12px; color: #64748b; font-weight: 500; }
        .meta-box { text-align: right; font-size: 11px; color: #64748b; line-height: 1.4; }
        .report-title { font-size: 16px; font-weight: 700; color: #1e293b; margin-bottom: 4px; }
        .filter-info { font-size: 11px; color: #475569; margin-bottom: 12px; font-style: italic; }
        table { width: 100%; border-collapse: collapse; margin-top: 8px; }
        .footer { margin-top: 24px; padding-top: 10px; border-top: 1px solid #e2e8f0; display: flex; justify-content: space-between; font-size: 10px; color: #94a3b8; }
        @media print {
          .no-print { display: none; }
          body { padding: 0; }
        }
      </style>
    </head>
    <body>
      <div class="no-print" style="margin-bottom: 16px; display: flex; gap: 10px;">
        <button onclick="window.print()" style="padding: 8px 16px; background-color: #0055ff; color: white; border: none; border-radius: 6px; font-weight: 600; cursor: pointer;">Print / Save PDF</button>
        <button onclick="window.close()" style="padding: 8px 16px; background-color: #e2e8f0; color: #334155; border: none; border-radius: 6px; font-weight: 600; cursor: pointer;">Close</button>
      </div>

      <div class="header">
        <div class="logo-title">
          <div>
            <div class="brand-name">🏛️ ISIS Lab</div>
            <div class="brand-sub">Laboratory Information Management System (ISO 15189)</div>
          </div>
        </div>
        <div class="meta-box">
          <div><strong>Generated:</strong> ${dateStr} ${timeStr}</div>
          <div><strong>Total Records:</strong> ${data.length}</div>
          <div><strong>Confidentiality:</strong> Medical Confidential</div>
        </div>
      </div>

      <div class="report-title">${reportTitle}</div>
      ${options?.subtitle ? `<div style="font-size: 12px; color: #64748b; margin-bottom: 6px;">${options.subtitle}</div>` : ''}
      ${options?.filterInfo ? `<div class="filter-info">Applied Filters: ${options.filterInfo}</div>` : ''}

      <table>
        <thead>${headersHtml}</thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="footer">
        <div>ISIS Lab LIMS &bull; ISO 15189 Clinical Verification System</div>
        <div>Page 1 of 1 &bull; Document ID: IS-${Date.now().toString(36).toUpperCase()}</div>
      </div>

      <script>
        window.onload = function() {
          // Allow render before print dialog
          setTimeout(function() { window.print(); }, 400);
        };
      </script>
    </body>
    </html>
  `;

  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}
