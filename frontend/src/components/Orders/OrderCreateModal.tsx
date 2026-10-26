import React, { useState, useEffect, useCallback } from 'react';
import type { FormEvent } from 'react';
import { Input } from '../common/Input';
import { Button } from '../common/Button';
import { useTranslation } from '../../i18n';
import { createOrder } from '../../services/orders';
import { getSamples } from '../../services/samples';
import { patientsService } from '../../services/patients';
import type { Order } from '../../types/order';
import type { Sample } from '../../types/sample';
import type { Patient, PatientCandidate, Sex } from '../../types/patient';
import type { TestDefinition } from '../../types/catalog';
import { ORDER_PRIORITIES } from '../../utils/constants';
import { TestPicker } from '../Catalog/TestPicker';
import { b2bService } from '../../services/b2b';
import type { B2bClient } from '../../types/b2b';
import {
  FiSearch,
  FiUserCheck,
  FiUserPlus,
  FiAlertTriangle,
  FiCheckCircle,
  FiRefreshCw,
  FiShield,
  FiPhone,
  FiCalendar
} from 'react-icons/fi';

interface OrderCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (order: Order) => void;
}

type PatientWorkflowState = 
  | 'INITIAL'
  | 'SEARCHING'
  | 'EXACT_MATCH'
  | 'MULTIPLE_MATCHES'
  | 'NO_MATCH'
  | 'CREATING_PATIENT'
  | 'DUPLICATE_WARNING'
  | 'CONFIRMED'
  | 'ERROR';

