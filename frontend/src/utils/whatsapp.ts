import api from '../services/api';

export interface ResultItemSummary {
  testName: string;
  value: string;
  unit?: string;
  flag?: string;
  referenceRange?: string;
  status?: string;
}

export interface ClinicalInterpretationSummary {
  summaryEn?: string;
  summaryAr?: string;
  recommendationsEn?: string;
  recommendationsAr?: string;
  signedByName?: string;
  signedByTitle?: string;
  status?: string;
  version?: number;
  includeInMessage?: boolean;
}

/**
 * Checks whether a report URL is a public web address or an unroutable offline local desktop address
 */
export function isPublicReportUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    !lower.includes('localhost') &&
    !lower.includes('127.0.0.1') &&
    !lower.includes('0.0.0.0') &&
    !lower.startsWith('file:')
  );
}

export interface ResultWhatsAppOptions {
  patientNameEn?: string;
  patientNameAr?: string;
  patientId: string;
  phone?: string;
  orderId?: string;
  visitDate?: string;
  validatorName?: string;
  results: ResultItemSummary[];
  reportUrl?: string;
  language?: 'bilingual' | 'en' | 'ar';
  clinicalInterpretation?: ClinicalInterpretationSummary;
}

export interface LongitudinalWhatsAppOptions {
  patientNameEn?: string;
  patientNameAr?: string;
  patientId: string;
  phone?: string;
  dateFrom?: string;
  dateTo?: string;
  totalVisits?: number;
  totalResults: number;
  keyResults?: ResultItemSummary[];
  reportUrl?: string;
  language?: 'bilingual' | 'en' | 'ar';
}

export interface LongitudinalEmailOptions {
  patientNameEn?: string;
  patientNameAr?: string;
  patientId: string;
  recipientEmail?: string;
  dateFrom?: string;
  dateTo?: string;
  totalResults: number;
  keyResults?: ResultItemSummary[];
  reportUrl?: string;
}

/**
 * Normalizes phone numbers to standard E.164 without leading '+' for WhatsApp URL.
 * Supports:
 * - Egyptian local format: 01012345678 -> 201012345678
 * - International with +: +201012345678 -> 201012345678
 * - International with 00: 00201012345678 -> 201012345678
 * - Cleaned digits only: 201012345678
 */
export function normalizePhoneNumber(rawPhone: string): {
  isValid: boolean;
  cleanDigits: string;
  formattedDisplay: string;
  error?: string;
} {
  if (!rawPhone || !rawPhone.trim()) {
    return {
      isValid: false,
      cleanDigits: '',
      formattedDisplay: '',
      error: 'Phone number is required',
    };
  }

  // Remove whitespace, dashes, parens, brackets, dots
  let digits = rawPhone.replace(/[\s\-\(\)\[\]\.]/g, '');

  // Strip leading plus
  if (digits.startsWith('+')) {
    digits = digits.substring(1);
  }

  // Strip leading 00 international prefix
  if (digits.startsWith('00')) {
    digits = digits.substring(2);
  }

  // Handle Egyptian domestic mobile prefix (010, 011, 012, 015)
  if (/^01[0125]\d{8}$/.test(digits)) {
    digits = '20' + digits.substring(1);
  }

  // Handle Saudi domestic mobile prefix (05...)
  if (/^05\d{8}$/.test(digits)) {
    digits = '966' + digits.substring(1);
  }

  // Validate digit length: standard international numbers are between 9 and 15 digits
  if (!/^\d{9,15}$/.test(digits)) {
    return {
      isValid: false,
      cleanDigits: digits,
      formattedDisplay: rawPhone,
      error: 'Invalid phone format (must be 9-15 international digits)',
    };
  }

  return {
    isValid: true,
    cleanDigits: digits,
    formattedDisplay: `+${digits}`,
  };
}

/**
 * Builds prefilled clinical summary for WhatsApp Result Delivery
 */
