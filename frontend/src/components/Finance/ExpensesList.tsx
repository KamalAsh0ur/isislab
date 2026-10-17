import React, { useState, useEffect, useMemo } from 'react';
import {
  DollarSign,
  Plus,
  Trash2,
  Search,
  Filter,
  Calendar,
  Tag,
  CreditCard,
  Building,
  RefreshCw,
  FileSpreadsheet
} from 'lucide-react';
import { Button } from '../common/Button';
import { ExpenseModal } from './ExpenseModal';
import { getExpenses, deleteExpense } from '../../services/finance';
import { Expense, ExpenseCategory } from '../../types/finance';
import { toast } from 'react-hot-toast';

interface ExpensesListProps {
  onExpenseChanged?: () => void;
}

const CATEGORY_MAP: Record<ExpenseCategory, { labelAr: string; color: string; icon: string }> = {
  REAGENTS: { labelAr: 'كواشف ومحاليل', color: 'bg-blue-50 text-blue-700 border-blue-200', icon: '🧪' },
  CONSUMABLES: { labelAr: 'مستهلكات وأنابيب', color: 'bg-purple-50 text-purple-700 border-purple-200', icon: '🩸' },
  SALARIES: { labelAr: 'رواتب وأجور', color: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: '💼' },
  UTILITIES: { labelAr: 'مرافق وخدمات', color: 'bg-amber-50 text-amber-700 border-amber-200', icon: '⚡' },
  MAINTENANCE: { labelAr: 'صيانة ومعايرة', color: 'bg-orange-50 text-orange-700 border-orange-200', icon: '🔧' },
  RENT: { labelAr: 'إيجار مقرات', color: 'bg-indigo-50 text-indigo-700 border-indigo-200', icon: '🏢' },
  MARKETING: { labelAr: 'تسويق ودعاية', color: 'bg-pink-50 text-pink-700 border-pink-200', icon: '📢' },
  OTHER: { labelAr: 'أخرى ونثرية', color: 'bg-slate-50 text-slate-700 border-slate-200', icon: '📦' },
};

export const ExpensesList: React.FC<ExpensesListProps> = ({ onExpenseChanged }) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchExpenses = async () => {
    try {
      setRefreshing(true);
      const res = await getExpenses({
        category: selectedCategory === 'ALL' ? undefined : selectedCategory,
        limit: 300,
      });
      setExpenses(res.data || []);
    } catch (err: unknown) {
      console.error(err);
      toast.error('فشل في تحميل سجل المصروفات');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchExpenses();
  }, [selectedCategory]);

  const handleDelete = async (expense: Expense) => {
    if (!window.confirm(`هل أنت متأكد من حذف حركة المصروف رقم ${expense.expense_number} بمبلغ ${expense.amount} ج.م؟`)) {
      return;
    }
    try {
      await deleteExpense(expense.id);
      toast.success('تم حذف حركة المصروف بنجاح');
      fetchExpenses();
      if (onExpenseChanged) onExpenseChanged();
    } catch (err: unknown) {
      console.error(err);
      toast.error('فشل في حذف المصروف');
    }
  };

  const filteredExpenses = useMemo(() => {
    if (!searchQuery.trim()) return expenses;
    const q = searchQuery.toLowerCase();
    return expenses.filter(
      (e) =>
        e.expense_number.toLowerCase().includes(q) ||
        e.payee.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.receipt_ref.toLowerCase().includes(q)
    );
  }, [expenses, searchQuery]);

  const totalFilteredAmount = useMemo(() => {
    return filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
  }, [filteredExpenses]);

  return (
    <div className="space-y-5">
      {/* Top action and filter bar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {/* Category Dropdown */}
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="px-3 py-1.5 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 bg-white"
            >
              <option value="ALL">جميع بنود الصرف (All Categories)</option>
              {Object.entries(CATEGORY_MAP).map(([cat, info]) => (
                <option key={cat} value={cat}>
                  {info.icon} {info.labelAr} ({cat})
                </option>
              ))}
            </select>
          </div>

          {/* Search box */}
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="بحث بالمورد أو البيان أو الإيصال..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <button
            onClick={fetchExpenses}
            disabled={refreshing}
            className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 transition-colors"
            title="تحديث القائمة"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-rose-600' : ''}`} />
          </button>
          <Button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 !bg-rose-600 hover:!bg-rose-700 text-white shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>تسجيل مصروف جديد</span>
          </Button>
        </div>
      </div>

      {/* Summary Banner */}
      <div className="bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="p-2.5 bg-rose-100 text-rose-700 rounded-lg">
            <DollarSign className="w-6 h-6" />
          </span>
          <div>
            <span className="text-xs font-semibold text-rose-800 uppercase tracking-wider block">
              إجمالي المصروفات المعروضة
            </span>
            <span className="text-2xl font-bold font-mono text-rose-950">
              {totalFilteredAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م
            </span>
          </div>
        </div>
        <div className="text-xs text-rose-700 font-medium">
          عدد القيود: <span className="font-bold">{filteredExpenses.length}</span> إذن صرف مسجل
        </div>
      </div>

      {/* Expenses Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  رقم الإذن / التاريخ
                </th>
                <th className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  بند المصروف (Category)
                </th>
                <th className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  الجهة المستفيدة / البيان
                </th>
                <th className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  طريقة الدفع
                </th>
                <th className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  المبلغ (EGP)
                </th>
                <th className="px-4 py-3 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  المسؤول
                </th>
                <th className="px-4 py-3 text-right text-xs font-bold text-slate-500 uppercase tracking-wider">
                  إجراءات
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    جاري تحميل المصروفات التشغيلية...
                  </td>
                </tr>
              ) : filteredExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-slate-500">
                    لا توجد مصروفات مسجلة مطابقة للبحث أو التصنيف المحدد.
                  </td>
                </tr>
              ) : (
                filteredExpenses.map((expense) => {
                  const catInfo = CATEGORY_MAP[expense.category] || CATEGORY_MAP.OTHER;
                  return (
                    <tr key={expense.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono font-bold text-sm text-slate-900">{expense.expense_number}</div>
                        <div className="text-[11px] text-slate-400">
                          {new Date(expense.recorded_at * 1000).toLocaleString('ar-EG', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${catInfo.color}`}>
                          <span>{catInfo.icon}</span>
                          <span>{catInfo.labelAr}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 text-sm">{expense.payee}</div>
                        {expense.description && (
                          <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">{expense.description}</div>
                        )}
                        {expense.receipt_ref && (
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">إيصال: {expense.receipt_ref}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600 font-medium">
                        <span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                          {expense.payment_method}
                        </span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-sm text-rose-700">
                        {expense.amount.toFixed(2)} ج.م
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-500">
                        {expense.recorded_by}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        <button
                          onClick={() => handleDelete(expense)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 transition-colors"
                          title="حذف حركة المصروف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ExpenseModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSuccess={() => {
          fetchExpenses();
          if (onExpenseChanged) onExpenseChanged();
        }}
      />
    </div>
  );
};
