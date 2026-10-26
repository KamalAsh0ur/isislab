import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ResultPrintModal } from '../components/Results/ResultPrintModal';
import { ToastProvider } from '../components/common/Toast';
import { LocaleProvider } from '../context/LocaleContext';
import type { TestResult } from '../types/result';
import type { Order } from '../types/order';
import type { Patient } from '../types/patient';

// Mock dependencies
vi.mock('../services/api', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: { status: 'ok' } }),
    get: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  api: {
    post: vi.fn().mockResolvedValue({ data: { status: 'ok' } }),
    get: vi.fn().mockResolvedValue({ data: { data: [] } }),
  }
}));

vi.mock('react-barcode', () => ({
  default: ({ value, format }: any) => (
    <div data-testid="barcode-rendered" data-value={value} data-format={format}>
      *{value}*
    </div>
  ),
}));

vi.mock('../services/orders', () => ({
  getOrderById: vi.fn().mockResolvedValue({
    id: 1,
    order_id: 'ORD-2026-001',
    patient_id: 'P100',
    sample_id: 'S200',
    test_type: 'Comprehensive Metabolic Panel',
    status: 'VALIDATED',
    priority: 'ROUTINE',
    requested_date: 1700000000,
    requested_by: 'Dr. Sarah Smith',
    created_at: 1700000000,
  } as unknown as Order),
}));

vi.mock('../services/patients', () => ({
  patientsService: {
    getPatient: vi.fn().mockResolvedValue({
      id: 1,
      patient_id: 'P100',
      name_en: 'John Doe',
      name_ar: 'جون دو',
      sex: 'Male',
      date_of_birth: '1985-05-15',
      phone: '+201012345678',
    } as unknown as Patient),
  },
}));

vi.mock('../services/results', () => ({
  getResults: vi.fn().mockResolvedValue({
    results: [
      {
        id: 1,
        result_id: 'R101',
        order_id: 'ORD-2026-001',
        test_definition_id: 1,
        test_parameter: 'Fasting Plasma Glucose',
        value: '142',
        unit: 'mg/dL',
        reference_range: '70 - 99 mg/dL',
        reference_low: 70,
        reference_high: 99,
        flag: 'HIGH',
        status: 'VALIDATED',
        measured_by: 'operator1',
        measured_date: 1700001000,
        comment: 'High blood sugar noted',
      },
      {
        id: 2,
        result_id: 'R102',
        order_id: 'ORD-2026-001',
        test_definition_id: 2,
        test_parameter: 'HbA1c',
        value: '6.8',
        unit: '%',
        reference_range: '4.0 - 5.6 %',
        reference_low: 4.0,
        reference_high: 5.6,
        flag: 'HIGH',
        status: 'VALIDATED',
        measured_by: 'operator1',
        measured_date: 1700001000,
        comment: '',
      }
    ] as TestResult[],
    total: 2,
  }),
}));

vi.mock('../services/interpretations', () => ({
  getInterpretation: vi.fn().mockResolvedValue({
    interpretation: {
      order_id: 'ORD-2026-001',
      status: 'FINAL_SIGNED',
      current_version: 1,
      latest_version: {
        version_number: 1,
        summary_text_en: 'Diagnostic profile indicative of Type 2 Diabetes Mellitus.',
        summary_text_ar: 'الملف التشخيصي يشير إلى داء السكري من النوع الثاني.',
        recommendations_en: 'Clinical correlation and endocrinology consult advised.',
        recommendations_ar: 'يُنصح بالمتابعة السريرية واستشارة أخصائي الغدد الصماء.',
        signed_by_name: 'Dr. Mahmoud El-Sayed',
        signed_by_title: 'MD, FRCPath Consultant',
        signed_at: 1700002000,
      }
    }
  }),
}));

vi.mock('react-to-print', () => ({
  useReactToPrint: ({ onAfterPrint }: any) => () => {
    if (onAfterPrint) onAfterPrint();
  },
}));

vi.mock('html2canvas', () => ({
  default: vi.fn().mockResolvedValue({
    toDataURL: () => 'data:image/png;base64,mock',
    width: 800,
    height: 1100,
  }),
}));

vi.mock('html2canvas-pro', () => ({
  default: vi.fn().mockResolvedValue({
    toDataURL: () => 'data:image/png;base64,mock',
    width: 800,
    height: 1100,
  }),
}));

vi.mock('jspdf', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      internal: {
        pageSize: {
          getWidth: () => 210,
          getHeight: () => 297,
        },
      },
      addImage: vi.fn(),
      save: vi.fn(),
    })),
  };
});

