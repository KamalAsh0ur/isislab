import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { PatientOrderReceiptModal } from '../components/Orders/PatientOrderReceiptModal';
import { NavigationProvider } from '../context/NavigationContext';
import { LocaleProvider } from '../context/LocaleContext';
import * as ordersService from '../services/orders';
import type { OrderReceiptData } from '../types/order';

// Mock dependencies
vi.mock('../services/orders', () => ({
  getOrderReceipt: vi.fn(),
  recordOrderPayment: vi.fn(),
}));

const mockReceiptDataPaid: OrderReceiptData = {
  receipt_number: 'REC-ORD-2026-001',
  invoice_number: 'INV-ORD-2026-001',
  receipt_date: 1774396800,
  order: {
    id: 1,
    order_id: 'ORD-2026-001',
    sample_id: 'SMP-2026-001',
    test_type: 'Comprehensive Panel',
    status: 'COMPLETED',
    priority: 'ROUTINE',
    requested_date: 1774396800,
    requested_by: 'Dr. Sarah Smith',
    notes: 'Urgent receipt request',
  },
  patient: {
    patient_id: 'P-9901',
    name_ar: 'أحمد مصطفى محمود السيد',
    name_en: 'Ahmed Mostafa Mahmoud El-Sayed',
    sex: 'Male',
    date_of_birth: '1988-04-12',
    phone: '+20 100 123 4567',
  },
  tests: [
    {
      test_code: 'CBC',
      name_en: 'Complete Blood Count',
      name_ar: 'صورة دم كاملة',
      price: 250.0,
      quantity: 1,
      line_total: 250.0,
      department: 'Hematology',
    },
    {
      test_code: 'GLU-F',
      name_en: 'Fasting Blood Glucose',
      name_ar: 'سكر صائم في الدم',
      price: 150.0,
      quantity: 1,
      line_total: 150.0,
      department: 'Clinical Chemistry',
    },
    {
      test_code: 'LIPID',
      name_en: 'Comprehensive Lipid Profile Panel (Cholesterol, Triglycerides, HDL, LDL)',
      name_ar: 'تحليل دهون الدم الكاملة',
      price: 400.0,
      quantity: 1,
      line_total: 400.0,
      department: 'Clinical Chemistry',
    },
  ],
  financials: {
    subtotal: 800.0,
    discount_type: 'PERCENTAGE',
    discount_value: 0,
    discount_amount: 0,
    net_total: 800.0,
    paid: 800.0,
    balance: 0.0,
    payment_status: 'PAID',
  },
  payments: [
    {
      id: 101,
      amount: 800.0,
      method: 'CASH',
      created_at: 1774397000,
      reference: 'TXN-CASH-88219',
      notes: 'Initial upfront full payment',
    },
  ],
};

const mockReceiptDataPartiallyPaid: OrderReceiptData = {
  receipt_number: 'REC-ORD-2026-002',
  invoice_number: 'INV-ORD-2026-002',
  receipt_date: 1774396800,
  order: {
    id: 2,
    order_id: 'ORD-2026-002',
    sample_id: 'SMP-2026-002',
    test_type: 'Thyroid & Vitamin Panel',
    status: 'IN_PROGRESS',
    priority: 'ROUTINE',
    requested_date: 1774396800,
    requested_by: 'Dr. Tarek Omar',
    notes: 'Partial payment',
  },
  patient: {
    patient_id: 'P-9902',
    name_ar: 'سارة إبراهيم محمد',
    name_en: 'Sara Ibrahim Mohamed',
    sex: 'Female',
    phone: '+20 111 987 6543',
  },
  tests: [
    {
      test_code: 'TSH',
      name_en: 'Thyroid Stimulating Hormone',
      name_ar: 'هرمون الغدة الدرقية',
      price: 300.0,
      quantity: 1,
      line_total: 300.0,
    },
    {
      test_code: 'VIT-D',
      name_en: '25-Hydroxy Vitamin D Total',
      name_ar: 'فيتامين د',
      price: 500.0,
      quantity: 1,
      line_total: 500.0,
    },
  ],
  financials: {
    subtotal: 800.0,
    discount_type: 'PERCENTAGE',
    discount_value: 0,
    discount_amount: 0,
    net_total: 800.0,
    paid: 500.0,
    balance: 300.0,
    payment_status: 'PARTIALLY_PAID',
  },
  payments: [
    {
      id: 102,
      amount: 500.0,
      method: 'CARD',
      created_at: 1774397100,
      reference: 'POS-AUTH-4921',
      notes: 'Partial payment on order placement',
    },
  ],
};

