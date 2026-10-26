import React, { useState, useEffect, useMemo } from 'react';
import {
  Receipt,
  Banknote,
  CreditCard,
  TrendingUp,
  AlertCircle,
  CheckCircle2,
  Clock,
  Search,
  Plus,
  Printer,
  Eye,
  RefreshCw,
  FileText,
  X,
  ShieldCheck,
  Building2,
  User,
  Calendar,
  Wallet
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/common/Card';
import { Layout } from '../components/Layout/Layout';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n/useTranslation';
import { billingService } from '../services/billing';
import { Invoice, Payment, InvoiceStatus, DiscountType, PaymentMethod } from '../types/billing';
import { generateInvoiceReceiptPdf } from '../utils/invoicePdf';
import { toast } from 'react-hot-toast';
import { ExpensesList } from '../components/Finance/ExpensesList';
import { FinancialReportView } from '../components/Finance/FinancialReportView';

export default function Billing() {
  const { t, isRTL } = useTranslation();
  const formatCurrency = (val: number) =>
    `${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${t('common.egp') || 'EGP'}`;
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [mainTab, setMainTab] = useState<'INVOICES' | 'EXPENSES' | 'FINANCE_P_L'>('INVOICES');

  // Filters & Search
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);

  // Create Invoice Form state
  const [createForm, setCreateForm] = useState({
    invoiceNumber: '',
    visitId: '',
    patientId: '',
    patientName: '',
    subtotal: '',
    discountType: 'NONE' as DiscountType,
    discountValue: '0',
    notes: '',
  });

  // Record Payment Form state
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'CASH' as PaymentMethod,
    reference: '',
    receivedBy: '',
    notes: '',
  });

  const [submitting, setSubmitting] = useState(false);

  const fetchInvoices = async () => {
    try {
      setRefreshing(true);
      const res = await billingService.getInvoices({
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        query: searchQuery ? searchQuery.trim() : undefined,
      });
      const rawInvoices = Array.isArray(res.data) ? res.data : (res.data as any)?.data || [];
      const normalized: Invoice[] = rawInvoices.map((inv: any) => {
        const subtotal = Number(inv.subtotal ?? inv.total_amount ?? 0);
        const discountVal = Number(inv.discount_value ?? inv.discount_amount ?? 0);
        const netTotal = Number(inv.net_total ?? inv.net_amount ?? (subtotal - discountVal));
        const paid = Number(inv.paid ?? inv.paid_amount ?? 0);
        const balance = Number(inv.balance ?? (netTotal - paid));
        return {
          ...inv,
          subtotal: isNaN(subtotal) ? 0 : subtotal,
          discount_type: inv.discount_type || 'NONE',
          discount_value: isNaN(discountVal) ? 0 : discountVal,
          net_total: isNaN(netTotal) ? 0 : netTotal,
          paid: isNaN(paid) ? 0 : paid,
          balance: isNaN(balance) ? 0 : balance,
          patient_name: inv.patient_name || (inv.patient ? `${inv.patient.first_name || ''} ${inv.patient.last_name || ''}`.trim() : 'Unknown Patient'),
        };
      });
      setInvoices(normalized);
    } catch (err: unknown) {
      console.error('Failed to load invoices:', err);
      toast.error(t('billing.fetchFailed') || 'Failed to load invoices');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchInvoices();
  };

  // KPIs
  const stats = useMemo(() => {
    let totalInvoiced = 0;
    let totalCollected = 0;
    let totalOutstanding = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let partialCount = 0;

    for (const inv of invoices) {
      totalInvoiced += inv.net_total || 0;
      totalCollected += inv.paid || 0;
      totalOutstanding += inv.balance || 0;

      if (inv.status === 'PAID') paidCount++;
      else if (inv.status === 'UNPAID') unpaidCount++;
      else if (inv.status === 'PARTIALLY_PAID') partialCount++;
    }

    return {
      totalInvoiced,
      totalCollected,
      totalOutstanding,
      paidCount,
      unpaidCount,
      partialCount,
      totalCount: invoices.length,
    };
  }, [invoices]);

  // Open Create Modal with auto-generated invoice number
  const handleOpenCreateModal = () => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const dateStr = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const autoNumber = `INV-${dateStr}-${randomDigits}`;

    setCreateForm({
      invoiceNumber: autoNumber,
      visitId: '',
      patientId: '',
      patientName: '',
      subtotal: '150.00',
      discountType: 'NONE',
      discountValue: '0',
      notes: '',
    });
    setIsCreateModalOpen(true);
  };

  // Calculated preview of net total in create modal
  const computedNet = useMemo(() => {
    const sub = parseFloat(createForm.subtotal) || 0;
    const discVal = parseFloat(createForm.discountValue) || 0;
    let net = sub;
    if (createForm.discountType === 'PERCENTAGE') {
      net = sub * (1 - discVal / 100);
    } else if (createForm.discountType === 'FIXED') {
      net = sub - discVal;
    }
    return Math.max(0, net);
  }, [createForm.subtotal, createForm.discountType, createForm.discountValue]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.invoiceNumber.trim()) {
      toast.error(t('billing.invoiceNumberRequired') || 'Invoice Number is required');
      return;
    }
    const sub = parseFloat(createForm.subtotal);
    if (isNaN(sub) || sub < 0) {
      toast.error(t('billing.invalidSubtotal') || 'Please enter a valid subtotal amount');
      return;
    }

    setSubmitting(true);
    try {
      await billingService.createInvoice({
        invoice_number: createForm.invoiceNumber.trim(),
        visit_id: createForm.visitId ? parseInt(createForm.visitId, 10) : 0,
        patient_id: createForm.patientId.trim() || undefined,
        patient_name: createForm.patientName.trim() || undefined,
        subtotal: sub,
        discount_type: createForm.discountType,
        discount_value: parseFloat(createForm.discountValue) || 0,
        notes: createForm.notes.trim() || undefined,
        status: 'UNPAID',
      });
      toast.success(t('billing.invoiceCreated') || 'Invoice created successfully');
      setIsCreateModalOpen(false);
      fetchInvoices();
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('billing.failedToCreateInvoice') || 'Failed to create invoice');
    } finally {
      setSubmitting(false);
    }
  };

  // Open Payment Modal
  const handleOpenPaymentModal = (invoice: Invoice) => {
    setActiveInvoice(invoice);
    setPaymentForm({
      amount: (invoice.balance ?? 0) > 0 ? (invoice.balance ?? 0).toFixed(2) : '0.00',
      method: 'CASH',
      reference: '',
      receivedBy: '',
      notes: '',
    });
    setIsPaymentModalOpen(true);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInvoice) return;

    const amt = parseFloat(paymentForm.amount);
    if (isNaN(amt) || amt <= 0) {
      toast.error(t('billing.invalidPaymentAmount') || 'Please enter a valid payment amount greater than zero');
      return;
    }

    setSubmitting(true);
    try {
      await billingService.createPayment(activeInvoice.id, {
        amount: amt,
        method: paymentForm.method,
        reference: paymentForm.reference.trim() || undefined,
        created_by: paymentForm.receivedBy.trim() || undefined,
        notes: paymentForm.notes.trim() || undefined,
      });
      toast.success(t('billing.paymentRecorded') || `Payment of $${amt.toFixed(2)} recorded successfully`);
      setIsPaymentModalOpen(false);
      fetchInvoices();
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('billing.failedToRecordPayment') || 'Failed to record payment');
    } finally {
      setSubmitting(false);
    }
  };

  // View Details Modal
  const handleOpenDetailsModal = async (invoice: Invoice) => {
    try {
      const detailed = await billingService.getInvoice(invoice.id);
      setActiveInvoice(detailed);
      setIsDetailsModalOpen(true);
    } catch {
      setActiveInvoice(invoice);
      setIsDetailsModalOpen(true);
    }
  };

  const getStatusBadge = (status: InvoiceStatus) => {
    switch (status) {
      case 'PAID':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {t('billing.statusPaid')}
          </span>
        );
      case 'PARTIALLY_PAID':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200">
            <Clock className="w-3.5 h-3.5" />
            {t('billing.statusPartial')}
          </span>
        );
      case 'UNPAID':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <AlertCircle className="w-3.5 h-3.5" />
            {t('billing.statusUnpaid')}
          </span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
            {t('billing.statusCancelled')}
          </span>
        );
      case 'DRAFT':
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200">
            {t('billing.statusDraft')}
          </span>
        );
    }
  };

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 bg-teal-50 text-teal-700 rounded-lg">
                <Receipt className="w-6 h-6" />
              </span>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {t('billing.title') || 'Billing & Invoicing'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500">
                  {t('billing.subtitle')}
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              onClick={fetchInvoices}
              disabled={refreshing}
              className="p-2.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
              title={t('billing.refresh')}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-teal-600' : ''}`} />
            </button>
            <Button
              onClick={handleOpenCreateModal}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-teal-700 hover:bg-teal-800 text-white shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>{t('billing.createInvoice')}</span>
            </Button>
          </div>
        </div>

        {/* Accounting & Financial Management Tabs */}
        <div className="flex border-b border-slate-200 gap-2 bg-white px-4 pt-2 rounded-xl shadow-xs">
          <button
            onClick={() => setMainTab('INVOICES')}
            className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
              mainTab === 'INVOICES'
                ? 'border-teal-600 text-teal-700 bg-teal-50/50 rounded-t-lg'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Receipt className="w-4 h-4" />
            <span>الفواتير والمقبوضات (Invoices & Billing)</span>
          </button>

          <button
            onClick={() => setMainTab('EXPENSES')}
            className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
              mainTab === 'EXPENSES'
                ? 'border-rose-600 text-rose-700 bg-rose-50/50 rounded-t-lg'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Banknote className="w-4 h-4" />
            <span>المصروفات التشغيلية (Operating Expenses)</span>
          </button>

          <button
            onClick={() => setMainTab('FINANCE_P_L')}
            className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all ${
              mainTab === 'FINANCE_P_L'
                ? 'border-indigo-600 text-indigo-700 bg-indigo-50/50 rounded-t-lg'
                : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50'
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            <span>التقرير المالي وقائمة الأرباح (P&L Statements)</span>
          </button>
        </div>

        {mainTab === 'INVOICES' && (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{t('billing.totalBilled')}</p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1">
                    {formatCurrency(stats.totalInvoiced)}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">{stats.totalCount} {t('billing.totalInvoicesCount')}</p>
                </div>
                <div className="p-3 bg-teal-50 text-teal-700 rounded-xl">
                  <Banknote className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{t('billing.collectedRevenue')}</p>
                  <h3 className="text-2xl font-bold text-emerald-700 mt-1">
                    {formatCurrency(stats.totalCollected)}
                  </h3>
                  <p className="text-xs text-emerald-600 mt-1">{stats.paidCount} {t('billing.paidInFull')}</p>
                </div>
                <div className="p-3 bg-emerald-50 text-emerald-700 rounded-xl">
                  <Wallet className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{t('billing.outstandingBalance')}</p>
                  <h3 className="text-2xl font-bold text-amber-600 mt-1">
                    {formatCurrency(stats.totalOutstanding)}
                  </h3>
                  <p className="text-xs text-amber-600 mt-1">{stats.unpaidCount} {t('billing.unpaid')} • {stats.partialCount} {t('billing.partial')}</p>
                </div>
                <div className="p-3 bg-amber-50 text-amber-700 rounded-xl">
                  <CreditCard className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{t('billing.collectionRate')}</p>
                  <h3 className="text-2xl font-bold text-slate-900 mt-1">
                    {stats.totalInvoiced > 0
                      ? Math.round((stats.totalCollected / stats.totalInvoiced) * 100)
                      : 100}
                    %
                  </h3>
                  <div className="w-32 bg-slate-100 rounded-full h-1.5 mt-2 overflow-hidden">
                    <div
                      className="bg-teal-600 h-1.5 rounded-full"
                      style={{
                        width: `${stats.totalInvoiced > 0 ? Math.min(100, Math.round((stats.totalCollected / stats.totalInvoiced) * 100)) : 100}%`,
                      }}
                    />
                  </div>
                </div>
                <div className="p-3 bg-sky-50 text-sky-700 rounded-xl">
                  <TrendingUp className="w-6 h-6" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filter Bar & Search */}
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4">
              {/* Status Tabs */}
              <div className="flex items-center overflow-x-auto pb-1 sm:pb-0 gap-1.5 text-xs font-medium">
                {[
                  { key: 'ALL', label: t('billing.filterAll') },
                  { key: 'UNPAID', label: t('billing.filterUnpaid') },
                  { key: 'PARTIALLY_PAID', label: t('billing.filterPartiallyPaid') },
                  { key: 'PAID', label: t('billing.filterPaid') },
                  { key: 'DRAFT', label: t('billing.filterDraft') },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setStatusFilter(tab.key)}
                    className={`px-3.5 py-2 rounded-lg whitespace-nowrap transition-all ${
                      statusFilter === tab.key
                        ? 'bg-teal-700 text-white font-semibold shadow-sm'
                        : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Search Bar */}
              <form onSubmit={handleSearchSubmit} className="flex gap-2 w-full lg:w-96">
                <div className="relative flex-1">
                  <Search className={`w-4 h-4 absolute ${isRTL ? 'right-3' : 'left-3'} top-3 text-slate-400`} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('billing.searchPlaceholder')}
                    className={`w-full ${isRTL ? 'pr-9 pl-8 text-right' : 'pl-9 pr-8 text-left'} py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600 focus:border-transparent bg-slate-50/50`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        fetchInvoices();
                      }}
                      className={`absolute ${isRTL ? 'left-2.5' : 'right-2.5'} top-2.5 text-slate-400 hover:text-slate-600`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <Button type="submit" variant="secondary" className="px-4 text-xs font-medium">
                  {t('common.search').replace('...', '') || 'Search'}
                </Button>
              </form>
            </div>
          </CardContent>
        </Card>

        {/* Invoices List Table */}
        <Card noPadding className="border-slate-200 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <div>
              <h3 className="text-base font-bold text-slate-900">{t('billing.invoicesAndStatements')}</h3>
              <p className="text-xs text-slate-500">{t('billing.showingRecords').replace('{count}', String(invoices.length))}</p>
            </div>
            <div className="text-xs font-semibold px-2.5 py-1 bg-teal-50 text-teal-800 rounded-md border border-teal-200 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              {t('billing.isoCompliant')}
            </div>
          </div>

          <div className="overflow-x-auto">
            {loading ? (
              <div className="p-12 text-center text-slate-500">
                <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-sm font-medium">{t('billing.loadingInvoices')}</p>
              </div>
            ) : invoices.length === 0 ? (
              <div className="p-16 text-center">
                <Receipt className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h4 className="text-base font-semibold text-slate-800">{t('billing.noInvoicesFound')}</h4>
                <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                  {t('billing.noInvoicesDesc')}
                </p>
                <Button
                  onClick={handleOpenCreateModal}
                  className="mt-4 bg-teal-700 hover:bg-teal-800 text-white text-xs"
                >
                  {t('billing.createFirstInvoice')}
                </Button>
              </div>
            ) : (
              <table className="min-w-full divide-y divide-slate-200 text-start text-xs sm:text-sm">
                <thead className="bg-slate-50 text-slate-600 font-semibold uppercase text-xs tracking-wider">
                  <tr>
                    <th className="px-5 py-3.5 text-start">{t('billing.colInvoiceNum')}</th>
                    <th className="px-5 py-3.5 text-start">{t('billing.colDate')}</th>
                    <th className="px-5 py-3.5 text-start">{t('billing.colPatient')}</th>
                    <th className="px-5 py-3.5 text-end">{t('billing.colNetTotal')}</th>
                    <th className="px-5 py-3.5 text-end">{t('billing.colPaid')}</th>
                    <th className="px-5 py-3.5 text-end">{t('billing.colBalanceDue')}</th>
                    <th className="px-5 py-3.5 text-center">{t('billing.colStatus')}</th>
                    <th className="px-5 py-3.5 text-end">{t('billing.colActions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {invoices.map((inv) => {
                    const dateStr = inv.created_at
                      ? new Date(inv.created_at * 1000).toLocaleDateString('en-GB')
                      : '—';
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                        {/* Invoice Number */}
                        <td className="px-5 py-4 whitespace-nowrap">
                          <div className="font-mono font-bold text-teal-800 bg-teal-50 px-2 py-1 rounded inline-block border border-teal-200 text-xs">
                            {inv.invoice_number}
                          </div>
                          {inv.visit_id > 0 && (
                            <div className="text-[11px] text-slate-400 mt-1">{t('billing.visitNum')} #{inv.visit_id}</div>
                          )}
                        </td>

                        {/* Date */}
                        <td className="px-5 py-4 whitespace-nowrap text-slate-600 text-start">
                          {dateStr}
                        </td>

                        {/* Patient */}
                        <td className="px-5 py-4 whitespace-nowrap text-start">
                          <div className="font-semibold text-slate-900">
                            {inv.patient_name || t('billing.outpatient')}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {inv.patient_id ? `${t('billing.mrnPrefix')}${inv.patient_id}` : t('billing.caseDirect')}
                          </div>
                        </td>

                        {/* Net Total */}
                        <td className="px-5 py-4 whitespace-nowrap text-end font-semibold text-slate-900">
                          {(inv.net_total ?? 0).toFixed(2)} {t('common.egp')}
                          {(inv.discount_value ?? 0) > 0 && (
                            <div className="text-[10px] text-emerald-600 font-medium">
                              ({inv.discount_type === 'PERCENTAGE' ? `${inv.discount_value}% ${t('billing.off')}` : `-${inv.discount_value} ${t('common.egp')}`})
                            </div>
                          )}
                        </td>

                        {/* Paid */}
                        <td className="px-5 py-4 whitespace-nowrap text-end text-emerald-700 font-medium">
                          {(inv.paid ?? 0).toFixed(2)} {t('common.egp')}
                        </td>

                        {/* Balance Due */}
                        <td className="px-5 py-4 whitespace-nowrap text-end">
                          <span
                            className={`font-bold ${
                              (inv.balance ?? 0) > 0 ? 'text-amber-700 font-mono' : 'text-slate-400'
                            }`}
                          >
                            {(inv.balance ?? 0).toFixed(2)} {t('common.egp')}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-5 py-4 whitespace-nowrap text-center">
                          {getStatusBadge(inv.status)}
                        </td>

                        {/* Actions */}
                        <td className="px-5 py-4 whitespace-nowrap text-end">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Record Payment Button */}
                            {inv.balance > 0 && (
                              <button
                                onClick={() => handleOpenPaymentModal(inv)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold border border-teal-200 transition-colors"
                                title={t('billing.pay')}
                              >
                                <CreditCard className="w-3.5 h-3.5" />
                                <span>{t('billing.pay')}</span>
                              </button>
                            )}

                            {/* Print / PDF Receipt Button */}
                            <button
                              onClick={() => generateInvoiceReceiptPdf(inv)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                              title={t('billing.printPdfTooltip')}
                            >
                              <Printer className="w-4 h-4" />
                            </button>

                            {/* View Details Button */}
                            <button
                              onClick={() => handleOpenDetailsModal(inv)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors"
                              title={t('billing.viewDetailsTooltip')}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </Card>
          </>
        )}

        {mainTab === 'EXPENSES' && (
          <ExpensesList onExpenseChanged={fetchInvoices} />
        )}

        {mainTab === 'FINANCE_P_L' && (
          <FinancialReportView />
        )}

        {/* Modal: Create Invoice */}
        {isCreateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-teal-50 text-teal-700 rounded-lg">
                    <Receipt className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{t('billing.modalCreateTitle')}</h3>
                    <p className="text-xs text-slate-500">{t('billing.modalCreateSubtitle')}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsCreateModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCreateSubmit} className="space-y-4 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldInvoiceNumber')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={createForm.invoiceNumber}
                      onChange={(e) => setCreateForm({ ...createForm, invoiceNumber: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldVisitId')}
                    </label>
                    <input
                      type="number"
                      placeholder={t('billing.placeholderVisitId')}
                      value={createForm.visitId}
                      onChange={(e) => setCreateForm({ ...createForm, visitId: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldPatientMrn')}
                    </label>
                    <input
                      type="text"
                      placeholder={t('billing.placeholderPatientMrn')}
                      value={createForm.patientId}
                      onChange={(e) => setCreateForm({ ...createForm, patientId: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldPatientName')}
                    </label>
                    <input
                      type="text"
                      placeholder={t('billing.placeholderPatientName')}
                      value={createForm.patientName}
                      onChange={(e) => setCreateForm({ ...createForm, patientName: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldSubtotal')} *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      value={createForm.subtotal}
                      onChange={(e) => setCreateForm({ ...createForm, subtotal: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldDiscountType')}
                    </label>
                    <select
                      value={createForm.discountType}
                      onChange={(e) => setCreateForm({ ...createForm, discountType: e.target.value as DiscountType })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    >
                      <option value="NONE">{t('billing.discountNone')}</option>
                      <option value="PERCENTAGE">{t('billing.discountPercentage')}</option>
                      <option value="FIXED">{t('billing.discountFixed')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldDiscountValue')}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      disabled={createForm.discountType === 'NONE'}
                      value={createForm.discountValue}
                      onChange={(e) => setCreateForm({ ...createForm, discountValue: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600 disabled:bg-slate-100"
                    />
                  </div>
                </div>

                {/* Net Total Summary Preview */}
                <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-3 flex justify-between items-center text-xs">
                  <div>
                    <span className="text-teal-900 font-medium">{t('billing.calculatedNetTotal')}</span>
                    <p className="text-[11px] text-teal-700">{t('billing.grossMinusDiscount')}</p>
                  </div>
                  <div className="text-end">
                    <span className="text-lg font-bold text-teal-900">{computedNet.toFixed(2)} {t('common.egp')}</span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('billing.fieldNotes')}
                  </label>
                  <textarea
                    rows={2}
                    placeholder={t('billing.placeholderNotes')}
                    value={createForm.notes}
                    onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-teal-700 hover:bg-teal-800 text-white text-xs px-5"
                  >
                    {submitting ? t('billing.btnGenerating') : t('billing.btnSaveAndIssue')}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Record Payment */}
        {isPaymentModalOpen && activeInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-emerald-50 text-emerald-700 rounded-lg">
                    <CreditCard className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{t('billing.modalPaymentTitle')}</h3>
                    <p className="text-xs text-slate-500">{t('billing.modalPaymentSubtitle')}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Invoice Summary Box */}
              <div className="mt-4 p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.summaryInvoice')}</span>
                  <span className="font-mono font-bold text-teal-800">{activeInvoice.invoice_number}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.summaryPatient')}</span>
                  <span className="font-semibold text-slate-800">{activeInvoice.patient_name || t('billing.outpatient')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.summaryNetTotal')}</span>
                  <span className="font-medium text-slate-800">{(activeInvoice.net_total ?? 0).toFixed(2)} {t('common.egp')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.summaryPreviouslyPaid')}</span>
                  <span className="font-medium text-emerald-700">{(activeInvoice.paid ?? 0).toFixed(2)} {t('common.egp')}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200 font-bold">
                  <span className="text-amber-800">{t('billing.summaryRemainingBalance')}</span>
                  <span className="text-amber-800">{(activeInvoice.balance ?? 0).toFixed(2)} {t('common.egp')}</span>
                </div>
              </div>

              <form onSubmit={handlePaymentSubmit} className="space-y-4 pt-4">
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="text-xs font-semibold text-slate-700">{t('billing.fieldPaymentAmount')} *</label>
                    <button
                      type="button"
                      onClick={() => setPaymentForm({ ...paymentForm, amount: (activeInvoice.balance ?? 0).toFixed(2) })}
                      className="text-[11px] text-teal-700 font-semibold hover:underline"
                    >
                      {t('billing.btnPayFull')} ({(activeInvoice.balance ?? 0).toFixed(2)} {t('common.egp')})
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-bold text-slate-900 border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('billing.fieldPaymentMethod')} *
                  </label>
                  <select
                    value={paymentForm.method}
                    onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value as PaymentMethod })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600 font-medium"
                  >
                    <option value="CASH">{t('billing.methodCash')}</option>
                    <option value="CREDIT_CARD">{t('billing.methodCreditCard')}</option>
                    <option value="BANK_TRANSFER">{t('billing.methodBankTransfer')}</option>
                    <option value="INSURANCE">{t('billing.methodInsurance')}</option>
                    <option value="OTHER">{t('billing.methodOther')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {t('billing.fieldReference')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('billing.placeholderReference')}
                    value={paymentForm.reference}
                    onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldReceivedBy')}
                    </label>
                    <input
                      type="text"
                      placeholder={t('billing.placeholderReceivedBy')}
                      value={paymentForm.receivedBy}
                      onChange={(e) => setPaymentForm({ ...paymentForm, receivedBy: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {t('billing.fieldPaymentNotes')}
                    </label>
                    <input
                      type="text"
                      placeholder={t('billing.placeholderPaymentNotes')}
                      value={paymentForm.notes}
                      onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:ring-2 focus:ring-teal-600"
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsPaymentModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
                  >
                    {t('common.cancel')}
                  </button>
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="bg-emerald-700 hover:bg-emerald-800 text-white text-xs px-5"
                  >
                    {submitting ? t('billing.btnRecording') : t('billing.btnConfirmPayment')}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: View Details & Payment Audit Trail */}
        {isDetailsModalOpen && activeInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
              <div className="flex justify-between items-center pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="p-2 bg-teal-50 text-teal-700 rounded-lg">
                    <FileText className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      {t('billing.invoice')} #{activeInvoice.invoice_number}
                    </h3>
                    <p className="text-xs text-slate-500">{t('billing.modalDetailsSubtitle')}</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsDetailsModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Financial Snapshot */}
              <div className="grid grid-cols-3 gap-3 my-4">
                <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-center">
                  <span className="text-[11px] text-slate-500 uppercase font-semibold">{t('billing.detailsNetBilled')}</span>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {(activeInvoice.net_total ?? 0).toFixed(2)} {t('common.egp')}
                  </div>
                </div>
                <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 text-center">
                  <span className="text-[11px] text-emerald-700 uppercase font-semibold">{t('billing.detailsAmountPaid')}</span>
                  <div className="text-base font-bold text-emerald-800 mt-0.5">
                    {(activeInvoice.paid ?? 0).toFixed(2)} {t('common.egp')}
                  </div>
                </div>
                <div className="bg-amber-50 p-3 rounded-xl border border-amber-200 text-center">
                  <span className="text-[11px] text-amber-700 uppercase font-semibold">{t('billing.detailsBalanceDue')}</span>
                  <div className="text-base font-bold text-amber-800 mt-0.5">
                    {(activeInvoice.balance ?? 0).toFixed(2)} {t('common.egp')}
                  </div>
                </div>
              </div>

              {/* Patient and Visit metadata */}
              <div className="p-3 bg-slate-50/80 rounded-xl text-xs space-y-1 mb-4 border border-slate-200/60">
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.summaryPatient')}</span>
                  <span className="font-semibold text-slate-900">{activeInvoice.patient_name || t('billing.outpatient')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.detailsMrnId')}</span>
                  <span className="font-mono text-slate-700">{activeInvoice.patient_id || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">{t('billing.detailsIssuedOn')}</span>
                  <span className="text-slate-700">
                    {activeInvoice.created_at
                      ? new Date(activeInvoice.created_at * 1000).toLocaleString('en-GB')
                      : 'N/A'}
                  </span>
                </div>
                {activeInvoice.notes && (
                  <div className="flex justify-between pt-1 border-t border-slate-200">
                    <span className="text-slate-500">{t('billing.fieldPaymentNotes')}:</span>
                    <span className="text-slate-700 italic">{activeInvoice.notes}</span>
                  </div>
                )}
              </div>

              {/* Transactions List */}
              <div className="mb-4">
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center justify-between">
                  <span>{t('billing.detailsAuditTrailTitle')}</span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    {activeInvoice.payments?.length || 0} {t('billing.detailsRecorded')}
                  </span>
                </h4>
                {(!activeInvoice.payments || activeInvoice.payments.length === 0) ? (
                  <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-slate-400 text-xs">
                    {t('billing.detailsNoTransactions')}
                  </div>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
                    {activeInvoice.payments.map((p) => (
                      <div key={p.id} className="p-3 bg-white flex justify-between items-center text-xs">
                        <div>
                          <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                              {p.method}
                            </span>
                            {p.reference && <span>{t('billing.detailsRef')} {p.reference}</span>}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {new Date(p.created_at * 1000).toLocaleString('en-GB')}
                            {p.created_by && ` • ${t('billing.detailsBy')} ${p.created_by}`}
                          </div>
                        </div>
                        <div className="font-bold text-emerald-700 text-sm">
                          +{((p.amount ?? 0)).toFixed(2)} {t('common.egp')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Footer Actions */}
              <div className="flex justify-between items-center pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => generateInvoiceReceiptPdf(activeInvoice)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
                >
                  <Printer className="w-4 h-4 text-slate-600" />
                  <span>{t('billing.btnPrintReceiptPdf')}</span>
                </button>

                <div className="flex gap-2">
                  {activeInvoice.balance > 0 && (
                    <Button
                      onClick={() => {
                        setIsDetailsModalOpen(false);
                        handleOpenPaymentModal(activeInvoice);
                      }}
                      className="bg-teal-700 hover:bg-teal-800 text-white text-xs px-4"
                    >
                      {t('billing.pay')}
                    </Button>
                  )}
                  <button
                    type="button"
                    onClick={() => setIsDetailsModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200"
                  >
                    {t('billing.btnClose')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