export function generateResultWhatsAppMessage(opts: ResultWhatsAppOptions): string {
  const lang = opts.language || 'bilingual';
  const lines: string[] = [];

  const patientTitle = opts.patientNameAr && opts.patientNameEn
    ? `${opts.patientNameEn} (${opts.patientNameAr})`
    : opts.patientNameAr || opts.patientNameEn || opts.patientId;

  if (lang === 'ar') {
    lines.push('🏥 *معامل إيزيس للتحاليل الطبية (ISIS Lab)*');
    lines.push('معتمدة طبقاً للمواصفة القياسية الدولية ISO 15189');
    lines.push('━━━━━━━━━━━━━━━━━━━━');
    lines.push(`👤 *المريض:* ${patientTitle}`);
    lines.push(`🆔 *الرقم التعريفي:* ${opts.patientId}`);
    if (opts.orderId) lines.push(`📋 *رقم الطلب:* ${opts.orderId}`);
    if (opts.visitDate) lines.push(`📅 *التاريخ:* ${opts.visitDate}`);
    lines.push('━━━━━━━━━━━━━━━━━━━━');
    lines.push('🔬 *النتائج المخبرية المعتمدة:*');

    opts.results.forEach((r) => {
      let flagText = '';
      if (r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED') {
        flagText = ` [⚠️ ${r.flag}]`;
      } else {
        flagText = ' [✅ طبيعي]';
      }
      const ref = r.referenceRange ? ` (المعدل: ${r.referenceRange})` : '';
      const unit = r.unit ? ` ${r.unit}` : '';
      lines.push(`• *${r.testName}:* ${r.value}${unit}${ref}${flagText}`);
    });

    if (opts.validatorName) {
      lines.push(`\n👨‍⚕️ *المطابقة والاعتماد الطبي:* ${opts.validatorName}`);
    }

    if (opts.clinicalInterpretation && opts.clinicalInterpretation.includeInMessage && (opts.clinicalInterpretation.status === 'FINAL_SIGNED' || opts.clinicalInterpretation.status === 'AMENDED')) {
      const interp = opts.clinicalInterpretation;
      lines.push('\n🩺 *التفسير والملاحظات السريرية المعتمدة (ISO 15189):*');
      if (interp.summaryAr || interp.summaryEn) {
        lines.push(interp.summaryAr || interp.summaryEn || '');
      }
      if (interp.recommendationsAr || interp.recommendationsEn) {
        lines.push(`💡 *التوصيات الطبية:* ${interp.recommendationsAr || interp.recommendationsEn}`);
      }
      if (interp.signedByName) {
        lines.push(`👨‍⚕️ *الاعتماد السريري:* ${interp.signedByName}${interp.signedByTitle ? ` (${interp.signedByTitle})` : ''}`);
      }
    }

    if (opts.reportUrl && isPublicReportUrl(opts.reportUrl)) {
      lines.push('\n📄 *رابط عرض وتحميل التقرير الطبي الرسمي:*');
      lines.push(opts.reportUrl);
    }

    lines.push('\n🔒 *تنويه سري:*');
    lines.push('هذه الرسالة تحتوي على نتائج طبية رسمية وسرية. يرجى مراجعة الطبيب المعالج لتفسير النتائج واتخاذ الإجراءات الطبية المناسبة.');
  } else if (lang === 'en') {
    lines.push('🏥 *ISIS Lab — Clinical Pathology & Diagnostics*');
    lines.push('ISO 15189 Accredited Medical Laboratory');
    lines.push('━━━━━━━━━━━━━━━━━━━━');
    lines.push(`👤 *Patient:* ${patientTitle}`);
    lines.push(`🆔 *Patient ID:* ${opts.patientId}`);
    if (opts.orderId) lines.push(`📋 *Order No:* ${opts.orderId}`);
    if (opts.visitDate) lines.push(`📅 *Date:* ${opts.visitDate}`);
    lines.push('━━━━━━━━━━━━━━━━━━━━');
    lines.push('🔬 *Verified Laboratory Results:*');

    opts.results.forEach((r) => {
      let flagText = '';
      if (r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED') {
        flagText = ` [⚠️ ${r.flag}]`;
      } else {
        flagText = ' [✅ NORMAL]';
      }
      const ref = r.referenceRange ? ` (Ref: ${r.referenceRange})` : '';
      const unit = r.unit ? ` ${r.unit}` : '';
      lines.push(`• *${r.testName}:* ${r.value}${unit}${ref}${flagText}`);
    });

    if (opts.validatorName) {
      lines.push(`\n👨‍⚕️ *Validated By:* ${opts.validatorName}`);
    }

    if (opts.clinicalInterpretation && opts.clinicalInterpretation.includeInMessage && (opts.clinicalInterpretation.status === 'FINAL_SIGNED' || opts.clinicalInterpretation.status === 'AMENDED')) {
      const interp = opts.clinicalInterpretation;
      lines.push('\n🩺 *Clinically Authorized Interpretation (ISO 15189):*');
      if (interp.summaryEn || interp.summaryAr) {
        lines.push(interp.summaryEn || interp.summaryAr || '');
      }
      if (interp.recommendationsEn || interp.recommendationsAr) {
        lines.push(`💡 *Recommendations:* ${interp.recommendationsEn || interp.recommendationsAr}`);
      }
      if (interp.signedByName) {
        lines.push(`👨‍⚕️ *Clinically Authorized by:* ${interp.signedByName}${interp.signedByTitle ? ` (${interp.signedByTitle})` : ''}`);
      }
    }

    if (opts.reportUrl && isPublicReportUrl(opts.reportUrl)) {
      lines.push('\n📄 *Download Official Laboratory Report:*');
      lines.push(opts.reportUrl);
    }

    lines.push('\n🔒 *Clinical Confidentiality Notice:*');
    lines.push('This communication contains confidential medical information. Please consult your attending physician for clinical interpretation.');
  } else {
    // Bilingual (EN / AR)
    lines.push('🏥 *ISIS LAB / معامل إيزيس للتحاليل الطبية*');
    lines.push('ISO 15189 Accredited Laboratory / معمل معتمد دولياً');
    lines.push('━━━━━━━━━━━━━━━━━━━━');
    lines.push(`👤 *Patient / المريض:* ${patientTitle}`);
    lines.push(`🆔 *Patient ID / كود المريض:* ${opts.patientId}`);
    if (opts.orderId) lines.push(`📋 *Order / الطلب:* ${opts.orderId}`);
    if (opts.visitDate) lines.push(`📅 *Date / التاريخ:* ${opts.visitDate}`);
    lines.push('━━━━━━━━━━━━━━━━━━━━');
    lines.push('🔬 *Verified Results / النتائج المعتمدة:*');

    opts.results.forEach((r) => {
      let flagText = '';
      if (r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED') {
        flagText = ` [⚠️ ${r.flag}]`;
      } else {
        flagText = ' [✅ NORMAL]';
      }
      const ref = r.referenceRange ? ` (Ref: ${r.referenceRange})` : '';
      const unit = r.unit ? ` ${r.unit}` : '';
      lines.push(`• *${r.testName}:* ${r.value}${unit}${ref}${flagText}`);
    });

    if (opts.validatorName) {
      lines.push(`\n👨‍⚕️ *Validated By / الاعتماد الطبي:* ${opts.validatorName}`);
    }

    if (opts.clinicalInterpretation && opts.clinicalInterpretation.includeInMessage && (opts.clinicalInterpretation.status === 'FINAL_SIGNED' || opts.clinicalInterpretation.status === 'AMENDED')) {
      const interp = opts.clinicalInterpretation;
      lines.push('\n🩺 *Clinical Remarks / التفسير السريري المعتمد:*');
      if (interp.summaryEn) lines.push(`• EN: ${interp.summaryEn}`);
      if (interp.summaryAr) lines.push(`• AR: ${interp.summaryAr}`);
      if (interp.recommendationsEn || interp.recommendationsAr) {
        lines.push(`💡 *Recommendations / التوصيات:* ${[interp.recommendationsEn, interp.recommendationsAr].filter(Boolean).join(' | ')}`);
      }
      if (interp.signedByName) {
        lines.push(`👨‍⚕️ *Authorized By / الاعتماد السريري:* ${interp.signedByName}${interp.signedByTitle ? ` (${interp.signedByTitle})` : ''}`);
      }
    }

    if (opts.reportUrl && isPublicReportUrl(opts.reportUrl)) {
      lines.push('\n📄 *Official Report Link / رابط التقرير الرسمي:*');
      lines.push(opts.reportUrl);
    }

    lines.push('\n🔒 *Confidentiality / السرية الطبية:*');
    lines.push('Confidential medical result. Please consult your physician for interpretation.');
    lines.push('وثيقة طبية سرية. يرجى مراجعة الطبيب المعالج لمتابعة الخطة العلاجية.');
  }

  return lines.join('\n');
}

