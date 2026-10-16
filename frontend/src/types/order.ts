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
  status: OrderStatus;
  priority: OrderPriority;
  requested_date: string;
  completed_date: string;
  requested_by: string;
  notes: string;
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