export const OrderCreateModal = ({ isOpen, onClose, onSuccess }: OrderCreateModalProps) => {
  const { t } = useTranslation();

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

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [availableSamples, setAvailableSamples] = useState<Sample[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [samplesError, setSamplesError] = useState('');
  const [sampleSearch, setSampleSearch] = useState('');
  const [b2bClients, setB2bClients] = useState<B2bClient[]>([]);
  const [selectedB2bClientId, setSelectedB2bClientId] = useState<number>(0);
  const [b2bPricingInfo, setB2bPricingInfo] = useState<{ discount: number; commission: number } | null>(null);

  // ── Patient Identification 9-State Workflow ─────────────────────────────────
  const [patientState, setPatientState] = useState<PatientWorkflowState>('INITIAL');
  const [patientQuery, setPatientQuery] = useState('');
  const [patientCandidates, setPatientCandidates] = useState<PatientCandidate[]>([]);
  const [confirmedPatient, setConfirmedPatient] = useState<Patient | null>(null);
  const [duplicateExistingPatient, setDuplicateExistingPatient] = useState<Patient | null>(null);
  const [patientSearchLoading, setPatientSearchLoading] = useState(false);
  const [patientError, setPatientError] = useState<string | null>(null);

  // New patient registration form state
  const [newPatientForm, setNewPatientForm] = useState({
    name_ar: '',
    name_en: '',
    phone: '',
    date_of_birth: '',
    sex: 'M' as Sex,
  });
  const [confirmDuplicateOverride, setConfirmDuplicateOverride] = useState(false);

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

  const resetAll = useCallback(() => {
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

    // Reset patient workflow
    setPatientState('INITIAL');
    setPatientQuery('');
    setPatientCandidates([]);
    setConfirmedPatient(null);
    setDuplicateExistingPatient(null);
    setPatientError(null);
    setNewPatientForm({
      name_ar: '',
      name_en: '',
      phone: '',
      date_of_birth: '',
      sex: 'M',
    });
    setConfirmDuplicateOverride(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      resetAll();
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
  }, [isOpen, resetAll]);

  // ── Patient Matching Handler ───────────────────────────────────────────────
  const handleSearchPatient = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = patientQuery.trim();
    if (!q) return;

    setPatientSearchLoading(true);
    setPatientError(null);
    setPatientState('SEARCHING');

    try {
      const isDigits = /^\d+$/.test(q);
      const res = await patientsService.matchPatients(
        isDigits ? { phone: q } : { name: q }
      );

      const candidates = res.candidates || [];
      setPatientCandidates(candidates);

      if (candidates.length === 0) {
        setPatientState('NO_MATCH');
      } else if (candidates.length === 1 && candidates[0].confidence === 100) {
        setPatientState('EXACT_MATCH');
      } else {
        setPatientState('MULTIPLE_MATCHES');
      }
    } catch (err: any) {
      console.error('Patient match failed', err);
      setPatientError('Failed to search patients. Please retry.');
      setPatientState('ERROR');
    } finally {
      setPatientSearchLoading(false);
    }
  };

  const handleConfirmPatient = (patient: Patient) => {
    setConfirmedPatient(patient);
    setPatientState('CONFIRMED');
    setPatientError(null);
    setFormData(prev => ({
      ...prev,
      patient_id: patient.id || 0,
    }));
  };

  const handleStartCreatePatient = () => {
    const isDigits = /^\d+$/.test(patientQuery.trim());
    setNewPatientForm({
      name_ar: !isDigits ? patientQuery.trim() : '',
      name_en: '',
      phone: isDigits ? patientQuery.trim() : '',
      date_of_birth: '',
      sex: 'M',
    });
    setConfirmDuplicateOverride(false);
    setDuplicateExistingPatient(null);
    setPatientError(null);
    setPatientState('CREATING_PATIENT');
  };

  const handleSaveNewPatient = async (e: React.FormEvent) => {
    e.preventDefault();
    setPatientError(null);

    // Validation: name_ar must contain at least 3 parts (tripartite name)
    const nameParts = newPatientForm.name_ar.trim().split(/\s+/).filter(Boolean);
    if (nameParts.length < 3) {
      setPatientError('Mandatory: Patient name must contain at least 3 parts (e.g. محمد أحمد علي).');
      return;
    }

    // Validation: phone must be valid digits
    const cleanPhone = newPatientForm.phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      setPatientError('Mandatory: Please enter a valid telephone number (min 10 digits).');
      return;
    }

    setPatientSearchLoading(true);
    try {
      const payload = {
        patient_id: `P-${Date.now().toString().slice(-6)}`,
        name_ar: newPatientForm.name_ar.trim(),
        name_en: newPatientForm.name_en.trim() || undefined,
        phone: cleanPhone,
        date_of_birth: newPatientForm.date_of_birth || undefined,
        sex: newPatientForm.sex,
        confirm_duplicate: confirmDuplicateOverride,
      };

      const created = await patientsService.createPatient(payload);
      handleConfirmPatient(created);
    } catch (err: any) {
      if (err.response?.status === 409) {
        // Duplicate patient detected
        setDuplicateExistingPatient(err.response.data?.existing_patient || null);
        setPatientState('DUPLICATE_WARNING');
        setPatientError(err.response.data?.error || 'A patient with similar phone or name already exists.');
      } else {
        setPatientError(err.response?.data?.error || err.message || 'Failed to create patient.');
      }
    } finally {
      setPatientSearchLoading(false);
    }
  };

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
    if (patientState !== 'CONFIRMED' || !confirmedPatient) {
      setError('A patient must be confirmed before creating an order.');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const net = calculateNetPrice(formData.price || 0, formData.discount_type, formData.discount_value);
      const payload: Partial<Order> = {
        ...formData,
        patient_id: confirmedPatient.id || formData.patient_id,
        net_price: net,
      };
      const newOrder = await createOrder(payload);
      resetAll();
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

  const isPatientConfirmed = patientState === 'CONFIRMED' && confirmedPatient !== null;
  const canSubmit = !loading && formData.order_id && formData.sample_id && formData.test_definition_id && formData.requested_by && isPatientConfirmed;

  const basePrice = Number(formData.price) || 0;
  const currentNet = calculateNetPrice(basePrice, formData.discount_type, formData.discount_value);
  const discountAmount = Math.max(0, +(basePrice - currentNet).toFixed(2));

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-backdrop">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] overflow-y-auto border border-slate-200 animate-snap-in">
        <div className="p-6">
          <div className="flex justify-between items-center mb-5 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-2xl font-bold text-slate-900">{t('orders.createOrder')}</h2>
              <p className="text-xs text-slate-500 mt-1">إنشاء طلب فحص مخبري جديد مع التحقق الصارم من المريض والفوترة</p>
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

            {/* ── SECTION 1: PATIENT IDENTIFICATION & DUPLICATE DETECTION WORKFLOW ── */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FiShield className="text-blue-600 w-5 h-5" />
                  <span className="text-sm font-bold text-slate-800">
                    Patient Identification & Verification (ISO 15189) *
                  </span>
                </div>
                {isPatientConfirmed && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                    <FiCheckCircle className="w-3.5 h-3.5" />
                    Verified & Confirmed
                  </span>
                )}
              </div>

              {/* State A: CONFIRMED */}
              {isPatientConfirmed ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-emerald-200 text-emerald-800 font-bold flex items-center justify-center text-sm">
                      {confirmedPatient.sex === 'F' ? '♀' : '♂'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-emerald-950 text-sm">
                          {confirmedPatient.name_ar}
                        </span>
                        {confirmedPatient.name_en && (
                          <span className="text-xs text-emerald-700">({confirmedPatient.name_en})</span>
                        )}
                        <span className="font-mono text-xs font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                          MRN: {confirmedPatient.patient_id}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-emerald-800 mt-1">
                        <span className="flex items-center gap-1">
                          <FiPhone className="w-3 h-3" /> {confirmedPatient.phone || 'No phone'}
                        </span>
                        {confirmedPatient.date_of_birth && (
                          <span className="flex items-center gap-1">
                            <FiCalendar className="w-3 h-3" /> DOB: {confirmedPatient.date_of_birth}
                          </span>
                        )}
                        <span>Sex: {confirmedPatient.sex}</span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPatientState('INITIAL');
                      setConfirmedPatient(null);
                    }}
                    className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline px-3 py-1 rounded hover:bg-emerald-100/50"
                  >
                    Change Patient
                  </button>
                </div>
              ) : patientState === 'CREATING_PATIENT' || patientState === 'DUPLICATE_WARNING' ? (
                /* State B: REGISTERING NEW PATIENT / DUPLICATE WARNING */
                <div className="p-4 bg-white border border-blue-200 rounded-xl space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <span className="text-sm font-semibold text-blue-900 flex items-center gap-1.5">
                      <FiUserPlus className="text-blue-600" />
                      Register New Patient
                    </span>
                    <button
                      type="button"
                      onClick={() => setPatientState('INITIAL')}
                      className="text-xs text-slate-500 hover:text-slate-800"
                    >
                      Back to Search
                    </button>
                  </div>

                  {patientError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                      <FiAlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                      <span>{patientError}</span>
                    </div>
                  )}

                  {patientState === 'DUPLICATE_WARNING' && duplicateExistingPatient && (
                    <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl space-y-2 text-xs text-amber-900">
                      <div className="flex items-center gap-2 font-bold text-amber-950">
                        <FiAlertTriangle className="text-amber-600 w-4 h-4" />
                        <span>Existing Patient Match Found in Database:</span>
                      </div>
                      <div className="p-2.5 bg-white rounded-lg border border-amber-200 flex items-center justify-between">
                        <div>
                          <span className="font-semibold text-slate-900">{duplicateExistingPatient.name_ar}</span>
                          <span className="text-slate-500 ml-2">MRN: {duplicateExistingPatient.patient_id}</span>
                          <span className="text-slate-600 ml-2">Phone: {duplicateExistingPatient.phone}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleConfirmPatient(duplicateExistingPatient)}
                          className="px-3 py-1 bg-emerald-600 text-white rounded text-xs font-semibold hover:bg-emerald-700"
                        >
                          Use Existing Patient
                        </button>
                      </div>
                      <label className="flex items-center gap-2 mt-2 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={confirmDuplicateOverride}
                          onChange={(e) => setConfirmDuplicateOverride(e.target.checked)}
                          className="rounded text-amber-600 focus:ring-amber-500"
                        />
                        <span>Confirm: This is a different patient with similar name/phone, proceed anyway.</span>
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-700 font-medium mb-1">
                        Full Name (Arabic) * <span className="text-slate-400 font-normal">(Min 3 parts)</span>
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="e.g. محمد أحمد علي"
                        value={newPatientForm.name_ar}
                        onChange={(e) => setNewPatientForm(prev => ({ ...prev, name_ar: e.target.value }))}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-medium mb-1">
                        Full Name (English)
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Mohamed Ahmed Ali"
                        value={newPatientForm.name_en}
                        onChange={(e) => setNewPatientForm(prev => ({ ...prev, name_en: e.target.value }))}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-700 font-medium mb-1">
                        Telephone Number *
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="01012345678"
                        value={newPatientForm.phone}
                        onChange={(e) => setNewPatientForm(prev => ({ ...prev, phone: e.target.value }))}
                        className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-700 font-medium mb-1">
                          Date of Birth
                        </label>
                        <input
                          type="date"
                          value={newPatientForm.date_of_birth}
                          onChange={(e) => setNewPatientForm(prev => ({ ...prev, date_of_birth: e.target.value }))}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-700 font-medium mb-1">
                          Sex *
                        </label>
                        <select
                          value={newPatientForm.sex}
                          onChange={(e) => setNewPatientForm(prev => ({ ...prev, sex: e.target.value as Sex }))}
                          className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                        >
                          <option value="M">Male (ذكر)</option>
                          <option value="F">Female (أنثى)</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t">
                    <button
                      type="button"
                      onClick={() => setPatientState('INITIAL')}
                      className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={patientSearchLoading}
                      onClick={handleSaveNewPatient}
                      className="px-4 py-1.5 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-semibold disabled:opacity-50"
                    >
                      {patientSearchLoading ? 'Saving...' : 'Save & Confirm Patient'}
                    </button>
                  </div>
                </div>
              ) : (
                /* State C: SEARCHING & MATCH SELECTION */
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <FiSearch className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search patient by telephone number (01...) or full name..."
                        value={patientQuery}
                        onChange={(e) => setPatientQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSearchPatient();
                          }
                        }}
                        className="w-full ps-9 pe-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSearchPatient()}
                      disabled={patientSearchLoading || !patientQuery.trim()}
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                    >
                      {patientSearchLoading ? <FiRefreshCw className="animate-spin w-4 h-4" /> : <FiSearch className="w-4 h-4" />}
                      <span>Search</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleStartCreatePatient}
                      className="px-3 py-2 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded-lg text-sm font-medium transition-colors flex items-center gap-1"
                    >
                      <FiUserPlus className="w-4 h-4 text-blue-600" />
                      <span>New</span>
                    </button>
                  </div>

                  {patientError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-center gap-2">
                      <FiAlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
                      <span>{patientError}</span>
                    </div>
                  )}

                  {/* Multiple Matches / Exact Match list */}
                  {(patientState === 'MULTIPLE_MATCHES' || patientState === 'EXACT_MATCH') && (
                    <div className="border border-slate-200 rounded-xl bg-white overflow-hidden shadow-xs divide-y divide-slate-100 max-h-48 overflow-y-auto">
                      <div className="p-2 bg-slate-50 text-xs font-semibold text-slate-600 flex justify-between items-center">
                        <span>{patientCandidates.length} Matching Patient(s) Found</span>
                        <span className="text-[11px] text-slate-400">Select verified patient</span>
                      </div>
                      {patientCandidates.map((c) => (
                        <div
                          key={c.id || c.patient_id}
                          className="p-3 hover:bg-blue-50/50 flex items-center justify-between transition-colors"
                        >
                          <div className="text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{c.name_ar}</span>
                              {c.name_en && <span className="text-slate-500">({c.name_en})</span>}
                              <span className="font-mono text-[11px] bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded">
                                {c.patient_id}
                              </span>
                              <span className="text-[10px] font-semibold bg-blue-100 text-blue-800 px-1.5 py-0.2 rounded-full">
                                {c.confidence}% Match
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-slate-500 mt-1 text-[11px]">
                              <span>Phone: {c.phone || '-'}</span>
                              <span>DOB: {c.date_of_birth || '-'}</span>
                              <span>Sex: {c.sex}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleConfirmPatient(c)}
                            className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700 flex items-center gap-1 shadow-2xs"
                          >
                            <FiUserCheck className="w-3.5 h-3.5" />
                            Select
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* No Match State */}
                  {patientState === 'NO_MATCH' && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between text-xs text-amber-900">
                      <div className="flex items-center gap-2">
                        <FiAlertTriangle className="text-amber-600 w-4 h-4 flex-shrink-0" />
                        <span>No patient found matching "{patientQuery}". Register as a new patient?</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleStartCreatePatient}
                        className="px-3 py-1 bg-blue-600 text-white rounded font-semibold hover:bg-blue-700 flex-shrink-0"
                      >
                        Register New Patient
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ── SECTION 2: ORDER & SAMPLE IDENTIFICATION ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                type="text"
                label={t('orders.orderId')}
                placeholder={t('orders.egOrder')}
                value={formData.order_id}
                onChange={(e) => handleChange('order_id', e.target.value)}
                required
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

            {/* ── SECTION 3: TEST SELECTION FROM CATALOG ── */}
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

            {/* ── SECTION 4: FINANCIAL DETAILS & B2B PRICING ── */}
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
            </div>

            {/* ── SECTION 5: CLINICAL ORDER DETAILS ── */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input
                type="number"
                label={t('orders.visitId')}
                value={formData.visit_id || ''}
                onChange={(e) => handleChange('visit_id', parseInt(e.target.value) || 0)}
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

            {/* Modal Actions */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200">
              <div>
                {!isPatientConfirmed && (
                  <span className="text-xs text-rose-600 font-medium">
                    ⚠️ Verify and confirm a patient above before creating the order.
                  </span>
                )}
              </div>
              <div className="flex gap-3">
                <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" variant="primary" disabled={!canSubmit}>
                  {loading ? t('orders.creatingOrder') : t('orders.createOrder')}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default OrderCreateModal;
