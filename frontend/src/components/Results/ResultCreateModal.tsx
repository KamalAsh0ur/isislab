import { useTranslation } from '../../i18n';
import React, { useState, useEffect, useMemo } from 'react';
import type { FormEvent } from 'react';
import { 
  Search, 
  User, 
  Sparkles, 
  CheckCircle2, 
  Clock, 
  Calendar, 
  FileText, 
  X, 
  ChevronRight,
  RefreshCw,
  AlertCircle,
  Activity,
  Layers,
  Microscope,
  FlaskConical,
  Bug,
  Timer,
  ShieldAlert,
  ShieldCheck,
  Lock,
  Edit2,
  Printer
} from 'lucide-react';
import { Input } from '../common/Input';
import { Button } from '../common/Button';
import { createResult } from '../../services/results';
import { getOrders } from '../../services/orders';
import { patientsService } from '../../services/patients';
import type { TestResult } from '../../types/result';
import type { Order } from '../../types/order';
import type { Patient } from '../../types/patient';
import { RESULT_STATUSES, RESULT_FLAGS, RESULT_FLAG_COLORS } from '../../utils/constants';
import { computeFlag } from '../../utils/resultFlag';
import { formatDate } from '../../utils/formatters';
import {
  getIsoCbcParams,
  getIsoCbcDiff,
  getIsoCoagDefaults,
  getIsoChemistryPresets,
  getIsoMicroscopyDefaults,
  getDemographicDescription,
  matchIsoReferenceForTest,
  calculatePatientAgeYears,
  type DemographicContext,
  type IsoParameterConfig,
  type IsoDiffItemConfig,
  type IsoCoagConfig,
  type IsoMicroscopyConfig,
} from '../../utils/isoReferenceRanges';
import { getMandatoryTubeForTest } from '../../utils/isoTubeStandards';

interface ResultCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (result: TestResult) => void;
  onOpenPrint?: (result: TestResult) => void;
}

export const generateResultId = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  const random4 = Math.floor(1000 + Math.random() * 9000);
  return `RES-${year}${month}${day}-${random4}`;
};

export type TestCategoryType = 
  | 'HEMATOLOGY_CBC'
  | 'CLINICAL_CHEMISTRY'
  | 'URINE_STOOL_MICROSCOPY'
  | 'MICROBIOLOGY_CULTURE'
  | 'COAGULATION'
  | 'SEROLOGY_RAPID'
  | 'NARRATIVE';

// Standard Antibiotics for Culture & Sensitivity Panel
const STANDARD_ANTIBIOTICS = [
  'Amikacin',
  'Amoxicillin / Clavulanate',
  'Ampicillin',
  'Ceftriaxone',
  'Cefotaxime',
  'Cefuroxime',
  'Ceftazidime',
  'Ciprofloxacin',
  'Levofloxacin',
  'Gentamicin',
  'Meropenem',
  'Imipenem',
  'Nitrofurantoin',
  'Trimethoprim / Sulfamethoxazole',
  'Vancomycin',
  'Linezolid',
  'Doxycycline'
];

export interface MultiTestItem {
  id: string;
  test_parameter: string;
  value: string;
  unit: string;
  ref: string;
  low: number;
  high: number;
  flag: TestResult['flag'];
}