const mockReceiptDataUnpaidWithDiscount: OrderReceiptData = {
  receipt_number: 'REC-ORD-2026-003',
  invoice_number: 'INV-ORD-2026-003',
  receipt_date: 1774396800,
  order: {
    id: 3,
    order_id: 'ORD-2026-003',
    sample_id: 'SMP-2026-003',
    test_type: 'HbA1c and Liver Profile',
    status: 'RECEIVED',
    priority: 'ROUTINE',
    requested_date: 1774396800,
    requested_by: 'Dr. Khaled Aly',
    notes: 'Unpaid with discount',
  },
  patient: {
    patient_id: 'P-9903',
    name_ar: 'كريم طارق عبد الرحمن',
    name_en: 'Kareem Tarek Abdelrahman',
    sex: 'Male',
  },
  tests: [
    {
      test_code: 'HBA1C',
      name_en: 'Glycated Hemoglobin (HbA1c)',
      name_ar: 'الهيموجلوبين السكري',
      price: 200.0,
      quantity: 1,
      line_total: 200.0,
    },
    {
      test_code: 'LFT',
      name_en: 'Liver Function Tests Panel',
      name_ar: 'وظائف كبد كاملة',
      price: 400.0,
      quantity: 1,
      line_total: 400.0,
    },
  ],
  financials: {
    subtotal: 600.0,
    discount_type: 'FIXED',
    discount_value: 50.0,
    discount_amount: 50.0,
    net_total: 550.0,
    paid: 0.0,
    balance: 550.0,
    payment_status: 'UNPAID',
  },
  payments: [],
};

const renderModal = (props: {
  isOpen: boolean;
  orderId: string;
  onClose: () => void;
  onPaymentSuccess?: () => void;
}) => {
  return render(
    <LocaleProvider>
      <NavigationProvider>
        <PatientOrderReceiptModal {...props} />
      </NavigationProvider>
    </LocaleProvider>
  );
};

