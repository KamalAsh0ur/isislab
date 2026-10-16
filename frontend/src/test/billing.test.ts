import { describe, it, expect, vi, beforeEach } from 'vitest';
import { billingService } from '../services/billing';
import api from '../services/api';
import type { Invoice, Payment } from '../types/billing';

vi.mock('../services/api', () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
  },
}));

describe('Billing Service & Financial Logic', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches all invoices with filters', async () => {
    const mockInvoices: Invoice[] = [
      {
        id: 1,
        invoice_number: 'INV-2026-0001',
        visit_id: 10,
        patient_id: 'PAT-001',
        patient_name: 'John Doe',
        subtotal: 100,
        discount_type: 'PERCENTAGE',
        discount_value: 10,
        net_total: 90,
        paid: 90,
        balance: 0,
        status: 'PAID',
        created_at: 1770000000,
      },
    ];

    vi.mocked(api.get).mockResolvedValueOnce({
      data: { data: mockInvoices, total: 1 },
    });

    const result = await billingService.getInvoices({ status: 'PAID' });
    expect(api.get).toHaveBeenCalledWith('/invoices', { params: { status: 'PAID' } });
    expect(result.data).toHaveLength(1);
    expect(result.data[0].invoice_number).toBe('INV-2026-0001');
    expect(result.data[0].status).toBe('PAID');
  });

  it('handles array fallback when listing invoices', async () => {
    const mockInvoices: Invoice[] = [
      {
        id: 2,
        invoice_number: 'INV-2026-0002',
        visit_id: 12,
        subtotal: 200,
        discount_type: 'NONE',
        discount_value: 0,
        net_total: 200,
        paid: 50,
        balance: 150,
        status: 'PARTIALLY_PAID',
        created_at: 1770000000,
      },
    ];

    vi.mocked(api.get).mockResolvedValueOnce({
      data: mockInvoices,
    });

    const result = await billingService.getInvoices();
    expect(result.data).toHaveLength(1);
    expect(result.total).toBe(1);
    expect(result.data[0].balance).toBe(150);
  });

  it('creates an invoice successfully', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { message: 'Invoice created', invoice_number: 'INV-2026-0003' },
    });

    const payload: Partial<Invoice> = {
      invoice_number: 'INV-2026-0003',
      subtotal: 300,
      discount_type: 'FIXED',
      discount_value: 50,
    };

    const res = await billingService.createInvoice(payload);
    expect(api.post).toHaveBeenCalledWith('/invoices', payload);
    expect(res.invoice_number).toBe('INV-2026-0003');
  });

  it('records a payment and updates balances', async () => {
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { message: 'Payment created', paid: 150, balance: 50, status: 'PARTIALLY_PAID' },
    });

    const paymentPayload: Partial<Payment> = {
      amount: 150,
      method: 'CASH',
      reference: 'REC-9941',
    };

    const res = await billingService.createPayment(1, paymentPayload);
    expect(api.post).toHaveBeenCalledWith('/invoices/1/payments', paymentPayload);
    expect(res.paid).toBe(150);
    expect(res.balance).toBe(50);
  });
});
