import { describe, it, expect, vi } from 'vitest';
import { CONSENT_TYPE_LABELS, type ConsentType } from '../types/consent';
import { generateConsentFormPdf } from '../utils/consentPdf';
import type { Patient } from '../types/patient';

describe('Patient Consent Metadata & ISO 15189 Labels', () => {
  it('contains valid definitions for all standard clinical consent categories', () => {
    const requiredTypes: ConsentType[] = [
      'GENERAL_TESTING',
      'GENETIC_TESTING',
      'DATA_SHARING_RESEARCH',
      'HIV_INFECTIOUS',
      'SPECIMEN_RETENTION',
    ];

    requiredTypes.forEach((type) => {
      const meta = CONSENT_TYPE_LABELS[type];
      expect(meta).toBeDefined();
      expect(meta.en.length).toBeGreaterThan(0);
      expect(meta.ar.length).toBeGreaterThan(0);
      expect(meta.descEn.length).toBeGreaterThan(0);
      expect(meta.descAr.length).toBeGreaterThan(0);
    });
  });
});

describe('Consent PDF Generator', () => {
  it('opens a print window and writes ISO 15189 consent form', () => {
    const mockDocument = {
      write: vi.fn(),
      close: vi.fn(),
    };
    const mockWindow = {
      document: mockDocument,
    };
    const windowOpenSpy = vi.spyOn(window, 'open').mockReturnValue(mockWindow as any);

    const dummyPatient: Patient = {
      id: 1,
      patient_id: 'PAT-CONSENT-99',
      name_en: 'Victoria Sterling',
      name_ar: 'فيكتوريا ستيرلينغ',
      sex: 'F',
      date_of_birth: '1992-06-15',
      phone: '+49 151 23456789',
    };

    generateConsentFormPdf(dummyPatient, {
      id: 10,
      patient_id: 'PAT-CONSENT-99',
      consent_type: 'GENETIC_TESTING',
      status: 'GRANTED',
      granted_at: 1720000000,
      witness_name: 'Dr. Gregory House',
      created_by: 'admin',
      created_at: 1720000000,
      updated_at: 1720000000,
    });

    expect(windowOpenSpy).toHaveBeenCalledWith('', '_blank');
    expect(mockDocument.write).toHaveBeenCalledTimes(1);
    const writtenHtml = mockDocument.write.mock.calls[0][0];
    expect(writtenHtml).toContain('PAT-CONSENT-99');
    expect(writtenHtml).toContain('Victoria Sterling');
    expect(writtenHtml).toContain('Genetic & Molecular Screening');
    expect(writtenHtml).toContain('Dr. Gregory House');
    expect(writtenHtml).toContain('ISO 15189:2022 Compliance Form');
    expect(mockDocument.close).toHaveBeenCalledTimes(1);

    windowOpenSpy.mockRestore();
  });
});
