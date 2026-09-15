import api from './api';
import type { TestResult, ResultFilter, ResultListResponse } from '../types/result';

// Map backend status strings to frontend enum values
interface BackendResult {
  id: number;
  result_id: string;
  order_id: number;
  test_definition_id?: number;
  test_parameter?: string;
  value: string;
  unit?: string;
  reference_range?: string;
  reference_low?: number;
  reference_high?: number;
  flag: string;
  status: string;
  measured_by?: string;
  measured_date?: number;
  reviewed_by?: string;
  reviewed_date?: number;
  validated_by?: string;
  validated_date?: number;
  released_by?: string;
  released_date?: number;
  comment?: string;
  notes?: string;
}

const mapStatus = (backendStatus: string): TestResult['status'] => {
  const statusMap: Record<string, TestResult['status']> = {
    'Ausstehend': 'PENDING',
    'Eingegeben': 'ENTERED',
    'Überprüft': 'REVIEWED',
    'Validiert': 'VALIDATED',
    'Freigegeben': 'RELEASED',
    'Abgelehnt': 'REJECTED',
    'Wiederholung': 'REPEATED',
    'PENDING': 'PENDING',
    'ENTERED': 'ENTERED',
    'REVIEWED': 'REVIEWED',
    'VALIDATED': 'VALIDATED',
    'RELEASED': 'RELEASED',
    'REJECTED': 'REJECTED',
    'REPEATED': 'REPEATED',
  };
  return statusMap[backendStatus] || 'PENDING';
};

// Map backend flag strings to frontend enum values
const mapFlag = (backendFlag: string): TestResult['flag'] => {
  const flagMap: Record<string, TestResult['flag']> = {
    'Normal': 'NORMAL',
    'Niedrig': 'LOW',
    'Hoch': 'HIGH',
    'Erhöht': 'HIGH',  // Backend uses "Erhöht" for elevated
    'Kritisch': 'CRITICAL',
    'NORMAL': 'NORMAL',
    'LOW': 'LOW',
    'HIGH': 'HIGH',
    'CRITICAL': 'CRITICAL',
    'UNDEFINED': 'UNDEFINED',
    'UNKNOWN': 'UNDEFINED',
    'Unbekannt': 'UNDEFINED',
  };
  return flagMap[backendFlag] || 'UNDEFINED';
};

// Transform backend result to frontend result
const transformResult = (backendResult: BackendResult): TestResult => {
  return {
    id: backendResult.id,
    result_id: backendResult.result_id,
    order_id: String(backendResult.order_id),
    test_definition_id: backendResult.test_definition_id || 0,
    test_parameter: backendResult.test_parameter || '',
    value: backendResult.value || '',
    unit: backendResult.unit || '',
    reference_range: backendResult.reference_range || '',
    reference_low: backendResult.reference_low || 0,
    reference_high: backendResult.reference_high || 0,
    flag: mapFlag(backendResult.flag),
    status: mapStatus(backendResult.status),
    measured_by: backendResult.measured_by || '',
    measured_date: backendResult.measured_date || 0,
    comment: backendResult.comment || backendResult.notes || '',
    reviewed_by: backendResult.reviewed_by || '',
    reviewed_date: backendResult.reviewed_date || 0,
    validated_by: backendResult.validated_by || '',
    validated_date: backendResult.validated_date || 0,
    released_by: backendResult.released_by || '',
    released_date: backendResult.released_date || 0,
  };
};

const mapStatusToBackend = (status: string): string => {
  return status;
};

export const getResults = async (filters?: ResultFilter): Promise<ResultListResponse> => {
  const translatedFilters = filters ? {
    ...filters,
    status: filters.status ? mapStatusToBackend(filters.status) : undefined,
  } : undefined;
  const response = await api.get<{ data: BackendResult[]; total: number }>('/results', {
    params: translatedFilters,
  });

  // Transform backend response to frontend format
  const results = response.data.data.map(transformResult);

  return {
    results,
    total: response.data.total ?? results.length,
    limit: filters?.limit || results.length,
    offset: filters?.offset || 0,
  };
};

export const getResultById = async (id: string): Promise<TestResult> => {
  const response = await api.get<{ data: BackendResult }>(`/results/${id}`);
  return transformResult(response.data.data);
};

export const createResult = async (result: Omit<TestResult, 'id' | 'measured_date' | 'reviewed_date' | 'reviewed_by' | 'validated_date' | 'validated_by' | 'released_date' | 'released_by'>): Promise<TestResult> => {
  const response = await api.post<{ data: BackendResult }>('/results', {
    result_id: result.result_id,
    order_id: (() => { const n = parseInt(result.order_id ?? '', 10); if (isNaN(n)) throw new Error('Invalid order_id'); return n; })(),
    test_definition_id: result.test_definition_id,
    value: result.value,
    unit: result.unit,
    reference_low: result.reference_low,
    reference_high: result.reference_high,
    reference_range: result.reference_range,
    flag: result.flag,
    status: mapStatusToBackend(result.status || 'PENDING'),
    measured_by: result.measured_by,
    comment: result.comment,
  });
  return transformResult(response.data.data);
};

export const updateResult = async (id: string, result: Partial<TestResult>): Promise<TestResult> => {
  const updateData: Record<string, unknown> = {};

  if (result.result_id !== undefined) updateData.result_id = result.result_id;
  if (result.order_id !== undefined) {
    const n = parseInt(result.order_id, 10);
    // Only send order_id if it is a numeric string (DB foreign key)
    if (!isNaN(n)) updateData.order_id = n;
  }
  if (result.test_definition_id !== undefined) updateData.test_definition_id = result.test_definition_id;
  if (result.value !== undefined) updateData.value = result.value;
  if (result.unit !== undefined) updateData.unit = result.unit;
  if (result.reference_low !== undefined) updateData.reference_low = result.reference_low;
  if (result.reference_high !== undefined) updateData.reference_high = result.reference_high;
  if (result.reference_range !== undefined) updateData.reference_range = result.reference_range;
  if (result.flag !== undefined) updateData.flag = result.flag;
  if (result.status !== undefined) updateData.status = mapStatusToBackend(result.status);
  if (result.measured_by !== undefined) updateData.measured_by = result.measured_by;
  if (result.comment !== undefined) updateData.comment = result.comment;

  const response = await api.put<{ data: BackendResult }>(`/results/${id}`, updateData);
  return transformResult(response.data.data);
};

export const deleteResult = async (id: string): Promise<void> => {
  await api.delete(`/results/${id}`);
};

// ---------------------------------------------------------------------------
// Result Lifecycle Transitions (ISO 15189)
// ---------------------------------------------------------------------------

export const reviewResult = async (resultId: string): Promise<TestResult> => {
  const response = await api.post<{ data: BackendResult }>(`/results/${resultId}/review`);
  return transformResult(response.data.data);
};

export const validateResult = async (resultId: string): Promise<TestResult> => {
  const response = await api.post<{ data: BackendResult }>(`/results/${resultId}/validate`);
  return transformResult(response.data.data);
};

export const releaseResult = async (resultId: string): Promise<TestResult> => {
  const response = await api.post<{ data: BackendResult }>(`/results/${resultId}/release`);
  return transformResult(response.data.data);
};

export const correctResult = async (resultId: string, correction: {
  value?: string;
  unit?: string;
  comment?: string;
  reason: string;
}): Promise<TestResult> => {
  const response = await api.post<{ data: BackendResult }>(`/results/${resultId}/correct`, correction);
  return transformResult(response.data.data);
};
