import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { B2bManagement } from '../pages/B2bManagement';
import * as b2bServiceModule from '../services/b2b';
import { LocaleProvider } from '../context/LocaleContext';
import { AuthProvider } from '../context/AuthContext';
import type { B2bClient, HomeVisitBooking } from '../types/b2b';

vi.mock('../services/b2b', () => ({
  b2bService: {
    getClients: vi.fn(),
    getHomeVisits: vi.fn(),
    createClient: vi.fn(),
    updateClient: vi.fn(),
    deleteClient: vi.fn(),
    getPriceRules: vi.fn(),
    setPriceRule: vi.fn(),
    deletePriceRule: vi.fn(),
    getTransactions: vi.fn(),
    recordPayment: vi.fn(),
    calculatePricing: vi.fn(),
    createHomeVisit: vi.fn(),
    updateHomeVisit: vi.fn(),
  },
}));

const mockClients: B2bClient[] = [
  {
    id: 1,
    client_code: 'HOSP-001',
    name_ar: 'مستشفى الأمل التخصصي',
    name_en: 'Al-Amal Specialized Hospital',
    client_type: 'HOSPITAL',
    contact_person: 'Dr. Mahmoud Fawzy',
    phone: '01012345678',
    whatsapp: '01012345678',
    email: 'info@alamal.com',
    address: 'Cairo, Egypt',
    tax_registration: 'TAX-12345',
    pricing_model: 'CUSTOM_PRICE',
    default_discount_pct: 20,
    default_commission_pct: 0,
    credit_limit: 50000,
    payment_terms: 'MONTHLY',
    current_balance: 14500,
    is_active: true,
    notes: 'Primary monthly partner',
    created_at: 1700000000,
    updated_at: 1700000000,
  },
  {
    id: 2,
    client_code: 'DOC-002',
    name_ar: 'د. أحمد خليل',
    name_en: 'Dr. Ahmed Khalil',
    client_type: 'DOCTOR',
    contact_person: 'Dr. Ahmed',
    phone: '01123456789',
    whatsapp: '01123456789',
    email: 'dr.ahmed@example.com',
    address: 'Giza, Egypt',
    tax_registration: '',
    pricing_model: 'DISCOUNT_PERCENT',
    default_discount_pct: 0,
    default_commission_pct: 10,
    credit_limit: 0,
    payment_terms: 'CASH',
    current_balance: 750,
    is_active: true,
    notes: 'Cardiology referral',
    created_at: 1700000000,
    updated_at: 1700000000,
  },
];

const mockHomeVisits: HomeVisitBooking[] = [
  {
    id: 1,
    visit_code: 'HV-2026-1001',
    patient_name: 'Hassan Mahmoud',
    patient_phone: '01234567890',
    patient_address: '14 Nile Corniche, Maadi, Cairo',
    landmark: 'Near Grand Mall',
    scheduled_date: '2026-10-25',
    scheduled_time_slot: '10:00 - 12:00',
    requested_tests: 'CBC, Lipid Profile',
    assigned_phlebotomist: 'Nurse Ali',
    visit_fee: 100,
    status: 'PENDING',
    notes: 'Elderly patient',
    created_at: 1700000000,
    updated_at: 1700000000,
  },
];

const renderComponent = () => {
  return render(
    <AuthProvider>
      <LocaleProvider>
        <BrowserRouter>
          <B2bManagement />
        </BrowserRouter>
      </LocaleProvider>
    </AuthProvider>
  );
};

describe('B2bManagement Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(b2bServiceModule.b2bService.getClients).mockResolvedValue(mockClients);
    vi.mocked(b2bServiceModule.b2bService.getHomeVisits).mockResolvedValue(mockHomeVisits);
  });

  it('renders B2B hub title, KPIs, and partner rows', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/HOSP-001/i)).toBeInTheDocument();
      expect(screen.getByText(/مستشفى الأمل التخصصي/i)).toBeInTheDocument();
      expect(screen.getByText(/DOC-002/i)).toBeInTheDocument();
      expect(screen.getByText(/د. أحمد خليل/i)).toBeInTheDocument();
    });

    // Check financial figures in table
    expect(screen.getAllByText(/14,?500/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/750/i).length).toBeGreaterThan(0);
  });

  it('filters by search term correctly', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/HOSP-001/i)).toBeInTheDocument();
    });

    const searchInputs = screen.getAllByPlaceholderText(/بحث|search/i);
    const searchInput = searchInputs[searchInputs.length - 1];
    fireEvent.change(searchInput, { target: { value: 'Ahmed' } });

    await waitFor(() => {
      expect(screen.getByText(/DOC-002/i)).toBeInTheDocument();
      expect(screen.queryByText(/HOSP-001/i)).not.toBeInTheDocument();
    });
  });

  it('switches to Home Visits tab and displays scheduled visits', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/HOSP-001/i)).toBeInTheDocument();
    });

    const homeVisitTab = screen.getByRole('button', { name: /الزيارات المنزلية|Home Visits/i });
    fireEvent.click(homeVisitTab);

    await waitFor(() => {
      expect(screen.getByText(/HV-2026-1001/i)).toBeInTheDocument();
      expect(screen.getByText(/Hassan Mahmoud/i)).toBeInTheDocument();
      expect(screen.getByText(/14 Nile Corniche/i)).toBeInTheDocument();
    });
  });

  it('opens New Partner modal when clicking button', async () => {
    renderComponent();

    await waitFor(() => {
      expect(screen.getByText(/HOSP-001/i)).toBeInTheDocument();
    });

    const newBtn = screen.getByRole('button', { name: /إضافة شريك جديد|New Partner/i });
    fireEvent.click(newBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/كود الشريك|Partner Code/i).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByPlaceholderText(/مثال: مستشفى الأمل التخصصي/i)).toBeInTheDocument();
    });
  });
});
