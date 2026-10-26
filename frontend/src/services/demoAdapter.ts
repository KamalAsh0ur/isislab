/**
 * ISIS Lab — Interactive Web Demo Client-Side Mock Adapter
 * ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)
 * Developer: Kamal Ashour ([removed])
 *
 * Provides a zero-cloud, 100% in-browser mock engine for Vercel demo deployments.
 * Enables prospective clients to explore ISIS Lab with realistic clinical data.
 */

import { AxiosResponse, InternalAxiosRequestConfig } from 'axios';

export const isDemoMode = (): boolean => {
  if (typeof window === 'undefined') return false;
  if (import.meta.env.VITE_DEMO_MODE === 'true') return true;
  if (window.location.hostname.includes('vercel.app')) return true;
  if (window.location.search.includes('demo=true')) return true;
  if (localStorage.getItem('isislab_demo_mode') === 'true') return true;
  return false;
};

export const setDemoMode = (enabled: boolean): void => {
  if (typeof window !== 'undefined') {
    if (enabled) {
      localStorage.setItem('isislab_demo_mode', 'true');
    } else {
      localStorage.removeItem('isislab_demo_mode');
    }
  }
};

interface DemoDB {
  patients: any[];
  samples: any[];
  orders: any[];
  testDefinitions: any[];
  testProfiles: any[];
  results: any[];
  b2bClients: any[];
  b2bPriceRules: any[];
  b2bTransactions: any[];
  homeVisits: any[];
  expenses: any[];
  inventory: any[];
  analyzers: any[];
  qcRuns: any[];
  qcLots: any[];
}

const STORAGE_KEY = 'isislab_demo_db_v2';

