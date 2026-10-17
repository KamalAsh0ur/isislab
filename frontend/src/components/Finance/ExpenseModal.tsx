import React, { useState } from 'react';
import { X, DollarSign, FileText, Tag, User, CreditCard, Calendar, Hash } from 'lucide-react';
import { Button } from '../common/Button';
import { Input } from '../common/Input';
import { createExpense } from '../../services/finance';
import { Expense, ExpenseCategory, PaymentMethod } from '../../types/finance';
import { toast } from 'react-hot-toast';

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newExpense: Expense) => void;
}

const CATEGORIES: { value: ExpenseCategory; labelAr: string; labelEn: string; icon: string }[] = [
  { value: 'REAGENTS', labelAr: 'كواشف ومحاليل مخبرية', labelEn: 'Reagents & Lab Chemicals', icon: '🧪' },
  { value: 'CONSUMABLES', labelAr: 'مستهلكات طبية وأنابيب سحب', labelEn: 'Medical Consumables & Tubes', icon: '🩸' },
  { value: 'SALARIES', labelAr: 'رواتب وأجور العاملين', labelEn: 'Staff Salaries & Wages', icon: '💼' },
  { value: 'UTILITIES', labelAr: 'مرافق وخدمات (كهرباء، مياه، إنترنت)', labelEn: 'Utilities (Electricity, Water, Net)', icon: '⚡' },
  { value: 'MAINTENANCE', labelAr: 'صيانة ومعايرة أجهزة', labelEn: 'Equipment Maintenance & Calibration', icon: '🔧' },
  { value: 'RENT', labelAr: 'إيجار المقر والمنشأة', labelEn: 'Facility & Lab Rent', icon: '🏢' },
  { value: 'MARKETING', labelAr: 'تسويق ودعاية وتعاقدات', labelEn: 'Marketing & Promotion', icon: '📢' },
  { value: 'OTHER', labelAr: 'مصروفات تشغيلية وإدارية أخرى', labelEn: 'Other Operating Expenses', icon: '📦' },
];

const PAYMENT_METHODS: { value: PaymentMethod; labelAr: string; labelEn: string }[] = [
  { value: 'CASH', labelAr: 'نقداً (خزينة المختبر)', labelEn: 'Cash' },
  { value: 'CARD', labelAr: 'بطاقة بنكية / فيزا', labelEn: 'Credit/Debit Card' },
  { value: 'BANK_TRANSFER', labelAr: 'تحويل بنكي', labelEn: 'Bank Transfer' },
  { value: 'CHEQUE', labelAr: 'شيك مصرفي', labelEn: 'Cheque' },
];

export const ExpenseModal: React.FC<ExpenseModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const generateExpenseNumber = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `EXP-${dateStr}-${rand}`;
  };

  const [formData, setFormData] = useState({
    expense_number: generateExpenseNumber(),
    category: 'REAGENTS' as ExpenseCategory,
    amount: '',
    payment_method: 'CASH' as PaymentMethod,
    payee: '',
    description: '',
    receipt_ref: '',
    recorded_by: 'Lab Accountant',
  });
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(formData.amount);
    if (isNaN(amt) || amt <= 0) {
      toast.error('يرجى إدخال مبلغ صحيح أكبر من الصفر');
      return;
    }
    if (!formData.payee.trim()) {
      toast.error('يرجى تحديد اسم المستفيد أو المورد');
      return;
    }

    setLoading(true);
    try {
      const created = await createExpense({
        expense_number: formData.expense_number || generateExpenseNumber(),
        category: formData.category,
        amount: amt,
        payment_method: formData.payment_method,
        payee: formData.payee.trim(),
        description: formData.description.trim(),
        receipt_ref: formData.receipt_ref.trim(),
        recorded_by: formData.recorded_by.trim() || 'System',
        status: 'PAID',
      });
      toast.success(`تم تسجيل المصروف ${created.expense_number} بنجاح`);
      onSuccess(created);
      onClose();
    } catch (err: unknown) {
      console.error(err);
      toast.error('فشل في تسجيل المصروف. يرجى المحاولة مرة أخرى.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-backdrop">
      <div className="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto border border-slate-200 animate-snap-in">
        <div className="p-6">
          {/* Header */}
          <div className="flex justify-between items-center pb-4 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <span className="p-2.5 bg-rose-50 text-rose-600 rounded-xl">
                <DollarSign className="w-6 h-6" />
              </span>
              <div>
                <h2 className="text-xl font-bold text-slate-900">تسجيل مصروف تشغيلي جديد</h2>
                <p className="text-xs text-slate-500 mt-0.5">مطابق للمعايير المحاسبية والمخبرية (ISO 15189)</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                type="text"
                label="رقم إذن الصرف (Expense Number)"
                value={formData.expense_number}
                onChange={(e) => setFormData({ ...formData, expense_number: e.target.value })}
                required
              />
              <Input
                type="number"
                label="المبلغ المطلوب صرفه (EGP / ج.م) *"
                placeholder="0.00"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                step="0.01"
                min="0.01"
                required
                autoFocus
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center gap-1.5">
                <Tag className="w-4 h-4 text-slate-400" />
                بند المصروف وفق الدليل المحاسبي (Chart of Accounts) *
              </label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value as ExpenseCategory })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent bg-white"
                required
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.icon} {c.labelAr} ({c.labelEn})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                type="text"
                label="الجهة المستفيدة / المورد (Payee) *"
                placeholder="مثال: شركة الجمهورية للأدوية والمستلزمات"
                value={formData.payee}
                onChange={(e) => setFormData({ ...formData, payee: e.target.value })}
                required
              />
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-slate-400" />
                  طريقة السداد (Payment Method) *
                </label>
                <select
                  value={formData.payment_method}
                  onChange={(e) => setFormData({ ...formData, payment_method: e.target.value as PaymentMethod })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent bg-white"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.labelAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                type="text"
                label="رقم الفاتورة الضريبية / الإيصال (Receipt Ref)"
                placeholder="مثال: REC-9921 / INV-4512"
                value={formData.receipt_ref}
                onChange={(e) => setFormData({ ...formData, receipt_ref: e.target.value })}
              />
              <Input
                type="text"
                label="المسؤول عن الصرف (Recorded By)"
                value={formData.recorded_by}
                onChange={(e) => setFormData({ ...formData, recorded_by: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-slate-400" />
                بيان وتفاصيل المصروف (Description & Details)
              </label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="اكتب بياناً تفصيلياً لأسباب الصرف أو كميات الأصناف والمواد المشتراة..."
                rows={3}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-transparent resize-none"
              />
            </div>

            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
              <span className="text-base">📜</span>
              <span>
                <strong>التدقيق المالي:</strong> سيتم تسجيل حركة الصرف وقيدها تلقائياً في سجل التدقيق المحاسبي (Audit Trail) مع التحديث اللحظي لصافي الأرباح وقائمة الدخل.
              </span>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
                إلغاء
              </Button>
              <Button type="submit" variant="primary" disabled={loading} className="!bg-rose-600 hover:!bg-rose-700 text-white">
                {loading ? 'جاري التسجيل...' : 'تأكيد وقيد المصروف'}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
