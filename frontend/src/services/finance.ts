import api from './api';
import type { Expense, ExpenseFilter, ExpensesResponse, FinancialSummary } from '../types/finance';

export const getExpenses = async (params?: ExpenseFilter): Promise<ExpensesResponse> => {
  const response = await api.get('/finance/expenses', { params });
  if (Array.isArray(response.data)) {
    return { data: response.data, total: response.data.length, limit: 100, offset: 0 };
  }
  return response.data;
};

export const createExpense = async (data: Partial<Expense>): Promise<Expense> => {
  const response = await api.post('/finance/expenses', data);
  return response.data.data || response.data;
};

export const deleteExpense = async (id: number): Promise<{ status: string; id: number }> => {
  const response = await api.delete(`/finance/expenses/${id}`);
  return response.data;
};

export const getFinancialSummary = async (params?: { from?: number; to?: number }): Promise<FinancialSummary> => {
  const response = await api.get('/finance/summary', { params });
  return response.data.data || response.data;
};

export const financeService = {
  getExpenses,
  createExpense,
  deleteExpense,
  getFinancialSummary,
};

export default financeService;
