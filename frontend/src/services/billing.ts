import api from './api';
import type { Invoice, Payment, InvoiceFilter, InvoicesResponse } from '../types/billing';

export const billingService = {
  getInvoices: async (params?: InvoiceFilter): Promise<InvoicesResponse> => {
    const response = await api.get('/invoices', { params });
    if (Array.isArray(response.data)) {
      return { data: response.data, total: response.data.length };
    }
    return response.data;
  },

  getInvoice: async (id: number): Promise<Invoice> => {
    const response = await api.get(`/invoices/${id}`);
    return response.data;
  },

  getInvoicesByVisit: async (visitId: number): Promise<Invoice[]> => {
    const response = await api.get(`/visits/${visitId}/invoices`);
    return Array.isArray(response.data) ? response.data : (response.data.data || []);
  },

  createInvoice: async (data: Partial<Invoice>): Promise<{ message: string; invoice_number?: string }> => {
    const response = await api.post('/invoices', data);
    return response.data;
  },

  updateInvoice: async (id: number, data: Partial<Invoice>): Promise<{ message: string }> => {
    const response = await api.put(`/invoices/${id}`, data);
    return response.data;
  },

  createPayment: async (invoiceId: number, data: Partial<Payment>): Promise<{ message: string; paid?: number; balance?: number; status?: string }> => {
    const response = await api.post(`/invoices/${invoiceId}/payments`, data);
    return response.data;
  },
};