const getInitialDB = (): DemoDB => ({
  patients: [
    {
      id: 1,
      first_name: 'Youssef',
      last_name: 'Ahmed',
      gender: 'MALE',
      date_of_birth: '1988-04-12',
      phone: '01012345678',
      email: 'youssef.ahmed@example.com',
      national_id: '28804120101234',
      address: 'Alexandria, Egypt',
      created_at: '2026-10-10T08:30:00Z',
    },
    {
      id: 2,
      first_name: 'Mariam',
      last_name: 'Hassan',
      gender: 'FEMALE',
      date_of_birth: '1994-11-23',
      phone: '01123456789',
      email: 'mariam.hassan@example.com',
      national_id: '29411230102345',
      address: 'Giza, Egypt',
      created_at: '2026-10-12T09:15:00Z',
    },
    {
      id: 3,
      first_name: 'Ibrahim',
      last_name: 'Mahmoud',
      gender: 'MALE',
      date_of_birth: '1960-07-05',
      phone: '01234567890',
      email: 'ibrahim.m@example.com',
      national_id: '26007050103456',
      address: 'Cairo, Egypt',
      created_at: '2026-10-14T10:00:00Z',
    },
    {
      id: 4,
      first_name: 'Nour',
      last_name: 'El-Din',
      gender: 'MALE',
      date_of_birth: '2021-03-15',
      phone: '[removed]',
      email: 'nour.parents@example.com',
      national_id: '32103150104567',
      address: 'Mansoura, Egypt',
      created_at: '2026-10-15T11:20:00Z',
    },
    {
      id: 5,
      first_name: 'Fatma',
      last_name: 'Ali',
      gender: 'FEMALE',
      date_of_birth: '1975-09-18',
      phone: '01098765432',
      email: 'fatma.ali@example.com',
      national_id: '27509180105678',
      address: 'Tanta, Egypt',
      created_at: '2026-10-16T14:45:00Z',
    },
  ],
  samples: [
    {
      id: 1,
      sample_id: 'SMP-20261017-0001',
      patient_id: '1',
      patient_name: 'Youssef Ahmed',
      type: 'WHOLE_BLOOD',
      status: 'COMPLETED',
      collection_date: '2026-10-17T08:00:00Z',
      registration_date: 1792224000,
      updated_at: 1792224000,
      container_type: 'EDTA (Purple)',
      notes: 'Routine CBC evaluation',
    },
    {
      id: 2,
      sample_id: 'SMP-20261017-0002',
      patient_id: '2',
      patient_name: 'Mariam Hassan',
      type: 'SERUM',
      status: 'PROCESSING',
      collection_date: '2026-10-17T08:30:00Z',
      registration_date: 1792225800,
      updated_at: 1792225800,
      container_type: 'SST (Yellow)',
      notes: 'Fasting 12 hours prior to collection',
    },
    {
      id: 3,
      sample_id: 'SMP-20261017-0003',
      patient_id: '3',
      patient_name: 'Ibrahim Mahmoud',
      type: 'PLASMA',
      status: 'RECEIVED',
      collection_date: '2026-10-17T09:00:00Z',
      registration_date: 1792227600,
      updated_at: 1792227600,
      container_type: 'Citrate (Light Blue)',
      notes: 'Pre-operative coagulation study',
    },
    {
      id: 4,
      sample_id: 'SMP-20261017-0004',
      patient_id: '4',
      patient_name: 'Nour El-Din',
      type: 'WHOLE_BLOOD',
      status: 'COLLECTED',
      collection_date: '2026-10-17T09:30:00Z',
      registration_date: 1792229400,
      updated_at: 1792229400,
      container_type: 'EDTA (Purple)',
      notes: 'Pediatric microtainer collection',
    },
  ],
  orders: [
    {
      id: 1,
      order_id: 'ORD-20261017-0001',
      patient_id: 1,
      sample_id: 'SMP-20261017-0001',
      test_type: 'Complete Blood Count (CBC)',
      test_definition_id: 1,
      status: 'COMPLETED',
      priority: 'NORMAL',
      price: 150.0,
      discount_amount: 0.0,
      net_price: 150.0,
      requested_date: 1792224600,
      created_at: '2026-10-17T08:10:00Z',
    },
    {
      id: 2,
      order_id: 'ORD-20261017-0002',
      patient_id: 2,
      sample_id: 'SMP-20261017-0002',
      test_type: 'Comprehensive Metabolic Panel',
      test_definition_id: 2,
      status: 'PROCESSING',
      priority: 'URGENT',
      price: 350.0,
      discount_amount: 35.0,
      net_price: 315.0,
      b2b_client_id: 1,
      b2b_commission_amount: 35.0,
      requested_date: 1792226700,
      created_at: '2026-10-17T08:45:00Z',
    },
    {
      id: 3,
      order_id: 'ORD-20261017-0003',
      patient_id: 3,
      sample_id: 'SMP-20261017-0003',
      test_type: 'Coagulation Profile (PT/INR)',
      test_definition_id: 3,
      status: 'PENDING',
      priority: 'NORMAL',
      price: 200.0,
      discount_amount: 0.0,
      net_price: 200.0,
      b2b_client_id: 2,
      b2b_commission_amount: 30.0,
      requested_date: 1792228500,
      created_at: '2026-10-17T09:15:00Z',
    },
  ],
  testDefinitions: [
    { id: 1, test_code: 'CBC', name_en: 'Complete Blood Count', name_ar: 'صورة دم كاملة', department: 'HEMATOLOGY', container: 'EDTA', price: 150.0 },
    { id: 2, test_code: 'CMP', name_en: 'Comprehensive Metabolic Panel', name_ar: 'وظائف كبد وكلى وسكر', department: 'BIOCHEMISTRY', container: 'SST', price: 350.0 },
    { id: 3, test_code: 'PT_INR', name_en: 'Prothrombin Time (PT/INR)', name_ar: 'زمن ونسبة السيولة', department: 'COAGULATION', container: 'Citrate', price: 200.0 },
    { id: 4, test_code: 'GLU_FAST', name_en: 'Fasting Blood Glucose', name_ar: 'سكر صائم', department: 'BIOCHEMISTRY', container: 'Fluoride', price: 70.0 },
    { id: 5, test_code: 'LIPID', name_en: 'Lipid Profile', name_ar: 'دهون كاملة', department: 'BIOCHEMISTRY', container: 'SST', price: 220.0 },
    { id: 6, test_code: 'URINE', name_en: 'Routine Urinalysis', name_ar: 'تحليل بول كامل', department: 'CLINICAL_PATHOLOGY', container: 'Container', price: 60.0 },
  ],
  testProfiles: [
    { id: 1, code: 'PROF_LIVER', name_en: 'Liver Function Tests', name_ar: 'وظائف كبد كاملة', price: 280.0 },
    { id: 2, code: 'PROF_KIDNEY', name_en: 'Renal Function Tests', name_ar: 'وظائف كلى كاملة', price: 190.0 },
  ],
  results: [
    { id: 1, order_id: 1, sample_id: 1, test_parameter: 'WBC', value: 7.4, unit: '10^3/uL', ref_low: 4.0, ref_high: 10.0, flag: 'N', status: 'VALIDATED' },
    { id: 2, order_id: 1, sample_id: 1, test_parameter: 'RBC', value: 4.85, unit: '10^6/uL', ref_low: 4.5, ref_high: 5.9, flag: 'N', status: 'VALIDATED' },
    { id: 3, order_id: 1, sample_id: 1, test_parameter: 'Hemoglobin (HGB)', value: 14.5, unit: 'g/dL', ref_low: 13.0, ref_high: 17.5, flag: 'N', status: 'VALIDATED' },
    { id: 4, order_id: 1, sample_id: 1, test_parameter: 'Platelets (PLT)', value: 265, unit: '10^3/uL', ref_low: 150, ref_high: 450, flag: 'N', status: 'VALIDATED' },
    { id: 5, order_id: 2, sample_id: 2, test_parameter: 'Fasting Blood Glucose', value: 165, unit: 'mg/dL', ref_low: 70, ref_high: 99, flag: 'H', status: 'PENDING' },
    { id: 6, order_id: 2, sample_id: 2, test_parameter: 'Serum Creatinine', value: 1.1, unit: 'mg/dL', ref_low: 0.7, ref_high: 1.3, flag: 'N', status: 'PENDING' },
    { id: 7, order_id: 2, sample_id: 2, test_parameter: 'SGPT (ALT)', value: 68, unit: 'U/L', ref_low: 7, ref_high: 56, flag: 'H', status: 'PENDING' },
  ],
  b2bClients: [
    {
      id: 1,
      name: 'Al-Salam Specialized Hospital',
      code: 'HOSP-01',
      type: 'HOSPITAL',
      contact_person: 'Dr. Ahmed Mansour',
      phone: '01001234567',
      email: 'lims@alsalam-hospital.com',
      default_discount_pct: 20.0,
      balance: 14500.0,
      credit_limit: 50000.0,
      payment_terms_days: 30,
      status: 'ACTIVE',
      created_at: '2026-10-01T08:00:00Z',
    },
    {
      id: 2,
      name: 'Dr. Tarek El-Bahr Clinic',
      code: 'DOC-01',
      type: 'DOCTOR',
      contact_person: 'Dr. Tarek El-Bahr',
      phone: '01112345678',
      email: 'drtarek@clinic.com',
      default_discount_pct: 10.0,
      referral_commission_pct: 15.0,
      balance: 3200.0,
      status: 'ACTIVE',
      created_at: '2026-10-05T09:00:00Z',
    },
    {
      id: 3,
      name: 'Nile Home Visiting Phlebotomy',
      code: 'HV-01',
      type: 'HOME_VISITING',
      contact_person: 'Sister Salma',
      phone: '01223456789',
      default_discount_pct: 5.0,
      balance: 0.0,
      status: 'ACTIVE',
      created_at: '2026-10-08T10:00:00Z',
    },
    {
      id: 4,
      name: 'Cairo Central Reference Lab',
      code: 'LAB-01',
      type: 'LAB_PARTNER',
      contact_person: 'Dr. Mona Fikry',
      phone: '01551234567',
      balance: -5400.0,
      status: 'ACTIVE',
      created_at: '2026-10-11T11:00:00Z',
    },
  ],
  b2bPriceRules: [
    { id: 1, client_id: 1, test_definition_id: 1, price_override: 90.0, is_active: true },
    { id: 2, client_id: 1, test_definition_id: 2, price_override: 260.0, is_active: true },
  ],
  b2bTransactions: [
    { id: 1, client_id: 1, transaction_type: 'INVOICE', amount: 4500.0, balance_after: 14500.0, description: 'Batch claims invoice for period Oct 01-15', created_at: '2026-10-15T12:00:00Z' },
    { id: 2, client_id: 1, transaction_type: 'PAYMENT', amount: 10000.0, balance_after: 10000.0, description: 'Bank transfer payment received', created_at: '2026-10-10T14:30:00Z' },
  ],
  homeVisits: [
    {
      id: 1,
      patient_id: 5,
      phlebotomist_name: 'Ahmed Said (Lead Phlebotomist)',
      scheduled_date: '2026-10-18',
      scheduled_time_slot: '09:00 - 10:00 AM',
      address: 'Villa 14, Lotus District, New Cairo',
      patient_phone: '01098765432',
      status: 'CONFIRMED',
      visit_fee: 150.0,
      notes: 'Elderly patient, fasting blood glucose and lipid panel',
    },
  ],
  expenses: [
    { id: 1, description: 'Mindray Hematology Reagent Kit (Diluent & Lyse)', amount: 3200.0, category: 'REAGENTS', date: '2026-10-15', vendor: 'Medical Supplies Corp' },
    { id: 2, description: 'Vacutainer Blood Collection Tubes (500 units EDTA + SST)', amount: 1250.0, category: 'CONSUMABLES', date: '2026-10-16', vendor: 'BD Egypt' },
    { id: 3, description: 'Laboratory Facility Monthly Rent', amount: 12000.0, category: 'OVERHEAD', date: '2026-10-01', vendor: 'Property Management' },
    { id: 4, description: 'Autoclave & Centrifuge Calibration Maintenance', amount: 1800.0, category: 'MAINTENANCE', date: '2026-10-08', vendor: 'BioTech Services' },
  ],
  inventory: [
    { id: 1, name: 'Vacutainer EDTA K3 3ml (Purple)', batch_number: 'EDTA-2026-A', quantity: 450, reorder_level: 100, unit: 'Tube', status: 'IN_STOCK' },
    { id: 2, name: 'Vacutainer Serum Clot Activator SST 5ml (Yellow)', batch_number: 'SST-2026-C', quantity: 380, reorder_level: 100, unit: 'Tube', status: 'IN_STOCK' },
    { id: 3, name: 'Vacutainer Sodium Citrate 3.2% 2.7ml (Light Blue)', batch_number: 'CIT-2026-B', quantity: 180, reorder_level: 50, unit: 'Tube', status: 'IN_STOCK' },
    { id: 4, name: 'Vacutainer Sodium Fluoride 2ml (Gray)', batch_number: 'FLU-2026-F', quantity: 210, reorder_level: 50, unit: 'Tube', status: 'IN_STOCK' },
    { id: 5, name: 'Universal Sterile Specimen Container 60ml', batch_number: 'CNT-2026-U', quantity: 500, reorder_level: 150, unit: 'Piece', status: 'IN_STOCK' },
  ],
  analyzers: [
    { id: 1, name: 'Mindray BC-5000', model: 'BC-5000', protocol: 'ASTM_1394', connection_type: 'TCPIP', host: '127.0.0.1', port: 5100, status: 'CONNECTED', enabled: true },
    { id: 2, name: 'Sysmex XP-300', model: 'XP-300', protocol: 'ASTM_1394', connection_type: 'SERIAL', serial_port: 'COM3', baud_rate: 9600, status: 'CONNECTED', enabled: true },
    { id: 3, name: 'Dirui CS-T240', model: 'CS-T240', protocol: 'HL7_V2', connection_type: 'TCPIP', host: '127.0.0.1', port: 5101, status: 'CONNECTED', enabled: true },
  ],
  qcRuns: [
    { id: 1, lot_id: 1, analyte: 'WBC', value: 7.2, z_score: 0.4, status: 'ACCEPTED', run_date: '2026-10-17T07:30:00Z' },
    { id: 2, lot_id: 1, analyte: 'RBC', value: 4.8, z_score: 0.1, status: 'ACCEPTED', run_date: '2026-10-17T07:31:00Z' },
    { id: 3, lot_id: 1, analyte: 'HGB', value: 14.1, z_score: -0.2, status: 'ACCEPTED', run_date: '2026-10-17T07:32:00Z' },
  ],
  qcLots: [
    { id: 1, control_name: 'Sysmex Hematology Control Level 1 (Normal)', lot_number: 'QC-HGB-NORMAL-2026', mean_value: 7.0, standard_deviation: 0.5, expiration_date: '2027-01-01' },
    { id: 2, control_name: 'Sysmex Hematology Control Level 2 (High)', lot_number: 'QC-HGB-HIGH-2026', mean_value: 16.5, standard_deviation: 0.8, expiration_date: '2027-01-01' },
  ],
});

