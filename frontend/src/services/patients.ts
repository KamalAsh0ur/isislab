import api from './api';
import type { Patient } from '../types/patient';

interface ListPatientsResponse {
  data: Patient[];
}

interface GetPatientResponse {
  data: Patient;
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

  createPatient: async (patient: Omit<Patient, 'id' | 'created_at' | 'updated_at'>): Promise<void> => {
    await api.post('/patients', patient);
  },

  updatePatient: async (id: number, patient: Partial<Patient>): Promise<void> => {
    await api.put(`/patients/${id}`, patient);
  }
};
