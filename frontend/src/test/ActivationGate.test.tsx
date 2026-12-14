import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ActivationGate } from '../components/Auth/ActivationGate';
import * as systemService from '../services/system';
import { LocaleProvider } from '../context/LocaleContext';

vi.mock('../services/system', () => ({
  getLicenseInfo: vi.fn(),
  activateLicense: vi.fn()
}));

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <LocaleProvider>
      {ui}
    </LocaleProvider>
  );
};

describe('ActivationGate Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders children when license is valid and active', async () => {
    vi.mocked(systemService.getLicenseInfo).mockResolvedValue({
      product: 'ISIS-LAB',
      license_id: 'LIC-PERP-12345',
      edition: 'ENTERPRISE',
      customer_id: 'CUST-01',
      customer_name: 'Alexandria Specialized Clinical Lab',
      issued_at: 1700000000,
      maintenance_end: 4000000000,
      max_workstations: 10,
      device_id: 'ISIS-HWID-AA11BB22CC33',
      features: ['CLINICAL_LIMS'],
      status: 'VALID',
      status_message: 'License verified successfully.',
      is_valid: true,
      perpetual: true,
      hwid: 'ISIS-HWID-AA11BB22CC33'
    });

    renderWithProviders(
      <ActivationGate>
        <div data-testid="protected-content">Clinical LIMS Main Content</div>
      </ActivationGate>
    );

    await waitFor(() => {
      expect(screen.getByTestId('protected-content')).toBeInTheDocument();
    });

    expect(screen.queryByText(/Activation Required/i)).not.toBeInTheDocument();
  });

  it('renders Activation Gate when license is invalid or missing', async () => {
    vi.mocked(systemService.getLicenseInfo).mockResolvedValue({
      product: 'ISIS-LAB',
      license_id: '',
      edition: 'COMMERCIAL',
      customer_id: '',
      customer_name: '',
      issued_at: 0,
      maintenance_end: 0,
      max_workstations: 1,
      device_id: '',
      features: [],
      status: 'NO_LICENSE',
      status_message: 'No license found',
      is_valid: false,
      perpetual: true,
      hwid: 'ISIS-HWID-998877665544',
      developer: {
        name: 'ISIS Lab maintainers',
        company: 'ISIS Lab maintainers',
        phone: '+200000000000',
        whatsapp: '+200000000000',
        website: 'https://github.com/KamalAsh0ur/isislab'
      }
    });

    renderWithProviders(
      <ActivationGate>
        <div data-testid="protected-content">Clinical LIMS Main Content</div>
      </ActivationGate>
    );

    await waitFor(() => {
      expect(screen.queryByTestId('protected-content')).not.toBeInTheDocument();
      expect(screen.getByText('ISIS-HWID-998877665544')).toBeInTheDocument();
      expect(screen.getAllByText(/ISIS Lab maintainers/i).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/ISIS Lab maintainers/i).length).toBeGreaterThan(0);
    });

    // Check presence of WhatsApp link and developer phone
    const links = screen.getAllByRole('link');
    const waLink = links.find((l) => l.getAttribute('href')?.includes('wa.me/200000000000'));
    expect(waLink).toBeDefined();

    // Check copy code button exists
    const copyBtn = screen.getByRole('button', { name: /Copy Code|نسخ الكود/i });
    expect(copyBtn).toBeInTheDocument();
  });

  it('submits activation key and unlocks on success', async () => {
    vi.mocked(systemService.getLicenseInfo).mockResolvedValueOnce({
      product: 'ISIS-LAB',
      license_id: '',
      edition: 'COMMERCIAL',
      customer_id: '',
      customer_name: '',
      issued_at: 0,
      maintenance_end: 0,
      max_workstations: 1,
      device_id: '',
      features: [],
      status: 'NO_LICENSE',
      status_message: 'No license found',
      is_valid: false,
      perpetual: true,
      hwid: 'ISIS-HWID-1234567890AB'
    }).mockResolvedValueOnce({
      product: 'ISIS-LAB',
      license_id: 'LIC-PERP-9999',
      edition: 'ENTERPRISE',
      customer_id: 'CUST-01',
      customer_name: 'Cairo Medical Diagnostics',
      issued_at: 1700000000,
      maintenance_end: 4000000000,
      max_workstations: 5,
      device_id: 'ISIS-HWID-1234567890AB',
      features: ['CLINICAL_LIMS'],
      status: 'VALID',
      status_message: 'Activated',
      is_valid: true,
      perpetual: true,
      hwid: 'ISIS-HWID-1234567890AB'
    });

    vi.mocked(systemService.activateLicense).mockResolvedValue({
      status: 'success',
      message: 'License activated successfully',
      license: {
        product: 'ISIS-LAB',
        license_id: 'LIC-PERP-9999',
        edition: 'ENTERPRISE',
        customer_id: 'CUST-01',
        customer_name: 'Cairo Medical Diagnostics',
        issued_at: 1700000000,
        maintenance_end: 4000000000,
        max_workstations: 5,
        device_id: 'ISIS-HWID-1234567890AB',
        features: ['CLINICAL_LIMS'],
        status: 'VALID',
        status_message: 'Activated',
        is_valid: true,
        perpetual: true,
        hwid: 'ISIS-HWID-1234567890AB'
      }
    });

    renderWithProviders(
      <ActivationGate>
        <div data-testid="protected-content">Unlocked Clinical LIMS</div>
      </ActivationGate>
    );

    await waitFor(() => {
      expect(screen.getByText('ISIS-HWID-1234567890AB')).toBeInTheDocument();
    });

    const textarea = screen.getByRole('textbox');
    fireEvent.change(textarea, { target: { value: 'ISIS-ACT-eyJhbGciOiJSUzI1NiJ9' } });

    const submitBtn = screen.getByRole('button', { name: /Activate ISIS Lab Now|تفعيل ISIS Lab الآن/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(systemService.activateLicense).toHaveBeenCalledWith('ISIS-ACT-eyJhbGciOiJSUzI1NiJ9');
    });
  });
});