export const loadDemoDB = (): DemoDB => {
  if (typeof window === 'undefined') return getInitialDB();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const initial = getInitialDB();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
  try {
    return JSON.parse(raw);
  } catch {
    const initial = getInitialDB();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }
};

export const saveDemoDB = (db: DemoDB): void => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }
};

export const resetDemoDB = (): void => {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(getInitialDB()));
  }
};

export const handleDemoRequest = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  const method = (config.method || 'get').toLowerCase();
  const url = (config.url || '').replace(/^(\/?api\/v1)+/, '') || '/';
  const db = loadDemoDB();

  // Helper response builder
  const res = (data: any, status = 200): AxiosResponse => ({
    data,
    status,
    statusText: 'OK',
    headers: {},
    config,
  });

  // Simulated 60ms micro-latency for smooth UI feedback
  await new Promise((r) => setTimeout(r, 60));

  // --- 1. System & Health ---
  if (url === '/health') {
    return res({
      name: 'ISIS Lab Diagnostic LIMS Engine (Interactive Web Demo)',
      service: 'isislab-lims-demo',
      status: 'ok',
      vendor: 'ISIS Lab maintainers',
      version: '1.1.0',
      website: 'https://github.com/KamalAsh0ur/isislab',
    });
  }

  if (url.includes('/system/license')) {
    return res({
      product: 'ISIS-LAB',
      license_id: 'DEMO-2026-CLOUD-SHOWCASE',
      edition: 'ENTERPRISE',
      customer_id: 'CUST-DEMO-001',
      customer_name: 'Alexandria Specialized Clinical Laboratories (Cloud Demo)',
      issued_at: Math.floor(Date.now() / 1000) - 86400,
      maintenance_end: Math.floor(Date.now() / 1000) + 315360000,
      max_workstations: 50,
      device_id: 'DEMO-HWID-VERCEL-2026',
      features: ['LIS_ASTM', 'WESTGARD_QC', 'B2B_PORTAL', 'ZPL_BARCODE', 'ACCOUNTING'],
      status: 'VALID',
      status_message: 'License verified successfully. Edition: ENTERPRISE',
      is_valid: true,
      perpetual: true,
      plan: 'lifetime',
      hwid: 'DEMO-HWID-VERCEL-2026',
      developer: {
        name: 'Kamal Ashour',
        company: 'ISIS Lab maintainers',
        phone: '[removed]',
        whatsapp: '[removed]',
        website: 'https://github.com/KamalAsh0ur/isislab',
      },
    });
  }

  if (url.includes('/system/integrity')) {
    return res({
      data: {
        healthy: true,
        database_path: 'In-Memory Web Client Database',
        message: 'PRAGMA integrity_check: ok. System operational in interactive showcase mode.',
      },
    });
  }

  if (url.includes('/system/data-dir')) {
    return res({
      data_dir: 'Browser Local Storage Sandbox',
      total_bytes: 53687091200,
      free_bytes: 42949672960,
    });
  }

  // --- 2. Authentication ---
  if (url.includes('/auth/login') && method === 'post') {
    return res({
      token: 'demo-signed-jwt-token-isislab-v1.1.0-ISIS Lab maintainers',
      expiresIn: 86400,
      user: {
        id: 1,
        username: 'admin',
        role: 'Administrator',
        full_name: 'Dr. Kamal Ashour',
        clinical_title: 'Consultant Clinical Pathologist',
        can_sign_clinical_reports: true,
        must_change_password: false,
        avatar: '',
      },
    });
  }

  if (url.includes('/users/me')) {
    return res({
      data: {
        id: 1,
        username: 'admin',
        role: 'Administrator',
        full_name: 'Dr. Kamal Ashour',
        clinical_title: 'Consultant Clinical Pathologist',
        can_sign_clinical_reports: true,
        active: true,
      },
    });
  }

  // --- 3. Dashboard Stats ---
  if (url.includes('/stats')) {
    return res({
      samples: { entity_type: 'samples', total: db.samples.length, by_status: [{ status: 'COMPLETED', count: 1 }, { status: 'PROCESSING', count: 1 }, { status: 'RECEIVED', count: 1 }] },
      orders: { entity_type: 'orders', total: db.orders.length, by_status: [{ status: 'COMPLETED', count: 1 }, { status: 'PROCESSING', count: 1 }, { status: 'PENDING', count: 1 }] },
      results: { entity_type: 'results', total: db.results.length, by_status: [{ status: 'VALIDATED', count: 4 }, { status: 'PENDING', count: 3 }] },
      critical_count: 0,
      low_stock_count: 0,
    });
  }

  // --- 4. Barcode Generation ---
  if (url.includes('/samples/generate-barcode')) {
    const rnd = Math.floor(1000 + Math.random() * 9000);
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return res({
      data: { barcode: `SMP-${today}-${rnd}` },
      barcode: `SMP-${today}-${rnd}`,
    });
  }

  // --- 5. Patients CRUD ---
  if (url.startsWith('/patients')) {
    if (method === 'get') {
      return res({ data: db.patients, total: db.patients.length, patients: db.patients });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newPatient = { ...body, id: db.patients.length + 1, created_at: new Date().toISOString() };
      db.patients.unshift(newPatient);
      saveDemoDB(db);
      return res({ data: newPatient }, 201);
    }
  }

  // --- 6. Samples CRUD ---
  if (url.startsWith('/samples')) {
    if (method === 'get') {
      return res({ data: db.samples, total: db.samples.length, samples: db.samples });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newSample = { ...body, id: db.samples.length + 1, collection_date: new Date().toISOString() };
      db.samples.unshift(newSample);
      saveDemoDB(db);
      return res({ data: newSample }, 201);
    }
  }

  // --- 7. Orders CRUD ---
  if (url.startsWith('/orders')) {
    if (method === 'get') {
      return res({ data: db.orders, total: db.orders.length, orders: db.orders });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newOrder = {
        ...body,
        id: db.orders.length + 1,
        order_id: `ORD-20261017-${String(db.orders.length + 1).padStart(4, '0')}`,
        status: 'PENDING',
        created_at: new Date().toISOString(),
      };
      db.orders.unshift(newOrder);
      saveDemoDB(db);
      return res({ data: newOrder }, 201);
    }
  }

  // --- 8. Test Definitions & Profiles ---
  if (url.includes('/test-definitions') || url.includes('/catalog/tests')) {
    return res({ data: db.testDefinitions, total: db.testDefinitions.length, items: db.testDefinitions });
  }

  if (url.includes('/test-profiles') || url.includes('/catalog/profiles')) {
    return res({ data: db.testProfiles, total: db.testProfiles.length, items: db.testProfiles });
  }

  // --- 9. Results CRUD ---
  if (url.startsWith('/results')) {
    if (method === 'get') {
      return res({ data: db.results, total: db.results.length, results: db.results });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newResult = { ...body, id: db.results.length + 1, status: 'VALIDATED' };
      db.results.push(newResult);
      saveDemoDB(db);
      return res({ data: newResult }, 201);
    }
  }

  // --- 10. B2B Management ---
  if (url.includes('/b2b/calculate-pricing') && method === 'post') {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    const clientId = body?.client_id;
    const testDefId = body?.test_definition_id;
    const catalogPrice = body?.catalog_price || 150.0;

    let finalPrice = catalogPrice;
    let ruleApplied = 'STANDARD_CATALOG';
    let discountPct = 0;
    let commissionAmount = 0;

    const rule = db.b2bPriceRules.find((r) => r.client_id === clientId && r.test_definition_id === testDefId);
    const client = db.b2bClients.find((c) => c.id === clientId);

    if (rule && rule.is_active) {
      finalPrice = rule.price_override;
      ruleApplied = 'CLIENT_OVERRIDE';
    } else if (client && client.default_discount_pct > 0) {
      discountPct = client.default_discount_pct;
      finalPrice = Math.round(catalogPrice * (1 - discountPct / 100) * 100) / 100;
      ruleApplied = 'DEFAULT_DISCOUNT';
    }

    if (client && client.type === 'DOCTOR' && client.referral_commission_pct > 0) {
      commissionAmount = Math.round(finalPrice * (client.referral_commission_pct / 100) * 100) / 100;
    }

    return res({
      data: {
        catalog_price: catalogPrice,
        final_price: finalPrice,
        discount_percentage: discountPct,
        rule_applied: ruleApplied,
        commission_amount: commissionAmount,
      },
    });
  }

  if (url.includes('/b2b/home-visits')) {
    if (method === 'get') {
      return res({ data: db.homeVisits });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newVisit = { ...body, id: db.homeVisits.length + 1, status: 'CONFIRMED' };
      db.homeVisits.push(newVisit);
      saveDemoDB(db);
      return res({ data: newVisit }, 201);
    }
  }

  if (url.includes('/b2b/clients')) {
    const matchRule = url.match(/\/b2b\/clients\/(\d+)\/price-rules/);
    if (matchRule) {
      const clientId = parseInt(matchRule[1], 10);
      const rules = db.b2bPriceRules.filter((r) => r.client_id === clientId);
      return res({ data: rules });
    }

    const matchTx = url.match(/\/b2b\/clients\/(\d+)\/transactions/);
    if (matchTx) {
      const clientId = parseInt(matchTx[1], 10);
      const txs = db.b2bTransactions.filter((t) => t.client_id === clientId);
      return res({ data: txs });
    }

    const matchStatement = url.match(/\/b2b\/clients\/(\d+)\/statement/);
    if (matchStatement) {
      const clientId = parseInt(matchStatement[1], 10);
      const client = db.b2bClients.find((c) => c.id === clientId);
      const txs = db.b2bTransactions.filter((t) => t.client_id === clientId);
      return res({
        data: {
          client,
          statement_period: 'Oct 01, 2026 – Oct 31, 2026',
          opening_balance: 0.0,
          total_invoiced: 14500.0,
          total_paid: 0.0,
          current_balance: client ? client.balance : 14500.0,
          transactions: txs,
        },
      });
    }

    if (method === 'get') {
      return res({ data: db.b2bClients });
    }

    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newClient = { ...body, id: db.b2bClients.length + 1, balance: 0.0, status: 'ACTIVE' };
      db.b2bClients.push(newClient);
      saveDemoDB(db);
      return res({ data: newClient }, 201);
    }
  }

  // --- 11. Finance & Expenses ---
  if (url.includes('/finance/expenses')) {
    if (method === 'get') {
      return res({ data: db.expenses });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newExp = { ...body, id: db.expenses.length + 1 };
      db.expenses.unshift(newExp);
      saveDemoDB(db);
      return res({ data: newExp }, 201);
    }
  }

  if (url.includes('/finance/report')) {
    const totalExp = db.expenses.reduce((s, e) => s + (e.amount || 0), 0);
    const totalRev = db.orders.reduce((s, o) => s + (o.net_price || 0), 0) + 14500.0;
    return res({
      data: {
        total_revenue: totalRev,
        total_expenses: totalExp,
        net_profit: totalRev - totalExp,
        expense_by_category: [
          { category: 'REAGENTS', amount: 3200.0 },
          { category: 'CONSUMABLES', amount: 1250.0 },
          { category: 'OVERHEAD', amount: 12000.0 },
          { category: 'MAINTENANCE', amount: 1800.0 },
        ],
      },
    });
  }

  // --- 12. Quality Control & Analyzers ---
  if (url.includes('/qc/runs')) {
    return res({ data: db.qcRuns });
  }

  if (url.includes('/qc/lots')) {
    return res({ data: db.qcLots });
  }

  if (url.includes('/analyzers')) {
    return res({ data: db.analyzers });
  }

  if (url.includes('/inventory')) {
    return res({ data: db.inventory });
  }

  // Default fallback for any other GET/POST endpoint
  return res({ data: [], message: 'Success (Demo Simulation Engine)' });
};
