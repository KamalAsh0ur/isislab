import api from './api';
import type { Patient, MatchPatientsResponse } from '../types/patient';

interface ListPatientsResponse {
  data: Patient[];
}

interface GetPatientResponse {
  data: Patient;
}

interface CreatePatientResponse {
  message?: string;
  id?: number;
  patient_id?: string;
  data?: Patient;
}

export const patientsService = {
  listPatients: async (query?: string): Promise<Patient[]> => {
    const params = new URLSearchParams();
    if (query) params.append('q', query);
    const response = await api.get<ListPatientsResponse>(`/patients?${params.toString()}`);
    return response.data.data;
  },

  getPatient: async (id: number): Promise<Patient> => {
    const response = await api.get<GetPatientResponse>(`/patients/${id}`);
    return response.data.data;
  },

  matchPatients: async (params: { phone?: string; name?: string }): Promise<MatchPatientsResponse> => {
    const searchParams = new URLSearchParams();
    if (params.phone) searchParams.append('phone', params.phone);
    if (params.name) searchParams.append('name', params.name);
    const response = await api.get<MatchPatientsResponse>(`/patients/match?${searchParams.toString()}`);
    return response.data;
  },

  createPatient: async (patient: Omit<Patient, 'id' | 'created_at' | 'updated_at'> & { confirm_duplicate?: boolean }): Promise<Patient> => {
    const response = await api.post<CreatePatientResponse>('/patients', patient);
    if (response.data.data) {
      return response.data.data;
    }
    return {
      ...patient,
      id: response.data.id,
      patient_id: response.data.patient_id || patient.patient_id,
    };
  },

  updatePatient: async (id: number, patient: Partial<Patient>): Promise<void> => {
    await api.put(`/patients/${id}`, patient);
  }
};