/**
 * Builds prefilled summary for Patient Longitudinal History Report via WhatsApp
 */
export function generateLongitudinalWhatsAppMessage(opts: LongitudinalWhatsAppOptions): string {
  const lang = opts.language || 'bilingual';
  const lines: string[] = [];

  const patientTitle = opts.patientNameAr && opts.patientNameEn
    ? `${opts.patientNameEn} (${opts.patientNameAr})`
    : opts.patientNameAr || opts.patientNameEn || opts.patientId;

  lines.push('📊 *ISIS LAB — Comprehensive Longitudinal History Report*');
  lines.push('تقرير المتابعة التاريخية الشامل للمريض (ISO 15189)');
  lines.push('━━━━━━━━━━━━━━━━━━━━');
  lines.push(`👤 *Patient / المريض:* ${patientTitle}`);
  lines.push(`🆔 *Patient ID / كود المريض:* ${opts.patientId}`);
  if (opts.dateFrom || opts.dateTo) {
    lines.push(`🗓️ *Period / الفترة:* ${opts.dateFrom || 'Any'} ➔ ${opts.dateTo || 'Present'}`);
  }
  if (opts.totalVisits) lines.push(`🏥 *Total Visits / إجمالي الزيارات:* ${opts.totalVisits}`);
  lines.push(`📈 *Recorded Tests / نتائج التحاليل:* ${opts.totalResults}`);
  lines.push('━━━━━━━━━━━━━━━━━━━━');

  if (opts.keyResults && opts.keyResults.length > 0) {
    lines.push('🔬 *Historical Test Records / سجل التحاليل:*');
    opts.keyResults.slice(0, 10).forEach((r) => {
      const unit = r.unit ? ` ${r.unit}` : '';
      const flagText = r.flag && r.flag !== 'NORMAL' ? ` [${r.flag}]` : '';
      lines.push(`• ${r.testName}: *${r.value}${unit}*${flagText}`);
    });
    if (opts.keyResults.length > 10) {
      lines.push(`... and ${opts.keyResults.length - 10} more results in full report.`);
    }
  }

  if (opts.reportUrl && isPublicReportUrl(opts.reportUrl)) {
    lines.push('\n📄 *Access Complete Longitudinal Portal Report:*');
    lines.push(opts.reportUrl);
  }

  lines.push('\n🔒 *Clinical Notice:* This longitudinal record summarizes historical results stored under ISO 15189 standards.');

  return lines.join('\n');
}

