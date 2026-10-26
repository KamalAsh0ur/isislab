export interface OrderItem {
  id?: number;
  order_id?: number;
  test_profile_id?: number;
  test_definition_id?: number;
  status: OrderStatus;
}

export interface Order {
  id: number;
  order_id: string;
  sample_id: string;
  test_type: string;
  test_definition_id: number;
  visit_id: number;
  patient_id: number;
  price: number;
  discount_type?: 'NONE' | 'PERCENTAGE' | 'FIXED';
  discount_value?: number;
  net_price?: number;
  status: OrderStatus;
  priority: OrderPriority;
  requested_date: string;
  completed_date: string;
  requested_by: string;
  notes: string;
  b2b_client_id?: number;
  b2b_commission_amount?: number;
  items?: OrderItem[];
}

export type OrderStatus =
  | 'REQUESTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'VALIDATED'
  | 'CANCELLED';

export type OrderPriority =
  | 'NORMAL'
  | 'URGENT'
  | 'EMERGENCY';

export interface OrderFilter {
  q?: string;
  status?: string;
  sample_id?: string;
  priority?: string;
  patient_id?: number | string;
  limit?: number;
  offset?: number;
}

export interface OrderListResponse {
  orders: Order[];
  total: number;
  limit: number;
  offset: number;
}

export interface OrderReceiptTest {
  test_code: string;
  name_en: string;
  name_ar: string;
  department?: string;
  price: number;
  quantity: number;
  line_total: number;
}

export interface OrderReceiptFinancials {
  subtotal: number;
  discount_type: 'NONE' | 'PERCENTAGE' | 'FIXED';
  discount_value: number;
  discount_amount: number;
  net_total: number;
  paid: number;
  balance: number;
  payment_status: 'PAID' | 'PARTIALLY_PAID' | 'UNPAID';
}

export interface OrderReceiptPayment {
  id: number;
  amount: number;
  method: string;
  reference?: string;
  created_by?: string;
  created_at: number;
  notes?: string;
}

export interface OrderReceiptData {
  receipt_number: string;
  invoice_number: string;
  receipt_date: number;
  order: {
    id: number;
    order_id: string;
    sample_id: string;
    test_type: string;
    status: string;
    priority: string;
    requested_date: number;
    requested_by: string;
    notes: string;
  };
  patient: {
    patient_id: string;
    name_ar: string;
    name_en: string;
    phone?: string;
    date_of_birth?: string;
    sex?: string;
    national_id?: string;
  };
  tests: OrderReceiptTest[];
  financials: OrderReceiptFinancials;
  payments: OrderReceiptPayment[];
}
