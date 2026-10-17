import api from './api';
import type {
  B2bClient,
  B2bPriceRule,
  B2bTransaction,
  HomeVisitBooking,
  B2bPricingCalculationRequest,
  B2bPricingCalculationResponse
} from '../types/b2b';

export const getClients = async (params?: { type?: string; onlyActive?: boolean }): Promise<B2bClient[]> => {
  const queryParams: Record<string, string | boolean> = {};
  if (params?.type && params.type !== 'ALL') queryParams.type = params.type;
  if (params?.onlyActive !== undefined) queryParams.only_active = params.onlyActive;

  const response = await api.get('/b2b/clients', { params: queryParams });
  return response.data?.data || response.data || [];
};

export const getClient = async (id: number): Promise<B2bClient> => {
  const response = await api.get(`/b2b/clients/${id}`);
  return response.data?.data || response.data;
};

export const createClient = async (client: Partial<B2bClient>): Promise<{ id: number; message: string }> => {
  const response = await api.post('/b2b/clients', client);
  return response.data;
};

export const updateClient = async (id: number, client: Partial<B2bClient>): Promise<{ message: string }> => {
  const response = await api.put(`/b2b/clients/${id}`, client);
  return response.data;
};

export const deleteClient = async (id: number): Promise<{ message: string }> => {
  const response = await api.delete(`/b2b/clients/${id}`);
  return response.data;
};

export const getPriceRules = async (clientId: number): Promise<B2bPriceRule[]> => {
  const response = await api.get(`/b2b/clients/${clientId}/price-rules`);
  return response.data?.data || response.data || [];
};

export const setPriceRule = async (clientId: number, rule: Partial<B2bPriceRule>): Promise<{ message: string }> => {
  const response = await api.put(`/b2b/clients/${clientId}/price-rules`, rule);
  return response.data;
};

export const deletePriceRule = async (clientId: number, ruleId: number): Promise<{ message: string }> => {
  const response = await api.delete(`/b2b/clients/${clientId}/price-rules`, { params: { rule_id: ruleId } });
  return response.data;
};

export const getTransactions = async (
  clientId: number,
  params?: { fromTs?: number; toTs?: number; limit?: number }
): Promise<B2bTransaction[]> => {
  const queryParams: Record<string, number> = {};
  if (params?.fromTs) queryParams.from_ts = params.fromTs;
  if (params?.toTs) queryParams.to_ts = params.toTs;
  if (params?.limit) queryParams.limit = params.limit;

  const response = await api.get(`/b2b/clients/${clientId}/transactions`, { params: queryParams });
  return response.data?.data || response.data || [];
};

export const recordPayment = async (
  clientId: number,
  data: {
    amount: number;
    payment_method: string;
    reference_no?: string;
    notes?: string;
    transaction_type?: string;
  }
): Promise<{ transaction_id: string; message: string }> => {
  const response = await api.post(`/b2b/clients/${clientId}/payments`, data);
  return response.data;
};

export const calculatePricing = async (
  req: B2bPricingCalculationRequest
): Promise<B2bPricingCalculationResponse> => {
  const response = await api.post('/b2b/calculate-pricing', req);
  return response.data?.data || response.data;
};

export const getHomeVisits = async (params?: {
  scheduledDate?: string;
  status?: string;
}): Promise<HomeVisitBooking[]> => {
  const queryParams: Record<string, string> = {};
  if (params?.scheduledDate) queryParams.date = params.scheduledDate;
  if (params?.status && params.status !== 'ALL') queryParams.status = params.status;

  const response = await api.get('/b2b/home-visits', { params: queryParams });
  return response.data?.data || response.data || [];
};

export const createHomeVisit = async (
  visit: Partial<HomeVisitBooking>
): Promise<{ id: number; visit_code: string; message: string }> => {
  const response = await api.post('/b2b/home-visits', visit);
  return response.data;
};

export const updateHomeVisit = async (
  id: number,
  visit: Partial<HomeVisitBooking>
): Promise<{ message: string }> => {
  const response = await api.put(`/b2b/home-visits/${id}`, visit);
  return response.data;
};

export const b2bService = {
  getClients,
  getClient,
  createClient,
  updateClient,
  deleteClient,
  getPriceRules,
  setPriceRule,
  deletePriceRule,
  getTransactions,
  recordPayment,
  calculatePricing,
  getHomeVisits,
  createHomeVisit,
  updateHomeVisit,
};

export default b2bService;
