import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { Input } from '../common/Input';
import { Button } from '../common/Button';
import { useTranslation } from '../../i18n';
import { createOrder } from '../../services/orders';
import { getSamples } from '../../services/samples';
import type { Order } from '../../types/order';
import type { Sample } from '../../types/sample';
import type { TestDefinition } from '../../types/catalog';
import { ORDER_PRIORITIES } from '../../utils/constants';
import { TestPicker } from '../Catalog/TestPicker';
import { b2bService } from '../../services/b2b';
import type { B2bClient } from '../../types/b2b';

interface OrderCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (order: Order) => void;
}

export const OrderCreateModal = ({ isOpen, onClose, onSuccess }: OrderCreateModalProps) => {
  const [formData, setFormData] = useState<Partial<Order>>({
    order_id: '',
    sample_id: '',
    test_type: 'DEPRECATED',
    test_definition_id: 0,
    visit_id: 0,
    patient_id: 0,
    price: 0,
    discount_type: 'NONE',
    discount_value: 0,
    net_price: 0,
    status: 'REQUESTED',
    priority: 'NORMAL',
    requested_by: '',
    notes: '',
  });
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [availableSamples, setAvailableSamples] = useState<Sample[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [samplesError, setSamplesError] = useState('');
  const [sampleSearch, setSampleSearch] = useState('');
  const [b2bClients, setB2bClients] = useState<B2bClient[]>([]);
  const [selectedB2bClientId, setSelectedB2bClientId] = useState<number>(0);
  const [b2bPricingInfo, setB2bPricingInfo] = useState<{ discount: number; commission: number } | null>(null);

  // Helper to compute net price
  const calculateNetPrice = (price: number, discountType?: string, discountValue?: number) => {
    const base = Number(price) || 0;
    const disc = Number(discountValue) || 0;
    if (discountType === 'PERCENTAGE') {
      const discountAmount = (base * disc) / 100.0;
      return Math.max(0, +(base - discountAmount).toFixed(2));
    } else if (discountType === 'FIXED') {
      return Math.max(0, +(base - disc).toFixed(2));
    }
    return +base.toFixed(2);
  };

  useEffect(() => {
    if (!isOpen) {
      setFormData({
        order_id: '',
        sample_id: '',
        test_type: 'DEPRECATED',
        test_definition_id: 0,
        visit_id: 0,
        patient_id: 0,
        price: 0,
        discount_type: 'NONE',
        discount_value: 0,
        net_price: 0,
        status: 'REQUESTED',
        priority: 'NORMAL',
        requested_by: '',
        notes: '',
        b2b_client_id: undefined,
        b2b_commission_amount: 0,
      });
      setSampleSearch('');
      setSelectedB2bClientId(0);
      setB2bPricingInfo(null);
      setError('');
      return;
    }
    setSamplesError('');
    setSamplesLoading(true);
    getSamples({ limit: 200 })
      .then((r) => setAvailableSamples(r.samples))
      .catch(() => { setAvailableSamples([]); setSamplesError('Fehler beim Laden der Proben.'); })
      .finally(() => setSamplesLoading(false));

    b2bService.getClients({ onlyActive: true })
      .then(setB2bClients)
      .catch(() => setB2bClients([]));
  }, [isOpen]);

  const applyB2bPricing = async (clientId: number, overrideTestId?: number) => {
    setSelectedB2bClientId(clientId);
    const testId = overrideTestId !== undefined ? overrideTestId : formData.test_definition_id;
    if (!clientId || !testId) {
      setB2bPricingInfo(null);
      setFormData(prev => ({
        ...prev,
        b2b_client_id: undefined,
        b2b_commission_amount: 0,
      }));
      return;
    }

    try {
      const calc = await b2bService.calculatePricing({
        b2b_client_id: clientId,
        test_def_ids: [testId],
        profile_ids: [],
      });
      setFormData(prev => ({
        ...prev,
        b2b_client_id: clientId,
        b2b_commission_amount: calc.total_commission_amount,
        price: calc.total_standard_price,
        discount_type: calc.total_discount_amount > 0 ? 'FIXED' : 'NONE',
        discount_value: calc.total_discount_amount > 0 ? calc.total_discount_amount : 0,
        net_price: calc.total_contract_price,
      }));
      setB2bPricingInfo({
        discount: calc.total_discount_amount,
        commission: calc.total_commission_amount,
      });
    } catch (err) {
      console.error('Failed to calculate B2B pricing:', err);
    }
  };

  const filteredSamples = availableSamples.filter(
    (s) =>
      s.sample_id.toLowerCase().includes(sampleSearch.toLowerCase()) ||
      s.patient_name.toLowerCase().includes(sampleSearch.toLowerCase())
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const net = calculateNetPrice(formData.price || 0, formData.discount_type, formData.discount_value);
      const payload: Partial<Order> = {
        ...formData,
        net_price: net,
      };
      const newOrder = await createOrder(payload);
      setFormData({
        order_id: '',
        sample_id: '',
        test_type: 'DEPRECATED',
        test_definition_id: 0,
        visit_id: 0,
        patient_id: 0,
        price: 0,
        discount_type: 'NONE',
        discount_value: 0,
        net_price: 0,
        status: 'REQUESTED',
        priority: 'NORMAL',
        requested_by: '',
        notes: '',
        b2b_client_id: undefined,
        b2b_commission_amount: 0,
      });
      setSampleSearch('');
      setSelectedB2bClientId(0);
      setB2bPricingInfo(null);
      if (onSuccess) onSuccess(newOrder);
      onClose();
    } catch (err: unknown) {
      let errorMessage = 'Failed to create order. Please try again.';
      if (err && typeof err === 'object' && 'response' in err) {
        const r = err as { response?: { data?: { error?: { message?: string } } } };
        errorMessage = r.response?.data?.error?.message ?? errorMessage;
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }
      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (field: keyof typeof formData, value: unknown) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'price' || field === 'discount_type' || field === 'discount_value') {
        const computedNet = calculateNetPrice(
          field === 'price' ? Number(value) || 0 : (next.price || 0),
          field === 'discount_type' ? String(value) : (next.discount_type || 'NONE'),
          field === 'discount_value' ? Number(value) || 0 : (next.discount_value || 0)
        );
        next.net_price = computedNet;
      }
      return next;
    });
  };

  const handleSelectTest = (test: TestDefinition) => {
    const testPrice = test.price !== undefined ? test.price : (formData.price || 0);
    setFormData((prev) => {
      const computedNet = calculateNetPrice(testPrice, prev.discount_type, prev.discount_value);
      return {
        ...prev,
        price: testPrice,
        net_price: computedNet,
        test_type: test.test_code || prev.test_type,
        test_definition_id: test.id,
      };
    });

    if (selectedB2bClientId) {
      applyB2bPricing(selectedB2bClientId, test.id);
    }
  };

  if (!isOpen) return null;

  const canSubmit = !loading && formData.order_id && formData.sample_id && formData.test_definition_id && formData.requested_by;

  const basePrice = Number(formData.price) || 0;
  const currentNet = calculateNetPrice(basePrice, formData.discount_type, formData.discount_value);
  const discountAmount = Math.max(0, +(basePrice - currentNet).toFixed(2));

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-backdrop">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto border border-slate-200 animate-snap-in">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">{t('orders.createOrder')}</h2>
              <p className="text-xs text-slate-500 mt-1">إنشاء طلب فحص مخبري جديد مع الفوترة والخصم والمخزون الآلي</p>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors"
              aria-label={t('orders.closeModal')}
            >
              <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                <path d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                <p className="text-red-800 text-sm">{error}</p>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                type="text"
                label={t('orders.orderId')}
                placeholder={t('orders.egOrder')}
                value={formData.order_id}
                onChange={(e) => handleChange('order_id', e.target.value)}
                required
                autoFocus
              />

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Sample / العينة *
                </label>
                <Input
                  type="text"
                  placeholder={t('orders.searchBySample')}
                  value={sampleSearch}
                  onChange={(e) => {
                    setSampleSearch(e.target.value);
                    handleChange('sample_id', '');
                  }}
                />
                {sampleSearch && (
                  <div className="mt-1 border border-slate-200 rounded-lg bg-white shadow-lg max-h-40 overflow-y-auto">
                    {samplesLoading ? (
                      <p className="p-2 text-sm text-slate-500">{t('orders.loadingSamples')}</p>
                    ) : filteredSamples.length === 0 ? (
                      samplesError
                        ? <p className="p-2 text-sm text-red-600">{samplesError}</p>
                        : <p className="p-2 text-sm text-slate-500">{t('orders.noSamplesFound')}</p>
                    ) : (
                      filteredSamples.slice(0, 10).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className="w-full text-left px-3 py-2 text-sm hover:bg-indigo-50 flex justify-between items-center transition-colors"
                          onClick={() => {
                            handleChange('sample_id', s.sample_id);
                            if (s.patient_id) handleChange('patient_id', s.patient_id);
                            if (s.visit_id) handleChange('visit_id', s.visit_id);
                            setSampleSearch(`${s.sample_id} — ${s.patient_name}`);
                          }}
                        >
                          <span className="font-mono font-bold text-slate-800">{s.sample_id}</span>
                          <span className="text-slate-500 truncate ml-2 text-xs">{s.patient_name}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                {formData.sample_id && (
                  <p className="mt-1 text-xs text-emerald-600 font-medium">✓ Selected: {formData.sample_id}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Laboratory Test / التحليل المطلوب *
                </label>
                <TestPicker 
                  selectedTestIds={formData.test_definition_id ? [formData.test_definition_id] : []}
                  onSelectionChange={(ids) => handleChange('test_definition_id', ids.length ? ids[0] : 0)}
                  onSelectTest={handleSelectTest}
                  singleSelect={true}
                />
              </div>
            </div>

            {/* Financial Details Card */}
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-800 flex items-center gap-2">
                  <span className="text-base">💳</span> التسعير والخصم المالي (Financial & Pricing)
                </span>
                <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded font-mono font-semibold">
                  EGP / ج.م
                </span>
              </div>

              {/* B2B Partner / Referring Doctor Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  الجهة التعاقدية أو الطبيب المحول (Referring Partner / Doctor)
                </label>
                <select
                  value={selectedB2bClientId}
                  onChange={(e) => applyB2bPricing(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                >
                  <option value={0}>مريض مباشر (Standard Walk-in Rate)</option>
                  {b2bClients.map(c => (
                    <option key={c.id} value={c.id}>
                      [{c.client_code}] {c.name_ar} ({c.client_type})
                    </option>
                  ))}
                </select>
              </div>

              {b2bPricingInfo && (
                <div className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs flex items-center justify-between animate-in fade-in">
                  <span className="font-semibold flex items-center gap-1.5">
                    <span className="text-teal-600">✓</span> تم تطبيق التسعيرة التعاقدية للمؤسسة / الشريك آلياً
                  </span>
                  <div className="flex items-center gap-3 font-mono font-bold">
                    {b2bPricingInfo.discount > 0 && <span className="text-rose-600">خصم: -{b2bPricingInfo.discount.toFixed(2)} ج.م</span>}
                    {b2bPricingInfo.commission > 0 && <span className="text-emerald-700">عمولة الطبيب: +{b2bPricingInfo.commission.toFixed(2)} ج.م</span>}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Input
                  type="number"
                  label="السعر الأساسي (Base Price)"
                  value={formData.price !== undefined ? formData.price : ''}
                  onChange={(e) => handleChange('price', parseFloat(e.target.value) || 0)}
                  step="0.01"
                  min="0"
                  required
                />

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    نوع الخصم (Discount Type)
                  </label>
                  <select
                    value={formData.discount_type || 'NONE'}
                    onChange={(e) => handleChange('discount_type', e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white"
                  >
                    <option value="NONE">بدون خصم (No Discount)</option>
                    <option value="PERCENTAGE">نسبة مئوية (%) Percentage</option>
                    <option value="FIXED">مبلغ ثابت (Fixed Amount)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    قيمة الخصم (Discount Value)
                  </label>
                  <input
                    type="number"
                    disabled={formData.discount_type === 'NONE'}
                    value={formData.discount_type === 'NONE' ? 0 : (formData.discount_value || '')}
                    onChange={(e) => handleChange('discount_value', parseFloat(e.target.value) || 0)}
                    step="0.01"
                    min="0"
                    placeholder={formData.discount_type === 'PERCENTAGE' ? 'مثال: 15%' : 'مثال: 50'}
                    className={`w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent ${
                      formData.discount_type === 'NONE' ? 'bg-slate-100 text-slate-400 border-slate-200' : 'bg-white border-slate-300'
                    }`}
                  />
                </div>
              </div>

              {/* Price Calculation Summary Display */}
              <div className="p-3 bg-gradient-to-r from-slate-900 to-indigo-950 rounded-lg text-white flex flex-wrap items-center justify-between gap-3 shadow-inner">
                <div className="flex items-center gap-6">
                  <div>
                    <span className="text-[11px] text-slate-400 block uppercase tracking-wider">السعر الأصلي</span>
                    <span className="text-sm font-semibold">{basePrice.toFixed(2)} ج.م</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400 block uppercase tracking-wider">الخصم المطبق</span>
                    <span className="text-sm font-semibold text-rose-300">
                      {formData.discount_type === 'PERCENTAGE' && formData.discount_value ? `-${formData.discount_value}% (${discountAmount.toFixed(2)} ج.م)` : `-${discountAmount.toFixed(2)} ج.م`}
                    </span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-indigo-300 block uppercase tracking-wider font-bold">الصافي المستحق (Net Payable)</span>
                  <span className="text-xl font-bold font-mono text-emerald-400">{currentNet.toFixed(2)} EGP</span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 bg-white p-2.5 rounded-lg border border-slate-200">
                <span className="text-base text-indigo-600">⚡</span>
                <span>
                  <strong>تأكيد آلي:</strong> فور حفظ الأوردر، يتم إصدار فاتورة محاسبية مسجلة في شاشة الحسابات، وخصم أنبوب العينة والمستهلكات تلقائياً من رصيد المخزن (ISO 15189).
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Input
                type="number"
                label={t('orders.visitId')}
                value={formData.visit_id || ''}
                onChange={(e) => handleChange('visit_id', parseInt(e.target.value) || 0)}
              />
              <Input
                type="number"
                label={t('patients.patientId')}
                value={formData.patient_id || ''}
                onChange={(e) => handleChange('patient_id', parseInt(e.target.value) || 0)}
              />
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  الأولوية (Priority) *
                </label>
                <select
                  value={formData.priority}
                  onChange={(e) => handleChange('priority', e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent bg-white text-sm"
                  required
                >
                  {Object.entries(ORDER_PRIORITIES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <Input
              type="text"
              label={t('orders.requestedBy')}
              placeholder={t('orders.egDrSmith')}
              value={formData.requested_by}
              onChange={(e) => handleChange('requested_by', e.target.value)}
              required
            />

            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                {t('orders.notes')}
              </label>
              <textarea
                value={formData.notes}
                onChange={(e) => handleChange('notes', e.target.value)}
                placeholder={t('orders.enterOrderNotes')}
                rows={3}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none"
              />
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
              <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" disabled={!canSubmit}>
                {loading ? t('orders.creatingOrder') : t('orders.createOrder')}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default OrderCreateModal;
