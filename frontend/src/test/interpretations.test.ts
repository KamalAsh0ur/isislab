import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getInterpretation,
  saveInterpretationDraft,
  signInterpretation,
  amendInterpretation,
  getInterpretationTemplates,
} from '../services/interpretations';
import { generateResultWhatsAppMessage } from '../utils/whatsapp';
import api from '../services/api';

vi.mock('../services/api');

describe('Clinical Interpretations & Diagnostic Comments (ISO 15189:2022)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Interpretation API Service', () => {
    it('fetches interpretation and version history for an order', async () => {
      const mockData = {
        status: 'success',
        data: {
          id: 1,
          interpretation_id: 'INT-ORD-01',
          order_id: 101,
          current_version: 1,
          status: 'DRAFT',
          created_by: 'tech1',
          created_at: 1700000000,
          updated_at: 1700000000,
          latest_version: {
            interpretation_id: 'INT-ORD-01',
            version_number: 1,
            status: 'DRAFT',
            category: 'DIAGNOSTIC_SUMMARY',
            summary_text_en: 'Microcytic anemia',
            summary_text_ar: 'أنيميا صغيرة الكريات',
            author_username: 'tech1',
            author_name: 'Tech 1',
          },
        },
        versions: [
          {
            interpretation_id: 'INT-ORD-01',
            version_number: 1,
            status: 'DRAFT',
            summary_text_en: 'Microcytic anemia',
            author_username: 'tech1',
          },
        ],
      };

      vi.mocked(api.get).mockResolvedValueOnce({ data: mockData });

      const res = await getInterpretation(101);
      expect(api.get).toHaveBeenCalledWith('/orders/101/interpretation');
      expect(res.interpretation).not.toBeNull();
      expect(res.interpretation?.status).toBe('DRAFT');
      expect(res.versions).toHaveLength(1);
    });

    it('returns null interpretation gracefully when API responds with 404', async () => {
      vi.mocked(api.get).mockRejectedValueOnce({
        response: { status: 404 },
      });

      const res = await getInterpretation(999);
      expect(res.interpretation).toBeNull();
      expect(res.versions).toEqual([]);
    });

    it('saves a clinical interpretation draft', async () => {
      const payload = {
        summary_text_en: 'Draft observation',
        summary_text_ar: 'مسودة ملاحظة',
      };
      const mockResponse = {
        status: 'success',
        data: { id: 1, status: 'DRAFT', current_version: 1 },
        versions: [{ version_number: 1, status: 'DRAFT' }],
      };

      vi.mocked(api.post).mockResolvedValueOnce({ data: mockResponse });

      const res = await saveInterpretationDraft(101, payload);
      expect(api.post).toHaveBeenCalledWith('/orders/101/interpretation/draft', payload);
      expect(res.interpretation.status).toBe('DRAFT');
    });

    it('signs and finalizes a clinical interpretation', async () => {
      const payload = {
        summary_text_en: 'Severe iron deficiency anemia pattern.',
        summary_text_ar: 'نمط أنيميا نقص حديد شديدة.',
      };
      const mockResponse = {
        status: 'success',
        data: { id: 1, status: 'FINAL_SIGNED', current_version: 2 },
        versions: [{ version_number: 2, status: 'FINAL_SIGNED' }],
      };

      vi.mocked(api.post).mockResolvedValueOnce({ data: mockResponse });

      const res = await signInterpretation(101, payload);
      expect(api.post).toHaveBeenCalledWith('/orders/101/interpretation/sign', payload);
      expect(res.interpretation.status).toBe('FINAL_SIGNED');
      expect(res.interpretation.current_version).toBe(2);
    });

    it('issues a formal clinical amendment with required reason', async () => {
      const payload = {
        amendment_reason: 'Repeat test performed; corrected diagnosis to thalassemia trait.',
        summary_text_en: 'Hb electrophoresis pattern consistent with beta-thalassemia trait.',
        summary_text_ar: 'الفصل الكهربائي للهيموجلوبين يتوافق مع سمة أنيميا البحر المتوسط.',
      };
      const mockResponse = {
        status: 'success',
        data: { id: 1, status: 'AMENDED', current_version: 3 },
        versions: [{ version_number: 3, status: 'AMENDED' }],
      };

      vi.mocked(api.post).mockResolvedValueOnce({ data: mockResponse });

      const res = await amendInterpretation(101, payload);
      expect(api.post).toHaveBeenCalledWith('/orders/101/interpretation/amendments', payload);
      expect(res.interpretation.status).toBe('AMENDED');
      expect(res.interpretation.current_version).toBe(3);
    });

    it('fetches approved templates with discipline filter', async () => {
      const mockTemplates = [
        {
          id: 1,
          code: 'CBC_MICRO_ANEMIA',
          discipline: 'Hematology',
          title_en: 'Microcytic Anemia',
          title_ar: 'أنيميا نقص الحديد',
          template_en: 'Microcytic hypochromic red cell morphology.',
          template_ar: 'كريات دم حمراء صغيرة وناقصة الصباغ.',
          clinical_reference: 'WHO Guidelines on Anemia 2024',
          reviewed_by_clinician: 'Prof. Dr. Tariq Mansour',
          status: 'APPROVED',
          is_active: true,
        },
      ];

      vi.mocked(api.get).mockResolvedValueOnce({
        data: { status: 'success', data: mockTemplates },
      });

      const templates = await getInterpretationTemplates('Hematology');
      expect(api.get).toHaveBeenCalledWith('/clinical/templates', {
        params: { discipline: 'Hematology' },
      });
      expect(templates).toHaveLength(1);
      expect(templates[0].code).toBe('CBC_MICRO_ANEMIA');
      expect(templates[0].clinical_reference).toContain('WHO Guidelines');
    });
  });

  describe('Controlled WhatsApp Clinical Sharing (ISO 15189)', () => {
    const baseOpts = {
      patientId: 'PAT-2026-001',
      patientNameEn: 'Ahmed Mahmoud',
      patientNameAr: 'أحمد محمود',
      orderId: 'ORD-101',
      results: [
        { testName: 'Hemoglobin', value: '7.8', unit: 'g/dL', flag: 'LOW', referenceRange: '13.0 - 17.0' },
      ],
      reportUrl: 'https://isislab.med/reports/101',
    };

    it('does NOT include clinical interpretation when includeInMessage is false (maintains privacy)', () => {
      const msg = generateResultWhatsAppMessage({
        ...baseOpts,
        clinicalInterpretation: {
          summaryEn: 'Severe microcytic anemia requiring workup.',
          summaryAr: 'أنيميا شديدة تحتاج لمتابعة.',
          status: 'FINAL_SIGNED',
          includeInMessage: false, // OPT-OUT DEFAULT
        },
      });

      expect(msg).not.toContain('Severe microcytic anemia');
      expect(msg).not.toContain('أنيميا شديدة');
      expect(msg).not.toContain('التفسير والملاحظات السريرية');
    });

    it('does NOT include clinical interpretation when status is DRAFT even if checked', () => {
      const msg = generateResultWhatsAppMessage({
        ...baseOpts,
        clinicalInterpretation: {
          summaryEn: 'Unfinalized draft remarks.',
          status: 'DRAFT',
          includeInMessage: true,
        },
      });

      expect(msg).not.toContain('Unfinalized draft remarks');
    });

    it('includes finalized clinical remarks and clinician signature in Arabic message when explicitly opted in', () => {
      const msg = generateResultWhatsAppMessage({
        ...baseOpts,
        language: 'ar',
        clinicalInterpretation: {
          summaryAr: 'صورة الدم تظهر أنيميا حادة ناقصة الصباغ.',
          recommendationsAr: 'ينصح بقياس الفيريتين واستشارة أخصائي أمراض الدم.',
          signedByName: 'أ.د. طارق منصور',
          signedByTitle: 'استشاري الباثولوجيا الإكلينيكية',
          status: 'FINAL_SIGNED',
          includeInMessage: true, // EXPLICIT OPT-IN
        },
      });

      expect(msg).toContain('التفسير والملاحظات السريرية المعتمدة (ISO 15189)');
      expect(msg).toContain('صورة الدم تظهر أنيميا حادة ناقصة الصباغ');
      expect(msg).toContain('ينصح بقياس الفيريتين');
      expect(msg).toContain('أ.د. طارق منصور');
      expect(msg).toContain('استشاري الباثولوجيا الإكلينيكية');
    });

    it('includes finalized clinical remarks and clinician signature in English message when opted in', () => {
      const msg = generateResultWhatsAppMessage({
        ...baseOpts,
        language: 'en',
        clinicalInterpretation: {
          summaryEn: 'Marked microcytic hypochromic anemia with low MCV and MCH.',
          recommendationsEn: 'Recommend serum ferritin and iron profile.',
          signedByName: 'Prof. Dr. Tariq Mansour',
          signedByTitle: 'Consultant Clinical Pathologist',
          status: 'FINAL_SIGNED',
          includeInMessage: true,
        },
      });

      expect(msg).toContain('Clinically Authorized Interpretation (ISO 15189)');
      expect(msg).toContain('Marked microcytic hypochromic anemia');
      expect(msg).toContain('Recommend serum ferritin');
      expect(msg).toContain('Prof. Dr. Tariq Mansour');
      expect(msg).toContain('Consultant Clinical Pathologist');
    });

    it('includes amended clinical remarks when status is AMENDED', () => {
      const msg = generateResultWhatsAppMessage({
        ...baseOpts,
        language: 'bilingual',
        clinicalInterpretation: {
          summaryEn: 'Revised clinical evaluation after repeat testing.',
          summaryAr: 'تقييم سريري معدل بعد إعادة الفحص.',
          status: 'AMENDED',
          includeInMessage: true,
        },
      });

      expect(msg).toContain('Clinical Remarks / التفسير السريري المعتمد');
      expect(msg).toContain('Revised clinical evaluation after repeat testing.');
      expect(msg).toContain('تقييم سريري معدل بعد إعادة الفحص.');
    });
  });
});
