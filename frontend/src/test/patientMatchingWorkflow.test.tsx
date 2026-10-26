import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { OrderCreateModal } from '../components/Orders/OrderCreateModal';
import { LocaleProvider } from '../context/LocaleContext';
import { patientsService } from '../services/patients';
import { getSamples } from '../services/samples';
import { b2bService } from '../services/b2b';

vi.mock('../services/patients', () => ({
  patientsService: {
    matchPatients: vi.fn(),
    createPatient: vi.fn(),
  }
}));

vi.mock('../services/samples', () => ({
  getSamples: vi.fn().mockResolvedValue({ samples: [], total: 0 }),
}));

vi.mock('../services/b2b', () => ({
  b2bService: {
    getClients: vi.fn().mockResolvedValue([]),
    calculatePricing: vi.fn(),
  }
}));

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <LocaleProvider>
      {ui}
    </LocaleProvider>
  );
};

describe('Order Creation Patient Identification & Duplicate Detection Workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('searches patients and displays candidate matches with confidence scores', async () => {
    vi.mocked(patientsService.matchPatients).mockResolvedValue({
      exact_match: false,
      match_count: 2,
      candidates: [
        {
          id: 101,
          patient_id: 'P-101',
          name_ar: 'أحمد محمود علي',
          name_en: 'Ahmed Mahmoud Ali',
          phone: '01011112222',
          sex: 'M',
          date_of_birth: '1990-05-12',
          confidence: 90,
          match_type: 'NAME_MATCH'
        },
        {
          id: 102,
          patient_id: 'P-102',
          name_ar: 'أحمد محمود حسن',
          name_en: 'Ahmed Mahmoud Hassan',
          phone: '01033334444',
          sex: 'M',
          date_of_birth: '1985-11-20',
          confidence: 75,
          match_type: 'FUZZY_MATCH'
        }
      ]
    });

    renderWithProviders(
      <OrderCreateModal
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText(/Patient Identification & Verification/i)).toBeInTheDocument();

    const searchInput = screen.getByPlaceholderText(/Search patient by telephone number/i);
    fireEvent.change(searchInput, { target: { value: 'أحمد محمود' } });

    const searchBtn = screen.getByRole('button', { name: /Search/i });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(patientsService.matchPatients).toHaveBeenCalledWith({ name: 'أحمد محمود' });
      expect(screen.getByText('2 Matching Patient(s) Found')).toBeInTheDocument();
      expect(screen.getByText('أحمد محمود علي')).toBeInTheDocument();
      expect(screen.getByText('أحمد محمود حسن')).toBeInTheDocument();
    });

    // Operator selects the verified candidate
    const selectBtns = screen.getAllByRole('button', { name: /Select/i });
    fireEvent.click(selectBtns[0]);

    // Transition to CONFIRMED state
    await waitFor(() => {
      expect(screen.getByText(/Verified & Confirmed/i)).toBeInTheDocument();
      expect(screen.getByText('MRN: P-101')).toBeInTheDocument();
    });
  });

  it('validates 3-part name when creating a new patient', async () => {
    renderWithProviders(
      <OrderCreateModal
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    const newBtn = screen.getByRole('button', { name: /New/i });
    fireEvent.click(newBtn);

    expect(screen.getByText(/Register New Patient/i)).toBeInTheDocument();

    // Try submitting with only 2 parts in name
    const nameInput = screen.getByPlaceholderText(/e\.g\. محمد أحمد علي/i);
    fireEvent.change(nameInput, { target: { value: 'محمد أحمد' } });

    const phoneInput = screen.getByPlaceholderText('01012345678');
    fireEvent.change(phoneInput, { target: { value: '01012345678' } });

    const saveBtn = screen.getByRole('button', { name: /Save & Confirm Patient/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText(/Mandatory: Patient name must contain at least 3 parts/i)).toBeInTheDocument();
    });
  });
});