describe('ResultPrintModal Component', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const mockResult: TestResult = {
    id: 1,
    result_id: 'R101',
    order_id: 'ORD-2026-001',
    test_definition_id: 1,
    test_parameter: 'Fasting Plasma Glucose',
    value: '142',
    unit: 'mg/dL',
    reference_range: '70 - 99 mg/dL',
    reference_low: 70,
    reference_high: 99,
    flag: 'HIGH',
    status: 'VALIDATED',
    measured_by: 'operator1',
    measured_date: 1700001000,
    comment: 'High blood sugar noted',
    reviewed_date: 0,
    reviewed_by: '',
    validated_date: 0,
    validated_by: '',
    released_date: 0,
    released_by: '',
  };

  const renderModal = (props: Partial<React.ComponentProps<typeof ResultPrintModal>> = {}) => {
    return render(
      <LocaleProvider>
        <ToastProvider>
          <ResultPrintModal
            isOpen={true}
            onClose={vi.fn()}
            result={mockResult}
            orderId="ORD-2026-001"
            {...props}
          />
        </ToastProvider>
      </LocaleProvider>
    );
  };

  it('renders report preview modal when open', async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Laboratory Report Preview|معاينة التقرير المخبري/i)).toBeInTheDocument();
    });

    // Verify order ID is shown in modal header
    expect(screen.getByText(/Order #ORD-2026-001/i)).toBeInTheDocument();
  });

  it('displays patient demographics and laboratory tests in the preview', async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getAllByText(/John Doe/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Fasting Plasma Glucose/i)).toBeInTheDocument();
      expect(screen.getByText('142')).toBeInTheDocument();
      expect(screen.getByText(/HbA1c/i)).toBeInTheDocument();
    });
  });

  it('displays ISO 15189 clinical interpretation and signed doctor details', async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getAllByText(/John Doe/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Dr. Mahmoud El-Sayed/i)).toBeInTheDocument();
    });
  });

  it('supports switching scope between all order tests and single test certificate', async () => {
    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/All Tests|جميع فحوصات الطلب/i)).toBeInTheDocument();
    });

    // Click single test only
    const singleTestBtn = screen.getByText(/This Test Only|هذا الفحص فقط/i);
    fireEvent.click(singleTestBtn);

    // Fasting Plasma Glucose should remain, but HbA1c should be omitted in single test certificate
    await waitFor(() => {
      expect(screen.getByText(/Fasting Plasma Glucose/i)).toBeInTheDocument();
      expect(screen.queryByText(/HbA1c/i)).not.toBeInTheDocument();
    });
  });

  it('triggers audit logging when print report button is clicked', async () => {
    const apiModule = await import('../services/api');
    renderModal();

    await waitFor(() => {
      expect(screen.getByText(/Print Report|طباعة التقرير/i)).toBeInTheDocument();
    });

    const printButton = screen.getByText(/Print Report|طباعة التقرير/i).closest('button');
    expect(printButton).not.toBeNull();
    fireEvent.click(printButton!);

    expect(apiModule.default.post).toHaveBeenCalledWith(
      expect.stringMatching(/\/audit$/),
      expect.objectContaining({
        action: 'PRINT',
        entity_id: 'R101',
      })
    );
  });

  it('calls onClose when close button is clicked', async () => {
    const onCloseMock = vi.fn();
    renderModal({ onClose: onCloseMock });

    await waitFor(() => {
      expect(screen.getByTitle(/Close|إغلاق/i)).toBeInTheDocument();
    });

    const closeBtn = screen.getByTitle(/Close|إغلاق/i);
    fireEvent.click(closeBtn);

    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });

  describe('LabReportTemplate Direct Multi-Discipline Rendering', () => {
    it('renders CBC with differential white cell count, relative % and absolute /uL', async () => {
      const LabReportTemplate = (await import('../components/LabReportTemplate')).default;

      const cbcOrder = {
        id: 10,
        order_id: 'ORD-CBC-001',
        test_type: 'Complete Blood Picture (CBC)',
        requested_date: 1792152600,
        sample_id: 'SAMP-4927183',
        lab_no: '4927183',
      };

      const cbcPatient = {
        id: 20,
        patient_id: '4928914-0',
        name_ar: 'ندي محمد حسين',
        name_en: 'Nadi Mohamed Hussein',
        sex: 'Female',
        date_of_birth: '1999-01-01',
        referring_physician: 'اتقان ناهيا',
      };

      const cbcResults = [
        { test_parameter: 'RBC', value: '4.45', unit: 'x10^6/uL', reference_range: '3.80 - 5.20', flag: 'NORMAL' },
        { test_parameter: 'Hemoglobin (Hb)', value: '11.9', unit: 'g/dL', reference_range: '12.0 - 15.0', reference_low: 12.0, reference_high: 15.0, flag: 'LOW' },
        { test_parameter: 'HCT', value: '36.5', unit: '%', reference_range: '37.0 - 47.0', reference_low: 37.0, reference_high: 47.0, flag: 'LOW' },
        { test_parameter: 'MCV', value: '82', unit: 'fl', reference_range: '80 - 100', flag: 'NORMAL' },
        { test_parameter: 'Total Leucocytic Count (TLC)', value: '7.3', unit: 'x10^3/cmm', reference_range: '4.0 - 11.0', flag: 'NORMAL' },
        { test_parameter: 'PLT', value: '184', unit: 'x10^3/cmm', reference_range: '150 - 450', flag: 'NORMAL' },
        // Differential count
        { test_parameter: 'Staff', value: '2', unit: '%', reference_range: 'Up to 6', flag: 'NORMAL' },
        { test_parameter: 'Segmented', value: '69', unit: '%', reference_range: '35 - 80', flag: 'NORMAL' },
        { test_parameter: 'Neutrophils', value: '71', unit: '%', reference_range: '40 - 75', flag: 'NORMAL' },
        { test_parameter: 'Lymphocytes', value: '21', unit: '%', reference_range: '18 - 44', flag: 'NORMAL' },
        { test_parameter: 'Monocytes', value: '6', unit: '%', reference_range: 'Up to 10', flag: 'NORMAL' },
        { test_parameter: 'Eosinophils', value: '2', unit: '%', reference_range: 'Up to 3', flag: 'NORMAL' },
        { test_parameter: 'Basophils', value: '0', unit: '%', reference_range: 'Up to 1', flag: 'NORMAL' },
      ];

      render(
        <LocaleProvider>
          <LabReportTemplate
            order={cbcOrder}
            patient={cbcPatient}
            results={cbcResults}
            letterheadMode={true}
          />
        </LocaleProvider>
      );

      // Verify category ribbon and title
      expect(screen.getByText('Hematology Report')).toBeInTheDocument();
      expect(screen.getByText('Complete Blood Picture (CBC)')).toBeInTheDocument();

      // Verify patient demographics
      expect(screen.getByText('4927183')).toBeInTheDocument();
      expect(screen.getByText('4928914-0')).toBeInTheDocument();
      expect(screen.getByText(/ندي محمد حسين/i)).toBeInTheDocument();
      expect(screen.getByText(/اتقان ناهيا/i)).toBeInTheDocument();

      // Verify CBC parameters
      expect(screen.getByText('RBC')).toBeInTheDocument();
      expect(screen.getByText('4.45')).toBeInTheDocument();
      expect(screen.getByText('Hemoglobin (Hb)')).toBeInTheDocument();
      expect(screen.getByText('11.9')).toBeInTheDocument();

      // Verify differential white cell count section
      expect(screen.getByText(/Differential white cell Count/i)).toBeInTheDocument();
      expect(screen.getByText('Neutrophils')).toBeInTheDocument();
      expect(screen.getByText('Lymphocytes')).toBeInTheDocument();
    });

    it('renders Microbiology Stool Analysis with Physical and Microscopic Examination without unit column', async () => {
      const LabReportTemplate = (await import('../components/LabReportTemplate')).default;

      const stoolOrder = {
        id: 11,
        order_id: 'ORD-STOOL-001',
        test_type: 'Stool Analysis',
        requested_date: 1792152600,
        lab_no: '4927205',
      };

      const stoolPatient = {
        id: 21,
        patient_id: '4928936-0',
        name_ar: 'شاهيناز عزت سعد',
        sex: 'Female',
        date_of_birth: '2008-01-01',
        referring_physician: 'اتقان ناهيا',
      };

      const stoolResults = [
        // Physical Examination
        { test_parameter: 'Colour', value: 'Brownish', reference_range: 'Brown' },
        { test_parameter: 'Reaction', value: 'Alkaline', reference_range: '' },
        { test_parameter: 'Consistency', value: 'Semiformed', reference_range: '' },
        // Microscopic Examination
        { test_parameter: 'Pus Cells', value: '3-5', reference_range: '0 - 5' },
        { test_parameter: 'RBCs', value: '2-4', reference_range: '0 - 5' },
        { test_parameter: 'Vegetable Cells', value: '+', reference_range: 'Absent' },
      ];

      render(
        <LocaleProvider>
          <LabReportTemplate
            order={stoolOrder}
            patient={stoolPatient}
            results={stoolResults}
            letterheadMode={false}
          />
        </LocaleProvider>
      );

      // Verify Microbiology category ribbon
      expect(screen.getByText('Microbiology Report')).toBeInTheDocument();
      expect(screen.getByText('Stool Analysis')).toBeInTheDocument();

      // Verify Physical and Microscopic groups
      expect(screen.getByText('Physical Examination')).toBeInTheDocument();
      expect(screen.getByText('Microscopic Examination')).toBeInTheDocument();
      expect(screen.getByText('Brownish')).toBeInTheDocument();
      expect(screen.getByText('3-5')).toBeInTheDocument();
      expect(screen.getByText('2-4')).toBeInTheDocument();
    });

    it('handles missing reference intervals and optional demographics gracefully', async () => {
      const LabReportTemplate = (await import('../components/LabReportTemplate')).default;

      const minimalOrder = {
        id: 12,
        order_id: 'ORD-MIN-001',
        test_type: 'Qualitative Screen',
      };

      const minimalPatient = {
        id: 22,
        patient_id: 'P999',
      };

      const minimalResults = [
        { test_parameter: 'Rapid Screen', value: 'NEGATIVE', unit: '-', flag: 'NORMAL' },
      ];

      render(
        <LocaleProvider>
          <LabReportTemplate
            order={minimalOrder}
            patient={minimalPatient}
            results={minimalResults}
          />
        </LocaleProvider>
      );

      expect(screen.getByText('Rapid Screen')).toBeInTheDocument();
      expect(screen.getByText('NEGATIVE')).toBeInTheDocument();
      expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
    });
  });
});
