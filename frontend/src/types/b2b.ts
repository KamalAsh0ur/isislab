export type B2bClientType = 'HOSPITAL' | 'CLINIC' | 'DOCTOR' | 'HOME_VISIT' | 'LAB_PARTNER';

export type PricingModel = 'CUSTOM_PRICE' | 'DISCOUNT_PERCENT' | 'STANDARD';

export type PaymentTerms = 'CASH' | 'NET_15' | 'NET_30' | 'NET_60' | 'MONTHLY';

export interface B2bClient {
  id: number;
  client_code: string;
  name_ar: string;
  name_en: string;
  client_type: B2bClientType;
  contact_person: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  tax_registration: string;
  pricing_model: PricingModel;
  default_discount_pct: number;
  default_commission_pct: number;
  credit_limit: number;
  payment_terms: PaymentTerms;
  current_balance: number;
  is_active: boolean;
  notes: string;
  created_at: number;
  updated_at: number;
}

export interface B2bPriceRule {
  id?: number;
  b2b_client_id: number;
  item_type: 'TEST' | 'PROFILE';
  item_id: number;
  item_name?: string;
  standard_price?: number;
  custom_price: number;
  commission_amount: number;
  commission_pct: number;
  is_active: boolean;
  updated_at?: number;
}

export type B2bTransactionType = 
  | 'ORDER_CHARGE' 
  | 'PAYMENT_RECEIVED' 
  | 'COMMISSION_ACCRUED' 
  | 'COMMISSION_PAYOUT' 
  | 'ADJUSTMENT';

export interface B2bTransaction {
  id?: number;
  transaction_id: string;
  b2b_client_id: number;
  order_id?: string;
  transaction_type: B2bTransactionType;
  debit: number;
  credit: number;
  running_balance: number;
  payment_method?: string;
  reference_no?: string;
  notes?: string;
  recorded_by: string;
  created_at: number;
}

export type HomeVisitStatus = 'PENDING' | 'DISPATCHED' | 'COLLECTED' | 'CANCELLED';

export interface HomeVisitBooking {
  id?: number;
  visit_code: string;
  patient_name: string;
  patient_phone: string;
  patient_address: string;
  landmark?: string;
  scheduled_date: string;
  scheduled_time_slot: string;
  requested_tests: string;
  assigned_phlebotomist?: string;
  visit_fee: number;
  status: HomeVisitStatus;
  order_id?: string;
  notes?: string;
  created_at?: number;
  updated_at?: number;
}

export interface B2bPricingCalculationRequest {
  b2b_client_id: number;
  test_def_ids: number[];
  profile_ids: number[];
}

export interface B2bPricingCalculationResponse {
  total_standard_price: number;
  total_contract_price: number;
  total_discount_amount: number;
  total_commission_amount: number;
  pricing_model: string;
}
