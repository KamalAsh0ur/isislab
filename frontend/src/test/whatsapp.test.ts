import { describe, it, expect } from 'vitest';
import {
  normalizePhoneNumber,
  generateResultWhatsAppMessage,
  generateLongitudinalWhatsAppMessage,
  generateLongitudinalEmail,
} from '../utils/whatsapp';

describe('WhatsApp Clinical Delivery Utility', () => {
  describe('normalizePhoneNumber', () => {
    it('normalizes Egyptian local numbers with 010, 011, 012, 015 prefix', () => {
      const res = normalizePhoneNumber('01012345678');
      expect(res.isValid).toBe(true);
      expect(res.cleanDigits).toBe('201012345678');
      expect(res.formattedDisplay).toBe('+201012345678');

      const res2 = normalizePhoneNumber('01198765432');
      expect(res2.isValid).toBe(true);
      expect(res2.cleanDigits).toBe('201198765432');
    });

    it('normalizes international numbers with leading + and spaces', () => {
      const res = normalizePhoneNumber('+20 101 234 5678');
      expect(res.isValid).toBe(true);
      expect(res.cleanDigits).toBe('201012345678');
    });

    it('normalizes international numbers with 00 prefix', () => {
      const res = normalizePhoneNumber('00966501234567');
      expect(res.isValid).toBe(true);
      expect(res.cleanDigits).toBe('966501234567');
    });

    it('rejects empty or invalid phone numbers', () => {
      expect(normalizePhoneNumber('').isValid).toBe(false);
      expect(normalizePhoneNumber('123').isValid).toBe(false);
      expect(normalizePhoneNumber('abcdefg').isValid).toBe(false);
    });
  });

  describe('generateResultWhatsAppMessage', () => {
    it('generates bilingual message with ISIS Lab header, patient info, and clinical results', () => {
      const message = generateResultWhatsAppMessage({
        patientNameEn: 'Ahmed Hassan',
        patientNameAr: 'أحمد حسن',
        patientId: 'PAT-2026-001',
        orderId: 'ORD-100',
        visitDate: '2026-10-13',
        validatorName: 'Dr. John Doe',
        results: [
          {
            testName: 'Hemoglobin',
            value: '14.2',
            unit: 'g/dL',
            flag: 'NORMAL',
            referenceRange: '13.0 - 17.0',
          },
          {
            testName: 'Fasting Glucose',
            value: '135',
            unit: 'mg/dL',
            flag: 'HIGH',
            referenceRange: '70 - 99',
          },
        ],
        reportUrl: 'https://isislab.med/reports/visit/42',
        language: 'bilingual',
      });

      expect(message).toContain('ISIS LAB');
      expect(message).toContain('ISO 15189');
      expect(message).toContain('Ahmed Hassan');
      expect(message).toContain('PAT-2026-001');
      expect(message).toContain('Hemoglobin');
      expect(message).toContain('14.2 g/dL');
      expect(message).toContain('Fasting Glucose');
      expect(message).toContain('HIGH');
      expect(message).toContain('https://isislab.med/reports/visit/42');
      expect(message).toContain('Dr. John Doe');
    });

    it('generates English-only message when requested', () => {
      const message = generateResultWhatsAppMessage({
        patientNameEn: 'Sarah Connor',
        patientId: 'PAT-2026-002',
        results: [
          { testName: 'WBC', value: '6.5', unit: '10^3/uL', flag: 'NORMAL' },
        ],
        language: 'en',
      });

      expect(message).toContain('Verified Laboratory Results');
      expect(message).toContain('Sarah Connor');
      expect(message).toContain('*WBC:* 6.5 10^3/uL');
    });

    it('generates Arabic-only message when requested', () => {
      const message = generateResultWhatsAppMessage({
        patientNameAr: 'سارة منصور',
        patientId: 'PAT-2026-003',
        results: [
          { testName: 'HbA1c', value: '5.6', unit: '%', flag: 'NORMAL' },
        ],
        language: 'ar',
      });

      expect(message).toContain('معامل إيزيس للتحاليل الطبية');
      expect(message).toContain('سارة منصور');
      expect(message).toContain('النتائج المخبرية المعتمدة');
    });
  });

  describe('generateLongitudinalWhatsAppMessage', () => {
    it('summarizes multi-visit historical results', () => {
      const msg = generateLongitudinalWhatsAppMessage({
        patientNameEn: 'Tariq Al-Mansoor',
        patientId: 'PAT-HIST-001',
        totalVisits: 4,
        totalResults: 12,
        dateFrom: '2026-01-01',
        dateTo: '2026-10-13',
        keyResults: [
          { testName: 'Hemoglobin', value: '13.8', unit: 'g/dL' },
          { testName: 'Ferritin', value: '85', unit: 'ng/mL' },
        ],
        reportUrl: 'https://isislab.med/patients/1/history',
      });

      expect(msg).toContain('Comprehensive Longitudinal History Report');
      expect(msg).toContain('Total Visits');
      expect(msg).toContain('12');
      expect(msg).toContain('Hemoglobin');
      expect(msg).toContain('https://isislab.med/patients/1/history');
    });
  });

  describe('generateLongitudinalEmail', () => {
    it('generates subject, body and mailto link for email distribution', () => {
      const email = generateLongitudinalEmail({
        patientNameEn: 'Tariq Al-Mansoor',
        patientId: 'PAT-HIST-001',
        recipientEmail: 'patient@example.com',
        totalResults: 12,
        keyResults: [
          { testName: 'Hemoglobin', value: '13.8', unit: 'g/dL', referenceRange: '13.0-17.0' },
        ],
        reportUrl: 'https://isislab.med/reports/history/1',
      });

      expect(email.subject).toContain('Comprehensive Longitudinal Laboratory History');
      expect(email.subject).toContain('Tariq Al-Mansoor');
      expect(email.body).toContain('Hemoglobin: 13.8 g/dL');
      expect(email.body).toContain('ISO 15189');
      expect(email.mailtoUrl).toContain('mailto:patient@example.com');
      expect(email.mailtoUrl).toContain(encodeURIComponent(email.subject));
    });
  });
});