describe('Patient Order Receipt, Invoice Summary, and Payment Tracking', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Renders a fully paid order with correct zero balance, status PAID, and payment transaction', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPaid);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-001',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-001')).toBeInTheDocument();
    });

    // Check patient details
    expect(screen.getByText(/Ahmed Mostafa Mahmoud El-Sayed|أحمد مصطفى محمود السيد/i)).toBeInTheDocument();
    expect(screen.getByText('P-9901')).toBeInTheDocument();
    expect(screen.getByText('+20 100 123 4567')).toBeInTheDocument();

    // Check financial amounts (multiple 800.00 EGP present for Subtotal, Total, Paid)
    expect(screen.getAllByText('800.00 EGP').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('0.00 EGP')).toBeInTheDocument();

    // Check PAID badge
    const paidBadges = screen.getAllByText(/PAID/i);
    expect(paidBadges.length).toBeGreaterThan(0);
    expect(screen.getByText(/TXN-CASH-88219/i)).toBeInTheDocument();
  });

  it('2. Renders a partially paid order with accurate outstanding balance and PARTIALLY PAID status', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPartiallyPaid);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-002',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-002')).toBeInTheDocument();
    });

    // Subtotal 800, Paid 500, Balance 300
    expect(screen.getAllByText('500.00 EGP').length).toBe(2);
    expect(screen.getByText('300.00 EGP')).toBeInTheDocument();

    const partialBadges = screen.getAllByText(/PARTIALLY PAID|مدفوع جزئياً/i);
    expect(partialBadges.length).toBeGreaterThan(0);

    // Record Payment button should be available for orders with balance
    expect(screen.getByRole('button', { name: /Record Payment|تحصيل دفعة/i })).toBeInTheDocument();
  });

  it('3. Renders an unpaid order with authorized discount and UNPAID status', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataUnpaidWithDiscount);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-003',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-003')).toBeInTheDocument();
    });

    // Subtotal 600, Discount 50, Net Total 550, Paid 0, Balance 550
    expect(screen.getByText('600.00 EGP')).toBeInTheDocument();
    expect(screen.getByText('-50.00 EGP')).toBeInTheDocument();
    expect(screen.getAllByText('550.00 EGP').length).toBe(2);
    expect(screen.getByText('0.00 EGP')).toBeInTheDocument();

    const unpaidBadges = screen.getAllByText(/UNPAID|غير مدفوع/i);
    expect(unpaidBadges.length).toBeGreaterThan(0);
  });

  it('4. Correctly itemizes multiple tests with code, name, price, and line totals', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPaid);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-001',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-001')).toBeInTheDocument();
    });

    // Line items
    expect(screen.getByText(/CBC/i)).toBeInTheDocument();
    expect(screen.getByText(/Complete Blood Count|صورة دم كاملة/i)).toBeInTheDocument();
    expect(screen.getByText('250.00')).toBeInTheDocument();

    expect(screen.getByText(/GLU-F/i)).toBeInTheDocument();
    expect(screen.getByText(/Fasting Blood Glucose|سكر صائم/i)).toBeInTheDocument();
    expect(screen.getByText('150.00')).toBeInTheDocument();

    expect(screen.getByText(/LIPID/i)).toBeInTheDocument();
    expect(screen.getByText(/Comprehensive Lipid Profile Panel|دهون الدم/i)).toBeInTheDocument();
    expect(screen.getByText('400.00')).toBeInTheDocument();
  });

  it('5. Allows switching between 80mm thermal, 58mm thermal, and standard A4 receipt formats', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPaid);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-001',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-001')).toBeInTheDocument();
    });

    // Format buttons exist
    const btn80mm = screen.getByRole('button', { name: /^80mm$/i });
    const btn58mm = screen.getByRole('button', { name: /^58mm$/i });
    const btnA4 = screen.getByRole('button', { name: /^A4 Office$/i });

    expect(btn80mm).toBeInTheDocument();
    expect(btn58mm).toBeInTheDocument();
    expect(btnA4).toBeInTheDocument();

    // Switch to 58mm
    fireEvent.click(btn58mm);
    expect(btn58mm.className).toContain('text-blue-700');

    // Switch to A4
    fireEvent.click(btnA4);
    expect(btnA4.className).toContain('text-blue-700');
  });

  it('6. Reprinting shows reprint copy indicator without modifying financial or order state', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPaid);

    // Mock window.open to return null so it falls back to window.print()
    vi.spyOn(window, 'open').mockReturnValue(null as any);
    window.print = vi.fn();
    const printSpy = vi.spyOn(window, 'print');

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-001',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-001')).toBeInTheDocument();
    });

    // First print
    const printBtn = screen.getByRole('button', { name: /Print Receipt|طباعة الإيصال/i });
    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);

    // Reprint badge appears in title header
    await waitFor(() => {
      expect(screen.getByText(/Official Reprint|إعادة طباعة معتمدة/i)).toBeInTheDocument();
    });

    // Second print (reprint)
    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(2);

    // Verified: No payment creation API was called during printing
    expect(ordersService.recordOrderPayment).not.toHaveBeenCalled();

    printSpy.mockRestore();
  });

  it('7. Displays result collection instructions and maintains document separation from clinical results', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPaid);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-001',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-001')).toBeInTheDocument();
    });

    // Result collection notice is present
    expect(
      screen.getByText(/Please keep this receipt and present it when collecting your laboratory results/i)
    ).toBeInTheDocument();

    // STRICT DOCUMENT SEPARATION: Verify that clinical report fields (such as reference ranges, normal/abnormal flags) are NOT present on the receipt
    expect(screen.queryByText(/Reference Range/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Biological Interval/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pathological Flag/i)).not.toBeInTheDocument();
  });

  it('8. Cleanly omits optional missing patient/contact information without placeholder text', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataUnpaidWithDiscount);

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-003',
      onClose: vi.fn(),
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-003')).toBeInTheDocument();
    });

    // Patient 3 has no phone and no address
    expect(screen.queryByText(/undefined/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/null/i)).not.toBeInTheDocument();
  });

  it('9. Allows recording partial and full payments through the integrated modal', async () => {
    vi.mocked(ordersService.getOrderReceipt).mockResolvedValue(mockReceiptDataPartiallyPaid);
    vi.mocked(ordersService.recordOrderPayment).mockResolvedValue({
      status: 'success',
      message: 'Payment recorded',
      paid: 800,
      balance: 0,
      payment_status: 'PAID',
    });

    const onPaymentSuccessMock = vi.fn();

    renderModal({
      isOpen: true,
      orderId: 'ORD-2026-002',
      onClose: vi.fn(),
      onPaymentSuccess: onPaymentSuccessMock,
    });

    await waitFor(() => {
      expect(screen.getByText('REC-ORD-2026-002')).toBeInTheDocument();
    });

    // Open Payment Form
    const recordBtn = screen.getByRole('button', { name: /Record Payment|تحصيل دفعة/i });
    fireEvent.click(recordBtn);

    // Form appears
    expect(screen.getByText(/Record Order Payment Transaction|تسجيل دفعة نقدية/i)).toBeInTheDocument();

    // Confirm Payment by submitting form
    const submitPaymentBtn = screen.getByRole('button', { name: /Confirm Payment|حفظ وتحديث الإيصال/i });
    fireEvent.submit(submitPaymentBtn.closest('form')!);

    await waitFor(() => {
      expect(ordersService.recordOrderPayment).toHaveBeenCalledWith(
        'ORD-2026-002',
        expect.objectContaining({
          amount: 300,
          method: 'CASH',
        })
      );
      expect(onPaymentSuccessMock).toHaveBeenCalled();
    });
  });
});