/**
 * Builds Email Content for Patient Longitudinal Report
 */
export function generateLongitudinalEmail(opts: LongitudinalEmailOptions): {
  subject: string;
  body: string;
  mailtoUrl: string;
} {
  const patientTitle = opts.patientNameEn || opts.patientNameAr || opts.patientId;
  const subject = `[ISIS Lab] Comprehensive Longitudinal Laboratory History — ${patientTitle} (${opts.patientId})`;

  const bodyLines: string[] = [
    `Dear Patient / Clinician,`,
    ``,
    `Please find attached the summary of the Longitudinal Laboratory History for:`,
    `Patient: ${patientTitle}`,
    `Patient ID: ${opts.patientId}`,
    opts.dateFrom || opts.dateTo ? `Reporting Period: ${opts.dateFrom || 'Start'} to ${opts.dateTo || 'Current'}` : `Period: Complete History`,
    `Total Verified Results: ${opts.totalResults}`,
    ``,
    `------------------------------------------------------------`,
    `KEY TEST HIGHLIGHTS:`,
    `------------------------------------------------------------`,
  ];

  if (opts.keyResults && opts.keyResults.length > 0) {
    opts.keyResults.forEach((r) => {
      const unit = r.unit ? ` ${r.unit}` : '';
      const flag = r.flag ? ` (${r.flag})` : '';
      const ref = r.referenceRange ? ` [Ref: ${r.referenceRange}]` : '';
      bodyLines.push(`• ${r.testName}: ${r.value}${unit}${ref}${flag}`);
    });
  } else {
    bodyLines.push(`(See attached portal link for chronological test results)`);
  }

  bodyLines.push(``);
  if (opts.reportUrl && isPublicReportUrl(opts.reportUrl)) {
    bodyLines.push(`To review and download the official signed PDF report:`);
    bodyLines.push(`${opts.reportUrl}`);
    bodyLines.push(``);
  }

  bodyLines.push(`CONFIDENTIALITY NOTICE:`);
  bodyLines.push(`This electronic transmission contains confidential clinical information governed by ISO 15189 compliance standards.`);
  bodyLines.push(`Best regards,`);
  bodyLines.push(`ISIS Lab — Clinical Pathology & Molecular Diagnostics`);

  const body = bodyLines.join('\r\n');
  const recipient = opts.recipientEmail || '';
  const mailtoUrl = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return {
    subject,
    body,
    mailtoUrl,
  };
}

/**
 * Direct launch of WhatsApp Web or WhatsApp Desktop Application
 */
export function openWhatsAppUrl(cleanPhoneDigits: string, text: string): void {
  const encodedText = encodeURIComponent(text);
  const url = `https://wa.me/${cleanPhoneDigits}?text=${encodedText}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * Records an immutable ISO 15189 audit trail entry for WhatsApp / Email dispatch
 */
export async function logDispatchAudit(
  channel: 'WHATSAPP' | 'EMAIL',
  entityType: 'RESULT' | 'REPORT' | 'PATIENT',
  entityId: string,
  recipient: string,
  extraDetails?: string
): Promise<void> {
  try {
    await api.post('/audit', {
      action: channel === 'WHATSAPP' ? 'WHATSAPP' : 'EMAIL',
      entity_type: entityType,
      entity_id: entityId,
      details: `${channel} result delivery to ${recipient}${extraDetails ? ` (${extraDetails})` : ''}`,
    });
  } catch (err) {
    // Non-blocking log catch
    console.warn(`[Audit] Failed to log ${channel} dispatch:`, err);
  }
}
