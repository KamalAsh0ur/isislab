import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BarcodePrinterModal } from '../components/Samples/BarcodePrinterModal';
import { BarcodeLabel } from '../components/Samples/BarcodeLabel';
import { ToastProvider } from '../components/common/Toast';
import { LocaleProvider } from '../context/LocaleContext';
import {
  generateClientBarcode,
  generateZpl,
  LABEL_PRESETS,
  type BarcodeLabelData,
} from '../utils/barcodeUtils';
import api from '../services/api';

// Mock dependencies
vi.mock('../services/api', () => ({
  default: {
    post: vi.fn().mockResolvedValue({ data: { status: 'ok' } }),
    get: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
  api: {
    post: vi.fn().mockResolvedValue({ data: { status: 'ok' } }),
    get: vi.fn().mockResolvedValue({ data: { data: [] } }),
  },
}));

vi.mock('react-to-print', () => ({
  useReactToPrint: ({ onAfterPrint }: any) => () => {
    if (onAfterPrint) onAfterPrint();
  },
}));

// Mock react-barcode so it doesn't rely on canvas/SVG measurement
vi.mock('react-barcode', () => ({
  default: ({ value, format }: any) => (
    <div data-testid="barcode-rendered" data-value={value} data-format={format}>
      {value}
    </div>
  ),
}));

describe('Barcode Utilities (barcodeUtils)', () => {
  it('generates a valid client fallback barcode with date prefix', () => {
    const barcode = generateClientBarcode();
    expect(barcode).toMatch(/^SMP-\d{8}-[A-Z0-9]{4}$/);
  });

  it('provides medical thermal label presets including 50x25mm standard tube', () => {
    expect(LABEL_PRESETS.length).toBeGreaterThanOrEqual(4);
    const standardTube = LABEL_PRESETS.find((p) => p.id === 'tube-50-25');
    expect(standardTube).toBeDefined();
    expect(standardTube?.widthMm).toBe(50);
    expect(standardTube?.heightMm).toBe(25);
  });

  it('generates valid ZPL II instructions for thermal printers', () => {
    const mockItems: BarcodeLabelData[] = [
      {
        sampleId: 'SMP-20261014-A1B2',
        patientName: 'Jane Smith',
        patientId: 'P-9876',
        collectionDate: '2026-10-14T10:30:00Z',
        tubeType: 'K2-EDTA',
        department: 'Hematology',
      },
    ];

    const zpl = generateZpl(mockItems, {
      dpi: 203,
      copies: 2,
      preset: LABEL_PRESETS[0],
    });

    expect(zpl).toContain('^XA');
    expect(zpl).toContain('^XZ');
    expect(zpl).toContain('^PQ2'); // 2 copies
    expect(zpl).toContain('SMP-20261014-A1B2');
    expect(zpl).toContain('Jane Smith');
    expect(zpl).toContain('P-9876');
  });
});

describe('BarcodeLabel Component', () => {
  const sampleData: BarcodeLabelData = {
    sampleId: 'SMP-20261014-8899',
    patientName: 'Ahmed Mahmoud',
    patientId: 'P-12345',
    collectionDate: '2026-10-14T09:00:00Z',
    tubeType: 'Serum Gel',
    tubeColor: '#eab308',
    department: 'Biochemistry',
  };

  it('renders accession ID, patient name, and tube information', () => {
    render(
      <BarcodeLabel
        data={sampleData}
        preset={LABEL_PRESETS[0]}
        barcodeFormat="CODE128"
      />
    );

    expect(screen.getByTestId('barcode-rendered')).toHaveAttribute('data-value', 'SMP-20261014-8899');
    expect(screen.getByText(/Ahmed Mahmoud/)).toBeInTheDocument();
    expect(screen.getByText(/P-12345/)).toBeInTheDocument();
    expect(screen.getByTitle('Serum Gel')).toBeInTheDocument();
    expect(screen.getByText('Biochemistry')).toBeInTheDocument();
  });
});

describe('BarcodePrinterModal Component', () => {
  const sampleItems: BarcodeLabelData[] = [
    {
      sampleId: 'SMP-20261014-001',
      patientName: 'Fatima Ali',
      patientId: 'P-5001',
      collectionDate: '2026-10-14T11:00:00Z',
      tubeType: 'K2-EDTA Whole Blood',
      tubeColor: '#9333ea',
      department: 'CBC',
    },
    {
      sampleId: 'SMP-20261014-002',
      patientName: 'Khaled Hassan',
      patientId: 'P-5002',
      collectionDate: '2026-10-14T11:15:00Z',
      tubeType: 'Sodium Citrate',
      tubeColor: '#3b82f6',
      department: 'Coagulation',
    },
  ];

  let writeTextMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: writeTextMock,
      },
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders modal with sample count and patient preview when open', () => {
    render(
      <LocaleProvider>
        <ToastProvider>
          <BarcodePrinterModal
            isOpen={true}
            onClose={vi.fn()}
            items={sampleItems}
          />
        </ToastProvider>
      </LocaleProvider>
    );

    expect(screen.getByText(/2 Samples/)).toBeInTheDocument();
    expect(screen.getAllByText(/Fatima Ali/).length).toBeGreaterThan(0);
    expect(screen.getByText(/(Print Labels|طباعة الملصقات)/i)).toBeInTheDocument();
    expect(screen.getByText('.ZPL')).toBeInTheDocument();
  });

  it('increments and decrements label copies', () => {
    render(
      <LocaleProvider>
        <ToastProvider>
          <BarcodePrinterModal
            isOpen={true}
            onClose={vi.fn()}
            items={[sampleItems[0]]}
          />
        </ToastProvider>
      </LocaleProvider>
    );

    const plusBtn = screen.getByText('+');
    const minusBtn = screen.getByText('-');

    expect(screen.getByText('1', { selector: 'span.font-mono' })).toBeInTheDocument();

    fireEvent.click(plusBtn);
    expect(screen.getByText('2', { selector: 'span.font-mono' })).toBeInTheDocument();

    fireEvent.click(minusBtn);
    expect(screen.getByText('1', { selector: 'span.font-mono' })).toBeInTheDocument();
  });

  it('handles direct thermal print and logs audit trail for ISO 15189 compliance', async () => {
    const handleClose = vi.fn();
    const handlePrinted = vi.fn();

    render(
      <LocaleProvider>
        <ToastProvider>
          <BarcodePrinterModal
            isOpen={true}
            onClose={handleClose}
            items={sampleItems}
            onPrinted={handlePrinted}
          />
        </ToastProvider>
      </LocaleProvider>
    );

    const printBtn = screen.getByText(/(Print Labels|طباعة الملصقات)/i);
    fireEvent.click(printBtn);

    await waitFor(() => {
      expect(handlePrinted).toHaveBeenCalled();
      expect(api.post).toHaveBeenCalledWith(
        expect.stringMatching(/\/audit$/),
        expect.objectContaining({
          action: 'PRINT',
          entity_type: 'SAMPLE',
          details: expect.stringContaining('ISO 15189:2022'),
        })
      );
    });
  });

  it('copies ZPL instructions to clipboard', async () => {
    render(
      <LocaleProvider>
        <ToastProvider>
          <BarcodePrinterModal
            isOpen={true}
            onClose={vi.fn()}
            items={[sampleItems[0]]}
          />
        </ToastProvider>
      </LocaleProvider>
    );

    const copyBtn = screen.getByTitle(/Copy ZPL code/i);
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalled();
      const callArg = writeTextMock.mock.calls[0][0];
      expect(callArg).toContain('^XA');
      expect(callArg).toContain('SMP-20261014-001');
    });
  });

  it('triggers onClose when close button is clicked', () => {
    const handleClose = vi.fn();

    render(
      <LocaleProvider>
        <ToastProvider>
          <BarcodePrinterModal
            isOpen={true}
            onClose={handleClose}
            items={[sampleItems[0]]}
          />
        </ToastProvider>
      </LocaleProvider>
    );

    const closeBtn = screen.getByTitle(/(Close|إغلاق)/i);
    fireEvent.click(closeBtn);

    expect(handleClose).toHaveBeenCalled();
  });
});
