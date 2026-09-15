import api from './api';
import { Report, ReportCreatePayload } from '../types/report';

export const getReports = async (limit?: number, offset?: number): Promise<{ data: Report[]; total: number }> => {
  const params = new URLSearchParams();
  if (limit) params.append('limit', limit.toString());
  if (offset) params.append('offset', offset.toString());
  
  const query = params.toString() ? `?${params.toString()}` : '';
  const response = await api.get(`/reports${query}`);
  return {
    data: response.data.data,
    total: response.data.total
  };
};

export const getReport = async (id: number): Promise<Report> => {
  const response = await api.get(`/reports/${id}`);
  return response.data.data;
};

export const getReportsByEntity = async (type: string, entityId: string): Promise<Report[]> => {
  const params = new URLSearchParams({ type, entity_id: entityId });
  const response = await api.get(`/entities/${entityId}/reports?${params.toString()}`);
  return response.data.data;
};

export const createReport = async (payload: ReportCreatePayload): Promise<{ status: string }> => {
  const response = await api.post('/reports', payload);
  return response.data.data;
};
