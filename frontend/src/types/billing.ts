export type InvoiceStatus = 'DRAFT' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';
export type DiscountType = 'NONE' | 'PERCENTAGE' | 'FIXED';
export type PaymentMethod = 'CASH' | 'CREDIT_CARD' | 'BANK_TRANSFER' | 'INSURANCE' | 'OTHER';

export interface Payment {
  id: number;
  invoice_id: number;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  created_by?: string;
  notes?: string;
  created_at: number;
}

export interface Invoice {
  id: number;
  invoice_number: string;
  visit_id: number;
  patient_id?: string;
  patient_name?: string;
  notes?: string;
  subtotal: number;
  discount_type: DiscountType;
  discount_value: number;
  net_total: number;
  paid: number;
  balance: number;
  status: InvoiceStatus;
  created_at: number;
  payments?: Payment[];
}

export interface InvoiceFilter {
  status?: string;
  query?: string;
  limit?: number;
  offset?: number;
}

export interface InvoicesResponse {
  data: Invoice[];
  total: number;
}
