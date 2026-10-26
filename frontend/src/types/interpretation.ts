export type ClinicalInterpretationStatus = 'DRAFT' | 'FINAL_SIGNED' | 'AMENDED';

export type ClinicalInterpretationCategory =
  | 'DIAGNOSTIC_SUMMARY'
  | 'CLINICAL_CORRELATION'
  | 'RECOMMENDATION'
  | 'CRITICAL_ALERT'
  | 'METHODOLOGY_NOTE'
  | 'METHODOLOGY_LIMITATION'
  | 'SPECIMEN_QUALITY'
  | 'FOLLOWUP_RECOMMENDATION'
  | 'DIAGNOSTIC_IMPRESSION'
  | 'NORMAL_FINDING';

export interface ClinicalInterpretationVersion {
  id?: number;
  interpretation_id: string;
  version_number: number;
  status: ClinicalInterpretationStatus;
  category: ClinicalInterpretationCategory;
  summary_text_en?: string;
  summary_text_ar?: string;
  recommendations_en?: string;
  recommendations_ar?: string;
  source_template_code?: string;
  source_template_version?: number;
  author_username: string;
  author_name: string;
  signed_by_username?: string;
  signed_by_name?: string;
  signed_by_title?: string;
  signed_at?: number;
  amendment_reason?: string;
  created_at?: number;
}

export interface ClinicalInterpretation {
  id: number;
  interpretation_id: string;
  order_id: number;
  current_version: number;
  status: ClinicalInterpretationStatus;
  created_by: string;
  created_at: number;
  updated_at: number;
  latest_version?: ClinicalInterpretationVersion;
}

export type InterpretationTemplateStatus = 'DRAFT' | 'UNDER_REVIEW' | 'APPROVED' | 'DEPRECATED';

export interface InterpretationTemplate {
  id: number;
  code: string;
  discipline: string;
  title_en: string;
  title_ar: string;
  template_en: string;
  template_ar: string;
  recommendations_en?: string;
  recommendations_ar?: string;
  clinical_reference?: string;
  reviewed_by_clinician?: string;
  version: number;
  advisory_disclaimer_en?: string;
  advisory_disclaimer_ar?: string;
  applicable_tests?: string;
  status: InterpretationTemplateStatus;
  is_active: boolean;
  created_at: number;
  updated_at: number;
}

export interface SaveDraftPayload {
  summary_text_en?: string;
  summary_text_ar?: string;
  recommendations_en?: string;
  recommendations_ar?: string;
  source_template_code?: string;
  category?: ClinicalInterpretationCategory;
}

export interface SignInterpretationPayload {
  summary_text_en?: string;
  summary_text_ar?: string;
  recommendations_en?: string;
  recommendations_ar?: string;
  source_template_code?: string;
  category?: ClinicalInterpretationCategory;
}

export interface AmendInterpretationPayload {
  amendment_reason: string;
  summary_text_en?: string;
  summary_text_ar?: string;
  recommendations_en?: string;
  recommendations_ar?: string;
  source_template_code?: string;
}

export interface InterpretationResponse {
  status: string;
  data: ClinicalInterpretation;
  versions: ClinicalInterpretationVersion[];
  message?: string;
}
