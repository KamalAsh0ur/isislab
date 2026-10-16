import type { PatientConsent } from '../types/consent';
import type { Patient } from '../types/patient';
import { CONSENT_TYPE_LABELS } from '../types/consent';

export function generateConsentFormPdf(patient: Patient, consent?: PatientConsent | null): void {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to view and print the Patient Consent Form.');
    return;
  }

  const now = new Date();
  const consentType = consent?.consent_type || 'GENERAL_TESTING';
  const typeMeta = CONSENT_TYPE_LABELS[consentType];
  const grantedDateStr = consent?.granted_at 
    ? new Date(consent.granted_at * 1000).toLocaleDateString('en-GB') 
    : now.toLocaleDateString('en-GB');

  const expiryDateStr = consent?.expires_at 
    ? new Date(consent.expires_at * 1000).toLocaleDateString('en-GB') 
    : 'No Expiration / Standard Duration';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Patient Consent Form — ${patient.patient_id} — ISIS Lab</title>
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
      font-size: 11pt;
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
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 8.5pt;
      font-weight: 700;
      text-transform: uppercase;
      margin-top: 4px;
      background: #dcfce7;
      color: #166534;
      border: 1px solid #bbf7d0;
    }
    .title-banner {
      background: #f0fdfa;
      border: 1px solid #ccfbf1;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 16px;
      text-align: center;
    }
    .title-banner h1 {
      font-size: 13pt;
      font-weight: 700;
      color: #0f766e;
      margin-bottom: 2px;
    }
    .title-banner .ar {
      font-size: 11pt;
      color: #334155;
      font-family: Tahoma, Arial, sans-serif;
      direction: rtl;
    }
    .patient-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 12px;
      margin-bottom: 16px;
      font-size: 9.5pt;
    }
    .patient-row {
      display: flex;
    }
    .patient-label {
      width: 120px;
      color: #64748b;
      font-weight: 600;
    }
    .patient-val {
      font-weight: 600;
      color: #0f172a;
    }
    .consent-scope {
      background: #ffffff;
      border: 1px solid #0d9488;
      border-radius: 6px;
      padding: 12px;
      margin-bottom: 16px;
    }
    .scope-title {
      font-weight: 700;
      color: #0f766e;
      font-size: 10.5pt;
      margin-bottom: 4px;
    }
    .scope-desc {
      font-size: 9.5pt;
      color: #334155;
      margin-bottom: 6px;
    }
    .clauses {
      margin-bottom: 16px;
      font-size: 9pt;
      color: #334155;
    }
    .clause-item {
      margin-bottom: 10px;
      padding-left: 14px;
      position: relative;
    }
    .clause-item::before {
      content: "•";
      position: absolute;
      left: 0;
      color: #0f766e;
      font-weight: bold;
    }
    .clause-ar {
      font-family: Tahoma, Arial, sans-serif;
      direction: rtl;
      color: #475569;
      margin-top: 2px;
      font-size: 8.5pt;
    }
    .options-box {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 10px 14px;
      margin-bottom: 16px;
      background: #fcfcfd;
      font-size: 9pt;
    }
    .option-row {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-bottom: 6px;
    }
    .checkbox {
      width: 14px;
      height: 14px;
      border: 1.5px solid #0f766e;
      border-radius: 3px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: bold;
      font-size: 10px;
      color: #0f766e;
    }
    .signatures-section {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-top: 20px;
    }
    .sig-card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 12px;
      background: #ffffff;
    }
    .sig-title {
      font-size: 9.5pt;
      font-weight: 700;
      color: #0f766e;
      margin-bottom: 30px;
      border-bottom: 1px dashed #cbd5e1;
      padding-bottom: 4px;
    }
    .sig-line {
      border-top: 1px solid #94a3b8;
      padding-top: 6px;
      font-size: 8.5pt;
      color: #64748b;
    }
    .footer {
      border-top: 1px solid #e2e8f0;
      padding-top: 8px;
      margin-top: 20px;
      display: flex;
      justify-content: space-between;
      font-size: 7.5pt;
      color: #94a3b8;
    }
    @media print {
      body {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .no-print {
        display: none !important;
      }
    }
    .action-bar {
      background: #0f172a;
      color: #ffffff;
      padding: 10px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      position: sticky;
      top: 0;
      z-index: 100;
    }
    .btn-print {
      background: #0d9488;
      color: #ffffff;
      border: none;
      padding: 6px 14px;
      font-size: 9.5pt;
      font-weight: 600;
      border-radius: 4px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <div class="action-bar no-print">
    <span>ISIS Lab — ISO 15189 Informed Patient Consent</span>
    <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="header">
    <div class="logo-container">
      <div class="brand-mark">IL</div>
      <div>
        <div class="brand-title">ISIS LAB</div>
        <div class="brand-sub">Medical Diagnostics & Clinical Pathology</div>
      </div>
    </div>
    <div class="meta-box">
      <div class="doc-control">ISO 15189:2022 Compliance Form</div>
      <div>Document ID: <strong>IC-FORM-${patient.patient_id}</strong></div>
      <div>Issue Date: ${now.toLocaleDateString('en-GB')}</div>
      <div class="badge-status">${consent?.status || 'GRANTED'}</div>
    </div>
  </div>

  <div class="title-banner">
    <h1>PATIENT INFORMED CONSENT DECLARATION</h1>
    <div class="ar">إقرار واستمارة الموافقة الطبية المستنيرة للمريض</div>
  </div>

  <div class="patient-grid">
    <div class="patient-row">
      <span class="patient-label">Patient ID:</span>
      <span class="patient-val">${patient.patient_id}</span>
    </div>
    <div class="patient-row">
      <span class="patient-label">Sex:</span>
      <span class="patient-val">${patient.sex || 'Unknown'}</span>
    </div>
    <div class="patient-row">
      <span class="patient-label">Patient Name:</span>
      <span class="patient-val">${patient.name_en || patient.name_ar || '—'}</span>
    </div>
    <div class="patient-row">
      <span class="patient-label">Date of Birth:</span>
      <span class="patient-val">${patient.date_of_birth || '—'}</span>
    </div>
    <div class="patient-row">
      <span class="patient-label">Arabic Name:</span>
      <span class="patient-val">${patient.name_ar || '—'}</span>
    </div>
    <div class="patient-row">
      <span class="patient-label">Contact Phone:</span>
      <span class="patient-val">${patient.phone || '—'}</span>
    </div>
  </div>

  <div class="consent-scope">
    <div class="scope-title">Consent Category: ${typeMeta.en}</div>
    <div class="scope-desc"><strong>Scope & Details:</strong> ${typeMeta.descEn}</div>
    <div class="scope-desc" style="direction: rtl; font-family: Tahoma, Arial, sans-serif;">
      <strong>الفئة والنطاق:</strong> ${typeMeta.ar} — ${typeMeta.descAr}
    </div>
    <div style="font-size: 8.5pt; color: #64748b; margin-top: 6px;">
      Effective From: <strong>${grantedDateStr}</strong> &nbsp;|&nbsp; Expiry Date: <strong>${expiryDateStr}</strong>
    </div>
  </div>

  <div class="clauses">
    <div class="clause-item">
      <strong>1. Clinical Testing Authorization:</strong> I voluntarily authorize ISIS Lab to collect biological specimens and perform diagnostic laboratory procedures ordered by my attending physician.
      <div class="clause-ar">أوافق طوعاً ومدركاً على قيام مختبر إيزيس بجمع العينات البيولوجية وإجراء الفحوصات التشخيصية المطلوبة من الطبيب المعالج.</div>
    </div>
    <div class="clause-item">
      <strong>2. Information Disclosure & Explanation:</strong> The nature, purpose, clinical risks, and diagnostic limitations of the testing have been explained to my full understanding.
      <div class="clause-ar">تم توضيح طبيعة التحاليل وأهدافها ومخاطرها وقيودها التشخيصية لي بوضوح تام ومفهوم.</div>
    </div>
    <div class="clause-item">
      <strong>3. Data Privacy & Confidentiality:</strong> All laboratory data is strictly protected under ISO 15189 confidentiality standards. Results will only be released to designated medical professionals and the patient.
      <div class="clause-ar">جميع البيانات والنتائج محمية بأعلى معايير السرية الطبية والمطابقة للمواصفة القياسية الدولية ISO 15189 ولن تُسلم إلا للأشخاص المخولين.</div>
    </div>
    <div class="clause-item">
      <strong>4. Right of Revocation:</strong> I understand that I retain the legal right to revoke this consent at any point prior to specimen accessioning and processing without impacting my right to medical care.
      <div class="clause-ar">أدرك أن لي الحق في سحب أو إلغاء هذه الموافقة في أي وقت قبل بدء معالجة العينات دون المساس بحقي في الرعاية الطبية.</div>
    </div>
  </div>

  <div class="options-box">
    <div style="font-weight: 700; color: #0f766e; margin-bottom: 6px;">Special Directives & Authorizations:</div>
    <div class="option-row">
      <div class="checkbox">✓</div>
      <span>Transmission of finalized diagnostic reports via secure electronic channels (WhatsApp / Patient Portal / Email).</span>
    </div>
    <div class="option-row">
      <div class="checkbox">✓</div>
      <span>Storage and retention of residual biospecimens for clinical verification and quality control.</span>
    </div>
    <div class="option-row">
      <div class="checkbox">${consentType === 'DATA_SHARING_RESEARCH' ? '✓' : ''}</div>
      <span>Optional authorization to use de-identified, anonymous clinical data for medical research and laboratory benchmarking.</span>
    </div>
  </div>

  <div class="signatures-section">
    <div class="sig-card">
      <div class="sig-title">Patient / Legal Guardian Declaration</div>
      <div class="sig-line">
        <div>Signature: _________________________________</div>
        <div style="margin-top: 4px;">Print Name: ${patient.name_en || patient.name_ar}</div>
        <div style="margin-top: 4px;">Date & Time: ${now.toLocaleDateString('en-GB')} ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div>
      </div>
    </div>

    <div class="sig-card">
      <div class="sig-title">Laboratory Officer / Witness Declaration</div>
      <div class="sig-line">
        <div>Signature: _________________________________</div>
        <div style="margin-top: 4px;">Witness / Clinician: ${consent?.witness_name || 'Attending Lab Officer'}</div>
        <div style="margin-top: 4px;">Staff ID / Role: ${consent?.created_by || 'Staff Registrar'}</div>
      </div>
    </div>
  </div>

  <div class="footer">
    <span>ISIS Lab LIMS &bull; Confidential Medical Record &bull; ISO 15189 Quality Management System</span>
    <span>Page 1 of 1 &bull; Electronically Generated</span>
  </div>
</body>
</html>`;

  printWindow.document.write(html);
  printWindow.document.close();
}
