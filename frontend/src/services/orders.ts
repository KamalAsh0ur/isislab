import api from'./api';
import type { Order, OrderFilter, OrderListResponse } from'../types/order';

// Map backend status strings to frontend enum values
const mapStatus = (backendStatus: string): Order['status'] => {
 const statusMap: Record<string, Order['status']> = {
'Angefordert':'REQUESTED',
'In Bearbeitung':'IN_PROGRESS',
'Abgeschlossen':'COMPLETED',
'Validiert':'VALIDATED',
'Storniert':'CANCELLED',
'REQUESTED':'REQUESTED',
'IN_PROGRESS':'IN_PROGRESS',
'COMPLETED':'COMPLETED',
'VALIDATED':'VALIDATED',
'CANCELLED':'CANCELLED',
 };
 return statusMap[backendStatus] ||'REQUESTED';
};

// Map backend priority strings to frontend enum values
const mapPriority = (backendPriority: string): Order['priority'] => {
 const priorityMap: Record<string, Order['priority']> = {
'Normal':'NORMAL',
'Dringend':'URGENT',
'Notfall':'EMERGENCY',
'NORMAL':'NORMAL',
'URGENT':'URGENT',
'EMERGENCY':'EMERGENCY',
 };
 return priorityMap[backendPriority] ||'NORMAL';
};

// Transform backend order to frontend order
interface BackendOrder {
 id: number;
 order_id: string;
 sample_id: string;
 test_type: string;
 status: string;
 priority: string;
 requested_date: number;
 completed_date?: number;
 requested_by?: string;
 notes?: string;
 test_definition_id?: number;
 visit_id?: number;
 patient_id?: number;
 price?: number;
 discount_type?: 'NONE' | 'PERCENTAGE' | 'FIXED';
 discount_value?: number;
 net_price?: number;
}

// Safely parse timestamp from epoch seconds, milliseconds, or ISO strings
const parseOrderTimestamp = (val: unknown, fallbackEmpty = false): string => {
  if (!val) return fallbackEmpty ? '' : new Date().toISOString();
  if (typeof val === 'number') {
    const ms = val > 1e11 ? val : val * 1000;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? (fallbackEmpty ? '' : new Date().toISOString()) : d.toISOString();
  }
  if (typeof val === 'string') {
    const num = Number(val);
    if (!isNaN(num) && num > 0) {
      const ms = num > 1e11 ? num : num * 1000;
      const d = new Date(ms);
      if (!isNaN(d.getTime())) return d.toISOString();
    }
    const d = new Date(val);
    return isNaN(d.getTime()) ? (fallbackEmpty ? '' : new Date().toISOString()) : d.toISOString();
  }
  return fallbackEmpty ? '' : new Date().toISOString();
};

const transformOrder = (backendOrder: BackendOrder): Order => {
  const rawOrder = backendOrder as unknown as Record<string, unknown>;
  const rawReq = backendOrder.requested_date ?? rawOrder.created_at;
  const rawComp = backendOrder.completed_date;

  return {
    id: backendOrder.id,
    order_id: backendOrder.order_id,
    sample_id: String(backendOrder.sample_id ?? ''),
    test_type: backendOrder.test_type || '',
    status: mapStatus(backendOrder.status),
    priority: mapPriority(backendOrder.priority),
    requested_date: parseOrderTimestamp(rawReq),
    completed_date: parseOrderTimestamp(rawComp, true),
    requested_by: backendOrder.requested_by || '',
    notes: backendOrder.notes || '',
    test_definition_id: backendOrder.test_definition_id || 0,
    visit_id: backendOrder.visit_id || 0,
    patient_id: backendOrder.patient_id || 0,
    price: backendOrder.price || 0,
    discount_type: backendOrder.discount_type || 'NONE',
    discount_value: backendOrder.discount_value || 0,
    net_price: backendOrder.net_price !== undefined ? backendOrder.net_price : (backendOrder.price || 0),
  };
};

export const getOrders = async (filters?: OrderFilter): Promise<OrderListResponse> => {
 const response = await api.get<{ data: BackendOrder[]; total: number }>('/orders', {
 params: filters,
 });

 // Transform backend response to frontend format
 const orders = response.data.data.map(transformOrder);

 return {
 orders,
 total: response.data.total ?? orders.length,
 limit: filters?.limit || orders.length,
 offset: filters?.offset || 0,
 };
};

export const getOrderById = async (id: string): Promise<Order> => {
 const response = await api.get<{ data: BackendOrder }>(`/orders/${id}`);
 return transformOrder(response.data.data);
};

export const createOrder = async (order: Partial<Order>): Promise<Order> => {
 const response = await api.post<{ data: BackendOrder }>('/orders', order);
 return transformOrder(response.data.data);
};

export const updateOrder = async (id: string, order: Partial<Order>): Promise<Order> => {
 const response = await api.put<{ data: BackendOrder }>(`/orders/${id}`, order);
 return transformOrder(response.data.data);
};

export const deleteOrder = async (id: string): Promise<void> => {
 await api.delete(`/orders/${id}`);
};

export const getOrderReceipt = async (orderId: string): Promise<import('../types/order').OrderReceiptData> => {
  const response = await api.get(`/orders/${encodeURIComponent(orderId)}/receipt`);
  return response.data;
};

export const recordOrderPayment = async (
  orderId: string,
  data: { amount: number; method: string; reference?: string; notes?: string }
): Promise<{ status: string; message: string; paid: number; balance: number; payment_status: string }> => {
  const response = await api.post(`/orders/${encodeURIComponent(orderId)}/payments`, data);
  return response.data;
};
