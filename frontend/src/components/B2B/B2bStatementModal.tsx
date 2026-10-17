import React, { useState, useEffect } from 'react';
import { useTranslation } from '../../i18n';
import { 
  X, 
  Receipt, 
  Printer, 
  Plus, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Wallet, 
  Building2, 
  Calendar,
  CheckCircle2,
  FileCheck2
} from 'lucide-react';
import type { B2bClient, B2bTransaction, B2bTransactionType } from '../../types/b2b';
import { b2bService } from '../../services/b2b';

interface B2bStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: B2bClient;
  onBalanceUpdated?: () => void;
}

export const B2bStatementModal: React.FC<B2bStatementModalProps> = ({
  isOpen,
  onClose,
  client,
  onBalanceUpdated,
}) => {
  const { t } = useTranslation();
  const [transactions, setTransactions] = useState<B2bTransaction[]>([]);
  const [loading, setLoading] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  // Payment form state
  const isDoctor = client.client_type === 'DOCTOR';
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<string>('BANK_TRANSFER');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [txType, setTxType] = useState<B2bTransactionType>(
    isDoctor ? 'COMMISSION_PAYOUT' : 'PAYMENT_RECEIVED'
  );
  const [notes, setNotes] = useState<string>('');

  useEffect(() => {
    if (isOpen && client.id) {
      loadTransactions();
    }
  }, [isOpen, client.id]);

  const loadTransactions = async () => {
    setLoading(true);
    try {
      const data = await b2bService.getTransactions(client.id, { limit: 200 });
      setTransactions(data);
    } catch (err) {
      console.error('Failed to load transactions:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (amount <= 0) return;

    try {
      await b2bService.recordPayment(client.id, {
        amount,
        payment_method: paymentMethod,
        reference_no: referenceNo,
        notes,
        transaction_type: txType,
      });
      setSuccessMsg('Transaction recorded and balance updated successfully.');
      setTimeout(() => setSuccessMsg(''), 4000);
      setShowPaymentForm(false);
      setAmount(0);
      setReferenceNo('');
      setNotes('');
      await loadTransactions();
      if (onBalanceUpdated) onBalanceUpdated();
    } catch (err) {
      console.error('Failed to record payment:', err);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-5xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header (Hidden in Print) */}
        <div className="print:hidden flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{t('b2b.statement')}</span>
                <span className="text-sm font-semibold px-2.5 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300">
                  {client.client_code} · {client.name_ar}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Official ISO 15189 Periodic Claim & Account Statement
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowPaymentForm(!showPaymentForm)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              {isDoctor ? t('b2b.payoutCommission') : t('b2b.recordPayment')}
            </button>
            <button
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/60 text-slate-700 dark:text-slate-300 text-xs font-semibold shadow-sm transition flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4 text-teal-500" />
              {t('common.print') || 'Print Statement'}
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Statement Container */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6 print:p-8">
          {/* Printable Lab Header */}
          <div className="border-b-2 border-teal-600 pb-4 mb-4 flex justify-between items-start">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl font-black tracking-tight text-teal-700 dark:text-teal-400">ISIS LAB</span>
                <span className="text-xs uppercase font-bold tracking-widest text-slate-500">Clinical Laboratory & Diagnostic Services</span>
              </div>
              <p className="text-xs text-slate-500 mt-1">ISO 15189:2022 Accredited Facility · Local Institutional Billing Hub</p>
              <p className="text-[11px] text-slate-400">ISIS Lab maintainers · Support: [removed]</p>
            </div>
            <div className="text-right">
              <span className="inline-block px-3 py-1 rounded-lg bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 text-xs font-bold border border-teal-200 dark:border-teal-800 uppercase">
                Statement of Account
              </span>
              <p className="text-xs text-slate-500 mt-1">Date: {new Date().toLocaleDateString('en-GB')}</p>
            </div>
          </div>

          {/* Partner & Balance Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
              <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider">Client Details</span>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1">{client.name_ar}</h3>
              <p className="text-xs text-slate-500">{client.name_en}</p>
              <p className="text-xs text-slate-500 mt-1">Code: <span className="font-semibold">{client.client_code}</span> · {client.client_type}</p>
              {client.phone && <p className="text-xs text-slate-500">Phone: {client.phone}</p>}
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
              <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider">Contract Terms</span>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">Terms: <span className="font-bold">{client.payment_terms}</span></p>
              <p className="text-xs text-slate-600 dark:text-slate-300">Default Discount: <span className="font-bold">{client.default_discount_pct}%</span></p>
              <p className="text-xs text-slate-600 dark:text-slate-300">Commission Rate: <span className="font-bold">{client.default_commission_pct}%</span></p>
              <p className="text-xs text-slate-600 dark:text-slate-300">Credit Limit: <span className="font-bold">{client.credit_limit.toFixed(2)} EGP</span></p>
            </div>

            <div className={`p-4 rounded-xl border ${
              client.current_balance > 0 
                ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20' 
                : 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20'
            }`}>
              <span className="text-[11px] font-bold uppercase text-slate-400 tracking-wider">Account Standing</span>
              <div className="mt-1 flex items-baseline gap-2">
                <span className={`text-2xl font-black ${
                  client.current_balance > 0 
                    ? 'text-amber-700 dark:text-amber-400' 
                    : 'text-emerald-700 dark:text-emerald-400'
                }`}>
                  {client.current_balance.toFixed(2)} EGP
                </span>
                <span className="text-xs font-bold uppercase">
                  {isDoctor 
                    ? (client.current_balance > 0 ? 'Accrued to Doctor' : 'Settled') 
                    : (client.current_balance > 0 ? 'Receivable (Due)' : 'Cleared')}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Running balance calculated on real-time transaction postings</p>
            </div>
          </div>

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2 print:hidden">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {successMsg}
            </div>
          )}

          {/* Payment Recording Form (Collapsible, Print Hidden) */}
          {showPaymentForm && (
            <form onSubmit={handleRecordPayment} className="print:hidden p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5" />
                {isDoctor ? 'Record Commission Payout to Doctor' : 'Record Partner Payment Receipt'}
              </h4>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('b2b.amount')} (EGP) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={amount}
                    onChange={(e) => setAmount(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('b2b.paymentMethod')}
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                  >
                    <option value="BANK_TRANSFER">Bank Transfer (InstaPay / Wire)</option>
                    <option value="CASH">Cash Drawer Receipt</option>
                    <option value="CHEQUE">Bank Cheque</option>
                    <option value="CREDIT_CARD">POS / Card</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    {t('b2b.referenceNo')}
                  </label>
                  <input
                    type="text"
                    value={referenceNo}
                    onChange={(e) => setReferenceNo(e.target.value)}
                    placeholder="Ref / Cheque #"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                  />
                </div>

                <div className="flex items-end gap-2">
                  <button
                    type="submit"
                    className="flex-1 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs shadow-sm transition"
                  >
                    {t('common.save')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPaymentForm(false)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    {t('common.cancel')}
                  </button>
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notes, branch info, or receipt details..."
                  className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs outline-none"
                />
              </div>
            </form>
          )}

          {/* Ledger Table */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Transaction Ledger & Postings ({transactions.length})
            </h4>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500 dark:text-slate-400">
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Tx ID</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Order ID</th>
                    <th className="px-3 py-2.5 text-right">{t('b2b.debit')}</th>
                    <th className="px-3 py-2.5 text-right">{t('b2b.credit')}</th>
                    <th className="px-3 py-2.5 text-right">{t('b2b.runningBalance')}</th>
                    <th className="px-3 py-2.5">Ref / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                        No financial movements or claims recorded for this partner yet.
                      </td>
                    </tr>
                  ) : (
                    transactions.map((tx, idx) => {
                      const dateStr = new Date(tx.created_at * 1000).toLocaleDateString('en-GB');
                      return (
                        <tr key={tx.id || idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                          <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {dateStr}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-medium text-slate-700 dark:text-slate-300">
                            {tx.transaction_id}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              tx.transaction_type.includes('PAYMENT') || tx.transaction_type.includes('PAYOUT')
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                            }`}>
                              {tx.transaction_type}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-white">
                            {tx.order_id || '-'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-slate-300">
                            {tx.debit > 0 ? `${tx.debit.toFixed(2)}` : '-'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-slate-300">
                            {tx.credit > 0 ? `${tx.credit.toFixed(2)}` : '-'}
                          </td>
                          <td className="px-3 py-2.5 text-right font-black text-teal-600 dark:text-teal-400">
                            {tx.running_balance.toFixed(2)} EGP
                          </td>
                          <td className="px-3 py-2.5 text-slate-500 max-w-xs truncate">
                            {tx.reference_no && <span className="font-semibold text-slate-700 dark:text-slate-300 mr-1">[{tx.reference_no}]</span>}
                            {tx.notes}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Official ISO 15189 Declaration Stamp (Print visible) */}
          <div className="pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-8 text-xs text-slate-500">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">Authorized Accountant Sign-off:</p>
              <div className="mt-8 border-b border-dashed border-slate-400 w-48"></div>
              <p className="text-[10px] mt-1 text-slate-400">ISIS Lab Financial Comptroller</p>
            </div>
            <div className="text-right">
              <p className="font-semibold text-slate-700 dark:text-slate-300">Partner Acknowledgment & Stamp:</p>
              <div className="mt-8 border-b border-dashed border-slate-400 w-48 ml-auto"></div>
              <p className="text-[10px] mt-1 text-slate-400">Authorized Signatory</p>
            </div>
          </div>
        </div>

        {/* Footer (Hidden in Print) */}
        <div className="print:hidden flex items-center justify-end px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition"
          >
            {t('common.close') || 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default B2bStatementModal;
