export type ConsentType =
  | 'GENERAL_TESTING'
  | 'GENETIC_TESTING'
  | 'DATA_SHARING_RESEARCH'
  | 'HIV_INFECTIOUS'
  | 'SPECIMEN_RETENTION';

export type ConsentStatus = 'GRANTED' | 'REVOKED' | 'EXPIRED';

export interface PatientConsent {
  id: number;
  patient_id: string;
  consent_type: ConsentType;
  status: ConsentStatus;
  granted_at: number;
  expires_at?: number;
  revoked_at?: number;
  witness_name?: string;
  notes?: string;
  created_by: string;
  created_at: number;
  updated_at: number;
  patient_name?: string;
}

export interface CreateConsentPayload {
  consent_type: ConsentType;
  status?: ConsentStatus;
  expires_at?: number;
  witness_name?: string;
  notes?: string;
}

export interface UpdateConsentPayload {
  status?: ConsentStatus;
  consent_type?: ConsentType;
  witness_name?: string;
  notes?: string;
  expires_at?: number;
}

export const CONSENT_TYPE_LABELS: Record<ConsentType, { en: string; ar: string; descEn: string; descAr: string }> = {
  GENERAL_TESTING: {
    en: 'General Clinical & Diagnostic Testing',
    ar: 'الفحوصات السريرية والتشخيصية العامة',
    descEn: 'Consent for routine blood, biochemistry, hematology, and microbiological investigations.',
    descAr: 'موافقة على التحاليل الروتينية للدم والكيمياء الحيوية وأمراض الدم والأحياء الدقيقة.'
  },
  GENETIC_TESTING: {
    en: 'Genetic & Molecular Screening',
    ar: 'الفحص الجيني والجزيئي',
    descEn: 'Informed consent for DNA/RNA sequencing, hereditary risk analysis, and chromosomal studies.',
    descAr: 'موافقة مستنيرة على تسلسل الحمض النووي وفحوصات المخاطر الوراثية والدراسات الصبغية.'
  },
  DATA_SHARING_RESEARCH: {
    en: 'De-Identified Data Sharing & Scientific Research',
    ar: 'مشاركة البيانات مجهولة الهوية والبحث العلمي',
    descEn: 'Consent to utilize anonymized diagnostic findings for epidemiological studies and scientific advancement.',
    descAr: 'موافقة على استخدام النتائج التشخيصية المجهولة في الدراسات الوبائية والأبحاث العلمية.'
  },
  HIV_INFECTIOUS: {
    en: 'Confidential Infectious Disease Screening (HIV/Hepatitis)',
    ar: 'فحص الأمراض المعدية السرية (فيروس نقص المناعة / الكبد الوبائي)',
    descEn: 'Confidential pre-test and post-test counseling consent for high-consequence communicable pathogens.',
    descAr: 'موافقة المشورة السرية قبل وبعد الفحص للفيروسات ومسببات الأمراض شديدة الحساسية.'
  },
  SPECIMEN_RETENTION: {
    en: 'Long-term Specimen Biobanking & Retention',
    ar: 'حفظ العينات طويلة الأمد في البنك الحيوي',
    descEn: 'Authorization to preserve residual biological samples in cryogenic storage for future re-testing or clinical follow-up.',
    descAr: 'إذن بحفظ العينات البيولوجية المتبقية في التبريد الفائق لإعادة الفحص مستقبلاً أو المتابعة السريرية.'
  }
};
