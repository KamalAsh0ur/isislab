import React, { useState, useEffect, useRef } from 'react';
import {
  Printer,
  Receipt,
  Banknote,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  X,
  Building2,
  Phone,
  MapPin,
  Calendar,
  User,
  RefreshCw,
  ShieldCheck,
  FileText,
  Clock
} from 'lucide-react';
import { Button } from '../common/Button';
import { useNavigation } from '../../context/NavigationContext';
import { useTranslation } from '../../i18n/useTranslation';
import { getOrderReceipt, recordOrderPayment } from '../../services/orders';
import type { OrderReceiptData } from '../../types/order';

interface PatientOrderReceiptModalProps {
  isOpen: boolean;
  orderId: string | null;
  onClose: () => void;
  onPaymentSuccess?: () => void;
}

export type ReceiptPrintFormat = 'THERMAL_80MM' | 'THERMAL_58MM' | 'STANDARD_A4';

export const PatientOrderReceiptModal: React.FC<PatientOrderReceiptModalProps> = ({
  isOpen,
  orderId,
  onClose,
  onPaymentSuccess,
}) => {
  const { t, isRTL } = useTranslation();
  const {
    labName,
    branchName,
    labAddress,
    labPhone,
    labTaxNumber,
    receiptMessage,
    labLogo,
  } = useNavigation();

  const [receiptData, setReceiptData] = useState<OrderReceiptData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [printFormat, setPrintFormat] = useState<ReceiptPrintFormat>('THERMAL_80MM');

  // Quick Payment Recording State
  const [showPaymentForm, setShowPaymentForm] = useState<boolean>(false);
  const [paymentAmount, setPaymentAmount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('CASH');
  const [paymentReference, setPaymentReference] = useState<string>('');
  const [paymentNotes, setPaymentNotes] = useState<string>('');
  const [recordingPayment, setRecordingPayment] = useState<boolean>(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  // Reprint tracking
  const [isReprint, setIsReprint] = useState<boolean>(false);

  const receiptRef = useRef<HTMLDivElement>(null);

  const fetchReceipt = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const rawData = await getOrderReceipt(id);
      const data: OrderReceiptData = rawData ? {
        ...rawData,
        financials: rawData.financials || {
          subtotal: 0,
          discount_type: 'NONE',
          discount_value: 0,
          discount_amount: 0,
          net_total: 0,
          paid: 0,
          balance: 0,
          payment_status: 'UNPAID',
        },
        tests: rawData.tests || [],
        payments: rawData.payments || [],
      } : ({} as OrderReceiptData);
      setReceiptData(data);
      // Pre-fill payment amount with remaining balance if unpaid
      if (data?.financials?.balance && data.financials.balance > 0) {
        setPaymentAmount(data.financials.balance.toFixed(2));
      }
    } catch (err: any) {
      console.error('Error fetching order receipt:', err);
      setError(err?.response?.data?.message || err?.message || 'Failed to load order receipt.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && orderId) {
      fetchReceipt(orderId);
      setShowPaymentForm(false);
      setPaymentError(null);
    } else {
      setReceiptData(null);
      setError(null);
      setIsReprint(false);
    }
  }, [isOpen, orderId]);

  if (!isOpen || !orderId) return null;

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptData) return;

    const numAmount = parseFloat(paymentAmount);
    if (isNaN(numAmount) || numAmount <= 0) {
      setPaymentError(isRTL ? 'يرجى إدخال مبلغ دفع صحيح أكبر من صفر' : 'Please enter a valid payment amount greater than zero.');
      return;
    }

    setRecordingPayment(true);
    setPaymentError(null);
    try {
      await recordOrderPayment(orderId, {
        amount: numAmount,
        method: paymentMethod,
        reference: paymentReference.trim() || undefined,
        notes: paymentNotes.trim() || undefined,
      });

      // Refresh receipt data to reflect new balance and payment history
      await fetchReceipt(orderId);
      setShowPaymentForm(false);
      setPaymentReference('');
      setPaymentNotes('');
      if (onPaymentSuccess) {
        onPaymentSuccess();
      }
    } catch (err: any) {
      console.error('Failed to record payment:', err);
      setPaymentError(err?.response?.data?.message || err?.message || 'Failed to record payment.');
    } finally {
      setRecordingPayment(false);
    }
  };

  const handlePrint = () => {
    setIsReprint(true);

    if (typeof window.open === 'function') {
      try {
        const printWindow = window.open('', '_blank', 'width=800,height=900');
        if (printWindow && printWindow.document) {
          const receiptHtml = receiptRef.current ? receiptRef.current.innerHTML : '';
          const isThermal = printFormat === 'THERMAL_80MM' || printFormat === 'THERMAL_58MM';
          const paperWidth = printFormat === 'THERMAL_58MM' ? '58mm' : printFormat === 'THERMAL_80MM' ? '80mm' : '210mm';
          const pageMargin = printFormat === 'THERMAL_58MM' ? '2mm' : printFormat === 'THERMAL_80MM' ? '3mm' : '15mm';

          const fullHtml = `<!DOCTYPE html>
<html lang="${isRTL ? 'ar' : 'en'}" dir="${isRTL ? 'rtl' : 'ltr'}">
<head>
  <meta charset="UTF-8">
  <title>Receipt — ${receiptData?.order?.order_id || orderId}</title>
  <style>
    @page {
      size: ${paperWidth} auto;
      margin: ${pageMargin};
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: ${printFormat === 'THERMAL_58MM' ? '9pt' : printFormat === 'THERMAL_80MM' ? '10pt' : '10.5pt'};
      color: #0f172a;
      background: #ffffff;
      line-height: 1.4;
      padding: ${printFormat === 'STANDARD_A4' ? '10mm' : '2mm'};
      max-width: ${printFormat === 'THERMAL_58MM' ? '54mm' : printFormat === 'THERMAL_80MM' ? '74mm' : '100%'};
      margin: 0 auto;
    }
    .text-center { text-align: center; }
    .text-right { text-align: ${isRTL ? 'left' : 'right'}; }
    .text-left { text-align: ${isRTL ? 'right' : 'left'}; }
    .font-bold { font-weight: 700; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0;
    }
    th, td {
      padding: 4px 2px;
      font-size: inherit;
      vertical-align: top;
    }
    th {
      border-bottom: 1px solid #cbd5e1;
      text-align: ${isRTL ? 'right' : 'left'};
      font-size: 8.5pt;
      text-transform: uppercase;
      color: #475569;
    }
  </style>
</head>
<body>
  ${receiptHtml}
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

          printWindow.document.open();
          printWindow.document.write(fullHtml);
          printWindow.document.close();
          return;
        }
      } catch {
        // Fallback below
      }
    }

    if (typeof window.print === 'function') {
      window.print();
    }
  };

  const financials = receiptData?.financials;
  const isPaid = financials?.payment_status === 'PAID';
  const isPartial = financials?.payment_status === 'PARTIALLY_PAID';
  const isUnpaid = financials?.payment_status === 'UNPAID';

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 md:p-6 overflow-y-auto animate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-receipt-modal-title"
    >
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[94vh] flex flex-col border border-slate-200 overflow-hidden animate-snap-in">
        {/* Modal Top Action Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100/80 text-blue-700 flex items-center justify-center shadow-xs">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <h3 id="order-receipt-modal-title" className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <span>{isRTL ? 'إيصال طلب المريض وسند القبض' : 'Patient Order Receipt & Invoice Summary'}</span>
                {isReprint && (
                  <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                    {isRTL ? 'إعادة طباعة معتمدة' : 'Official Reprint'}
                  </span>
                )}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {receiptData?.receipt_number || `ORD-${orderId}`}
              </p>
            </div>
          </div>

          {/* Format selector & Action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Format Switcher */}
            <div className="inline-flex rounded-xl p-1 bg-slate-200/80 text-xs font-semibold text-slate-700" role="group">
              <button
                type="button"
                onClick={() => setPrintFormat('THERMAL_80MM')}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  printFormat === 'THERMAL_80MM'
                    ? 'bg-white text-blue-700 shadow-xs font-bold'
                    : 'hover:text-slate-900'
                }`}
                title="Standard 80mm POS thermal receipt"
              >
                80mm
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('THERMAL_58MM')}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  printFormat === 'THERMAL_58MM'
                    ? 'bg-white text-blue-700 shadow-xs font-bold'
                    : 'hover:text-slate-900'
                }`}
                title="Narrow 58mm portable thermal receipt"
              >
                58mm
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('STANDARD_A4')}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  printFormat === 'STANDARD_A4'
                    ? 'bg-white text-blue-700 shadow-xs font-bold'
                    : 'hover:text-slate-900'
                }`}
                title="Standard office printer (A4 / Letter)"
              >
                A4 Office
              </button>
            </div>

            {/* Record Payment Button if balance remaining */}
            {!loading && receiptData && receiptData.financials.balance > 0 && !showPaymentForm && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setShowPaymentForm(true)}
                className="!bg-emerald-50 !text-emerald-800 !border-emerald-300 hover:!bg-emerald-100 flex items-center gap-1.5"
              >
                <Banknote className="w-4 h-4 text-emerald-700" />
                <span>{isRTL ? 'تحصيل دفعة' : 'Record Payment'}</span>
              </Button>
            )}

            {/* Print Button */}
            <Button
              variant="primary"
              size="sm"
              onClick={handlePrint}
              disabled={loading || !receiptData}
              className="bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-xs"
            >
              <Printer className="w-4 h-4" />
              <span>{isRTL ? 'طباعة الإيصال' : 'Print Receipt'}</span>
            </Button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-2 rounded-xl hover:bg-slate-200/60 transition-colors"
              aria-label={t('common.close') || 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100 flex flex-col items-center">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500">
              <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mb-3" />
              <p className="text-sm font-medium">{isRTL ? 'جارٍ تحميل بيانات الإيصال والسجل المالي...' : 'Loading order receipt and financial records...'}</p>
            </div>
          ) : error ? (
            <div className="bg-red-50 border border-red-200 rounded-2xl p-6 text-center max-w-md my-12">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-2" />
              <h4 className="text-base font-bold text-red-900 mb-1">{isRTL ? 'تعذر جلب بيانات الإيصال' : 'Failed to Load Receipt'}</h4>
              <p className="text-xs text-red-700 mb-4">{error}</p>
              <Button size="sm" variant="secondary" onClick={() => fetchReceipt(orderId)}>
                {isRTL ? 'إعادة المحاولة' : 'Retry'}
              </Button>
            </div>
          ) : receiptData ? (
            <div className="w-full flex flex-col items-center gap-6">
              {/* Optional Quick Payment Form Card */}
              {showPaymentForm && (
                <div className="w-full max-w-xl bg-emerald-50/90 border border-emerald-300 rounded-2xl p-5 shadow-sm animate-fade-in text-slate-800">
                  <div className="flex items-center justify-between mb-3 border-b border-emerald-200/80 pb-2">
                    <div className="flex items-center gap-2">
                      <Banknote className="w-5 h-5 text-emerald-700" />
                      <h4 className="font-bold text-sm text-emerald-950">
                        {isRTL ? 'تسجيل دفعة نقدية أو إلكترونية للطلب' : 'Record Order Payment Transaction'}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPaymentForm(false)}
                      className="text-emerald-700 hover:text-emerald-900 text-xs font-semibold"
                    >
                      {t('common.cancel') || 'Cancel'}
                    </button>
                  </div>

                  {paymentError && (
                    <div className="mb-3 text-xs bg-red-100 text-red-800 p-2.5 rounded-lg border border-red-200">
                      {paymentError}
                    </div>
                  )}

                  <form onSubmit={handleRecordPayment} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {isRTL ? 'المبلغ المحصل (ج.م) *' : 'Amount Paid (EGP) *'}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={receiptData.financials.balance}
                          value={paymentAmount}
                          onChange={(e) => setPaymentAmount(e.target.value)}
                          required
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 font-mono font-bold"
                          placeholder="0.00"
                        />
                        <span className="text-[10px] text-slate-500 mt-0.5 block">
                          {isRTL ? 'الرصيد المتبقي: ' : 'Remaining Balance: '}
                          <strong className="text-emerald-800 font-mono">{receiptData.financials.balance.toFixed(2)} EGP</strong>
                        </span>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          {isRTL ? 'طريقة الدفع *' : 'Payment Method *'}
                        </label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 font-semibold"
                        >
                          <option value="CASH">{isRTL ? 'نقداً (Cash)' : 'Cash'}</option>
                          <option value="CREDIT_CARD">{isRTL ? 'بطاقة بنكية / فيزا (Card)' : 'Credit / Debit Card'}</option>
                          <option value="BANK_TRANSFER">{isRTL ? 'تحويل بنكي / إنستاباي' : 'Bank Transfer / InstaPay'}</option>
                          <option value="INSURANCE">{isRTL ? 'تأمين صحي / تعاقد' : 'Insurance / Institutional'}</option>
                          <option value="OTHER">{isRTL ? 'أخرى' : 'Other'}</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          {isRTL ? 'رقم الإيصال / المرجع البنكي' : 'Reference / Authorization #'}
                        </label>
                        <input
                          type="text"
                          value={paymentReference}
                          onChange={(e) => setPaymentReference(e.target.value)}
                          placeholder="e.g. POS-98421"
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500 font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          {isRTL ? 'ملاحظات المعاملة' : 'Transaction Notes'}
                        </label>
                        <input
                          type="text"
                          value={paymentNotes}
                          onChange={(e) => setPaymentNotes(e.target.value)}
                          placeholder="e.g. Advance paid at reception"
                          className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-emerald-200">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setShowPaymentForm(false)}
                        disabled={recordingPayment}
                      >
                        {t('common.cancel') || 'Cancel'}
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        disabled={recordingPayment}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        {recordingPayment ? (isRTL ? 'جارٍ الحفظ...' : 'Saving...') : (isRTL ? 'حفظ وتحديث الإيصال' : 'Confirm Payment')}
                      </Button>
                    </div>
                  </form>
                </div>
              )}

              {/* The Live Physical Receipt Canvas */}
              <div
                ref={receiptRef}
                id="printable-order-receipt"
                className={`bg-white rounded-xl shadow-lg border border-slate-300 text-slate-900 transition-all ${
                  printFormat === 'THERMAL_58MM'
                    ? 'w-[260px] p-3 text-[11px]'
                    : printFormat === 'THERMAL_80MM'
                    ? 'w-[340px] p-4 text-xs'
                    : 'w-full max-w-2xl p-8 text-sm'
                }`}
              >
                {/* 1. Laboratory Header & Branding */}
                <div className="text-center mb-3 pb-2 border-b border-dashed border-slate-400">
                  {labLogo ? (
                    <img
                      src={labLogo}
                      alt={labName}
                      className="h-10 mx-auto object-contain mb-1.5"
                    />
                  ) : (
                    <div className="w-10 h-10 mx-auto mb-1.5 rounded-xl bg-gradient-to-tr from-blue-700 to-indigo-600 text-white flex items-center justify-center font-bold text-lg shadow-2xs">
                      {labName ? labName.charAt(0).toUpperCase() : 'L'}
                    </div>
                  )}

                  <h1 className="font-extrabold text-sm sm:text-base text-slate-900 tracking-tight leading-tight">
                    {labName || 'Clinical Diagnostic Laboratory'}
                  </h1>

                  {branchName && (
                    <div className="inline-block mt-0.5 px-2 py-0.5 rounded-full bg-slate-100 text-[10px] font-bold text-slate-700 border border-slate-200">
                      {branchName}
                    </div>
                  )}

                  {/* Clean omission of unconfigured contact details */}
                  <div className="text-[10px] text-slate-500 mt-1 space-y-0.5">
                    {labAddress && (
                      <p className="flex items-center justify-center gap-1">
                        <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{labAddress}</span>
                      </p>
                    )}
                    {labPhone && (
                      <p className="flex items-center justify-center gap-1" dir="ltr">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>{labPhone}</span>
                      </p>
                    )}
                    {labTaxNumber && (
                      <p className="text-[9px] text-slate-400 font-mono">
                        {isRTL ? 'الرقم الضريبي / السجل: ' : 'TRN / Tax ID: '}
                        <strong>{labTaxNumber}</strong>
                      </p>
                    )}
                  </div>
                </div>

                {/* 2. Document Title & Order Identification */}
                <div className="text-center mb-3 bg-slate-50 py-1.5 px-2 rounded-lg border border-slate-200">
                  <div className="text-[11px] font-extrabold tracking-wider text-slate-900 uppercase">
                    {isRTL ? 'إيصال استلام طلب فحص مخبري' : 'OFFICIAL LABORATORY ORDER RECEIPT'}
                  </div>
                  <div className="text-[9px] text-slate-500">
                    {isRTL ? 'سند تحصيل مالي ومعاينة طلب' : 'Diagnostic Investigation & Financial Invoice'}
                  </div>
                  <div className="mt-1 font-mono font-extrabold text-sm text-blue-700 tracking-wider">
                    {receiptData.order?.order_id || orderId}
                  </div>
                </div>

                {/* 3. Patient Information */}
                <div className="mb-3 space-y-1 text-slate-800 border-b border-dashed border-slate-300 pb-2.5">
                  <div className="flex justify-between items-baseline gap-2">
                    <span className="text-slate-500 text-[10.5px] shrink-0">{isRTL ? 'اسم المريض:' : 'Patient:'}</span>
                    <span className="font-bold text-slate-900 text-right truncate">
                      {receiptData.patient.name_ar || receiptData.patient.name_en || (isRTL ? 'مريض عيادات خارجية' : 'Outpatient')}
                    </span>
                  </div>

                  {receiptData.patient.patient_id && (
                    <div className="flex justify-between items-center text-[10.5px]">
                      <span className="text-slate-500">{isRTL ? 'الرقم الطبي (MRN):' : 'Patient MRN:'}</span>
                      <span className="font-mono font-semibold text-slate-800">{receiptData.patient.patient_id}</span>
                    </div>
                  )}

                  {receiptData.patient.phone && (
                    <div className="flex justify-between items-center text-[10.5px]">
                      <span className="text-slate-500">{isRTL ? 'رقم الهاتف:' : 'Phone:'}</span>
                      <span className="font-mono text-slate-800" dir="ltr">{receiptData.patient.phone}</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-[10.5px]">
                    <span className="text-slate-500">{isRTL ? 'تاريخ ووقت الطلب:' : 'Order Date:'}</span>
                    <span className="font-mono text-slate-700">
                      {receiptData.order?.requested_date
                        ? new Date(receiptData.order.requested_date * 1000).toLocaleString(isRTL ? 'ar-EG' : 'en-GB', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : new Date().toLocaleDateString()}
                    </span>
                  </div>
                </div>

                {/* 4. Itemized List of Ordered Tests and Prices */}
                <div className="mb-3">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex justify-between">
                    <span>{isRTL ? 'التحاليل المطلوبة' : 'Requested Tests'}</span>
                    <span>{isRTL ? 'السعر (ج.م)' : 'Price (EGP)'}</span>
                  </div>
                  <table className="w-full border-collapse">
                    <tbody>
                      {receiptData.tests.map((t, idx) => (
                        <tr key={idx} className="border-b border-slate-100 last:border-b-0">
                          <td className="py-1 pr-1 font-medium text-slate-900">
                            <div>
                              <span>{t.name_ar || t.name_en}</span>
                              {t.test_code && (
                                <span className="text-[9px] font-mono text-slate-400 ml-1.5 uppercase">
                                  [{t.test_code}]
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-1 pl-1 text-right font-mono font-semibold text-slate-800 whitespace-nowrap">
                            {t.price.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* 5. Order Totals, Amount Paid, and Outstanding Balance */}
                <div className="border-t border-slate-300 pt-2 mb-3 space-y-1 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>{isRTL ? 'المجموع الأساسي:' : 'Subtotal:'}</span>
                    <span className="font-mono">{receiptData.financials.subtotal.toFixed(2)} EGP</span>
                  </div>

                  {receiptData.financials.discount_amount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-medium">
                      <span>
                        {isRTL ? 'الخصم المطبق ' : 'Discount '}
                        {receiptData.financials.discount_type === 'PERCENTAGE' && `(${receiptData.financials.discount_value}%):`}
                      </span>
                      <span className="font-mono">-{receiptData.financials.discount_amount.toFixed(2)} EGP</span>
                    </div>
                  )}

                  <div className="flex justify-between font-extrabold text-slate-900 border-t border-slate-200 pt-1 text-[13px]">
                    <span>{isRTL ? 'إجمالي المطلوب:' : 'Total Payable:'}</span>
                    <span className="font-mono text-blue-800">{receiptData.financials.net_total.toFixed(2)} EGP</span>
                  </div>

                  <div className="flex justify-between text-slate-700 font-semibold">
                    <span>{isRTL ? 'المبلغ المدفوع:' : 'Amount Paid:'}</span>
                    <span className="font-mono text-emerald-700">{receiptData.financials.paid.toFixed(2)} EGP</span>
                  </div>

                  <div
                    className={`flex justify-between font-extrabold p-1.5 rounded-lg text-sm ${
                      receiptData.financials.balance > 0
                        ? 'bg-rose-50 text-rose-900 border border-rose-200'
                        : 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    }`}
                  >
                    <span>{isRTL ? 'الرصيد المتبقي:' : 'Outstanding Balance:'}</span>
                    <span className="font-mono font-bold">
                      {receiptData.financials.balance.toFixed(2)} EGP
                    </span>
                  </div>
                </div>

                {/* 6. Payment Status Badge */}
                <div className="text-center mb-3">
                  {isPaid ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold text-xs">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{isRTL ? 'مدفوع بالكامل — PAID IN FULL' : 'PAID IN FULL'}</span>
                    </div>
                  ) : isPartial ? (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 font-extrabold text-xs">
                      <Clock className="w-3.5 h-3.5 text-amber-600" />
                      <span>{isRTL ? 'مدفوع جزئياً — PARTIALLY PAID' : 'PARTIALLY PAID'}</span>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-100 text-rose-900 border border-rose-300 font-extrabold text-xs">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                      <span>{isRTL ? 'غير مدفوع — UNPAID' : 'UNPAID'}</span>
                    </div>
                  )}
                </div>

                {/* Payment Audit Transactions if recorded */}
                {receiptData.payments.length > 0 && (
                  <div className="mb-3 text-[10px] border-t border-dashed border-slate-300 pt-2 text-slate-600">
                    <div className="font-bold text-slate-700 uppercase mb-1">
                      {isRTL ? 'سجل عمليات التحصيل المالي' : 'Payment Transactions'}
                    </div>
                    {receiptData.payments.map((p, pIdx) => (
                      <div key={pIdx} className="flex justify-between items-center py-0.5">
                        <span className="font-mono">
                          {new Date(p.created_at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {p.method}
                          {p.reference && <span className="text-[9px] text-slate-500 ml-1 font-mono">[{p.reference}]</span>}
                        </span>
                        <span className="font-mono font-bold text-emerald-700">
                          {p.amount.toFixed(2)} EGP
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* 7. Result Collection Instructions (Configurable) */}
                <div className="border border-dashed border-blue-300 bg-blue-50/60 rounded-xl p-2.5 text-center text-[10.5px] text-blue-950 font-medium my-2">
                  <p>{receiptMessage || 'Please keep this receipt and present it when collecting your laboratory results.'}</p>
                  <p className="text-[9.5px] text-blue-800/80 mt-0.5">
                    {isRTL
                      ? 'يرجى الاحتفاظ بهذا الإيصال وإبرازه لقسم الاستقبال عند استلام النتائج الطبية المعتمدة.'
                      : 'Kindly present this receipt at the reception desk for result verification.'}
                  </p>
                </div>

                {/* 8. Staff Identification & ISO 15189 Disclaimer */}
                <div className="mt-3 pt-2 border-t border-slate-200 text-center text-[9px] text-slate-400 space-y-0.5">
                  <p>
                    {isRTL ? 'الموظف المسؤول: ' : 'Issued By: '}
                    <strong className="text-slate-600">{receiptData.order?.requested_by || 'Staff'}</strong>
                    {' • '}
                    <span>{new Date().toLocaleDateString()}</span>
                  </p>
                  <p className="text-[8px] tracking-tight">
                    ISO 15189:2022 Certified Financial &amp; Diagnostic Protocol • ISIS Lab Desktop
                  </p>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Modal Bottom Bar */}
        <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>{isRTL ? 'وثيقة مالية رسمية صادرة ومسجلة في سجل التدقيق' : 'Official financial receipt audited under ISO 15189'}</span>
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t('common.close') || 'Close'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default PatientOrderReceiptModal;
