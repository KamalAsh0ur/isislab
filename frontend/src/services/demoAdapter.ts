/**
 * ISIS Lab — Interactive Web Demo Client-Side Mock Adapter (Comprehensive Showcase)
 * ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)
 * Developer: ISIS Lab maintainers (+200000000000)
 *
 * Provides a zero-cloud, 100% in-browser mock engine for Vercel demo deployments.
 * Enables prospective clients to explore all ISIS Lab features with realistic clinical data.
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
  interpretations: Record<string, any>;
  templates: any[];
  invoices: any[];
  referralLabs: any[];
  sampleReferrals: any[];
  b2bClients: any[];
  b2bPriceRules: any[];
  b2bTransactions: any[];
  homeVisits: any[];
  expenses: any[];
  inventory: any[];
  analyzers: any[];
  analyzerInbox: any[];
  qcRuns: any[];
  qcLots: any[];
  auditLogs: any[];
}

const STORAGE_KEY = 'isislab_demo_db_v3';

const getInitialDB = (): DemoDB => ({
  patients: [
    {
      id: 1,
      mrn: 'MRN-2026-0001',
      first_name: 'Youssef',
      last_name: 'Ahmed',
      name_en: 'Youssef Ahmed',
      name_ar: 'يوسف أحمد عبد الرحمن',
      gender: 'MALE',
      date_of_birth: '1988-04-12',
      phone: '01012345678',
      email: 'youssef.ahmed@example.com',
      national_id: '28804120101234',
      address: 'Alexandria, Egypt',
      blood_group: 'A_POSITIVE',
      notes: 'Annual pre-employment checkup. No chronic illness reported.',
      created_at: '2026-10-10T08:30:00Z',
    },
    {
      id: 2,
      mrn: 'MRN-2026-0002',
      first_name: 'Mariam',
      last_name: 'Hassan',
      name_en: 'Mariam Hassan',
      name_ar: 'مريم حسن الخولي',
      gender: 'FEMALE',
      date_of_birth: '1994-11-23',
      phone: '01123456789',
      email: 'mariam.hassan@example.com',
      national_id: '29411230102345',
      address: 'Giza, Egypt',
      blood_group: 'O_POSITIVE',
      notes: 'Second trimester gestational monitoring; family history of diabetes.',
      created_at: '2026-10-12T09:15:00Z',
    },
    {
      id: 3,
      mrn: 'MRN-2026-0003',
      first_name: 'Ibrahim',
      last_name: 'Mahmoud',
      name_en: 'Ibrahim Mahmoud',
      name_ar: 'إبراهيم محمود السعدني',
      gender: 'MALE',
      date_of_birth: '1960-07-05',
      phone: '01234567890',
      email: 'ibrahim.m@example.com',
      national_id: '26007050103456',
      address: 'Cairo, Egypt',
      blood_group: 'B_POSITIVE',
      notes: 'Post-CABG cardiac patient on Warfarin therapy. Routine PT/INR monitoring.',
      created_at: '2026-10-14T10:00:00Z',
    },
    {
      id: 4,
      mrn: 'MRN-2026-0004',
      first_name: 'Nour',
      last_name: 'El-Din',
      name_en: 'Nour El-Din Tarek',
      name_ar: 'نور الدين طارق شلبي',
      gender: 'MALE',
      date_of_birth: '2021-03-15',
      phone: '00000000000',
      email: 'nour.parents@example.com',
      national_id: '32103150104567',
      address: 'Mansoura, Egypt',
      blood_group: 'O_NEGATIVE',
      notes: 'Pediatric patient with acute fever and sore throat; CBC and CRP requested.',
      created_at: '2026-10-15T11:20:00Z',
    },
    {
      id: 5,
      mrn: 'MRN-2026-0005',
      first_name: 'Fatma',
      last_name: 'Ali',
      name_en: 'Fatma Ali',
      name_ar: 'فاطمة علي الدسوقي',
      gender: 'FEMALE',
      date_of_birth: '1975-09-18',
      phone: '01098765432',
      email: 'fatma.ali@example.com',
      national_id: '27509180105678',
      address: 'Tanta, Egypt',
      blood_group: 'AB_POSITIVE',
      notes: 'Longstanding Type 2 Diabetes Mellitus; quarterly HbA1c & nephropathy panel.',
      created_at: '2026-10-16T14:45:00Z',
    },
    {
      id: 6,
      mrn: 'MRN-2026-0006',
      first_name: 'Mahmoud',
      last_name: 'Abdel-Rahman',
      name_en: 'Mahmoud Abdel-Rahman',
      name_ar: 'محمود عبد الرحمن فهمي',
      gender: 'MALE',
      date_of_birth: '1982-01-30',
      phone: '01065432109',
      email: 'm.abdelrahman@example.com',
      national_id: '28201300106789',
      address: 'Aswan, Egypt',
      blood_group: 'A_NEGATIVE',
      notes: 'Hypertension and borderline renal function. Salt-restricted diet.',
      created_at: '2026-10-16T16:00:00Z',
    },
    {
      id: 7,
      mrn: 'MRN-2026-0007',
      first_name: 'Sara',
      last_name: 'Mostafa',
      name_en: 'Sara Mostafa',
      name_ar: 'سارة مصطفى كمال',
      gender: 'FEMALE',
      date_of_birth: '1998-06-14',
      phone: '01154321098',
      email: 'sara.m@example.com',
      national_id: '29806140107890',
      address: 'Port Said, Egypt',
      blood_group: 'O_POSITIVE',
      notes: 'Chronic fatigue and pallor; suspected microcytic iron deficiency anemia.',
      created_at: '2026-10-17T08:15:00Z',
    },
    {
      id: 8,
      mrn: 'MRN-2026-0008',
      first_name: 'Khaled',
      last_name: 'El-Sayed',
      name_en: 'Khaled El-Sayed',
      name_ar: 'خالد السيد النجار',
      gender: 'MALE',
      date_of_birth: '1967-12-03',
      phone: '01243210987',
      email: 'khaled.elsayed@example.com',
      national_id: '26712030108901',
      address: 'Suez, Egypt',
      blood_group: 'B_NEGATIVE',
      notes: 'Post-HCV treatment follow-up. Monitoring liver enzymes ALT/AST.',
      created_at: '2026-10-17T09:00:00Z',
    },
    {
      id: 9,
      mrn: 'MRN-2026-0009',
      first_name: 'Laila',
      last_name: 'Sherif',
      name_en: 'Laila Sherif',
      name_ar: 'ليلى شريف البدري',
      gender: 'FEMALE',
      date_of_birth: '1991-08-25',
      phone: '01032109876',
      email: 'laila.s@example.com',
      national_id: '29108250109012',
      address: 'Cairo, Egypt',
      blood_group: 'A_POSITIVE',
      notes: 'Unexplained weight changes and fatigue; comprehensive thyroid panel.',
      created_at: '2026-10-17T09:30:00Z',
    },
    {
      id: 10,
      mrn: 'MRN-2026-0010',
      first_name: 'Omar',
      last_name: 'Farouk',
      name_en: 'Omar Farouk',
      name_ar: 'عمر فاروق الباز',
      gender: 'MALE',
      date_of_birth: '1955-05-19',
      phone: '01221098765',
      email: 'omar.farouk@example.com',
      national_id: '25505190101234',
      address: 'Alexandria, Egypt',
      blood_group: 'O_POSITIVE',
      notes: 'CKD Stage 3. Emergent potassium and electrolytes STAT order.',
      created_at: '2026-10-17T10:00:00Z',
    },
    {
      id: 11,
      mrn: 'MRN-2026-0011',
      first_name: 'Zeinab',
      last_name: 'Kamel',
      name_en: 'Zeinab Kamel',
      name_ar: 'زينب كامل عثمان',
      gender: 'FEMALE',
      date_of_birth: '1964-10-11',
      phone: '01110987654',
      email: 'zeinab.kamel@example.com',
      national_id: '26410110102345',
      address: 'Damanhour, Egypt',
      blood_group: 'B_POSITIVE',
      notes: 'Post-cholecystectomy monitoring for acute phase reactants and infection.',
      created_at: '2026-10-17T10:30:00Z',
    },
    {
      id: 12,
      mrn: 'MRN-2026-0012',
      first_name: 'Adam',
      last_name: 'Tarek',
      name_en: 'Adam Tarek',
      name_ar: 'آدم طارق رضوان',
      gender: 'MALE',
      date_of_birth: '2026-02-10',
      phone: '00000000000',
      email: 'adam.parents@example.com',
      national_id: '32602100103456',
      address: 'Cairo, Egypt',
      blood_group: 'A_POSITIVE',
      notes: 'Infant 8-month developmental checkup. Capillary blood micro-sampling.',
      created_at: '2026-10-17T11:00:00Z',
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
      notes: 'Routine CBC evaluation • Mindray BC-5000',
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
      notes: 'Fasting 12 hours prior to collection • Dirui CS-T240',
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
      notes: 'Warfarin therapy monitoring • Stago Compact Max',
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
      notes: 'Pediatric microtainer collection • Capillary draw',
    },
    {
      id: 5,
      sample_id: 'SMP-20261017-0005',
      patient_id: '5',
      patient_name: 'Fatma Ali',
      type: 'SERUM',
      status: 'VALIDATED',
      collection_date: '2026-10-17T08:45:00Z',
      registration_date: 1792226700,
      updated_at: 1792226700,
      container_type: 'Fluoride (Gray)',
      notes: 'Fasting blood glucose verification',
    },
    {
      id: 6,
      sample_id: 'SMP-20261017-0006',
      patient_id: '5',
      patient_name: 'Fatma Ali',
      type: 'WHOLE_BLOOD',
      status: 'VALIDATED',
      collection_date: '2026-10-17T08:45:00Z',
      registration_date: 1792226700,
      updated_at: 1792226700,
      container_type: 'EDTA (Purple)',
      notes: 'HbA1c HPLC automated analysis',
    },
    {
      id: 7,
      sample_id: 'SMP-20261017-0007',
      patient_id: '6',
      patient_name: 'Mahmoud Abdel-Rahman',
      type: 'SERUM',
      status: 'ANALYZED',
      collection_date: '2026-10-17T09:10:00Z',
      registration_date: 1792228200,
      updated_at: 1792228200,
      container_type: 'SST (Yellow)',
      notes: 'Renal panel & Uric acid evaluation',
    },
    {
      id: 8,
      sample_id: 'SMP-20261017-0008',
      patient_id: '7',
      patient_name: 'Sara Mostafa',
      type: 'SERUM',
      status: 'IN_ANALYSIS',
      collection_date: '2026-10-17T09:40:00Z',
      registration_date: 1792230000,
      updated_at: 1792230000,
      container_type: 'SST (Yellow)',
      notes: 'Serum Ferritin chemiluminescence assay',
    },
    {
      id: 9,
      sample_id: 'SMP-20261017-0009',
      patient_id: '8',
      patient_name: 'Khaled El-Sayed',
      type: 'SERUM',
      status: 'COMPLETED',
      collection_date: '2026-10-17T08:15:00Z',
      registration_date: 1792224900,
      updated_at: 1792224900,
      container_type: 'SST (Yellow)',
      notes: 'Liver function panel ALT/AST/ALP',
    },
    {
      id: 10,
      sample_id: 'SMP-20261017-0010',
      patient_id: '9',
      patient_name: 'Laila Sherif',
      type: 'SERUM',
      status: 'COMPLETED',
      collection_date: '2026-10-17T08:20:00Z',
      registration_date: 1792225200,
      updated_at: 1792225200,
      container_type: 'SST (Yellow)',
      notes: 'Thyroid profile TSH/FT3/FT4 assay',
    },
    {
      id: 11,
      sample_id: 'SMP-20261017-0011',
      patient_id: '10',
      patient_name: 'Omar Farouk',
      type: 'PLASMA',
      status: 'PROCESSING',
      collection_date: '2026-10-17T10:15:00Z',
      registration_date: 1792232100,
      updated_at: 1792232100,
      container_type: 'Heparin (Green)',
      notes: 'CRITICAL STAT Electrolytes order',
    },
    {
      id: 12,
      sample_id: 'SMP-20261017-0012',
      patient_id: '11',
      patient_name: 'Zeinab Kamel',
      type: 'WHOLE_BLOOD',
      status: 'RECEIVED',
      collection_date: '2026-10-17T10:45:00Z',
      registration_date: 1792233900,
      updated_at: 1792233900,
      container_type: 'EDTA (Purple)',
      notes: 'Post-op ESR & Complete Blood Count',
    },
    {
      id: 13,
      sample_id: 'SMP-20261017-0013',
      patient_id: '1',
      patient_name: 'Youssef Ahmed',
      type: 'URINE',
      status: 'COMPLETED',
      collection_date: '2026-10-17T08:05:00Z',
      registration_date: 1792224300,
      updated_at: 1792224300,
      container_type: 'Container',
      notes: 'Midstream clean catch urine analysis',
    },
    {
      id: 14,
      sample_id: 'SMP-20261017-0014',
      patient_id: '4',
      patient_name: 'Nour El-Din',
      type: 'STOOL',
      status: 'PROCESSING',
      collection_date: '2026-10-17T09:35:00Z',
      registration_date: 1792229700,
      updated_at: 1792229700,
      container_type: 'Container',
      notes: 'Physical & microscopic stool examination',
    },
    {
      id: 15,
      sample_id: 'SMP-20261017-0015',
      patient_id: '3',
      patient_name: 'Ibrahim Mahmoud',
      type: 'SERUM',
      status: 'REGISTERED',
      collection_date: '2026-10-17T09:05:00Z',
      registration_date: 1792227900,
      updated_at: 1792227900,
      container_type: 'SST (Yellow)',
      notes: 'Lipid panel fractionated cholesterol',
    },
    {
      id: 16,
      sample_id: 'SMP-20261017-0016',
      patient_id: '12',
      patient_name: 'Adam Tarek',
      type: 'WHOLE_BLOOD',
      status: 'REGISTERED',
      collection_date: '2026-10-17T11:05:00Z',
      registration_date: 1792235100,
      updated_at: 1792235100,
      container_type: 'EDTA (Purple)',
      notes: 'Infant capillary blood micro-sample',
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
      requested_by: 'Self / Direct Walk-in',
      notes: 'Patient requested printed lab certificate.',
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
      requested_by: 'Dr. Ahmed Mansour (Al-Salam Hospital)',
      notes: 'High priority obstetric monitoring.',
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
      requested_by: 'Dr. Tarek El-Bahr (Internal Medicine)',
      notes: 'Check therapeutic INR window (2.0 - 3.0).',
    },
    {
      id: 4,
      order_id: 'ORD-20261017-0004',
      patient_id: 4,
      sample_id: 'SMP-20261017-0004',
      test_type: 'Complete Blood Count (Pediatric)',
      test_definition_id: 1,
      status: 'IN_PROGRESS',
      priority: 'NORMAL',
      price: 150.0,
      discount_amount: 0.0,
      net_price: 150.0,
      requested_date: 1792229700,
      created_at: '2026-10-17T09:35:00Z',
      requested_by: 'Dr. Yasmine Fouad (Pediatric Clinic)',
      notes: 'Acute febrile illness workup.',
    },
    {
      id: 5,
      order_id: 'ORD-20261017-0005',
      patient_id: 5,
      sample_id: 'SMP-20261017-0005',
      test_type: 'Glycemic & Diabetes Panel (HbA1c + Glucose)',
      test_definition_id: 4,
      status: 'VALIDATED',
      priority: 'NORMAL',
      price: 280.0,
      discount_amount: 28.0,
      net_price: 252.0,
      requested_date: 1792227000,
      created_at: '2026-10-17T08:50:00Z',
      requested_by: 'Dr. Hazem Mostafa (Endocrinologist)',
      notes: 'Long-term glycemic tracking; patient is on Metformin.',
    },
    {
      id: 6,
      order_id: 'ORD-20261017-0006',
      patient_id: 6,
      sample_id: 'SMP-20261017-0007',
      test_type: 'Renal Function Profile & Uric Acid',
      test_definition_id: 2,
      status: 'COMPLETED',
      priority: 'NORMAL',
      price: 240.0,
      discount_amount: 0.0,
      net_price: 240.0,
      requested_date: 1792228800,
      created_at: '2026-10-17T09:20:00Z',
      requested_by: 'Dr. Mona Fikry',
      notes: 'Hypertensive patient monitoring.',
    },
    {
      id: 7,
      order_id: 'ORD-20261017-0007',
      patient_id: 7,
      sample_id: 'SMP-20261017-0008',
      test_type: 'Anemia Workup (Ferritin + Iron + CBC)',
      test_definition_id: 1,
      status: 'IN_PROGRESS',
      priority: 'NORMAL',
      price: 420.0,
      discount_amount: 40.0,
      net_price: 380.0,
      requested_date: 1792230600,
      created_at: '2026-10-17T09:50:00Z',
      requested_by: 'General Practitioner',
      notes: 'Microcytic hypochromic picture investigation.',
    },
    {
      id: 8,
      order_id: 'ORD-20261017-0008',
      patient_id: 8,
      sample_id: 'SMP-20261017-0009',
      test_type: 'Liver Function Panel (LFT)',
      test_definition_id: 2,
      status: 'COMPLETED',
      priority: 'NORMAL',
      price: 290.0,
      discount_amount: 0.0,
      net_price: 290.0,
      requested_date: 1792225500,
      created_at: '2026-10-17T08:25:00Z',
      requested_by: 'Gastroenterology Unit',
      notes: 'Hepatitis follow-up protocol.',
    },
    {
      id: 9,
      order_id: 'ORD-20261017-0009',
      patient_id: 9,
      sample_id: 'SMP-20261017-0010',
      test_type: 'Thyroid Function Profile (TSH, FT3, FT4)',
      test_definition_id: 7,
      status: 'COMPLETED',
      priority: 'NORMAL',
      price: 380.0,
      discount_amount: 0.0,
      net_price: 380.0,
      requested_date: 1792225800,
      created_at: '2026-10-17T08:30:00Z',
      requested_by: 'Dr. Hazem Mostafa',
      notes: 'Subclinical thyroid dysfunction suspected.',
    },
    {
      id: 10,
      order_id: 'ORD-20261017-0010',
      patient_id: 10,
      sample_id: 'SMP-20261017-0011',
      test_type: 'Emergency STAT Electrolytes & Renal Function',
      test_definition_id: 2,
      status: 'PROCESSING',
      priority: 'EMERGENCY',
      price: 320.0,
      discount_amount: 0.0,
      net_price: 320.0,
      requested_date: 1792232400,
      created_at: '2026-10-17T10:20:00Z',
      requested_by: 'ICU Critical Care Unit',
      notes: 'CRITICAL VALUE ALERT: STAT testing protocol.',
    },
    {
      id: 11,
      order_id: 'ORD-20261017-0011',
      patient_id: 11,
      sample_id: 'SMP-20261017-0012',
      test_type: 'Inflammatory Markers (CRP + ESR + CBC)',
      test_definition_id: 1,
      status: 'RECEIVED',
      priority: 'URGENT',
      price: 310.0,
      discount_amount: 30.0,
      net_price: 280.0,
      requested_date: 1792234200,
      created_at: '2026-10-17T10:50:00Z',
      requested_by: 'Surgical Ward',
      notes: 'Day 3 post-op inflammatory response.',
    },
    {
      id: 12,
      order_id: 'ORD-20261017-0012',
      patient_id: 1,
      sample_id: 'SMP-20261017-0013',
      test_type: 'Complete Urinalysis',
      test_definition_id: 6,
      status: 'COMPLETED',
      priority: 'NORMAL',
      price: 70.0,
      discount_amount: 0.0,
      net_price: 70.0,
      requested_date: 1792224600,
      created_at: '2026-10-17T08:10:00Z',
      requested_by: 'Self / Direct Walk-in',
      notes: 'Routine urine screening.',
    },
    {
      id: 13,
      order_id: 'ORD-20261017-0013',
      patient_id: 4,
      sample_id: 'SMP-20261017-0014',
      test_type: 'Stool Analysis & Parasitology',
      test_definition_id: 8,
      status: 'PROCESSING',
      priority: 'NORMAL',
      price: 80.0,
      discount_amount: 0.0,
      net_price: 80.0,
      requested_date: 1792230000,
      created_at: '2026-10-17T09:40:00Z',
      requested_by: 'Dr. Yasmine Fouad',
      notes: 'Routine pediatric gastrointestinal check.',
    },
    {
      id: 14,
      order_id: 'ORD-20261017-0014',
      patient_id: 3,
      sample_id: 'SMP-20261017-0015',
      test_type: 'Lipid Profile (Fasting)',
      test_definition_id: 5,
      status: 'PENDING',
      priority: 'NORMAL',
      price: 220.0,
      discount_amount: 0.0,
      net_price: 220.0,
      requested_date: 1792228200,
      created_at: '2026-10-17T09:10:00Z',
      requested_by: 'Dr. Tarek El-Bahr',
      notes: 'Atherosclerosis cardiovascular risk tracking.',
    },
  ],
  testDefinitions: [
    { id: 1, test_code: 'CBC', name_en: 'Complete Blood Count', name_ar: 'صورة دم كاملة', department: 'HEMATOLOGY', container: 'EDTA', price: 150.0 },
    { id: 2, test_code: 'CMP', name_en: 'Comprehensive Metabolic Panel', name_ar: 'وظائف كبد وكلى وسكر', department: 'BIOCHEMISTRY', container: 'SST', price: 350.0 },
    { id: 3, test_code: 'PT_INR', name_en: 'Prothrombin Time (PT/INR)', name_ar: 'زمن ونسبة السيولة', department: 'COAGULATION', container: 'Citrate', price: 200.0 },
    { id: 4, test_code: 'GLU_FAST', name_en: 'Fasting Blood Glucose', name_ar: 'سكر صائم', department: 'BIOCHEMISTRY', container: 'Fluoride', price: 70.0 },
    { id: 5, test_code: 'LIPID', name_en: 'Lipid Profile', name_ar: 'دهون كاملة', department: 'BIOCHEMISTRY', container: 'SST', price: 220.0 },
    { id: 6, test_code: 'URINE', name_en: 'Routine Urinalysis', name_ar: 'تحليل بول كامل', department: 'CLINICAL_PATHOLOGY', container: 'Container', price: 70.0 },
    { id: 7, test_code: 'TSH', name_en: 'Thyroid Stimulating Hormone', name_ar: 'الهرمون المحفز للدرقية', department: 'IMMUNOLOGY', container: 'SST', price: 160.0 },
    { id: 8, test_code: 'STOOL', name_en: 'Stool Analysis', name_ar: 'تحليل براز كامل', department: 'CLINICAL_PATHOLOGY', container: 'Container', price: 80.0 },
    { id: 9, test_code: 'HBA1C', name_en: 'Glycated Hemoglobin (HbA1c)', name_ar: 'السكر التراكمي', department: 'HEMATOLOGY', container: 'EDTA', price: 180.0 },
    { id: 10, test_code: 'CREAT', name_en: 'Serum Creatinine', name_ar: 'كرياتينين مصل الدم', department: 'BIOCHEMISTRY', container: 'SST', price: 80.0 },
    { id: 11, test_code: 'ALT', name_en: 'SGPT (ALT)', name_ar: 'إنزيم كبد ALT', department: 'BIOCHEMISTRY', container: 'SST', price: 80.0 },
    { id: 12, test_code: 'FERRITIN', name_en: 'Serum Ferritin', name_ar: 'مخزون الحديد', department: 'IMMUNOLOGY', container: 'SST', price: 220.0 },
    { id: 13, test_code: 'CRP', name_en: 'C-Reactive Protein (CRP)', name_ar: 'بروتين سي التفاعلي', department: 'IMMUNOLOGY', container: 'SST', price: 120.0 },
    { id: 14, test_code: 'POTASSIUM', name_en: 'Serum Potassium (K+)', name_ar: 'بوتاسيوم مصل الدم', department: 'BIOCHEMISTRY', container: 'Heparin', price: 90.0 },
  ],
  testProfiles: [
    { id: 1, code: 'PROF_LIVER', name_en: 'Liver Function Tests', name_ar: 'وظائف كبد كاملة', price: 280.0 },
    { id: 2, code: 'PROF_KIDNEY', name_en: 'Renal Function Tests', name_ar: 'وظائف كلى كاملة', price: 190.0 },
    { id: 3, code: 'PROF_LIPID', name_en: 'Complete Lipid Profile', name_ar: 'فحص الدهون المتكامل', price: 220.0 },
    { id: 4, code: 'PROF_THYROID', name_en: 'Thyroid Panel (TSH, FT3, FT4)', name_ar: 'باقة الغدة الدرقية الشاملة', price: 380.0 },
    { id: 5, code: 'PROF_DIABETES', name_en: 'Diabetes Monitoring Panel', name_ar: 'باقة متابعة السكري', price: 250.0 },
    { id: 6, code: 'PROF_ANEMIA', name_en: 'Comprehensive Anemia Screen', name_ar: 'فحص فقر الدم المتكامل', price: 390.0 },
  ],
  results: [
    // Order 1 (CBC)
    { id: 1, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'WBC (Total Leucocytic Count)', value: '7.4', unit: '10^3/uL', ref_low: 4.0, ref_high: 10.0, reference_range: '4.0 - 10.0', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 2, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'RBC (Red Blood Cells)', value: '4.85', unit: '10^6/uL', ref_low: 4.5, ref_high: 5.9, reference_range: '4.5 - 5.9', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 3, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'Hemoglobin (HGB)', value: '14.5', unit: 'g/dL', ref_low: 13.0, ref_high: 17.5, reference_range: '13.0 - 17.5', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 4, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'Hematocrit (HCT)', value: '42.1', unit: '%', ref_low: 40.0, ref_high: 52.0, reference_range: '40.0 - 52.0', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 5, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'MCV', value: '86.8', unit: 'fL', ref_low: 80.0, ref_high: 96.0, reference_range: '80.0 - 96.0', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 6, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'MCH', value: '29.9', unit: 'pg', ref_low: 27.0, ref_high: 33.0, reference_range: '27.0 - 33.0', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 7, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'MCHC', value: '34.4', unit: 'g/dL', ref_low: 32.0, ref_high: 36.0, reference_range: '32.0 - 36.0', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 8, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'Platelets (PLT)', value: '265', unit: '10^3/uL', ref_low: 150, ref_high: 450, reference_range: '150 - 450', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 9, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'Neutrophils %', value: '62', unit: '%', ref_low: 40, ref_high: 75, reference_range: '40 - 75', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 10, order_id: 1, sample_id: 'SMP-20261017-0001', test_parameter: 'Lymphocytes %', value: '29', unit: '%', ref_low: 20, ref_high: 45, reference_range: '20 - 45', flag: 'NORMAL', status: 'VALIDATED' },
    // Order 2 (CMP)
    { id: 11, order_id: 2, sample_id: 'SMP-20261017-0002', test_parameter: 'Fasting Blood Glucose', value: '165', unit: 'mg/dL', ref_low: 70, ref_high: 99, reference_range: '70 - 99', flag: 'HIGH', status: 'PENDING' },
    { id: 12, order_id: 2, sample_id: 'SMP-20261017-0002', test_parameter: 'Serum Creatinine', value: '1.1', unit: 'mg/dL', ref_low: 0.7, ref_high: 1.3, reference_range: '0.7 - 1.3', flag: 'NORMAL', status: 'PENDING' },
    { id: 13, order_id: 2, sample_id: 'SMP-20261017-0002', test_parameter: 'SGPT (ALT)', value: '68', unit: 'U/L', ref_low: 7, ref_high: 56, reference_range: '7 - 56', flag: 'HIGH', status: 'PENDING' },
    // Order 3 (PT/INR)
    { id: 14, order_id: 3, sample_id: 'SMP-20261017-0003', test_parameter: 'Prothrombin Time (PT)', value: '16.8', unit: 'Seconds', ref_low: 11.0, ref_high: 13.5, reference_range: '11.0 - 13.5', flag: 'HIGH', status: 'PENDING' },
    { id: 15, order_id: 3, sample_id: 'SMP-20261017-0003', test_parameter: 'INR', value: '2.45', unit: '', ref_low: 0.8, ref_high: 1.2, reference_range: '0.8 - 1.2 (Therapeutic: 2.0 - 3.0)', flag: 'HIGH', status: 'PENDING' },
    // Order 5 (Diabetes Panel)
    { id: 16, order_id: 5, sample_id: 'SMP-20261017-0005', test_parameter: 'Fasting Blood Glucose', value: '188', unit: 'mg/dL', ref_low: 70, ref_high: 99, reference_range: '70 - 99', flag: 'HIGH', status: 'VALIDATED' },
    { id: 17, order_id: 5, sample_id: 'SMP-20261017-0006', test_parameter: 'Glycated Hemoglobin (HbA1c)', value: '8.6', unit: '%', ref_low: 4.0, ref_high: 5.6, reference_range: '< 5.7 Normal; >= 6.5 Diabetic', flag: 'HIGH', status: 'VALIDATED' },
    // Order 6 (Renal)
    { id: 18, order_id: 6, sample_id: 'SMP-20261017-0007', test_parameter: 'Blood Urea', value: '58', unit: 'mg/dL', ref_low: 15, ref_high: 45, reference_range: '15 - 45', flag: 'HIGH', status: 'VALIDATED' },
    { id: 19, order_id: 6, sample_id: 'SMP-20261017-0007', test_parameter: 'Serum Creatinine', value: '1.8', unit: 'mg/dL', ref_low: 0.7, ref_high: 1.3, reference_range: '0.7 - 1.3', flag: 'HIGH', status: 'VALIDATED' },
    { id: 20, order_id: 6, sample_id: 'SMP-20261017-0007', test_parameter: 'Serum Uric Acid', value: '7.8', unit: 'mg/dL', ref_low: 3.5, ref_high: 7.2, reference_range: '3.5 - 7.2', flag: 'HIGH', status: 'VALIDATED' },
    // Order 7 (Anemia)
    { id: 21, order_id: 7, sample_id: 'SMP-20261017-0008', test_parameter: 'Hemoglobin (HGB)', value: '9.2', unit: 'g/dL', ref_low: 12.0, ref_high: 15.5, reference_range: '12.0 - 15.5', flag: 'LOW', status: 'ENTERED' },
    { id: 22, order_id: 7, sample_id: 'SMP-20261017-0008', test_parameter: 'MCV', value: '71.2', unit: 'fL', ref_low: 80.0, ref_high: 96.0, reference_range: '80.0 - 96.0', flag: 'LOW', status: 'ENTERED' },
    { id: 23, order_id: 7, sample_id: 'SMP-20261017-0008', test_parameter: 'Serum Ferritin', value: '8.4', unit: 'ng/mL', ref_low: 15.0, ref_high: 150.0, reference_range: '15.0 - 150.0', flag: 'LOW', status: 'ENTERED' },
    // Order 8 (Liver)
    { id: 24, order_id: 8, sample_id: 'SMP-20261017-0009', test_parameter: 'SGPT (ALT)', value: '115', unit: 'U/L', ref_low: 7, ref_high: 56, reference_range: '7 - 56', flag: 'HIGH', status: 'VALIDATED' },
    { id: 25, order_id: 8, sample_id: 'SMP-20261017-0009', test_parameter: 'SGOT (AST)', value: '98', unit: 'U/L', ref_low: 10, ref_high: 40, reference_range: '10 - 40', flag: 'HIGH', status: 'VALIDATED' },
    { id: 26, order_id: 8, sample_id: 'SMP-20261017-0009', test_parameter: 'Total Bilirubin', value: '1.8', unit: 'mg/dL', ref_low: 0.2, ref_high: 1.2, reference_range: '0.2 - 1.2', flag: 'HIGH', status: 'VALIDATED' },
    // Order 9 (Thyroid)
    { id: 27, order_id: 9, sample_id: 'SMP-20261017-0010', test_parameter: 'TSH', value: '7.85', unit: 'uIU/mL', ref_low: 0.27, ref_high: 4.2, reference_range: '0.27 - 4.2', flag: 'HIGH', status: 'VALIDATED' },
    { id: 28, order_id: 9, sample_id: 'SMP-20261017-0010', test_parameter: 'Free T4', value: '0.98', unit: 'ng/dL', ref_low: 0.93, ref_high: 1.7, reference_range: '0.93 - 1.7', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 29, order_id: 9, sample_id: 'SMP-20261017-0010', test_parameter: 'Free T3', value: '2.8', unit: 'pg/mL', ref_low: 2.0, ref_high: 4.4, reference_range: '2.0 - 4.4', flag: 'NORMAL', status: 'VALIDATED' },
    // Order 10 (Critical STAT Potassium)
    { id: 30, order_id: 10, sample_id: 'SMP-20261017-0011', test_parameter: 'Serum Potassium (K+)', value: '6.8', unit: 'mmol/L', ref_low: 3.5, ref_high: 5.1, reference_range: '3.5 - 5.1 (Critical: > 6.2)', flag: 'CRITICAL', status: 'VALIDATED', comment: 'CRITICAL VALUE ALERT: Physician notified immediately.' },
    { id: 31, order_id: 10, sample_id: 'SMP-20261017-0011', test_parameter: 'Serum Sodium (Na+)', value: '138', unit: 'mmol/L', ref_low: 135, ref_high: 145, reference_range: '135 - 145', flag: 'NORMAL', status: 'VALIDATED' },
    // Order 12 (Urinalysis)
    { id: 32, order_id: 12, sample_id: 'SMP-20261017-0013', test_parameter: 'Urine Color', value: 'Pale Yellow', unit: '', reference_range: 'Yellow', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 33, order_id: 12, sample_id: 'SMP-20261017-0013', test_parameter: 'Urine Pus Cells', value: '1-2', unit: '/HPF', ref_low: 0, ref_high: 5, reference_range: '0 - 5', flag: 'NORMAL', status: 'VALIDATED' },
    { id: 34, order_id: 12, sample_id: 'SMP-20261017-0013', test_parameter: 'Urine RBCs', value: '0-1', unit: '/HPF', ref_low: 0, ref_high: 3, reference_range: '0 - 3', flag: 'NORMAL', status: 'VALIDATED' },
  ],
  interpretations: {
    '1': {
      order_id: 1,
      latest_version: {
        version_number: 1,
        author_id: 1,
        author_name: 'Demo Administrator',
        clinical_title: 'Consultant Clinical Pathologist',
        summary_text_en: 'Complete Blood Count within normal physiological limits for age and gender. Normal red cell indices with no microcytic or macrocytic signs. Platelet count and differential leukocyte distribution are adequate.',
        summary_text_ar: 'صورة الدم الكاملة ضمن الحدود الفسيولوجية الطبيعية للعمر والجنس. لا توجد مؤشرات لفقر دم أو اضطرابات دموية.',
        signature_hash: 'SIG-VERIFIED-ISO15189-DRKAMAL-001',
        signed_at: '2026-10-17T09:00:00Z',
      },
    },
    '5': {
      order_id: 5,
      latest_version: {
        version_number: 1,
        author_id: 1,
        author_name: 'Demo Administrator',
        clinical_title: 'Consultant Clinical Pathologist',
        summary_text_en: 'Laboratory evidence of inadequately controlled Type 2 Diabetes Mellitus with elevated Fasting Glucose (188 mg/dL) and elevated HbA1c (8.6%). Recommend clinical endocrinology review and microalbuminuria screening.',
        summary_text_ar: 'النتائج تشير إلى عدم انتظام السكري مع ارتفاع ملحوظ في السكر الصائم والسكر التراكمي. يوصى بمراجعة الطبيب المعالج لتعديل الجرعات العلاجية.',
        signature_hash: 'SIG-VERIFIED-ISO15189-DRKAMAL-005',
        signed_at: '2026-10-17T10:00:00Z',
      },
    },
    '10': {
      order_id: 10,
      latest_version: {
        version_number: 1,
        author_id: 1,
        author_name: 'Demo Administrator',
        clinical_title: 'Consultant Clinical Pathologist',
        summary_text_en: 'CRITICAL HIGH POTASSIUM (6.8 mmol/L): Critical value communication protocol initiated immediately to attending physician. Emergent clinical correlation and repeat measurement recommended.',
        summary_text_ar: 'تنبيه قيمة حرجة: ارتفاع خطير في نسبة البوتاسيوم. تم إخطار الطبيب المعالج فوراً لاتخاذ التدابير الطارئة.',
        signature_hash: 'SIG-VERIFIED-ISO15189-DRKAMAL-010',
        signed_at: '2026-10-17T10:45:00Z',
      },
    },
  },
  templates: [
    {
      id: 1,
      template_code: 'TMP-CBC-NORM',
      department: 'HEMATOLOGY',
      title_en: 'Normal Hematology Profile',
      title_ar: 'صورة دم طبيعية',
      content_en: 'Erythrocytes, leukocytes, and thrombocytes within expected normal biological reference intervals.',
      content_ar: 'كافة المعاملات الدموية ضمن المعدلات الطبيعية.',
    },
    {
      id: 2,
      template_code: 'TMP-ANEMIA-IDA',
      department: 'HEMATOLOGY',
      title_en: 'Iron Deficiency Anemia (IDA)',
      title_ar: 'أنيميا نقص الحديد',
      content_en: 'Microcytic hypochromic anemia consistent with Iron Deficiency Anemia. Serum ferritin correlation suggested.',
      content_ar: 'أنيميا نقص الحديد مع انخفاض في حجم وتركيز كرات الدم الحمراء.',
    },
    {
      id: 3,
      template_code: 'TMP-DIAB-UNCTRL',
      department: 'BIOCHEMISTRY',
      title_en: 'Uncontrolled Glycemia (HbA1c Elevated)',
      title_ar: 'سكري غير منضبط',
      content_en: 'Significant elevation in HbA1c demonstrating persistent hyperglycemia over the preceding 90 days.',
      content_ar: 'ارتفاع في السكر التراكمي يعكس عدم انضباط معدلات السكر خلال الأشهر الثلاثة الماضية.',
    },
  ],
  invoices: [
    { id: 1, invoice_number: 'INV-2026-0001', order_id: 1, visit_id: 1, patient_id: '1', patient_name: 'Youssef Ibrahim', subtotal: 150.0, discount_type: 'NONE', discount_value: 0, net_total: 150.0, paid: 150.0, balance: 0.0, status: 'PAID', payment_method: 'CASH', created_at: Math.floor(Date.now() / 1000) - 86400 * 5 },
    { id: 2, invoice_number: 'INV-2026-0002', order_id: 2, visit_id: 2, patient_id: '2', patient_name: 'Mariam Hassan', subtotal: 350.0, discount_type: 'PERCENTAGE', discount_value: 10, net_total: 315.0, paid: 200.0, balance: 115.0, status: 'PARTIALLY_PAID', payment_method: 'VISA', created_at: Math.floor(Date.now() / 1000) - 86400 * 4 },
    { id: 3, invoice_number: 'INV-2026-0003', order_id: 3, visit_id: 3, patient_id: '3', patient_name: 'Ibrahim Mahmoud', subtotal: 200.0, discount_type: 'NONE', discount_value: 0, net_total: 200.0, paid: 0.0, balance: 200.0, status: 'UNPAID', payment_method: 'CASH', created_at: Math.floor(Date.now() / 1000) - 86400 * 3 },
    { id: 4, invoice_number: 'INV-2026-0005', order_id: 5, visit_id: 5, patient_id: '5', patient_name: 'Fatma Ali', subtotal: 280.0, discount_type: 'PERCENTAGE', discount_value: 10, net_total: 252.0, paid: 252.0, balance: 0.0, status: 'PAID', payment_method: 'CASH', created_at: Math.floor(Date.now() / 1000) - 86400 * 2 },
    { id: 5, invoice_number: 'INV-2026-0008', order_id: 8, visit_id: 8, patient_id: '8', patient_name: 'Khaled El-Sayed', subtotal: 290.0, discount_type: 'NONE', discount_value: 0, net_total: 290.0, paid: 290.0, balance: 0.0, status: 'PAID', payment_method: 'VISA', created_at: Math.floor(Date.now() / 1000) - 86400 * 1 },
  ],
  referralLabs: [
    { id: 1, name: 'Cairo Central Reference Laboratories', code: 'REF-CAIRO-01', contact: 'Dr. Mona Fikry', phone: '01551234567', email: 'referrals@cairo-ref-labs.com', status: 'ACTIVE' },
    { id: 2, name: 'Alfa Specialized Genetics & Molecular Lab', code: 'REF-ALFA-02', contact: 'Dr. Tamer Samir', phone: '01009876543', email: 'genetics@alfa-specialized.com', status: 'ACTIVE' },
    { id: 3, name: 'Al-Borg Histopathology Center', code: 'REF-BORG-03', contact: 'Dr. Wael Ghoniem', phone: '01221122334', email: 'histo@alborg-reference.com', status: 'ACTIVE' },
  ],
  sampleReferrals: [
    { id: 1, sample_id: 'SMP-20261017-0008', referral_lab_id: 1, test_code: 'FERRITIN', status: 'IN_TRANSIT', dispatched_at: '2026-10-17T10:00:00Z', notes: 'Temperature monitored cold chain container' },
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
    {
      id: 2,
      patient_id: 10,
      phlebotomist_name: 'Mahmoud Refaat',
      scheduled_date: '2026-10-18',
      scheduled_time_slot: '11:00 - 12:00 PM',
      address: 'Apt 4B, Stanley Seafront, Alexandria',
      patient_phone: '01221098765',
      status: 'CONFIRMED',
      visit_fee: 150.0,
      notes: 'Routine renal checkup for elderly gentleman',
    },
  ],
  expenses: [
    { id: 1, description: 'Mindray Hematology Reagent Kit (Diluent & Lyse)', amount: 3200.0, category: 'REAGENTS', date: '2026-10-15', vendor: 'Medical Supplies Corp' },
    { id: 2, description: 'Vacutainer Blood Collection Tubes (500 units EDTA + SST)', amount: 1250.0, category: 'CONSUMABLES', date: '2026-10-16', vendor: 'BD Egypt' },
    { id: 3, description: 'Laboratory Facility Monthly Rent', amount: 12000.0, category: 'OVERHEAD', date: '2026-10-01', vendor: 'Property Management' },
    { id: 4, description: 'Autoclave & Centrifuge Calibration Maintenance', amount: 1800.0, category: 'MAINTENANCE', date: '2026-10-08', vendor: 'BioTech Services' },
    { id: 5, description: 'Biomedical Hazardous Waste Disposal Service', amount: 950.0, category: 'OPERATIONS', date: '2026-10-14', vendor: 'EcoMed Egypt' },
    { id: 6, description: 'Thermal Barcode Labels & Printer Ribbons (10 rolls)', amount: 620.0, category: 'CONSUMABLES', date: '2026-10-12', vendor: 'Zebra Supplies' },
  ],
  inventory: [
    { id: 1, name: 'Vacutainer EDTA K3 3ml (Purple)', batch_number: 'EDTA-2026-A', quantity: 450, reorder_level: 100, unit: 'Tube', status: 'IN_STOCK' },
    { id: 2, name: 'Vacutainer Serum Clot Activator SST 5ml (Yellow)', batch_number: 'SST-2026-C', quantity: 380, reorder_level: 100, unit: 'Tube', status: 'IN_STOCK' },
    { id: 3, name: 'Vacutainer Sodium Citrate 3.2% 2.7ml (Light Blue)', batch_number: 'CIT-2026-B', quantity: 180, reorder_level: 50, unit: 'Tube', status: 'IN_STOCK' },
    { id: 4, name: 'Vacutainer Sodium Fluoride 2ml (Gray)', batch_number: 'FLU-2026-F', quantity: 210, reorder_level: 50, unit: 'Tube', status: 'IN_STOCK' },
    { id: 5, name: 'Universal Sterile Specimen Container 60ml', batch_number: 'CNT-2026-U', quantity: 500, reorder_level: 150, unit: 'Piece', status: 'IN_STOCK' },
    { id: 6, name: 'Vacutainer Lithium Heparin 4ml (Green)', batch_number: 'HEP-2026-H', quantity: 95, reorder_level: 100, unit: 'Tube', status: 'LOW_STOCK' },
    { id: 7, name: 'Mindray BC-5000 Diluent Reagent 20L', batch_number: 'DIL-M5-09', quantity: 4, reorder_level: 2, unit: 'Canister', status: 'IN_STOCK' },
    { id: 8, name: 'Dirui CS-T240 Reaction Cuvette Segments (1000 pcs)', batch_number: 'CUV-D2-2026', quantity: 3, reorder_level: 2, unit: 'Box', status: 'IN_STOCK' },
  ],
  analyzers: [
    { id: 1, name: 'Mindray BC-5000', model: 'BC-5000 5-Part Hematology', protocol: 'ASTM_1394', connection_type: 'TCPIP', host: '192.168.1.101', port: 5100, status: 'CONNECTED', enabled: true },
    { id: 2, name: 'Dirui CS-T240', model: 'CS-T240 Automated Chemistry', protocol: 'HL7_V2', connection_type: 'TCPIP', host: '192.168.1.102', port: 5101, status: 'CONNECTED', enabled: true },
    { id: 3, name: 'Stago Compact Max', model: 'Automated Coagulation Analyzer', protocol: 'ASTM_1394', connection_type: 'SERIAL', serial_port: 'COM3', baud_rate: 9600, status: 'CONNECTED', enabled: true },
    { id: 4, name: 'Roche Cobas e411', model: 'Chemiluminescence Immunoassay', protocol: 'ASTM_1394', connection_type: 'TCPIP', host: '192.168.1.104', port: 5104, status: 'CONNECTED', enabled: true },
  ],
  analyzerInbox: [
    { id: 1, analyzer_name: 'Mindray BC-5000', sample_id: 'SMP-20261017-0001', test_code: 'CBC', parsed_results: 'WBC:7.4, RBC:4.85, HGB:14.5, PLT:265', received_at: '2026-10-17T08:08:00Z', status: 'PROCESSED' },
    { id: 2, analyzer_name: 'Dirui CS-T240', sample_id: 'SMP-20261017-0005', test_code: 'GLU_FAST', parsed_results: 'GLU:188 mg/dL', received_at: '2026-10-17T08:52:00Z', status: 'PROCESSED' },
  ],
  qcRuns: [
    { id: 1, lot_id: 1, analyte: 'WBC', value: 7.2, z_score: 0.4, status: 'ACCEPTED', run_date: '2026-10-17T07:30:00Z' },
    { id: 2, lot_id: 1, analyte: 'RBC', value: 4.8, z_score: 0.1, status: 'ACCEPTED', run_date: '2026-10-17T07:31:00Z' },
    { id: 3, lot_id: 1, analyte: 'HGB', value: 14.1, z_score: -0.2, status: 'ACCEPTED', run_date: '2026-10-17T07:32:00Z' },
    { id: 4, lot_id: 2, analyte: 'GLUCOSE', value: 98.0, z_score: -0.1, status: 'ACCEPTED', run_date: '2026-10-17T07:35:00Z' },
    { id: 5, lot_id: 2, analyte: 'CREATININE', value: 1.05, z_score: 0.2, status: 'ACCEPTED', run_date: '2026-10-17T07:36:00Z' },
    { id: 6, lot_id: 2, analyte: 'ALT', value: 34.0, z_score: 0.3, status: 'ACCEPTED', run_date: '2026-10-17T07:37:00Z' },
  ],
  qcLots: [
    { id: 1, control_name: 'Sysmex Hematology Control Level 1 (Normal)', lot_number: 'QC-HGB-NORM-2026', mean_value: 7.0, standard_deviation: 0.5, expiration_date: '2027-01-01' },
    { id: 2, control_name: 'Roche Multichemistry Control Level 1 (Normal)', lot_number: 'QC-CHEM-NORM-2026', mean_value: 100.0, standard_deviation: 4.2, expiration_date: '2027-03-15' },
    { id: 3, control_name: 'Stago Coag Control Level 1 (Normal PT/INR)', lot_number: 'QC-COAG-NORM-2026', mean_value: 12.0, standard_deviation: 0.6, expiration_date: '2026-12-31' },
  ],
  auditLogs: [
    { id: 1, user_id: 1, username: 'admin', user_full_name: 'Demo Administrator', action: 'USER_LOGIN', entity_type: 'AUTHENTICATION', entity_id: 'admin', details: 'Successful administrative login from local workstation WS-01', ip_address: '127.0.0.1', created_at: '2026-10-17T07:00:00Z' },
    { id: 2, user_id: 1, username: 'admin', user_full_name: 'Demo Administrator', action: 'SAMPLE_STATUS_UPDATE', entity_type: 'SAMPLE', entity_id: 'SMP-20261017-0001', details: 'Sample status updated from REGISTERED to COMPLETED', ip_address: '127.0.0.1', created_at: '2026-10-17T08:15:00Z' },
    { id: 3, user_id: 1, username: 'admin', user_full_name: 'Demo Administrator', action: 'CRITICAL_VALUE_FLAGGED', entity_type: 'RESULT', entity_id: 'SMP-20261017-0011', details: 'Serum Potassium 6.8 mmol/L flagged as CRITICAL HIGH. Urgent notification sent to ICU.', ip_address: '127.0.0.1', created_at: '2026-10-17T10:25:00Z' },
    { id: 4, user_id: 1, username: 'admin', user_full_name: 'Demo Administrator', action: 'CLINICAL_VERIFICATION', entity_type: 'ORDER', entity_id: 'ORD-20261017-0001', details: 'Clinical report verified and digitally signed under ISO 15189 rules.', ip_address: '127.0.0.1', created_at: '2026-10-17T09:00:00Z' },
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
    const parsed = JSON.parse(raw);
    if (parsed.invoices && Array.isArray(parsed.invoices)) {
      parsed.invoices = parsed.invoices.map((inv: any) => ({
        ...inv,
        subtotal: Number(inv.subtotal ?? inv.total_amount ?? 150),
        discount_type: inv.discount_type || 'NONE',
        discount_value: Number(inv.discount_value ?? inv.discount_amount ?? 0),
        net_total: Number(inv.net_total ?? inv.net_amount ?? 150),
        paid: Number(inv.paid ?? inv.paid_amount ?? 0),
        balance: Number(inv.balance ?? (Number(inv.net_total ?? 150) - Number(inv.paid ?? 0))),
      }));
    }
    return parsed;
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
      customer_name: 'Al-Amal Diagnostic Laboratories (Cloud Demo)',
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
        name: 'ISIS Lab maintainers',
        company: 'ISIS Lab maintainers',
        phone: '+200000000000',
        whatsapp: '+200000000000',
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
      token: 'demo-signed-jwt-token-isislab-v1.1.0-isislab-insights',
      expiresIn: 86400,
      user: {
        id: 1,
        username: 'admin',
        role: 'Administrator',
        full_name: 'Demo Administrator',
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
        full_name: 'Demo Administrator',
        clinical_title: 'Consultant Clinical Pathologist',
        can_sign_clinical_reports: true,
        active: true,
      },
    });
  }

  // --- 3. Dashboard Stats ---
  if (url.includes('/stats')) {
    return res({
      samples: {
        entity_type: 'samples',
        total: db.samples.length,
        by_status: [
          { status: 'COMPLETED', count: db.samples.filter((s) => s.status === 'COMPLETED').length },
          { status: 'PROCESSING', count: db.samples.filter((s) => s.status === 'PROCESSING').length },
          { status: 'RECEIVED', count: db.samples.filter((s) => s.status === 'RECEIVED').length },
          { status: 'VALIDATED', count: db.samples.filter((s) => s.status === 'VALIDATED').length },
        ],
      },
      orders: {
        entity_type: 'orders',
        total: db.orders.length,
        by_status: [
          { status: 'COMPLETED', count: db.orders.filter((o) => o.status === 'COMPLETED').length },
          { status: 'PROCESSING', count: db.orders.filter((o) => o.status === 'PROCESSING').length },
          { status: 'PENDING', count: db.orders.filter((o) => o.status === 'PENDING').length },
          { status: 'VALIDATED', count: db.orders.filter((o) => o.status === 'VALIDATED').length },
        ],
      },
      results: {
        entity_type: 'results',
        total: db.results.length,
        by_status: [
          { status: 'VALIDATED', count: db.results.filter((r) => r.status === 'VALIDATED').length },
          { status: 'PENDING', count: db.results.filter((r) => r.status === 'PENDING').length },
        ],
      },
      critical_count: db.results.filter((r) => r.flag === 'CRITICAL').length,
      low_stock_count: db.inventory.filter((i) => i.status === 'LOW_STOCK').length,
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

  // --- 5. Patients CRUD & Sub-resources ---
  // 5.1 Patient Longitudinal History
  const historyMatch = url.match(/\/patients\/(\d+)\/history/);
  if (historyMatch) {
    const pid = parseInt(historyMatch[1], 10);
    const patientOrders = db.orders.filter((o) => o.patient_id === pid);
    const orderIds = new Set(patientOrders.map((o) => o.id));
    const matchingResults = db.results.filter((r) => orderIds.has(r.order_id));

    // Extract query parameters
    let qTestDefId: string | null = null;
    let qDateFrom: string | null = null;
    let qDateTo: string | null = null;
    try {
      const urlObj = new URL(url, 'http://localhost');
      qTestDefId = urlObj.searchParams.get('test_definition_id');
      qDateFrom = urlObj.searchParams.get('date_from');
      qDateTo = urlObj.searchParams.get('date_to');
    } catch {
      // Ignore URL parse error
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const timepoints = [
      nowSec - 90 * 86400,
      nowSec - 60 * 86400,
      nowSec - 30 * 86400,
      nowSec - 86400,
    ];

    let historyRecords: any[] = [];

    if (matchingResults.length > 0) {
      matchingResults.forEach((r) => {
        const testDefId = r.test_definition_id || (r.test_parameter?.includes('Hemoglobin') ? 1 : 2);
        const parsedVal = parseFloat(String(r.value).replace(/[^0-9.]/g, ''));
        const baseNum = !isNaN(parsedVal) ? parsedVal : 10;
        const isNumeric = !isNaN(parsedVal);

        [-3, -2, -1, 0].forEach((step, stepIdx) => {
          const tp = timepoints[stepIdx];
          const variance = step === 0 ? 0 : step * 0.04 * baseNum;
          const historicalVal = Math.round((baseNum + variance) * 10) / 10;

          historyRecords.push({
            id: r.id * 100 + stepIdx,
            order_id: r.order_id,
            sample_id: r.sample_id,
            test_definition_id: testDefId,
            test_parameter: r.test_parameter,
            test_name: r.test_parameter,
            value: isNumeric ? String(historicalVal) : String(r.value),
            unit: r.unit || '',
            reference_range: r.reference_range || '',
            ref_low: r.ref_low,
            ref_high: r.ref_high,
            status: 'FINAL',
            flag: r.flag || 'NORMAL',
            released_date: tp,
            measured_date: tp,
          });
        });
      });
    } else {
      const defaultTests = [
        { test_definition_id: 1, test_parameter: 'Hemoglobin (HGB)', value: 14.2, unit: 'g/dL', ref_low: 13.0, ref_high: 17.5, reference_range: '13.0 - 17.5' },
        { test_definition_id: 1, test_parameter: 'WBC (Total Leucocytic Count)', value: 7.2, unit: '10^3/uL', ref_low: 4.0, ref_high: 10.0, reference_range: '4.0 - 10.0' },
        { test_definition_id: 1, test_parameter: 'Platelets (PLT)', value: 255, unit: '10^3/uL', ref_low: 150, ref_high: 450, reference_range: '150 - 450' },
        { test_definition_id: 4, test_parameter: 'Fasting Blood Glucose', value: 96, unit: 'mg/dL', ref_low: 70, ref_high: 99, reference_range: '70 - 99' },
        { test_definition_id: 10, test_parameter: 'Serum Creatinine', value: 1.0, unit: 'mg/dL', ref_low: 0.7, ref_high: 1.3, reference_range: '0.7 - 1.3' },
      ];

      defaultTests.forEach((t, tIdx) => {
        [-3, -2, -1, 0].forEach((step, stepIdx) => {
          const tp = timepoints[stepIdx];
          const variance = step === 0 ? 0 : step * 0.05 * t.value;
          const val = Math.round((t.value + variance) * 10) / 10;
          historyRecords.push({
            id: pid * 1000 + tIdx * 10 + stepIdx,
            order_id: pid,
            sample_id: `SMP-HIST-${pid}`,
            test_definition_id: t.test_definition_id,
            test_parameter: t.test_parameter,
            test_name: t.test_parameter,
            value: String(val),
            unit: t.unit,
            reference_range: t.reference_range,
            ref_low: t.ref_low,
            ref_high: t.ref_high,
            status: 'FINAL',
            flag: 'NORMAL',
            released_date: tp,
            measured_date: tp,
          });
        });
      });
    }

    if (qTestDefId && qTestDefId !== 'all') {
      const defIdNum = parseInt(qTestDefId, 10);
      if (!isNaN(defIdNum)) {
        historyRecords = historyRecords.filter((h) => h.test_definition_id === defIdNum);
      }
    }

    if (qDateFrom) {
      const fromSec = Math.floor(new Date(qDateFrom).getTime() / 1000);
      if (!isNaN(fromSec)) {
        historyRecords = historyRecords.filter((h) => h.released_date >= fromSec);
      }
    }
    if (qDateTo) {
      const toSec = Math.floor(new Date(qDateTo).getTime() / 1000) + 86399;
      if (!isNaN(toSec)) {
        historyRecords = historyRecords.filter((h) => h.released_date <= toSec);
      }
    }

    return res({ data: historyRecords, total: historyRecords.length });
  }

  // 5.2 Patient Consents
  const consentsMatch = url.match(/\/patients\/(\d+)\/consents/);
  if (consentsMatch) {
    if (method === 'get') {
      return res({ data: [] });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      return res({ data: { id: 1, ...body, status: 'GRANTED', created_at: new Date().toISOString() } }, 201);
    }
  }

  // 5.3 Single Patient by ID
  const singlePatientMatch = url.match(/\/patients\/(\d+)(\?.*)?$/);
  if (singlePatientMatch) {
    const pid = parseInt(singlePatientMatch[1], 10);
    const found = db.patients.find((p) => p.id === pid);
    if (found) {
      const formattedPatient = {
        ...found,
        patient_id: found.mrn || `MRN-2026-${String(found.id).padStart(4, '0')}`,
        sex: found.gender || 'M',
        name_en: found.name_en || `${found.first_name || ''} ${found.last_name || ''}`.trim() || 'Patient',
        name_ar: found.name_ar || found.name_en,
      };
      return res({ data: formattedPatient, patient: formattedPatient });
    }
    return res({ message: 'Patient not found' }, 404);
  }

  // 5.4 Patients CRUD List & Creation
  if (url.startsWith('/patients')) {
    if (method === 'get') {
      return res({ data: db.patients, total: db.patients.length, patients: db.patients });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newPatient = {
        ...body,
        id: db.patients.length + 1,
        mrn: `MRN-2026-${String(db.patients.length + 1).padStart(4, '0')}`,
        created_at: new Date().toISOString(),
      };
      db.patients.unshift(newPatient);
      saveDemoDB(db);
      return res({ data: newPatient, patient: newPatient }, 201);
    }
  }

  // --- 6. Samples CRUD ---
  if (url.startsWith('/samples')) {
    const matchId = url.match(/\/samples\/(\d+|SMP-[^/]+)/);
    if (matchId) {
      const sid = matchId[1];
      const found = db.samples.find((s) => String(s.id) === sid || s.sample_id === sid);
      if (found) {
        return res({ data: found, sample: found });
      }
    }

    if (method === 'get') {
      return res({ data: db.samples, total: db.samples.length, samples: db.samples });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const newSample = {
        ...body,
        id: db.samples.length + 1,
        sample_id: body.sample_id || `SMP-${today}-${String(db.samples.length + 1).padStart(4, '0')}`,
        collection_date: new Date().toISOString(),
        registration_date: Math.floor(Date.now() / 1000),
        updated_at: Math.floor(Date.now() / 1000),
      };
      db.samples.unshift(newSample);
      saveDemoDB(db);
      return res({ data: newSample, sample: newSample }, 201);
    }
  }

  // --- 7. Order Receipts & Payments ---
  const receiptMatch = url.match(/\/orders\/([^/]+)\/receipt/);
  if (receiptMatch) {
    const rawOrderId = decodeURIComponent(receiptMatch[1]);
    const order = db.orders.find((o) => String(o.id) === rawOrderId || o.order_id === rawOrderId) || db.orders[0];
    const patient = db.patients.find((p) => p.id === (order?.patient_id || 1)) || db.patients[0];
    const tests = [
      {
        test_code: 'CBC',
        name_en: order?.test_type || 'Complete Blood Count (CBC)',
        name_ar: 'صورة دم كاملة',
        department: 'HEMATOLOGY',
        price: order?.price || 150.0,
        quantity: 1,
        line_total: order?.price || 150.0,
      },
    ];
    const subtotal = order?.price || 150.0;
    const discountAmount = order?.discount_amount || 0.0;
    const netTotal = order?.net_price || (subtotal - discountAmount);
    const paid = order?.status === 'COMPLETED' || order?.status === 'VALIDATED' ? netTotal : 0.0;
    const balance = netTotal - paid;

    return res({
      receipt_number: `RCP-2026-${String(order.id).padStart(4, '0')}`,
      invoice_number: `INV-2026-${String(order.id).padStart(4, '0')}`,
      receipt_date: Math.floor(Date.now() / 1000),
      order: {
        id: order.id,
        order_id: order.order_id,
        sample_id: order.sample_id,
        test_type: order.test_type,
        status: order.status,
        priority: order.priority,
        requested_date: order.requested_date,
        requested_by: order.requested_by || 'Attending Physician',
        notes: order.notes || '',
      },
      patient: {
        patient_id: String(patient.id),
        name_ar: patient.name_ar || patient.first_name + ' ' + patient.last_name,
        name_en: patient.name_en || patient.first_name + ' ' + patient.last_name,
        phone: patient.phone,
        date_of_birth: patient.date_of_birth,
        sex: patient.gender,
        national_id: patient.national_id,
      },
      tests,
      financials: {
        subtotal,
        discount_type: 'NONE',
        discount_value: 0,
        discount_amount: discountAmount,
        net_total: netTotal,
        paid,
        balance,
        payment_status: balance === 0 ? 'PAID' : paid > 0 ? 'PARTIALLY_PAID' : 'UNPAID',
      },
      payments: [
        {
          id: 1,
          amount: paid,
          method: 'CASH',
          created_by: 'admin',
          created_at: Math.floor(Date.now() / 1000),
        },
      ],
    });
  }

  // --- 8. Order Clinical Interpretation ---
  const interpMatch = url.match(/\/orders\/([^/]+)\/interpretation/);
  if (interpMatch) {
    const rawOrderId = decodeURIComponent(interpMatch[1]);
    const interp = db.interpretations[rawOrderId] || {
      order_id: rawOrderId,
      latest_version: {
        version_number: 1,
        author_id: 1,
        author_name: 'Demo Administrator',
        clinical_title: 'Consultant Clinical Pathologist',
        summary_text_en: 'Clinical analysis verified under ISO 15189 rules. Normal biological parameters observed.',
        summary_text_ar: 'تم فحص وتدقيق النتائج المخبرية وفق المعايير الطبية المعتمدة.',
        signature_hash: 'SIG-VERIFIED-ISO15189-DRKAMAL',
        signed_at: new Date().toISOString(),
      },
    };
    return res({ status: 'success', data: interp });
  }

  if (url.includes('/clinical/templates')) {
    return res({ status: 'success', data: db.templates });
  }

  // --- 8.1 Order Payments ---
  const paymentMatch = url.match(/\/orders\/([^/]+)\/payments/);
  if (paymentMatch && method === 'post') {
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    return res({
      status: 'success',
      data: {
        id: Math.floor(1000 + Math.random() * 9000),
        amount: body.amount || 0,
        method: body.method || 'CASH',
        created_at: Math.floor(Date.now() / 1000),
      },
    }, 201);
  }

  // --- 9. Orders CRUD ---
  if (url.startsWith('/orders')) {
    const matchId = url.match(/\/orders\/(\d+|ORD-[^/]+)/);
    if (matchId) {
      const oid = matchId[1];
      const found = db.orders.find((o) => String(o.id) === oid || o.order_id === oid);
      if (found) {
        return res({ data: found, order: found });
      }
    }

    if (method === 'get') {
      return res({ data: db.orders, total: db.orders.length, orders: db.orders });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const newOrder = {
        ...body,
        id: db.orders.length + 1,
        order_id: `ORD-${today}-${String(db.orders.length + 1).padStart(4, '0')}`,
        sample_id: String(body.sample_id || `SMP-${today}-${String(db.orders.length + 1).padStart(4, '0')}`),
        status: 'PENDING',
        priority: body.priority || 'NORMAL',
        requested_date: Math.floor(Date.now() / 1000),
        created_at: new Date().toISOString(),
      };
      db.orders.unshift(newOrder);
      saveDemoDB(db);
      return res({ data: newOrder, order: newOrder }, 201);
    }
  }

  // --- 10. Test Definitions & Profiles ---
  if (url.includes('/test-definitions') || url.includes('/catalog/tests')) {
    return res({ data: db.testDefinitions, total: db.testDefinitions.length, items: db.testDefinitions });
  }

  if (url.includes('/test-profiles') || url.includes('/catalog/profiles')) {
    return res({ data: db.testProfiles, total: db.testProfiles.length, items: db.testProfiles });
  }

  // --- 11. Results CRUD ---
  if (url.startsWith('/results')) {
    if (method === 'get') {
      return res({ data: db.results, total: db.results.length, results: db.results });
    }
    if (method === 'post') {
      const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
      const newResult = { ...body, id: db.results.length + 1, status: 'VALIDATED' };
      db.results.push(newResult);
      saveDemoDB(db);
      return res({ data: newResult, result: newResult }, 201);
    }
  }

  // --- 12. Invoices & Billing ---
  if (url.includes('/invoices')) {
    return res({ data: db.invoices, total: db.invoices.length });
  }

  // --- 13. Audit Trail ---
  if (url.includes('/audit') || url.includes('/audit-trail')) {
    return res({ data: db.auditLogs, total: db.auditLogs.length });
  }

  // --- 14. Partner Labs & Referrals ---
  if (url.includes('/referral-labs')) {
    return res({ data: db.referralLabs, total: db.referralLabs.length });
  }

  if (url.includes('/sample-referrals')) {
    return res({ data: db.sampleReferrals, total: db.sampleReferrals.length });
  }

  // --- 15. B2B Management ---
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

  // --- 16. Finance & Expenses ---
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

  if (url.includes('/finance/summary') || url.includes('/finance/report')) {
    const totalExp = (db.expenses || []).reduce((s, e) => s + (e.amount || 0), 0) + 19820.0;
    const totalRev = (db.invoices || []).reduce((s, i) => s + (i.net_total || 0), 0) + 38400.0;
    const totalCollected = (db.invoices || []).reduce((s, i) => s + (i.paid || 0), 0) + 32100.0;
    const ar = Math.max(0, totalRev - totalCollected);
    const expByCat: Record<string, number> = {
      REAGENTS: 8450.0,
      CONSUMABLES: 3620.0,
      SALARIES: 14500.0,
      UTILITIES: 2400.0,
      MAINTENANCE: 1850.0,
      RENT: 6000.0,
      OTHER: 1200.0,
    };
    return res({
      data: {
        total_revenue: totalRev,
        total_collected: totalCollected,
        accounts_receivable: ar,
        total_expenses: totalExp,
        net_profit: totalRev - totalExp,
        expenses_by_category: expByCat,
        expense_by_category: expByCat,
        revenue_by_status: {
          PAID: totalCollected,
          PARTIALLY_PAID: ar * 0.6,
          UNPAID: ar * 0.4,
        },
      },
    });
  }

  // --- 17. Quality Control & Analyzers ---
  if (url.includes('/qc/runs')) {
    return res({ data: db.qcRuns });
  }

  if (url.includes('/qc/lots')) {
    return res({ data: db.qcLots });
  }

  if (url.includes('/analyzers/inbox')) {
    return res({ data: db.analyzerInbox });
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

export default handleDemoRequest;
