import api from './api';
import type { Invoice, Payment, InvoiceFilter, PaymentFilter } from '../types/billing';

export const billingService = {
  getInvoice: async (id: number): Promise<Invoice> => {
    const response = await api.get(`/invoices/${id}`);
    return response.data;
  },

  getInvoicesByVisit: async (visitId: number): Promise<Invoice[]> => {
    const response = await api.get(`/visits/${visitId}/invoices`);
    return response.data;
  },

  createInvoice: async (data: Partial<Invoice>): Promise<{ message: string }> => {
    const response = await api.post('/invoices', data);
    return response.data;
  },

  updateInvoice: async (id: number, data: Partial<Invoice>): Promise<{ message: string }> => {
    const response = await api.put(`/invoices/${id}`, data);
    return response.data;
  },

  createPayment: async (invoiceId: number, data: Partial<Payment>): Promise<{ message: string }> => {
    const response = await api.post(`/invoices/${invoiceId}/payments`, data);
    return response.data;
  },
};
