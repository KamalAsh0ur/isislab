import api from './api';
import type { Visit } from '../types/visit';

interface ListVisitsResponse {
  data: Visit[];
}

interface GetVisitResponse {
  data: Visit;
}

export const visitsService = {
  listVisitsByPatient: async (patientId: number): Promise<Visit[]> => {
    const params = new URLSearchParams();
    params.append('patient_id', patientId.toString());
    const response = await api.get<ListVisitsResponse>(`/visits?${params.toString()}`);
    return response.data.data;
  },

  getVisit: async (id: number): Promise<Visit> => {
    const response = await api.get<GetVisitResponse>(`/visits/${id}`);
    return response.data.data;
  },

  createVisit: async (visit: Omit<Visit, 'id' | 'created_at' | 'updated_at'>): Promise<void> => {
    await api.post('/visits', visit);
  },

  updateVisit: async (id: number, visit: Partial<Visit>): Promise<void> => {
    await api.put(`/visits/${id}`, visit);
  }
};