export const ResultCreateModal = ({ isOpen, onClose, onSuccess, onOpenPrint }: ResultCreateModalProps) => {
  const { t, isRTL } = useTranslation();

  // Multi-Test Entry Batch Mode (Roadmap Item 5)
  const [isMultiTestMode, setIsMultiTestMode] = useState(false);
  const [multiTestList, setMultiTestList] = useState<MultiTestItem[]>([
    { id: '1', test_parameter: 'ALT (SGPT)', value: '', unit: 'U/L', ref: '7 - 56', low: 7, high: 56, flag: 'NORMAL' },
    { id: '2', test_parameter: 'AST (SGOT)', value: '', unit: 'U/L', ref: '10 - 40', low: 10, high: 40, flag: 'NORMAL' },
  ]);

  const loadPresetPanel = (panelKey: string) => {
    if (panelKey === 'LIVER') {
      setMultiTestList([
        { id: '1', test_parameter: 'ALT (SGPT)', value: '', unit: 'U/L', ref: '7 - 56', low: 7, high: 56, flag: 'NORMAL' },
        { id: '2', test_parameter: 'AST (SGOT)', value: '', unit: 'U/L', ref: '10 - 40', low: 10, high: 40, flag: 'NORMAL' },
        { id: '3', test_parameter: 'Total Bilirubin', value: '', unit: 'mg/dL', ref: '0.2 - 1.2', low: 0.2, high: 1.2, flag: 'NORMAL' },
        { id: '4', test_parameter: 'Direct Bilirubin', value: '', unit: 'mg/dL', ref: '0.0 - 0.3', low: 0.0, high: 0.3, flag: 'NORMAL' },
        { id: '5', test_parameter: 'Serum Albumin', value: '', unit: 'g/dL', ref: '3.5 - 5.2', low: 3.5, high: 5.2, flag: 'NORMAL' },
        { id: '6', test_parameter: 'Total Protein', value: '', unit: 'g/dL', ref: '6.4 - 8.3', low: 6.4, high: 8.3, flag: 'NORMAL' },
        { id: '7', test_parameter: 'Alkaline Phosphatase (ALP)', value: '', unit: 'U/L', ref: '44 - 147', low: 44, high: 147, flag: 'NORMAL' },
      ]);
    } else if (panelKey === 'KIDNEY') {
      setMultiTestList([
        { id: '1', test_parameter: 'Serum Creatinine', value: '', unit: 'mg/dL', ref: '0.6 - 1.3', low: 0.6, high: 1.3, flag: 'NORMAL' },
        { id: '2', test_parameter: 'Blood Urea', value: '', unit: 'mg/dL', ref: '15 - 45', low: 15, high: 45, flag: 'NORMAL' },
        { id: '3', test_parameter: 'Blood Urea Nitrogen (BUN)', value: '', unit: 'mg/dL', ref: '7 - 20', low: 7, high: 20, flag: 'NORMAL' },
        { id: '4', test_parameter: 'Serum Uric Acid', value: '', unit: 'mg/dL', ref: '3.5 - 7.2', low: 3.5, high: 7.2, flag: 'NORMAL' },
      ]);
    } else if (panelKey === 'LIPID') {
      setMultiTestList([
        { id: '1', test_parameter: 'Total Cholesterol', value: '', unit: 'mg/dL', ref: '125 - 200', low: 125, high: 200, flag: 'NORMAL' },
        { id: '2', test_parameter: 'Triglycerides', value: '', unit: 'mg/dL', ref: '50 - 150', low: 50, high: 150, flag: 'NORMAL' },
        { id: '3', test_parameter: 'HDL Cholesterol', value: '', unit: 'mg/dL', ref: '40 - 60', low: 40, high: 60, flag: 'NORMAL' },
        { id: '4', test_parameter: 'LDL Cholesterol', value: '', unit: 'mg/dL', ref: '0 - 100', low: 0, high: 100, flag: 'NORMAL' },
        { id: '5', test_parameter: 'VLDL', value: '', unit: 'mg/dL', ref: '10 - 30', low: 10, high: 30, flag: 'NORMAL' },
      ]);
    } else if (panelKey === 'ELECTROLYTES') {
      setMultiTestList([
        { id: '1', test_parameter: 'Serum Sodium (Na+)', value: '', unit: 'mmol/L', ref: '135 - 145', low: 135, high: 145, flag: 'NORMAL' },
        { id: '2', test_parameter: 'Serum Potassium (K+)', value: '', unit: 'mmol/L', ref: '3.5 - 5.1', low: 3.5, high: 5.1, flag: 'NORMAL' },
        { id: '3', test_parameter: 'Total Serum Calcium (Ca++)', value: '', unit: 'mg/dL', ref: '8.5 - 10.2', low: 8.5, high: 10.2, flag: 'NORMAL' },
        { id: '4', test_parameter: 'Ionized Calcium', value: '', unit: 'mmol/L', ref: '1.15 - 1.33', low: 1.15, high: 1.33, flag: 'NORMAL' },
        { id: '5', test_parameter: 'Serum Chloride (Cl-)', value: '', unit: 'mmol/L', ref: '96 - 106', low: 96, high: 106, flag: 'NORMAL' },
      ]);
    } else if (panelKey === 'DIABETES') {
      setMultiTestList([
        { id: '1', test_parameter: 'Fasting Blood Glucose', value: '', unit: 'mg/dL', ref: '70 - 100', low: 70, high: 100, flag: 'NORMAL' },
        { id: '2', test_parameter: '2h Post-Prandial Glucose', value: '', unit: 'mg/dL', ref: '70 - 140', low: 70, high: 140, flag: 'NORMAL' },
        { id: '3', test_parameter: 'Random Blood Glucose', value: '', unit: 'mg/dL', ref: '70 - 140', low: 70, high: 140, flag: 'NORMAL' },
        { id: '4', test_parameter: 'Glycated Hemoglobin (HbA1c)', value: '', unit: '%', ref: '4.0 - 5.6', low: 4.0, high: 5.6, flag: 'NORMAL' },
      ]);
    }
  };

  const handleAddMultiTestRow = () => {
    setMultiTestList((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        test_parameter: '',
        value: '',
        unit: 'mg/dL',
        ref: '',
        low: 0,
        high: 0,
        flag: 'NORMAL',
      },
    ]);
  };

  const handleUpdateMultiTestRow = (id: string, field: keyof MultiTestItem, val: string | number) => {
    setMultiTestList((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, [field]: val };
        if (field === 'value' || field === 'low' || field === 'high') {
          if (updated.low !== undefined && updated.high !== undefined && updated.value) {
            updated.flag = computeFlag(String(updated.value), String(updated.low), String(updated.high));
          }
        }
        return updated;
      })
    );
  };

  const handleRemoveMultiTestRow = (id: string) => {
    setMultiTestList((prev) => prev.filter((item) => item.id !== id));
  };

  // Test Discipline Mode
  const [activeCategory, setActiveCategory] = useState<TestCategoryType>('CLINICAL_CHEMISTRY');

  // Core Result Form State
  const [formData, setFormData] = useState({
    result_id: '',
    order_id: '',
    test_definition_id: 1,
    test_parameter: '',
    value: '',
    unit: '',
    reference_low: 0,
    reference_high: 0,
    reference_range: '',
    flag: 'NORMAL' as TestResult['flag'],
    status: 'PENDING' as TestResult['status'],
    measured_by: '',
    comment: '',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [flagManuallySet, setFlagManuallySet] = useState(false);
  const [lastCreatedResult, setLastCreatedResult] = useState<TestResult | null>(null);

  // Patient Search & Selection State
  const [patientSearchQuery, setPatientSearchQuery] = useState('');
  const [isSearchingPatients, setIsSearchingPatients] = useState(false);
  const [patientSearchResults, setPatientSearchResults] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);

  // Patient Orders State
  const [patientOrders, setPatientOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Fallback: Browse all orders mode
  const [manualOrderMode, setManualOrderMode] = useState(false);
  const [allOrders, setAllOrders] = useState<Order[]>([]);

  // -------------------------------------------------------------
  // ISO 15189 Demographic Context & Calibrated Reference Intervals
  // -------------------------------------------------------------
  const demographicContext: DemographicContext = useMemo(() => ({
    sex: selectedPatient?.sex,
    dateOfBirth: selectedPatient?.date_of_birth,
    ageYears: (selectedPatient as any)?.age,
  }), [selectedPatient]);

  const demographicDesc = useMemo(
    () => getDemographicDescription(demographicContext),
    [demographicContext]
  );

  // Dynamic CBC Parameters (all ranges ISO-calibrated and editable)
  const [cbcParams, setCbcParams] = useState<Record<string, IsoParameterConfig>>(getIsoCbcParams({}));

  // Dynamic CBC Differential (all ranges ISO-calibrated and editable)
  const [cbcDiff, setCbcDiff] = useState<Record<string, IsoDiffItemConfig>>(getIsoCbcDiff({}));

  // Calculate live differential sum %
  const diffSum = useMemo(() => {
    const s = parseFloat(cbcDiff.staff.rel) || 0;
    const n = parseFloat(cbcDiff.neutrophils.rel) || 0;
    const l = parseFloat(cbcDiff.lymphocytes.rel) || 0;
    const m = parseFloat(cbcDiff.monocytes.rel) || 0;
    const e = parseFloat(cbcDiff.eosinophils.rel) || 0;
    const b = parseFloat(cbcDiff.basophils.rel) || 0;
    return s + n + l + m + e + b;
  }, [cbcDiff]);

  // Auto-calculate absolute differential counts from TLC
  const handleTlcChange = (val: string) => {
    setCbcParams((prev) => ({ ...prev, tlc: { ...prev.tlc, value: val } }));
    const tlcNum = parseFloat(val);
    if (!isNaN(tlcNum) && tlcNum > 0) {
      setCbcDiff((prev) => {
        const update = { ...prev };
        (Object.keys(update) as Array<keyof typeof update>).forEach((k) => {
          const relN = parseFloat(update[k].rel);
          if (!isNaN(relN)) {
            update[k] = { ...update[k], abs: String(Math.round(tlcNum * 1000 * (relN / 100))) };
          }
        });
        return update;
      });
    }
  };

  // -------------------------------------------------------------
  // Microbiology (Stool & Urine Microscopy) State (ISO Calibrated & Editable)
  // -------------------------------------------------------------
  const [microscopyData, setMicroscopyData] = useState<IsoMicroscopyConfig>(getIsoMicroscopyDefaults('Stool Analysis'));

  // -------------------------------------------------------------
  // Microbiology Culture & Antibiogram State
  // -------------------------------------------------------------
  const EMPTY_CULTURE = {
    specimen: '',
    organism: '',
    colonyCount: '',
    antibiogram: STANDARD_ANTIBIOTICS.map((ab) => ({
      antibiotic: ab,
      susceptibility: '' as '' | 'S' | 'I' | 'R',
      zoneOrMic: '',
    })),
  };
  const [cultureData, setCultureData] = useState(EMPTY_CULTURE);

  // -------------------------------------------------------------
  // Coagulation Profile State (ISO Calibrated & Editable)
  // -------------------------------------------------------------
  const [coagData, setCoagData] = useState<IsoCoagConfig>(getIsoCoagDefaults());

  // Strict ISO 6710 / ISO 15189 Specimen Tube & Container Rule
  const mandatoryTubeRule = useMemo(() => {
    if (activeCategory === 'HEMATOLOGY_CBC') return getMandatoryTubeForTest('Complete Blood Picture (CBC)');
    if (activeCategory === 'COAGULATION') return getMandatoryTubeForTest('Prothrombin Time (PT/INR)');
    if (activeCategory === 'URINE_STOOL_MICROSCOPY') return getMandatoryTubeForTest(microscopyData.sampleKind);
    if (activeCategory === 'MICROBIOLOGY_CULTURE') return getMandatoryTubeForTest('Microbiology Culture & Sensitivity');
    return getMandatoryTubeForTest(formData.test_parameter || selectedOrder?.test_type || 'Clinical Chemistry');
  }, [activeCategory, microscopyData.sampleKind, formData.test_parameter, selectedOrder?.test_type]);

  // Reset or re-apply ISO 15189 standard reference ranges to all fields
  const handleResetToIsoDefaults = () => {
    const freshCbc = getIsoCbcParams(demographicContext);
    setCbcParams((prev) => {
      const merged = { ...freshCbc };
      (Object.keys(merged) as Array<keyof typeof merged>).forEach((k) => {
        merged[k].value = prev[k]?.value || '';
      });
      return merged;
    });

    const freshDiff = getIsoCbcDiff(demographicContext);
    setCbcDiff((prev) => {
      const merged = { ...freshDiff };
      (Object.keys(merged) as Array<keyof typeof merged>).forEach((k) => {
        merged[k].rel = prev[k]?.rel || '';
        merged[k].abs = prev[k]?.abs || '';
      });
      return merged;
    });

    setCoagData((prev) => ({
      ...getIsoCoagDefaults(),
      ptSeconds: prev.ptSeconds,
      ptControl: prev.ptControl,
      activityPercent: prev.activityPercent,
      inr: prev.inr,
      apttSeconds: prev.apttSeconds,
      apttControl: prev.apttControl,
    }));

    setMicroscopyData((prev) => ({
      ...getIsoMicroscopyDefaults(prev.sampleKind),
      colour: prev.colour,
      reaction: prev.reaction,
      consistency: prev.consistency,
      mucus: prev.mucus,
      blood: prev.blood,
      pusCells: prev.pusCells,
      rbcs: prev.rbcs,
      protozoa: prev.protozoa,
      cysts: prev.cysts,
      ova: prev.ova,
      crystals: prev.crystals,
      casts: prev.casts,
      bacteria: prev.bacteria,
      vegetableCells: prev.vegetableCells,
    }));
  };

  // Reset form when modal opens/closes
  useEffect(() => {
    if (!isOpen) {
      setFormData({
        result_id: '',
        order_id: '',
        test_definition_id: 1,
        test_parameter: '',
        value: '',
        unit: '',
        reference_low: 0,
        reference_high: 0,
        reference_range: '',
        flag: 'NORMAL',
        status: 'PENDING',
        measured_by: '',
        comment: '',
      });
      setFlagManuallySet(false);
      setError('');
      setPatientSearchQuery('');
      setPatientSearchResults([]);
      setSelectedPatient(null);
      setPatientOrders([]);
      setSelectedOrder(null);
      setManualOrderMode(false);
      setLastCreatedResult(null);
      // Reset all discipline-specific state to ISO calibrated empty forms
      setCbcParams(getIsoCbcParams({}));
      setCbcDiff(getIsoCbcDiff({}));
      setMicroscopyData(getIsoMicroscopyDefaults('Stool Analysis'));
      setCultureData(EMPTY_CULTURE);
      setCoagData(getIsoCoagDefaults());
      setActiveCategory('CLINICAL_CHEMISTRY');
      return;
    }

    // Auto-generate Result ID
    setFormData((prev) => ({
      ...prev,
      result_id: generateResultId(),
    }));

    // Preload recent active orders as background fallback
    getOrders({ limit: 100 })
      .then((r) => setAllOrders(r.orders.filter((o) => o.status !== 'CANCELLED')))
      .catch(() => setAllOrders([]));
  }, [isOpen]);

  // Live Patient Search with debounce
  useEffect(() => {
    if (!isOpen || selectedPatient) return;
    const term = patientSearchQuery.trim();
    if (!term) {
      setPatientSearchResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearchingPatients(true);
        const results = await patientsService.listPatients(term);
        setPatientSearchResults(results.slice(0, 10));
      } catch (err) {
        console.warn('Patient search error in ResultCreateModal:', err);
      } finally {
        setIsSearchingPatients(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [patientSearchQuery, isOpen, selectedPatient]);

  // When a patient is selected, fetch their orders and auto-calibrate ISO reference intervals
  const handleSelectPatient = async (patient: Patient) => {
    setSelectedPatient(patient);
    setPatientSearchResults([]);
    setSelectedOrder(null);
    setFormData((prev) => ({ ...prev, order_id: '' }));

    // Calibrate ISO 15189 reference ranges to patient's sex and age
    const patContext: DemographicContext = {
      sex: patient.sex,
      dateOfBirth: patient.date_of_birth,
      ageYears: (patient as any).age,
    };
    setCbcParams((prev) => {
      const freshIso = getIsoCbcParams(patContext);
      const merged = { ...freshIso };
      (Object.keys(merged) as Array<keyof typeof merged>).forEach((k) => {
        merged[k].value = prev[k]?.value || '';
      });
      return merged;
    });
    setCbcDiff((prev) => {
      const freshIso = getIsoCbcDiff(patContext);
      const merged = { ...freshIso };
      (Object.keys(merged) as Array<keyof typeof merged>).forEach((k) => {
        merged[k].rel = prev[k]?.rel || '';
        merged[k].abs = prev[k]?.abs || '';
      });
      return merged;
    });

    try {
      setOrdersLoading(true);
      const res = await getOrders({
        patient_id: patient.id,
        limit: 50,
      });

      let orders = res.orders;
      if (orders.length === 0 && allOrders.length > 0) {
        orders = allOrders.filter(
          (o) => o.patient_id === patient.id || (o as any).patient_mrn === patient.patient_id
        );
      }
      setPatientOrders(orders);
    } catch (err) {
      console.warn('Failed loading patient orders:', err);
      setPatientOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  };

  const handleClearSelectedPatient = () => {
    setSelectedPatient(null);
    setSelectedOrder(null);
    setPatientOrders([]);
    setFormData((prev) => ({ ...prev, order_id: '' }));
  };

  // When an order is selected, detect category and pre-populate
  const handleSelectOrder = (order: Order) => {
    setSelectedOrder(order);
    const orderIdValue = order.order_id || String(order.id);
    const testTypeLower = (order.test_type || '').toLowerCase();

    // Smart discipline auto-switch
    // Auto-detect discipline tab from order test type — never pre-fill clinical values
    if (testTypeLower.includes('cbc') || testTypeLower.includes('blood picture') || testTypeLower.includes('hematology')) {
      setActiveCategory('HEMATOLOGY_CBC');
      setFormData((prev) => ({
        ...prev,
        order_id: orderIdValue,
        test_definition_id: order.test_definition_id || 1,
        test_parameter: order.test_type || 'Complete Blood Picture (CBC)',
        value: '',
        unit: 'Profile',
        comment: '',
      }));
    } else if (testTypeLower.includes('stool') || testTypeLower.includes('urine') || testTypeLower.includes('microscopy')) {
      setActiveCategory('URINE_STOOL_MICROSCOPY');
      setMicroscopyData((prev) => ({
        ...EMPTY_MICROSCOPY,
        sampleKind: testTypeLower.includes('urine') ? 'Urine Analysis' : 'Stool Analysis',
      }));
      setFormData((prev) => ({
        ...prev,
        order_id: orderIdValue,
        test_definition_id: order.test_definition_id || 1,
        test_parameter: order.test_type || 'Stool Analysis',
        value: '',
        unit: '-',
      }));
    } else if (testTypeLower.includes('culture') || testTypeLower.includes('sensitivity')) {
      setActiveCategory('MICROBIOLOGY_CULTURE');
      setCultureData(EMPTY_CULTURE);
      setFormData((prev) => ({
        ...prev,
        order_id: orderIdValue,
        test_definition_id: order.test_definition_id || 1,
        test_parameter: order.test_type || 'Culture & Sensitivity',
        value: '',
        unit: '-',
      }));
    } else if (testTypeLower.includes('coagulation') || testTypeLower.includes('inr') || testTypeLower.includes('pt')) {
      setActiveCategory('COAGULATION');
      setCoagData(EMPTY_COAG);
      setFormData((prev) => ({
        ...prev,
        order_id: orderIdValue,
        test_definition_id: order.test_definition_id || 1,
        test_parameter: order.test_type || 'Prothrombin Time (PT & INR)',
        value: '',
        unit: '-',
      }));
    } else {
      setActiveCategory('CLINICAL_CHEMISTRY');
      setFormData((prev) => ({
        ...prev,
        order_id: orderIdValue,
        test_definition_id: order.test_definition_id || 1,
        test_parameter: order.test_type || '',
        value: '',
        unit: '',
        reference_low: 0,
        reference_high: 0,
        reference_range: '',
      }));
    }
  };

  const handleRegenerateResultId = (e: React.MouseEvent) => {
    e.preventDefault();
    setFormData((prev) => ({
      ...prev,
      result_id: generateResultId(),
    }));
  };

  // Auto-flag calculation for numeric inputs
  useEffect(() => {
    if (!formData.value || flagManuallySet || activeCategory !== 'CLINICAL_CHEMISTRY') return;
    const autoFlag = computeFlag(
      formData.value,
      formData.reference_low.toString(),
      formData.reference_high.toString()
    );
    setFormData((prev) => ({ ...prev, flag: autoFlag }));
  }, [formData.value, formData.reference_low, formData.reference_high, flagManuallySet, activeCategory]);

  const handleChange = (field: keyof typeof formData, value: string | number) => {
    if (field === 'flag') setFlagManuallySet(true);
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Submission handler
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!formData.order_id) {
      setError(isRTL ? 'يرجى اختيار الطلب المخبري أولاً' : 'Please select an order for this result.');
      return;
    }

    setLoading(true);
    try {
      let finalValue = formData.value;
      let finalUnit = formData.unit?.trim() || '-';
      let finalRef = formData.reference_range;
      let finalComment = formData.comment;

      // Format composite values based on active category
      if (activeCategory === 'HEMATOLOGY_CBC') {
        finalValue = `Hb: ${cbcParams.hb.value} g/dL | TLC: ${cbcParams.tlc.value} | PLT: ${cbcParams.plt.value}`;
        finalUnit = 'Profile';
        finalRef = `Hb: ${cbcParams.hb.ref} | TLC: ${cbcParams.tlc.ref} | PLT: ${cbcParams.plt.ref}`;
        finalComment = formData.comment || 'RBCs: show mild Normocytic Normochromic Anemia.';
      } else if (activeCategory === 'URINE_STOOL_MICROSCOPY') {
        finalValue = `Physical: ${microscopyData.colour}, ${microscopyData.consistency} | Micro: Pus ${microscopyData.pusCells}, RBC ${microscopyData.rbcs}`;
        finalUnit = '-';
        finalRef = `Pus: ${microscopyData.refPusCells}, RBC: ${microscopyData.refRbcs}`;
      } else if (activeCategory === 'MICROBIOLOGY_CULTURE') {
        finalValue = `${cultureData.organism} (${cultureData.colonyCount})`;
        finalUnit = 'CFU/mL';
        finalRef = 'No significant growth';
      } else if (activeCategory === 'COAGULATION') {
        finalValue = `PT: ${coagData.ptSeconds}s | INR: ${coagData.inr} | APTT: ${coagData.apttSeconds}s`;
        finalUnit = 'Ratio/Sec';
        finalRef = `PT: ${coagData.refPt} | INR: ${coagData.refInr} | APTT: ${coagData.refAptt}`;
      }

      // Multi-Test Batch Submission (Roadmap Item 5)
      if (activeCategory === 'CLINICAL_CHEMISTRY' && isMultiTestMode) {
        const validItems = multiTestList.filter((m) => m.test_parameter && m.value && m.value.trim().length > 0);
        if (validItems.length === 0) {
          setError(isRTL ? 'يرجى إدخال نتيجة فحص واحد على الأقل في لوحة التحاليل' : 'Please enter at least one test result in the multi-test panel.');
          setLoading(false);
          return;
        }

        let firstResult: TestResult | null = null;
        for (let i = 0; i < validItems.length; i++) {
          const item = validItems[i];
          const autoFlag = item.low !== undefined && item.high !== undefined
            ? computeFlag(String(item.value), String(item.low), String(item.high))
            : item.flag;
          const subResultId = i === 0 ? formData.result_id : `${formData.result_id}-${i + 1}`;

          const res = await createResult({
            ...formData,
            result_id: subResultId,
            test_parameter: item.test_parameter,
            value: item.value,
            unit: item.unit,
            reference_low: item.low,
            reference_high: item.high,
            reference_range: item.ref,
            flag: autoFlag,
            comment: formData.comment,
          });
          if (!firstResult) firstResult = res;
        }

        setLastCreatedResult(firstResult);
        if (firstResult && onSuccess) onSuccess(firstResult);
        onClose();
        return;
      }

      // Primary Result Payload
      const primaryPayload = {
        ...formData,
        value: finalValue,
        unit: finalUnit,
        reference_range: finalRef,
        comment: finalComment,
        test_parameter: formData.test_parameter || selectedOrder?.test_type || 'Laboratory Test',
      };

      const newResult = await createResult(primaryPayload);
      setLastCreatedResult(newResult);

      // If Hematology CBC: Save individual components with user-edited reference intervals
      if (activeCategory === 'HEMATOLOGY_CBC') {
        try {
          const components = [
            { name: 'RBC', val: cbcParams.rbc.value, unit: cbcParams.rbc.unit, ref: cbcParams.rbc.ref, low: cbcParams.rbc.low, high: cbcParams.rbc.high },
            { name: 'Hemoglobin (Hb)', val: cbcParams.hb.value, unit: cbcParams.hb.unit, ref: cbcParams.hb.ref, low: cbcParams.hb.low, high: cbcParams.hb.high },
            { name: 'HCT', val: cbcParams.hct.value, unit: cbcParams.hct.unit, ref: cbcParams.hct.ref, low: cbcParams.hct.low, high: cbcParams.hct.high },
            { name: 'MCV', val: cbcParams.mcv.value, unit: cbcParams.mcv.unit, ref: cbcParams.mcv.ref, low: cbcParams.mcv.low, high: cbcParams.mcv.high },
            { name: 'MCH', val: cbcParams.mch.value, unit: cbcParams.mch.unit, ref: cbcParams.mch.ref, low: cbcParams.mch.low, high: cbcParams.mch.high },
            { name: 'MCHC', val: cbcParams.mchc.value, unit: cbcParams.mchc.unit, ref: cbcParams.mchc.ref, low: cbcParams.mchc.low, high: cbcParams.mchc.high },
            { name: 'PLT', val: cbcParams.plt.value, unit: cbcParams.plt.unit, ref: cbcParams.plt.ref, low: cbcParams.plt.low, high: cbcParams.plt.high },
            { name: 'Total Leucocytic Count (TLC)', val: cbcParams.tlc.value, unit: cbcParams.tlc.unit, ref: cbcParams.tlc.ref, low: cbcParams.tlc.low, high: cbcParams.tlc.high },
            { name: 'RDW-CV', val: cbcParams.rdw_cv.value, unit: cbcParams.rdw_cv.unit, ref: cbcParams.rdw_cv.ref, low: cbcParams.rdw_cv.low, high: cbcParams.rdw_cv.high },
            { name: 'PDW', val: cbcParams.pdw.value, unit: cbcParams.pdw.unit, ref: cbcParams.pdw.ref, low: cbcParams.pdw.low, high: cbcParams.pdw.high },
            { name: 'MPV', val: cbcParams.mpv.value, unit: cbcParams.mpv.unit, ref: cbcParams.mpv.ref, low: cbcParams.mpv.low, high: cbcParams.mpv.high },
            // Differential counts
            { name: 'Staff', val: cbcDiff.staff.rel, unit: '%', ref: cbcDiff.staff.relRef, low: cbcDiff.staff.low, high: cbcDiff.staff.high },
            { name: 'Segmented', val: cbcDiff.segmented.rel, unit: '%', ref: cbcDiff.segmented.relRef, low: cbcDiff.segmented.low, high: cbcDiff.segmented.high },
            { name: 'Neutrophils', val: cbcDiff.neutrophils.rel, unit: '%', ref: cbcDiff.neutrophils.relRef, low: cbcDiff.neutrophils.low, high: cbcDiff.neutrophils.high },
            { name: 'Lymphocytes', val: cbcDiff.lymphocytes.rel, unit: '%', ref: cbcDiff.lymphocytes.relRef, low: cbcDiff.lymphocytes.low, high: cbcDiff.lymphocytes.high },
            { name: 'Monocytes', val: cbcDiff.monocytes.rel, unit: '%', ref: cbcDiff.monocytes.relRef, low: cbcDiff.monocytes.low, high: cbcDiff.monocytes.high },
            { name: 'Eosinophils', val: cbcDiff.eosinophils.rel, unit: '%', ref: cbcDiff.eosinophils.relRef, low: cbcDiff.eosinophils.low, high: cbcDiff.eosinophils.high },
            { name: 'Basophils', val: cbcDiff.basophils.rel, unit: '%', ref: cbcDiff.basophils.relRef, low: cbcDiff.basophils.low, high: cbcDiff.basophils.high },
          ];

          for (const item of components) {
            const autoFlag = computeFlag(item.val, String(item.low), String(item.high));
            await createResult({
              result_id: `${formData.result_id}-${item.name.replace(/[^a-zA-Z0-9]/g, '')}`,
              order_id: formData.order_id,
              test_definition_id: formData.test_definition_id,
              test_parameter: item.name,
              value: item.val,
              unit: item.unit,
              reference_low: item.low,
              reference_high: item.high,
              reference_range: item.ref,
              flag: autoFlag,
              status: formData.status,
              measured_by: formData.measured_by,
              comment: '',
            }).catch(() => null);
          }
        } catch {
          // Graceful fallback if background component writes encounter unique ID constraints
        }
      }

      // If Coagulation: Save individual components with user-edited reference intervals
      if (activeCategory === 'COAGULATION') {
        try {
          const coagItems = [
            { name: 'Prothrombin Time (PT)', val: coagData.ptSeconds, unit: 'Sec', ref: coagData.refPt, low: 11.0, high: 13.5 },
            { name: 'PT Control', val: coagData.ptControl, unit: 'Sec', ref: coagData.refPtControl, low: 11.5, high: 13.0 },
            { name: 'Prothrombin Activity', val: coagData.activityPercent, unit: '%', ref: coagData.refActivity, low: 70, high: 120 },
            { name: 'INR', val: coagData.inr, unit: 'Ratio', ref: coagData.refInr, low: 0.8, high: 1.2 },
            { name: 'APTT', val: coagData.apttSeconds, unit: 'Sec', ref: coagData.refAptt, low: 25.0, high: 38.0 },
          ];

          for (const item of coagItems) {
            if (!item.val) continue;
            const autoFlag = computeFlag(item.val, String(item.low), String(item.high));
            await createResult({
              result_id: `${formData.result_id}-${item.name.replace(/[^a-zA-Z0-9]/g, '')}`,
              order_id: formData.order_id,
              test_definition_id: formData.test_definition_id,
              test_parameter: item.name,
              value: item.val,
              unit: item.unit,
              reference_low: item.low,
              reference_high: item.high,
              reference_range: item.ref,
              flag: autoFlag,
              status: formData.status,
              measured_by: formData.measured_by,
              comment: '',
            }).catch(() => null);
          }
        } catch {
          // Graceful fallback
        }
      }

      // If Urine/Stool Microscopy: Save individual components with user-edited reference intervals
      if (activeCategory === 'URINE_STOOL_MICROSCOPY') {
        try {
          const microItems = [
            { name: 'Colour', val: microscopyData.colour, unit: '', ref: microscopyData.refColour },
            { name: 'Reaction / pH', val: microscopyData.reaction, unit: '', ref: microscopyData.refReaction },
            { name: 'Consistency', val: microscopyData.consistency, unit: '', ref: microscopyData.refConsistency },
            { name: 'Mucus', val: microscopyData.mucus, unit: '', ref: microscopyData.refMucus },
            { name: 'Pus Cells', val: microscopyData.pusCells, unit: '/HPF', ref: microscopyData.refPusCells, low: 0, high: 5 },
            { name: 'RBCs', val: microscopyData.rbcs, unit: '/HPF', ref: microscopyData.refRbcs, low: 0, high: 5 },
            { name: 'Protozoa', val: microscopyData.protozoa, unit: '', ref: microscopyData.refParasites },
            { name: 'Cysts / Ova', val: microscopyData.cysts || microscopyData.ova, unit: '', ref: microscopyData.refParasites },
          ];

          for (const item of microItems) {
            if (!item.val) continue;
            await createResult({
              result_id: `${formData.result_id}-${item.name.replace(/[^a-zA-Z0-9]/g, '')}`,
              order_id: formData.order_id,
              test_definition_id: formData.test_definition_id,
              test_parameter: item.name,
              value: item.val,
              unit: item.unit,
              reference_low: item.low ?? 0,
              reference_high: item.high ?? 0,
              reference_range: item.ref,
              flag: item.low !== undefined && item.high !== undefined ? computeFlag(item.val, String(item.low), String(item.high)) : 'NORMAL',
              status: formData.status,
              measured_by: formData.measured_by,
              comment: '',
            }).catch(() => null);
          }
        } catch {
          // Graceful fallback
        }
      }

      if (onSuccess) onSuccess(newResult);
      onClose();
    } catch (err: unknown) {
      let errorMessage = 'Failed to create result. Please try again.';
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

  if (!isOpen) return null;

  const flagColorClass = RESULT_FLAG_COLORS[formData.flag] ?? 'bg-gray-100 text-gray-800';

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-backdrop">
      <div
        className={`bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-4xl w-full max-h-[94vh] overflow-hidden flex flex-col ${
          isRTL ? 'rtl' : 'ltr'
        }`}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-linear-to-r from-slate-900 to-blue-950 text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600/30 rounded-xl border border-blue-400/30">
              <Activity className="w-5 h-5 text-blue-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-wide">
                {isRTL ? 'تسجيل وإدخال النتائج المخبرية' : 'Laboratory Results Entry Interface'}
              </h2>
              <p className="text-xs text-blue-200">
                {isRTL
                  ? 'منظومة إدخال شاملة لجميع أنواع التحاليل والتخصصات الطبية • ISO 15189'
                  : 'Universal multi-discipline clinical analytical entry • ISO 15189:2022'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-6 space-y-6 flex-1 text-slate-800">
          {error && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-3 text-rose-800 text-xs">
              <AlertCircle className="w-5 h-5 shrink-0 text-rose-600 mt-0.5" />
              <div>
                <p className="font-bold">{isRTL ? 'خطأ في التحقق من البيانات' : 'Validation Error'}</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {/* STEP 1: PATIENT IDENTIFICATION & ORDER SELECTOR */}
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold">
                  1
                </span>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  {isRTL ? 'المريض والطلب المخبري (Patient & Order Selection)' : 'Patient & Clinical Order'}
                </h3>
              </div>

              {/* Mode switch fallback */}
              <button
                type="button"
                onClick={() => setManualOrderMode(!manualOrderMode)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
              >
                {manualOrderMode
                  ? isRTL
                    ? '← العودة للبحث بالمريض'
                    : '← Back to Patient Search'
                  : isRTL
                  ? 'تصفح جميع الطلبات مباشرة ↗'
                  : 'Browse All Orders Directly ↗'}
              </button>
            </div>

            {!manualOrderMode ? (
              <>
                {/* Selected Patient Banner */}
                {selectedPatient ? (
                  <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-sm shadow-xs">
                        {selectedPatient.name_ar?.[0] || selectedPatient.name_en?.[0] || 'P'}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 text-sm">
                            {selectedPatient.name_ar && selectedPatient.name_en
                              ? `${selectedPatient.name_ar} / ${selectedPatient.name_en}`
                              : selectedPatient.name_ar || selectedPatient.name_en}
                          </span>
                          <span className="px-2 py-0.5 text-[11px] font-mono font-bold bg-white text-blue-700 border border-blue-200 rounded-md">
                            {selectedPatient.patient_id}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex items-center gap-3 mt-0.5">
                          <span>{selectedPatient.sex === 'Female' || selectedPatient.sex === 'F' ? 'Female' : 'Male'}</span>
                          {selectedPatient.phone && <span>Tel: {selectedPatient.phone}</span>}
                          {selectedPatient.date_of_birth && <span>DOB: {selectedPatient.date_of_birth}</span>}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleClearSelectedPatient}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-600 hover:bg-white rounded-lg border border-slate-200 transition-colors"
                    >
                      {isRTL ? 'تغيير المريض' : 'Change Patient'}
                    </button>
                  </div>
                ) : (
                  /* Patient Search Input */
                  <div className="relative">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute ltr:left-3 rtl:right-3 top-3 pointer-events-none" />
                      <input
                        type="text"
                        value={patientSearchQuery}
                        onChange={(e) => setPatientSearchQuery(e.target.value)}
                        placeholder={
                          isRTL
                            ? 'ابحث باسم المريض (عربي / إنجليزي) أو كود المريض (Patient ID / MRN)...'
                            : 'Search by Patient Name (Arabic/English) or Patient ID / MRN...'
                        }
                        className="w-full ltr:pl-9 rtl:pr-9 pr-4 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm"
                      />
                      {isSearchingPatients && (
                        <RefreshCw className="w-4 h-4 text-blue-600 animate-spin absolute ltr:right-3 rtl:left-3 top-3" />
                      )}
                    </div>

                    {/* Search Results Dropdown List */}
                    {patientSearchResults.length > 0 && (
                      <div className="absolute z-20 top-full mt-1.5 w-full bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden divide-y divide-slate-100 max-h-60 overflow-y-auto">
                        {patientSearchResults.map((pat) => (
                          <div
                            key={pat.id}
                            onClick={() => handleSelectPatient(pat)}
                            className="p-3 hover:bg-blue-50/80 cursor-pointer transition-colors flex items-center justify-between"
                          >
                            <div>
                              <div className="font-bold text-slate-900 text-sm">
                                {pat.name_ar && pat.name_en
                                  ? `${pat.name_ar} (${pat.name_en})`
                                  : pat.name_ar || pat.name_en}
                              </div>
                              <div className="text-xs text-slate-500 flex items-center gap-3 mt-0.5">
                                <span className="font-mono font-semibold text-blue-700">ID: {pat.patient_id}</span>
                                <span>{pat.sex}</span>
                                {pat.phone && <span>{pat.phone}</span>}
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-slate-400" />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Patient Active Orders List */}
                {selectedPatient && (
                  <div className="mt-3 pt-3 border-t border-slate-200">
                    <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-2">
                      {isRTL ? 'الطلبات المخبرية النشطة للمريض:' : 'Patient Laboratory Orders:'}
                    </label>

                    {ordersLoading ? (
                      <div className="py-4 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                        <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                        <span>{isRTL ? 'جاري تحميل الطلبات...' : 'Loading patient orders...'}</span>
                      </div>
                    ) : patientOrders.length === 0 ? (
                      <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 text-center">
                        {isRTL
                          ? 'لا توجد طلبات مخبرية مسجلة لهذا المريض حالياً.'
                          : 'No orders recorded for this patient. You can toggle to browse all laboratory orders above.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-48 overflow-y-auto pr-1">
                        {patientOrders.map((order) => {
                          const isSelected = formData.order_id === order.order_id || formData.order_id === String(order.id);

                          return (
                            <div
                              key={order.id}
                              onClick={() => handleSelectOrder(order)}
                              className={`p-3 rounded-xl border transition-all cursor-pointer text-left relative ${
                                isSelected
                                  ? 'bg-blue-50/80 border-blue-600 ring-2 ring-blue-500/20 shadow-xs'
                                  : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <span className="font-bold font-mono text-xs text-blue-700">
                                  {order.order_id}
                                </span>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                                    order.status === 'COMPLETED' || order.status === 'VALIDATED'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : order.status === 'IN_PROGRESS'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {order.status}
                                </span>
                              </div>
                              <div className="font-semibold text-xs text-slate-900 truncate">
                                {order.test_type || `Test #${order.test_definition_id}`}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-1">
                                {order.requested_date && <span>{formatDate(order.requested_date)}</span>}
                                {order.sample_id && <span className="font-mono">Sample: {order.sample_id}</span>}
                              </div>

                              {isSelected && (
                                <div className="absolute top-2 ltr:right-2 rtl:left-2 text-blue-600">
                                  <CheckCircle2 className="w-4 h-4 fill-blue-600 text-white" />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              /* Fallback Direct Order Dropdown */
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isRTL ? 'اختر الطلب من قائمة الطلبات النشطة:' : 'Select from Active Orders:'}
                </label>
                <select
                  value={formData.order_id}
                  onChange={(e) => {
                    const selectedVal = e.target.value;
                    const matched = allOrders.find(
                      (o) => o.order_id === selectedVal || String(o.id) === selectedVal
                    );
                    if (matched) {
                      handleSelectOrder(matched);
                    } else {
                      handleChange('order_id', selectedVal);
                    }
                  }}
                  className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 text-sm font-medium"
                  required
                >
                  <option value="">— {isRTL ? 'اختر الطلب' : 'Select Order'} —</option>
                  {allOrders.map((o) => (
                    <option key={o.id} value={o.order_id}>
                      {o.order_id} ({o.test_type}) - Patient ID: {o.patient_id}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* STEP 2: TEST DISCIPLINE SELECTOR */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold">
                  2
                </span>
                <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                  {isRTL ? 'نوع التحليل والتخصص المخبري (Test Discipline)' : 'Test Discipline & Result Structure'}
                </h3>
              </div>
            </div>

            {/* Discipline Selector Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {[
                { id: 'HEMATOLOGY_CBC', label: 'CBC & Hematology', icon: Activity },
                { id: 'CLINICAL_CHEMISTRY', label: 'Clinical Chemistry', icon: FlaskConical },
                { id: 'URINE_STOOL_MICROSCOPY', label: 'Urine & Stool', icon: Microscope },
                { id: 'MICROBIOLOGY_CULTURE', label: 'Culture & Antibiogram', icon: Bug },
                { id: 'COAGULATION', label: 'Coagulation (PT/INR)', icon: Timer },
                { id: 'SEROLOGY_RAPID', label: 'Serology / Rapid', icon: ShieldAlert },
                { id: 'NARRATIVE', label: 'Narrative Report', icon: FileText },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id as TestCategoryType)}
                    className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                      isActive
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm font-bold'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className={`w-4 h-4 mb-1 ${isActive ? 'text-white' : 'text-slate-500'}`} />
                    <span className="text-[11px] leading-tight">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* STEP 3: DYNAMIC RESULT ENTRY PANEL BASED ON DISCIPLINE */}
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* ISO 6710 & ISO 15189 Quality, Specimen Container & Reference Interval Banner */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              {/* Mandatory Specimen Tube Indicator */}
              <div className="flex items-center gap-2.5">
                <div
                  className="w-4 h-4 rounded-full shadow-xs shrink-0"
                  style={{
                    backgroundColor: mandatoryTubeRule.tube.color,
                    border: mandatoryTubeRule.tube.border ? `1px solid ${mandatoryTubeRule.tube.border}` : '1px solid rgba(0,0,0,0.25)',
                  }}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900">{mandatoryTubeRule.tube.name}</span>
                    <span className="px-1.5 py-0.5 bg-purple-100 text-purple-900 text-[10px] font-extrabold uppercase rounded flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      ISO 6710 Non-Negotiable
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Additive: {mandatoryTubeRule.tube.additive}
                  </div>
                </div>
              </div>

              {/* Demographic ISO Reference Intervals Calibration Status */}
              <div className="flex items-center gap-2">
                <div className="text-right">
                  <div className="font-bold text-blue-900 flex items-center gap-1.5 justify-end">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-700" />
                    <span>ISO 15189 Reference Standard:</span>
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-800 rounded font-bold text-[11px]">
                      {demographicDesc}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500">
                    Normal reference ranges are pre-populated from ISO standards and remain fully editable
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleResetToIsoDefaults}
                  className="px-2.5 py-1 text-[11px] font-bold text-blue-700 bg-white hover:bg-blue-50 border border-blue-200 rounded-lg transition-colors cursor-pointer shrink-0"
                  title="Restore default ISO 15189 reference ranges"
                >
                  Restore ISO
                </button>
              </div>
            </div>

            {/* Common Result Metadata Row: Result ID & Order */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('results.resultId')} *
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateResultId}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{isRTL ? 'توليد كود النتيجة' : 'Generate ID'}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={formData.result_id}
                  onChange={(e) => handleChange('result_id', e.target.value)}
                  className="w-full px-3.5 py-2 font-mono font-bold text-slate-900 bg-white border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isRTL ? 'الطلب المخبري المحدد (Order ID) *' : 'Selected Order ID *'}
                </label>
                <input
                  type="text"
                  required
                  readOnly
                  value={formData.order_id}
                  placeholder={isRTL ? 'يرجى اختيار الطلب من الخطوة 1' : 'Select order from step 1'}
                  className={`w-full px-3.5 py-2 font-mono font-bold text-sm rounded-lg border ${
                    formData.order_id ? 'bg-blue-50/50 text-blue-900 border-blue-300' : 'bg-slate-100 text-slate-400'
                  }`}
                />
              </div>
            </div>

            {/* CASE 1: CBC & HEMATOLOGY PANEL */}
            {activeCategory === 'HEMATOLOGY_CBC' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-rose-600" />
                    <span>Complete Blood Picture (CBC) Parameters</span>
                  </h4>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-mono">11 Primary Parameters</span>
                    <span className="text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                      Editable Reference Ranges
                    </span>
                  </div>
                </div>

                {/* Primary CBC Grid with Editable Ref Ranges */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 text-xs">
                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">RBC (x10^6/uL)</label>
                    <input
                      type="text"
                      value={cbcParams.rbc.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, rbc: { ...cbcParams.rbc, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 4.80"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.rbc.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.rbc.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.rbc.high;
                          setCbcParams({ ...cbcParams, rbc: { ...cbcParams.rbc, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">Hemoglobin Hb (g/dL)</label>
                    <input
                      type="text"
                      value={cbcParams.hb.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, hb: { ...cbcParams.hb, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 text-rose-700 bg-white"
                      placeholder="e.g. 14.2"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.hb.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.hb.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.hb.high;
                          setCbcParams({ ...cbcParams, hb: { ...cbcParams.hb, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">HCT (%)</label>
                    <input
                      type="text"
                      value={cbcParams.hct.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, hct: { ...cbcParams.hct, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 42.0"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.hct.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.hct.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.hct.high;
                          setCbcParams({ ...cbcParams, hct: { ...cbcParams.hct, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-blue-50/40 border border-blue-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">TLC / WBC (x10^3/cmm)</label>
                    <input
                      type="text"
                      value={cbcParams.tlc.value}
                      onChange={(e) => handleTlcChange(e.target.value)}
                      className="w-full px-2.5 py-1.5 border border-blue-400 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white text-blue-900"
                      placeholder="e.g. 7.5"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-blue-600 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.tlc.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.tlc.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.tlc.high;
                          setCbcParams({ ...cbcParams, tlc: { ...cbcParams.tlc, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-blue-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">MCV (fl)</label>
                    <input
                      type="text"
                      value={cbcParams.mcv.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, mcv: { ...cbcParams.mcv, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 88.0"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.mcv.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.mcv.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.mcv.high;
                          setCbcParams({ ...cbcParams, mcv: { ...cbcParams.mcv, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">MCH (pg)</label>
                    <input
                      type="text"
                      value={cbcParams.mch.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, mch: { ...cbcParams.mch, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 29.5"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.mch.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.mch.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.mch.high;
                          setCbcParams({ ...cbcParams, mch: { ...cbcParams.mch, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">MCHC (g/dl)</label>
                    <input
                      type="text"
                      value={cbcParams.mchc.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, mchc: { ...cbcParams.mchc, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 33.5"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.mchc.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.mchc.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.mchc.high;
                          setCbcParams({ ...cbcParams, mchc: { ...cbcParams.mchc, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">Platelets PLT (x10^3/cmm)</label>
                    <input
                      type="text"
                      value={cbcParams.plt.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, plt: { ...cbcParams.plt, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 250"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.plt.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.plt.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.plt.high;
                          setCbcParams({ ...cbcParams, plt: { ...cbcParams.plt, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">RDW-CV (%)</label>
                    <input
                      type="text"
                      value={cbcParams.rdw_cv.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, rdw_cv: { ...cbcParams.rdw_cv, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 13.0"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.rdw_cv.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.rdw_cv.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.rdw_cv.high;
                          setCbcParams({ ...cbcParams, rdw_cv: { ...cbcParams.rdw_cv, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">PDW (fl)</label>
                    <input
                      type="text"
                      value={cbcParams.pdw.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, pdw: { ...cbcParams.pdw, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 12.0"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.pdw.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.pdw.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.pdw.high;
                          setCbcParams({ ...cbcParams, pdw: { ...cbcParams.pdw, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>

                  <div className="p-2.5 bg-slate-50/60 border border-slate-200 rounded-xl">
                    <label className="font-semibold block text-slate-700">MPV (fl)</label>
                    <input
                      type="text"
                      value={cbcParams.mpv.value}
                      onChange={(e) => setCbcParams({ ...cbcParams, mpv: { ...cbcParams.mpv, value: e.target.value } })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-sm mt-0.5 bg-white"
                      placeholder="e.g. 9.2"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="text-slate-400 font-medium">Ref Range:</span>
                      <input
                        type="text"
                        value={cbcParams.mpv.ref}
                        onChange={(e) => {
                          const newRef = e.target.value;
                          const match = newRef.match(/([\d.]+)\s*-\s*([\d.]+)/);
                          const low = match ? parseFloat(match[1]) : cbcParams.mpv.low;
                          const high = match ? parseFloat(match[2]) : cbcParams.mpv.high;
                          setCbcParams({ ...cbcParams, mpv: { ...cbcParams.mpv, ref: newRef, low, high } });
                        }}
                        className="w-24 px-1 py-0.5 text-right font-mono text-[10px] border border-slate-200 rounded hover:border-blue-400 focus:border-blue-500 bg-white"
                        title="Click to edit reference range"
                      />
                    </div>
                  </div>
                </div>

                {/* Differential white cell Count Section */}
                <div className="mt-4 pt-3 border-t border-slate-200">
                  <div className="flex items-center justify-between mb-2">
                    <h5 className="font-bold text-xs text-slate-900 italic underline">
                      Differential white cell Count (Relative % & Absolute /uL)
                    </h5>
                    <span
                      className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
                        diffSum === 100
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      Total Diff %: {diffSum}%
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5 text-xs">
                    {[
                      { key: 'staff', label: 'Staff' },
                      { key: 'segmented', label: 'Segmented' },
                      { key: 'neutrophils', label: 'Neutrophils' },
                      { key: 'lymphocytes', label: 'Lymphocytes' },
                      { key: 'monocytes', label: 'Monocytes' },
                      { key: 'eosinophils', label: 'Eosinophils' },
                      { key: 'basophils', label: 'Basophils' },
                    ].map((item) => {
                      const diffKey = item.key as keyof typeof cbcDiff;
                      return (
                        <div key={item.key} className="p-2 bg-slate-50 border border-slate-200 rounded-lg">
                          <span className="font-bold block text-slate-800 text-[11px] truncate">{item.label}</span>
                          <div className="mt-1">
                            <div className="flex justify-between items-center text-[10px] text-slate-500 mb-0.5">
                              <span>Rel %</span>
                              <input
                                type="text"
                                value={cbcDiff[diffKey].relRef}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const match = val.match(/([\d.]+)\s*-\s*([\d.]+)/);
                                  const low = match ? parseFloat(match[1]) : cbcDiff[diffKey].low;
                                  const high = match ? parseFloat(match[2]) : cbcDiff[diffKey].high;
                                  setCbcDiff((prev) => ({ ...prev, [diffKey]: { ...prev[diffKey], relRef: val, low, high } }));
                                }}
                                className="w-14 text-right font-mono text-[10px] px-1 py-0.2 border border-slate-200 rounded bg-white hover:border-blue-400"
                                title="Editable relative reference range"
                              />
                            </div>
                            <input
                              type="text"
                              value={cbcDiff[diffKey].rel}
                              onChange={(e) => {
                                const newRel = e.target.value;
                                setCbcDiff((prev) => {
                                  const tlcNum = parseFloat(cbcParams.tlc.value) || 0;
                                  const relNum = parseFloat(newRel) || 0;
                                  const newAbs = tlcNum > 0 ? String(Math.round(tlcNum * 1000 * (relNum / 100))) : prev[diffKey].abs;
                                  return {
                                    ...prev,
                                    [diffKey]: { ...prev[diffKey], rel: newRel, abs: newAbs },
                                  };
                                });
                              }}
                              className="w-full px-2 py-1 font-mono font-bold text-xs border border-slate-300 rounded bg-white text-center"
                              placeholder="%"
                            />
                          </div>
                          <div className="mt-1">
                            <div className="flex justify-between items-center text-[10px] text-slate-500 mb-0.5">
                              <span>Abs /uL</span>
                              <input
                                type="text"
                                value={cbcDiff[diffKey].absRef}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setCbcDiff((prev) => ({ ...prev, [diffKey]: { ...prev[diffKey], absRef: val } }));
                                }}
                                className="w-16 text-right font-mono text-[10px] px-1 py-0.2 border border-slate-200 rounded bg-white hover:border-blue-400"
                                title="Editable absolute reference range"
                              />
                            </div>
                            <input
                              type="text"
                              value={cbcDiff[diffKey].abs}
                              onChange={(e) =>
                                setCbcDiff((prev) => ({
                                  ...prev,
                                  [diffKey]: { ...prev[diffKey], abs: e.target.value },
                                }))
                              }
                              className="w-full px-2 py-1 font-mono text-xs border border-slate-200 rounded bg-slate-100 text-center"
                              placeholder="/uL"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Blood Smear Presets */}
                <div className="mt-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRTL ? 'ملاحظات فحص فيلم الدم (Blood Smear Morphology Presets):' : 'Blood Smear Morphology Comments:'}
                  </label>
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {[
                      'RBCs: show mild Normocytic Normochromic Anemia.',
                      'RBCs: Microcytic Hypochromic Anemia with anisocytosis.',
                      'Normocytic normochromic RBCs. Adequate platelets in clumps.',
                      'Toxic granulations noted in neutrophils.',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleChange('comment', preset)}
                        className="text-[11px] px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md border border-slate-300 transition-colors"
                      >
                        + {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={formData.comment}
                    onChange={(e) => handleChange('comment', e.target.value)}
                    placeholder="e.g. RBCs: show mild Normocytic Normochromic Anemia."
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
            )}

            {/* CASE 2: CLINICAL CHEMISTRY & HORMONES */}
            {activeCategory === 'CLINICAL_CHEMISTRY' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b pb-3 gap-2">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="w-5 h-5 text-blue-600" />
                    <div>
                      <h4 className="font-bold text-sm text-slate-900">
                        {isRTL ? 'الكيمياء الإكلينيكية والهرمونات' : 'Clinical Chemistry & Hormonal Assays'}
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        {isMultiTestMode
                          ? (isRTL ? 'إدخال نتائج تحاليل متعددة لنفس الطلب والمريض دفعة واحدة' : 'Batch Entry: Enter multiple test results for this order in one panel')
                          : (isRTL ? 'إدخال نتيجة تحليل فردي محدد' : 'Single test result entry mode')}
                      </p>
                    </div>
                  </div>

                  {/* Mode Switcher Toggle */}
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setIsMultiTestMode(false)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                        !isMultiTestMode ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isRTL ? 'تحليل فردي' : 'Single Test'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsMultiTestMode(true)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all ${
                        isMultiTestMode ? 'bg-blue-600 text-white shadow-xs font-bold' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {isRTL ? '✨ لوحة تحاليل متعددة' : '✨ Multi-Test Panel'}
                    </button>
                  </div>
                </div>

                {/* MULTI-TEST BATCH PANEL */}
                {isMultiTestMode ? (
                  <div className="space-y-4">
                    {/* Panel Presets */}
                    <div className="p-3 bg-blue-50/60 rounded-xl border border-blue-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                          <span>📋</span>
                          <span>{isRTL ? 'نماذج التحاليل المجمعة الجاهزة (Quick Panels):' : 'Pre-configured Test Panels:'}</span>
                        </span>
                        <span className="text-[11px] text-blue-700 bg-blue-100 px-2 py-0.5 rounded font-mono">
                          {demographicDesc}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => loadPresetPanel('LIVER')}
                          className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-100 text-blue-900 border border-blue-300 rounded-lg shadow-xs transition-colors"
                        >
                          🧪 وظائف كبد كاملة (Liver)
                        </button>
                        <button
                          type="button"
                          onClick={() => loadPresetPanel('KIDNEY')}
                          className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-100 text-blue-900 border border-blue-300 rounded-lg shadow-xs transition-colors"
                        >
                          🩺 وظائف كلى (Kidney)
                        </button>
                        <button
                          type="button"
                          onClick={() => loadPresetPanel('LIPID')}
                          className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-100 text-blue-900 border border-blue-300 rounded-lg shadow-xs transition-colors"
                        >
                          🩸 دهون كاملة (Lipids)
                        </button>
                        <button
                          type="button"
                          onClick={() => loadPresetPanel('ELECTROLYTES')}
                          className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-100 text-blue-900 border border-blue-300 rounded-lg shadow-xs transition-colors"
                        >
                          ⚡ أملاح ومعادن (Electrolytes)
                        </button>
                        <button
                          type="button"
                          onClick={() => loadPresetPanel('DIABETES')}
                          className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-blue-100 text-blue-900 border border-blue-300 rounded-lg shadow-xs transition-colors"
                        >
                          🍬 تحاليل السكر (Diabetes)
                        </button>
                      </div>
                    </div>

                    {/* Table of multiple tests */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs">
                      <table className="min-w-full divide-y divide-slate-200 text-xs">
                        <thead className="bg-slate-50 font-bold text-slate-600">
                          <tr>
                            <th className="px-3 py-2 text-start">اسم التحليل (Test Name)</th>
                            <th className="px-3 py-2 text-start w-28">النتيجة (Value)</th>
                            <th className="px-3 py-2 text-start w-20">الوحدة</th>
                            <th className="px-3 py-2 text-start w-32">المدى المرجعي</th>
                            <th className="px-3 py-2 text-center w-24">التقييم (Flag)</th>
                            <th className="px-2 py-2 text-center w-12">حذف</th>
                          </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-100">
                          {multiTestList.map((item) => (
                            <tr key={item.id} className="hover:bg-slate-50/80">
                              <td className="px-3 py-1.5">
                                <input
                                  type="text"
                                  value={item.test_parameter}
                                  onChange={(e) => handleUpdateMultiTestRow(item.id, 'test_parameter', e.target.value)}
                                  placeholder="اسم التحليل..."
                                  className="w-full px-2 py-1 text-xs font-semibold border border-slate-200 rounded focus:border-blue-500 focus:outline-none"
                                />
                              </td>
                              <td className="px-3 py-1.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={item.value}
                                  onChange={(e) => handleUpdateMultiTestRow(item.id, 'value', e.target.value)}
                                  placeholder="القيمة..."
                                  className="w-full px-2 py-1 text-xs font-bold font-mono border border-slate-300 rounded text-center bg-blue-50/30 focus:border-blue-500 focus:bg-white focus:outline-none"
                                />
                              </td>
                              <td className="px-3 py-1.5">
                                <input
                                  type="text"
                                  value={item.unit}
                                  onChange={(e) => handleUpdateMultiTestRow(item.id, 'unit', e.target.value)}
                                  className="w-full px-1.5 py-1 text-xs font-mono border border-slate-200 rounded text-center"
                                />
                              </td>
                              <td className="px-3 py-1.5">
                                <input
                                  type="text"
                                  value={item.ref}
                                  onChange={(e) => {
                                    const refStr = e.target.value;
                                    const match = refStr.match(/([\d.]+)\s*-\s*([\d.]+)/);
                                    handleUpdateMultiTestRow(item.id, 'ref', refStr);
                                    if (match) {
                                      handleUpdateMultiTestRow(item.id, 'low', parseFloat(match[1]));
                                      handleUpdateMultiTestRow(item.id, 'high', parseFloat(match[2]));
                                    }
                                  }}
                                  placeholder="المدى..."
                                  className="w-full px-1.5 py-1 text-xs text-slate-600 border border-slate-200 rounded"
                                />
                              </td>
                              <td className="px-3 py-1.5 text-center">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                    RESULT_FLAG_COLORS[item.flag] || 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {item.flag}
                                </span>
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveMultiTestRow(item.id)}
                                  className="text-slate-400 hover:text-rose-600 p-1 transition-colors"
                                  title="حذف هذا الفحص من اللوحة"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex justify-between items-center pt-1">
                      <button
                        type="button"
                        onClick={handleAddMultiTestRow}
                        className="px-3 py-1.5 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg flex items-center gap-1.5 transition-colors"
                      >
                        <span>➕</span>
                        <span>{isRTL ? 'إضافة تحليل إضافي للوحة' : 'Add Another Test Row'}</span>
                      </button>
                      <span className="text-xs text-slate-400">
                        {multiTestList.filter((m) => m.value).length} / {multiTestList.length} تحاليل جاهزة للحفظ
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* ISO 15189 Demographic Chemistry Presets Buttons */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-semibold text-slate-600">
                          {isRTL ? 'نماذج التحاليل الكيميائية المعايرة (ISO 15189):' : 'ISO 15189 Calibrated Chemistry Presets:'}
                        </span>
                        <span className="text-[11px] text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md font-mono border border-blue-200">
                          {demographicDesc}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {getIsoChemistryPresets(demographicContext).map((p) => (
                          <button
                            key={p.name}
                            type="button"
                            onClick={() => {
                              setFormData((prev) => ({
                                ...prev,
                                test_parameter: p.name,
                                unit: p.unit,
                                reference_low: p.low,
                                reference_high: p.high,
                                reference_range: p.ref,
                              }));
                            }}
                            className="text-[11px] font-medium px-2.5 py-1 bg-blue-50/70 hover:bg-blue-100 text-blue-800 rounded-md border border-blue-200 transition-colors flex items-center gap-1"
                            title={p.notes || p.ref}
                          >
                            <span>{p.name}</span>
                            <span className="text-[10px] text-blue-500 font-mono">({p.ref})</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-700">
                            {isRTL ? 'اسم التحليل (Test Parameter) *' : 'Test Parameter *'}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const match = matchIsoReferenceForTest(formData.test_parameter, demographicContext);
                              if (match) {
                                setFormData((prev) => ({
                                  ...prev,
                                  test_parameter: match.testName,
                                  unit: match.unit,
                                  reference_low: match.low,
                                  reference_high: match.high,
                                  reference_range: match.ref,
                                }));
                              }
                            }}
                            className="text-[11px] text-blue-600 hover:text-blue-800 font-semibold flex items-center gap-1 transition-colors"
                            title="Calibrate reference range automatically based on ISO standards and demographic profile"
                          >
                            <Sparkles className="w-3 h-3 text-blue-600" />
                            <span>Auto ISO</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          required
                          value={formData.test_parameter}
                          onChange={(e) => handleChange('test_parameter', e.target.value)}
                          placeholder="e.g. Blood Sugar (Random)"
                          className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-semibold"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {isRTL ? 'النتيجة (Value) *' : 'Value *'}
                        </label>
                        <input
                          type="text"
                          required
                          inputMode="decimal"
                          value={formData.value}
                          onChange={(e) => handleChange('value', e.target.value)}
                          placeholder="e.g. 66 or 142"
                          className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-bold font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          {t('results.unit')} *
                        </label>
                        <input
                          type="text"
                          required
                          value={formData.unit}
                          onChange={(e) => handleChange('unit', e.target.value)}
                          placeholder="e.g. mg/dL, %, U/L"
                          className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                        />
                      </div>
                    </div>

                    {/* Reference Intervals */}
                    <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                          {t('results.minValue')}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={formData.reference_low}
                          onChange={(e) => handleChange('reference_low', parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                          {t('results.maxValue')}
                        </label>
                        <input
                          type="number"
                          step="any"
                          value={formData.reference_high}
                          onChange={(e) => handleChange('reference_high', parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-mono"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                          {t('results.refRangeText')}
                        </label>
                        <input
                          type="text"
                          value={formData.reference_range}
                          onChange={(e) => handleChange('reference_range', e.target.value)}
                          placeholder="e.g. 60 - 160 mg/dL"
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                        />
                      </div>
                    </div>

                    {/* Live Flag Preview */}
                    {formData.value && (
                      <div className="flex items-center gap-3 py-2 px-3.5 bg-slate-100 rounded-xl text-xs">
                        <span className="font-semibold text-slate-700">{t('results.autoFlag')}:</span>
                        <span className={`px-2 py-0.5 text-xs font-bold uppercase rounded ${flagColorClass}`}>
                          {RESULT_FLAGS[formData.flag]}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* CASE 3: URINE & STOOL MICROSCOPY */}
            {activeCategory === 'URINE_STOOL_MICROSCOPY' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Microscope className="w-4 h-4 text-emerald-600" />
                    <span>Urinalysis & Stool Examination (Physical & Microscopic)</span>
                  </h4>
                  <select
                    value={microscopyData.sampleKind}
                    onChange={(e) => {
                      const kind = e.target.value as 'Stool Analysis' | 'Urine Analysis';
                      const defaults = getIsoMicroscopyDefaults(kind);
                      setMicroscopyData((prev) => ({
                        ...prev,
                        sampleKind: kind,
                        refPusCells: defaults.refPusCells,
                        refRbcs: defaults.refRbcs,
                        refColour: defaults.refColour,
                        refReaction: defaults.refReaction,
                        refConsistency: defaults.refConsistency,
                      }));
                    }}
                    className="text-xs font-bold px-2.5 py-1 border border-slate-300 rounded-lg"
                  >
                    <option value="Stool Analysis">Stool Analysis</option>
                    <option value="Urine Analysis">Urine Analysis</option>
                  </select>
                </div>

                {/* Physical Examination */}
                <div>
                  <h5 className="font-bold text-xs text-slate-900 underline mb-2">Physical Examination</h5>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="font-semibold block text-slate-700">Colour</label>
                      <input
                        type="text"
                        value={microscopyData.colour}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, colour: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-medium"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block text-slate-700">Reaction / pH</label>
                      <input
                        type="text"
                        value={microscopyData.reaction}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, reaction: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-medium"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block text-slate-700">Consistency / Clarity</label>
                      <input
                        type="text"
                        value={microscopyData.consistency}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, consistency: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-medium"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block text-slate-700">Mucus</label>
                      <input
                        type="text"
                        value={microscopyData.mucus}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, mucus: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-medium"
                      />
                    </div>
                  </div>
                </div>

                {/* Microscopic Examination */}
                <div className="pt-3 border-t">
                  <h5 className="font-bold text-xs text-slate-900 underline mb-2">Microscopic Examination</h5>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="font-semibold block text-slate-700">Pus Cells (/HPF)</label>
                      <input
                        type="text"
                        value={microscopyData.pusCells}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, pusCells: e.target.value })}
                        placeholder="e.g. 3-5"
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-bold font-mono text-emerald-800"
                      />
                      <div className="mt-1 flex items-center gap-1">
                        <span className="text-[10px] text-slate-400 font-medium">Ref:</span>
                        <input
                          type="text"
                          value={microscopyData.refPusCells}
                          onChange={(e) => setMicroscopyData({ ...microscopyData, refPusCells: e.target.value })}
                          placeholder="e.g. 0 - 5 /HPF"
                          className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-600 bg-slate-50 focus:bg-white"
                          title="Editable ISO Normal Limit"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold block text-slate-700">RBCs (/HPF)</label>
                      <input
                        type="text"
                        value={microscopyData.rbcs}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, rbcs: e.target.value })}
                        placeholder="e.g. 2-4"
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-bold font-mono text-rose-800"
                      />
                      <div className="mt-1 flex items-center gap-1">
                        <span className="text-[10px] text-slate-400 font-medium">Ref:</span>
                        <input
                          type="text"
                          value={microscopyData.refRbcs}
                          onChange={(e) => setMicroscopyData({ ...microscopyData, refRbcs: e.target.value })}
                          placeholder="e.g. 0 - 5 /HPF"
                          className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-600 bg-slate-50 focus:bg-white"
                          title="Editable ISO Normal Limit"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="font-semibold block text-slate-700">Protozoa / Parasites</label>
                      <input
                        type="text"
                        value={microscopyData.protozoa}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, protozoa: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block text-slate-700">Cysts / Ova</label>
                      <input
                        type="text"
                        value={microscopyData.cysts}
                        onChange={(e) => setMicroscopyData({ ...microscopyData, cysts: e.target.value })}
                        className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CASE 4: MICROBIOLOGY CULTURE & ANTIBIOGRAM */}
            {activeCategory === 'MICROBIOLOGY_CULTURE' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Bug className="w-4 h-4 text-purple-600" />
                    <span>Microbiology Culture & Sensitivity (Antibiogram)</span>
                  </h4>
                  <span className="text-xs text-purple-700 font-semibold">ISO 15189 Antibiotic Panel</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-semibold block text-slate-700">Specimen / Source</label>
                    <input
                      type="text"
                      value={cultureData.specimen}
                      onChange={(e) => setCultureData({ ...cultureData, specimen: e.target.value })}
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block text-slate-700">Organism Isolated</label>
                    <input
                      type="text"
                      value={cultureData.organism}
                      onChange={(e) => setCultureData({ ...cultureData, organism: e.target.value })}
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-bold italic"
                    />
                  </div>
                  <div>
                    <label className="font-semibold block text-slate-700">Colony Count</label>
                    <input
                      type="text"
                      value={cultureData.colonyCount}
                      onChange={(e) => setCultureData({ ...cultureData, colonyCount: e.target.value })}
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-mono"
                    />
                  </div>
                </div>

                {/* Antibiogram Grid */}
                <div className="pt-2">
                  <h5 className="font-bold text-xs text-slate-800 mb-2">Antibiotic Susceptibility Grid (S / I / R):</h5>
                  <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                    {cultureData.antibiogram.map((ab, idx) => (
                      <div key={ab.antibiotic} className="px-3 py-2 flex items-center justify-between hover:bg-slate-50 text-xs">
                        <span className="font-medium text-slate-900 w-1/3 truncate">{ab.antibiotic}</span>
                        <input
                          type="text"
                          value={ab.zoneOrMic}
                          onChange={(e) => {
                            const newAb = [...cultureData.antibiogram];
                            newAb[idx].zoneOrMic = e.target.value;
                            setCultureData({ ...cultureData, antibiogram: newAb });
                          }}
                          className="w-24 px-2 py-0.5 border rounded text-center text-xs font-mono"
                          placeholder="Zone / MIC"
                        />
                        <div className="flex items-center gap-1">
                          {(['S', 'I', 'R'] as const).map((sus) => (
                            <button
                              key={sus}
                              type="button"
                              onClick={() => {
                                const newAb = [...cultureData.antibiogram];
                                newAb[idx].susceptibility = sus;
                                setCultureData({ ...cultureData, antibiogram: newAb });
                              }}
                              className={`px-2.5 py-0.5 rounded text-xs font-bold transition-all ${
                                ab.susceptibility === sus
                                  ? sus === 'S'
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : sus === 'I'
                                    ? 'bg-amber-500 text-white shadow-xs'
                                    : 'bg-rose-600 text-white shadow-xs'
                                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {sus}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* CASE 5: COAGULATION PROFILE */}
            {activeCategory === 'COAGULATION' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <Timer className="w-4 h-4 text-amber-600" />
                    <span>Coagulation Profile (PT, PTT & INR)</span>
                  </h4>
                  <span className="text-xs text-slate-500 font-mono">Derived Anticoagulation Ratios</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="font-semibold block text-slate-700">Prothrombin Time PT (Sec)</label>
                    <input
                      type="text"
                      value={coagData.ptSeconds}
                      onChange={(e) => setCoagData({ ...coagData, ptSeconds: e.target.value })}
                      placeholder="e.g. 12.4"
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-bold font-mono"
                    />
                    <div className="mt-1 flex items-center gap-1">
                      <span className="text-[10px] text-slate-400 font-medium">Ref:</span>
                      <input
                        type="text"
                        value={coagData.refPt}
                        onChange={(e) => setCoagData({ ...coagData, refPt: e.target.value })}
                        placeholder="11.0 - 13.5 Sec"
                        className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-600 bg-slate-50 focus:bg-white"
                        title="Editable ISO Reference Range"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold block text-slate-700">PT Control Time (Sec)</label>
                    <input
                      type="text"
                      value={coagData.ptControl}
                      onChange={(e) => setCoagData({ ...coagData, ptControl: e.target.value })}
                      placeholder="e.g. 12.0"
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-mono"
                    />
                    <div className="mt-1 flex items-center gap-1">
                      <span className="text-[10px] text-slate-400 font-medium">Ref:</span>
                      <input
                        type="text"
                        value={coagData.refPtControl}
                        onChange={(e) => setCoagData({ ...coagData, refPtControl: e.target.value })}
                        placeholder="11.5 - 13.0 Sec"
                        className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-600 bg-slate-50 focus:bg-white"
                        title="Editable ISO Reference Range"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold block text-slate-700">Activity (%)</label>
                    <input
                      type="text"
                      value={coagData.activityPercent}
                      onChange={(e) => setCoagData({ ...coagData, activityPercent: e.target.value })}
                      placeholder="e.g. 95"
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-bold font-mono"
                    />
                    <div className="mt-1 flex items-center gap-1">
                      <span className="text-[10px] text-slate-400 font-medium">Ref:</span>
                      <input
                        type="text"
                        value={coagData.refActivity}
                        onChange={(e) => setCoagData({ ...coagData, refActivity: e.target.value })}
                        placeholder="70 - 120 %"
                        className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-600 bg-slate-50 focus:bg-white"
                        title="Editable ISO Reference Range"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold block text-blue-800">INR (Normalized Ratio)</label>
                    <input
                      type="text"
                      value={coagData.inr}
                      onChange={(e) => setCoagData({ ...coagData, inr: e.target.value })}
                      placeholder="e.g. 1.05"
                      className="w-full px-2.5 py-1.5 border border-blue-400 rounded-lg mt-0.5 font-bold font-mono text-blue-900 bg-blue-50/50"
                    />
                    <div className="mt-1 flex items-center gap-1">
                      <span className="text-[10px] text-blue-600 font-medium">Ref:</span>
                      <input
                        type="text"
                        value={coagData.refInr}
                        onChange={(e) => setCoagData({ ...coagData, refInr: e.target.value })}
                        placeholder="0.8 - 1.2"
                        className="w-full px-1.5 py-0.5 border border-blue-200 rounded text-[11px] font-mono text-blue-800 bg-blue-50/50 focus:bg-white"
                        title="Editable ISO Reference Range"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold block text-slate-700">APTT / PTT (Sec)</label>
                    <input
                      type="text"
                      value={coagData.apttSeconds}
                      onChange={(e) => setCoagData({ ...coagData, apttSeconds: e.target.value })}
                      placeholder="e.g. 30.5"
                      className="w-full px-2.5 py-1.5 border rounded-lg mt-0.5 font-bold font-mono"
                    />
                    <div className="mt-1 flex items-center gap-1">
                      <span className="text-[10px] text-slate-400 font-medium">Ref:</span>
                      <input
                        type="text"
                        value={coagData.refAptt}
                        onChange={(e) => setCoagData({ ...coagData, refAptt: e.target.value })}
                        placeholder="25.0 - 38.0 Sec"
                        className="w-full px-1.5 py-0.5 border border-slate-200 rounded text-[11px] font-mono text-slate-600 bg-slate-50 focus:bg-white"
                        title="Editable ISO Reference Range"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CASE 6: SEROLOGY & RAPID TESTS */}
            {activeCategory === 'SEROLOGY_RAPID' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-indigo-600" />
                    <span>Serology, Immunology & Rapid Qualitative Tests</span>
                  </h4>
                  <span className="text-xs text-slate-500">Qualitative / Titer / Cutoff Index</span>
                </div>

                {/* Rapid Presets */}
                <div className="flex flex-wrap gap-1.5">
                  {['HBsAg', 'HCV Ab', 'HIV 1/2', 'VDRL / RPR', 'Widal Test', 'Brucella Ab', 'Pregnancy Test (hCG)', 'COVID-19 Ag Rapid', 'CRP Rapid'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setFormData({ ...formData, test_parameter: s })}
                      className="text-[11px] px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 rounded-md border border-indigo-200"
                    >
                      {s}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isRTL ? 'اسم الفحص (Test Parameter) *' : 'Test Parameter *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.test_parameter}
                      onChange={(e) => handleChange('test_parameter', e.target.value)}
                      placeholder="e.g. HBsAg or HCV Ab"
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isRTL ? 'النتيجة النوعية (Quick Qualitative Options):' : 'Qualitative Result:'}
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {['NEGATIVE', 'POSITIVE', 'NON-REACTIVE', 'REACTIVE', 'EQUIVOCAL', '1+', '2+', '3+'].map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            handleChange('value', opt);
                            if (opt === 'POSITIVE' || opt === 'REACTIVE') {
                              handleChange('flag', 'HIGH');
                            } else {
                              handleChange('flag', 'NORMAL');
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                            formData.value === opt
                              ? opt.includes('POS') || opt.includes('REACTIVE')
                                ? 'bg-rose-600 text-white shadow-xs'
                                : 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* CASE 7: NARRATIVE & HISTOPATHOLOGY REPORT */}
            {activeCategory === 'NARRATIVE' && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-slate-700" />
                    <span>Narrative Clinical & Histopathological Report</span>
                  </h4>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRTL ? 'عنوان الفحص النسيجي / السريري:' : 'Report Title / Organ / Specimen:'}
                  </label>
                  <input
                    type="text"
                    value={formData.test_parameter}
                    onChange={(e) => handleChange('test_parameter', e.target.value)}
                    placeholder="e.g. Skin Biopsy Histopathology Report"
                    className="w-full px-3 py-2 border rounded-lg text-sm font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isRTL ? 'التشخيص والتقرير النسيجي الشامل (Clinical Narrative):' : 'Microscopic Description & Diagnostic Impression:'}
                  </label>
                  <textarea
                    rows={4}
                    value={formData.value}
                    onChange={(e) => handleChange('value', e.target.value)}
                    placeholder="Enter gross description, microscopic findings, and pathological diagnosis..."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs leading-relaxed"
                  />
                </div>
              </div>
            )}

            {/* Status, Reviewer & Notes Section */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Workflow Status *
                </label>
                <select
                  value={formData.status}
                  onChange={(e) => handleChange('status', e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white font-medium"
                >
                  {Object.entries(RESULT_STATUSES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('results.reviewedBy')}
                </label>
                <input
                  type="text"
                  value={formData.measured_by}
                  onChange={(e) => handleChange('measured_by', e.target.value)}
                  placeholder="e.g. Lab Operator / Specialist"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('orders.notes')}
                </label>
                <input
                  type="text"
                  value={formData.comment}
                  onChange={(e) => handleChange('comment', e.target.value)}
                  placeholder={t('results.enterAddNotes')}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
            </div>

            {/* Actions Bar */}
            <div className="flex items-center justify-between pt-4 border-t border-slate-200">
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <span>{isRTL ? 'اختصار لوحة المفاتيح: اضغط Enter للتسجيل' : 'Keyboard shortcut: Enter to submit, Esc to cancel'}</span>
              </div>

              <div className="flex items-center gap-3">
                <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  disabled={loading || !formData.result_id || !formData.order_id}
                >
                  {loading
                    ? isRTL
                      ? 'جاري التسجيل...'
                      : 'Recording...'
                    : isRTL
                    ? 'تسجيل النتيجة المخبرية'
                    : 'Save Clinical Result'}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ResultCreateModal;
