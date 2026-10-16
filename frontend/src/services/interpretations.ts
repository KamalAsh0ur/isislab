import api from './api';
import type {
  ClinicalInterpretation,
  ClinicalInterpretationVersion,
  InterpretationTemplate,
  SaveDraftPayload,
  SignInterpretationPayload,
  AmendInterpretationPayload,
  InterpretationResponse,
} from '../types/interpretation';

/**
 * Fetch clinical interpretation and its immutable version history for a given order.
 * Returns null interpretation if none exists yet.
 */
export async function getInterpretation(
  orderId: number | string
): Promise<{ interpretation: ClinicalInterpretation | null; versions: ClinicalInterpretationVersion[] }> {
  try {
    const res = await api.get<InterpretationResponse>(`/orders/${orderId}/interpretation`);
    return {
      interpretation: res.data?.data || null,
      versions: res.data?.versions || [],
    };
  } catch (error: any) {
    if (error?.response?.status === 404) {
      return { interpretation: null, versions: [] };
    }
    throw error;
  }
}

/**
 * Save or update a clinical interpretation draft.
 * Can be performed by OPERATOR or ADMIN technicians.
 */
export async function saveInterpretationDraft(
  orderId: number | string,
  payload: SaveDraftPayload
): Promise<{ interpretation: ClinicalInterpretation; versions: ClinicalInterpretationVersion[] }> {
  const res = await api.post<InterpretationResponse>(`/orders/${orderId}/interpretation/draft`, payload);
  return {
    interpretation: res.data.data,
    versions: res.data.versions || [],
  };
}

/**
 * Officially sign and finalize a clinical interpretation (ISO 15189:2022 clause 7.4.1.2).
 * Atomic transaction requiring clinical report signing authority and registered clinical title.
 */
export async function signInterpretation(
  orderId: number | string,
  payload: SignInterpretationPayload
): Promise<{ interpretation: ClinicalInterpretation; versions: ClinicalInterpretationVersion[] }> {
  const res = await api.post<InterpretationResponse>(`/orders/${orderId}/interpretation/sign`, payload);
  return {
    interpretation: res.data.data,
    versions: res.data.versions || [],
  };
}

/**
 * Issue an amended clinical report (ISO 15189:2022 clause 7.4.1.8).
 * Requires an explicit amendment reason and clinical signing authority.
 */
export async function amendInterpretation(
  orderId: number | string,
  payload: AmendInterpretationPayload
): Promise<{ interpretation: ClinicalInterpretation; versions: ClinicalInterpretationVersion[] }> {
  const res = await api.post<InterpretationResponse>(`/orders/${orderId}/interpretation/amendments`, payload);
  return {
    interpretation: res.data.data,
    versions: res.data.versions || [],
  };
}

/**
 * Fetch clinical macro templates from the library.
 * Filterable by discipline ('Hematology', 'Biochemistry', 'Lipidology', etc.).
 */
export async function getInterpretationTemplates(
  discipline?: string,
  all: boolean = false
): Promise<InterpretationTemplate[]> {
  const params: Record<string, string> = {};
  if (discipline) params.discipline = discipline;
  if (all) params.all = '1';

  const res = await api.get<{ status: string; data: InterpretationTemplate[] }>('/clinical/templates', { params });
  return res.data?.data || [];
}

/**
 * Fetch a single interpretation template by ID or code.
 */
export async function getInterpretationTemplate(idOrCode: number | string): Promise<InterpretationTemplate> {
  const res = await api.get<{ status: string; data: InterpretationTemplate }>(`/clinical/templates/${idOrCode}`);
  return res.data.data;
}

/**
 * Create a new clinical macro template with clinical governance attributes.
 */
export async function createInterpretationTemplate(
  template: Partial<InterpretationTemplate>
): Promise<InterpretationTemplate> {
  const res = await api.post<{ status: string; data: InterpretationTemplate }>('/clinical/templates', template);
  return res.data.data;
}

/**
 * Update an existing clinical macro template.
 */
export async function updateInterpretationTemplate(
  id: number,
  template: Partial<InterpretationTemplate>
): Promise<InterpretationTemplate> {
  const res = await api.put<{ status: string; data: InterpretationTemplate }>(`/clinical/templates/${id}`, template);
  return res.data.data;
}

/**
 * Delete / deactivate a template.
 */
export async function deleteInterpretationTemplate(id: number): Promise<void> {
  await api.delete(`/clinical/templates/${id}`);
}
