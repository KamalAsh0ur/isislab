import api from './api';
import type { PatientConsent, CreateConsentPayload, UpdateConsentPayload } from '../types/consent';

export const getPatientConsents = async (patientId: string): Promise<PatientConsent[]> => {
  const response = await api.get<{ data: PatientConsent[] }>(`/patients/${patientId}/consents`);
  return response.data.data;
};

export const getPatientConsentById = async (id: number): Promise<PatientConsent> => {
  const response = await api.get<{ data: PatientConsent }>(`/consents/${id}`);
  return response.data.data;
};

export const createPatientConsent = async (
  patientId: string,
  payload: CreateConsentPayload
): Promise<PatientConsent> => {
  const response = await api.post<{ data: PatientConsent }>(`/patients/${patientId}/consents`, payload);
  return response.data.data;
};

export const updatePatientConsent = async (
  id: number,
  payload: UpdateConsentPayload
): Promise<PatientConsent> => {
  const response = await api.put<{ data: PatientConsent }>(`/consents/${id}`, payload);
  return response.data.data;
};

export const deletePatientConsent = async (id: number): Promise<void> => {
  await api.delete(`/consents/${id}`);
};
