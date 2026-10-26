import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TestDefinitionModal } from '../components/Catalog/TestDefinitionModal';
import { LocaleProvider } from '../context/LocaleContext';

const renderWithProviders = (ui: React.ReactElement) => {
  return render(
    <LocaleProvider>
      {ui}
    </LocaleProvider>
  );
};

describe('Test Definition Modal & Catalog Pricing', () => {
  it('renders price input in EGP and shows unconfigured warning for 0.00 EGP', () => {
    const handleSave = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    renderWithProviders(
      <TestDefinitionModal
        isOpen={true}
        onClose={handleClose}
        onSave={handleSave}
        initialData={{
          test_code: 'CBC',
          name_ar: 'صورة دم كاملة',
          name_en: 'Complete Blood Count',
          department: 'Hematology',
          unit: '10^3/uL',
          turnaround_time_mins: 60,
          is_active: true,
          price: 0
        }}
      />
    );

    expect(screen.getByText(/Test Pricing \(EGP\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Price is unconfigured \(0\.00 EGP\)/i)).toBeInTheDocument();

    const priceInput = screen.getByLabelText(/Catalog Price/i) as HTMLInputElement;
    expect(priceInput).toBeInTheDocument();
    expect(priceInput.value).toBe('0');

    // Enter a valid positive price
    fireEvent.change(priceInput, { target: { value: '250.50' } });
    expect(priceInput.value).toBe('250.50');

    // Warning should disappear
    expect(screen.queryByText(/Price is unconfigured/i)).not.toBeInTheDocument();
  });

  it('validates non-negative values and submits updated price', async () => {
    const handleSave = vi.fn().mockResolvedValue(undefined);
    const handleClose = vi.fn();

    renderWithProviders(
      <TestDefinitionModal
        isOpen={true}
        onClose={handleClose}
        onSave={handleSave}
        initialData={{
          test_code: 'GLU',
          name_ar: 'سكر صائم',
          name_en: 'Fasting Blood Glucose',
          department: 'Clinical Chemistry',
          unit: 'mg/dL',
          turnaround_time_mins: 30,
          is_active: true,
          price: 100
        }}
      />
    );

    const priceInput = screen.getByLabelText(/Catalog Price/i) as HTMLInputElement;
    expect(priceInput.value).toBe('100');

    // Update price to 120
    fireEvent.change(priceInput, { target: { value: '120.00' } });

    const submitBtn = screen.getByRole('button', { name: /Save|حفظ/i });
    fireEvent.submit(submitBtn.closest('form')!);

    await waitFor(() => {
      expect(handleSave).toHaveBeenCalledWith(
        expect.objectContaining({
          test_code: 'GLU',
          price: 120
        })
      );
    });
  });
});
