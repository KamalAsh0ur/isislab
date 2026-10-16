import api from './api';
import type {
  ReferralLab,
  SampleReferral,
  CreateReferralLabPayload,
  CreateSampleReferralPayload,
  UpdateSampleReferralStatusPayload,
  SampleReferralFilter,
} from '../types/referral';

export const getReferralLabs = async (activeOnly?: boolean): Promise<ReferralLab[]> => {
  const response = await api.get<{ data: ReferralLab[]; total: number }>('/referral-labs', {
    params: activeOnly !== undefined ? { active_only: activeOnly } : undefined,
  });
  return response.data.data;
};

export const getReferralLabById = async (id: number): Promise<ReferralLab> => {
  const response = await api.get<{ data: ReferralLab }>(`/referral-labs/${id}`);
  return response.data.data;
};

export const createReferralLab = async (payload: CreateReferralLabPayload): Promise<ReferralLab> => {
  const response = await api.post<{ message: string; data: ReferralLab }>('/referral-labs', payload);
  return response.data.data;
};

export const updateReferralLab = async (id: number, payload: Partial<CreateReferralLabPayload>): Promise<ReferralLab> => {
  const response = await api.put<{ message: string; data: ReferralLab }>(`/referral-labs/${id}`, payload);
  return response.data.data;
};

export const deleteReferralLab = async (id: number): Promise<void> => {
  await api.delete(`/referral-labs/${id}`);
};

export const getSampleReferrals = async (filter?: SampleReferralFilter): Promise<SampleReferral[]> => {
  const response = await api.get<{ data: SampleReferral[]; total: number }>('/sample-referrals', {
    params: filter,
  });
  return response.data.data;
};

export const getSampleReferralById = async (id: number): Promise<SampleReferral> => {
  const response = await api.get<{ data: SampleReferral }>(`/sample-referrals/${id}`);
  return response.data.data;
};

export const createSampleReferral = async (payload: CreateSampleReferralPayload): Promise<SampleReferral> => {
  const response = await api.post<{ message: string; data: SampleReferral }>('/sample-referrals', payload);
  return response.data.data;
};

export const updateSampleReferral = async (id: number, payload: Partial<CreateSampleReferralPayload>): Promise<SampleReferral> => {
  const response = await api.put<{ message: string; data: SampleReferral }>(`/sample-referrals/${id}`, payload);
  return response.data.data;
};

export const updateSampleReferralStatus = async (
  id: number,
  payload: UpdateSampleReferralStatusPayload
): Promise<SampleReferral> => {
  const response = await api.post<{ message: string; data: SampleReferral }>(`/sample-referrals/${id}/status`, payload);
  return response.data.data;
};

export const deleteSampleReferral = async (id: number): Promise<void> => {
  await api.delete(`/sample-referrals/${id}`);
};
