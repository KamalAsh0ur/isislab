export type ExpenseCategory =
  | 'REAGENTS'
  | 'CONSUMABLES'
  | 'SALARIES'
  | 'UTILITIES'
  | 'MAINTENANCE'
  | 'RENT'
  | 'MARKETING'
  | 'OTHER';

export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'CHEQUE';

export interface Expense {
  id: number;
  expense_number: string;
  category: ExpenseCategory;
  amount: number;
  payment_method: PaymentMethod;
  payee: string;
  description: string;
  receipt_ref: string;
  recorded_by: string;
  recorded_at: number;
  status: 'PAID' | 'PENDING' | 'CANCELLED';
}

export interface ExpenseFilter {
  category?: string;
  from?: number;
  to?: number;
  limit?: number;
  offset?: number;
}

export interface ExpensesResponse {
  data: Expense[];
  total: number;
  limit: number;
  offset: number;
}

export interface FinancialSummary {
  total_revenue: number;
  total_collected: number;
  accounts_receivable: number;
  total_expenses: number;
  net_profit: number;
  expenses_by_category: Record<string, number>;
  revenue_by_status: Record<string, number>;
}
