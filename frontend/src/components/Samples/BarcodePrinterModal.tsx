import React, { useState, useRef, useMemo } from 'react';
import { useReactToPrint } from 'react-to-print';
import {
  Printer,
  Download,
  Copy,
  Check,
  Code,
  X,
  Layers,
  Sparkles,
  Settings,
  HelpCircle,
  FileSpreadsheet
} from 'lucide-react';

import { useToast } from '../../hooks/useToast';
import { useTranslation } from '../../i18n';
import api from '../../services/api';
import {
  LABEL_PRESETS,
  type LabelPreset,
  type BarcodeLabelData,
  generateZpl,
  downloadZplFile,
} from '../../utils/barcodeUtils';
import { BarcodeLabel } from './BarcodeLabel';

export interface BarcodePrinterModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: BarcodeLabelData[];
  onPrinted?: () => void;
}

export const BarcodePrinterModal: React.FC<BarcodePrinterModalProps> = ({
  isOpen,
  onClose,
  items,
  onPrinted,
}) => {
  const { t, isRTL } = useTranslation();
  const toast = useToast();
  const printRef = useRef<HTMLDivElement>(null);

  const [selectedPreset, setSelectedPreset] = useState<LabelPreset>(LABEL_PRESETS[0]);
  const [copies, setCopies] = useState<number>(1);
  const [barcodeFormat, setBarcodeFormat] = useState<'CODE128' | 'CODE39'>('CODE128');
  const [dpi, setDpi] = useState<203 | 300>(203);
  const [showZplCode, setShowZplCode] = useState<boolean>(false);
  const [copiedZpl, setCopiedZpl] = useState<boolean>(false);

  // Generate ZPL commands
  const rawZpl = useMemo(() => {
    return generateZpl(items, {
      dpi,
      copies,
      preset: selectedPreset,
    });
  }, [items, dpi, copies, selectedPreset]);

  // Log ISO 15189 barcode print audit trail
  const logBarcodeAudit = () => {
    const sampleIds = items.map((i) => i.sampleId).join(', ');
    api.post('/audit', {
      action: 'PRINT',
      entity_type: 'SAMPLE',
      entity_id: items[0]?.sampleId || 'BATCH',
      details: `Printed ${items.length} specimen label(s) [${sampleIds}] with ${copies} cop(ies) on ${selectedPreset.name} (${selectedPreset.widthMm}x${selectedPreset.heightMm}mm) (ISO 15189:2022)`,
    }).catch((err) => console.error('Failed to log barcode print audit:', err));
  };

  // Direct Browser / Thermal Label Web Print Hook
  const handlePrint = useReactToPrint({
    contentRef: printRef,
    documentTitle: `ISIS_Lab_Barcodes_${items[0]?.sampleId || 'batch'}`,
    pageStyle: selectedPreset.isSheet
      ? `@page { size: A4 portrait; margin: 10mm; } body { margin: 0; }`
      : `@page { size: ${selectedPreset.widthMm}mm ${selectedPreset.heightMm}mm; margin: 0; } body { margin: 0; padding: 0; }`,
    onAfterPrint: () => {
      logBarcodeAudit();
      toast.success(t('samples.barcodePrinted') || 'Barcode labels sent to printer and logged in audit trail');
      if (onPrinted) onPrinted();
    },
  });

  // Download .zpl file for Zebra / TSC thermal label spoolers
  const handleDownloadZpl = () => {
    const filename = `ISIS_Barcodes_${items[0]?.sampleId || 'batch'}_${selectedPreset.widthMm}x${selectedPreset.heightMm}.zpl`;
    downloadZplFile(filename, rawZpl);
    logBarcodeAudit();
    toast.success(t('samples.zplDownloaded') || 'ZPL machine file downloaded successfully');
  };

  // Copy raw ZPL to clipboard
  const handleCopyZpl = () => {
    navigator.clipboard.writeText(rawZpl).then(() => {
      setCopiedZpl(true);
      toast.success(t('samples.zplCopied') || 'ZPL raw code copied to clipboard');
      setTimeout(() => setCopiedZpl(false), 2000);
    });
  };

  if (!isOpen || items.length === 0) return null;

  // Flatten items by copies for printing preview
  const printableList: BarcodeLabelData[] = [];
  items.forEach((item) => {
    for (let c = 0; c < copies; c++) {
      printableList.push(item);
    }
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 sm:p-6 overflow-y-auto">
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        {/* Modal Top Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-sm shadow-teal-200">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900">
                  {t('samples.barcodePrintTitle') || 'Barcode & Specimen Tube Label Printing'}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-teal-100 text-teal-800 border border-teal-300">
                  {items.length === 1 ? items[0].sampleId : `${items.length} Samples`}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                {items[0].patientName ? `${items[0].patientName} (${items[0].patientId || 'MRN'})` : ''} 
                {items[0].tubeType ? ` • ${items[0].tubeType}` : ''}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Primary Direct Print */}
            <button
              type="button"
              onClick={() => handlePrint()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-600 hover:bg-teal-700 active:bg-teal-800 text-white rounded-lg font-semibold text-sm shadow-xs shadow-teal-200 transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t('samples.printThermal') || 'Print Labels'}</span>
            </button>

            {/* Download ZPL File */}
            <button
              type="button"
              onClick={handleDownloadZpl}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg font-semibold text-sm transition-colors cursor-pointer shadow-2xs"
              title="Download raw ZPL II file for Zebra / TSC thermal label printers"
            >
              <Download className="w-4 h-4 text-slate-600" />
              <span>.ZPL</span>
            </button>

            {/* Copy ZPL */}
            <button
              type="button"
              onClick={handleCopyZpl}
              className="p-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg transition-colors cursor-pointer shadow-2xs"
              title="Copy ZPL code"
            >
              {copiedZpl ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-slate-600" />}
            </button>

            {/* Toggle Raw ZPL View */}
            <button
              type="button"
              onClick={() => setShowZplCode(!showZplCode)}
              className={`p-2 border rounded-lg transition-colors cursor-pointer ${
                showZplCode ? 'bg-indigo-50 border-indigo-300 text-indigo-700' : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
              }`}
              title="Toggle ZPL Code View"
            >
              <Code className="w-4 h-4" />
            </button>

            {/* Close Modal */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              title={t('common.close') || 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Configuration Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-3 border-b border-slate-200 bg-white text-xs">
          {/* Label Preset Selector */}
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-700 flex items-center gap-1">
              <Settings className="w-3.5 h-3.5 text-slate-500" />
              {t('samples.labelSize') || 'Label Size:'}
            </span>
            <select
              value={selectedPreset.id}
              onChange={(e) => {
                const found = LABEL_PRESETS.find((p) => p.id === e.target.value);
                if (found) setSelectedPreset(found);
              }}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500 text-xs"
            >
              {LABEL_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Copies & Format Options */}
          <div className="flex flex-wrap items-center gap-4">
            {/* Copies Count */}
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-700">{t('samples.copies') || 'Copies:'}</span>
              <div className="flex items-center rounded-lg border border-slate-300 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setCopies(Math.max(1, copies - 1))}
                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  -
                </button>
                <span className="px-3 py-1 font-mono font-bold bg-white text-slate-900">{copies}</span>
                <button
                  type="button"
                  onClick={() => setCopies(Math.min(10, copies + 1))}
                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                >
                  +
                </button>
              </div>
            </div>

            {/* Symbology */}
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-700">Barcode:</span>
              <select
                value={barcodeFormat}
                onChange={(e) => setBarcodeFormat(e.target.value as 'CODE128' | 'CODE39')}
                className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
              >
                <option value="CODE128">Code 128 (Standard)</option>
                <option value="CODE39">Code 39</option>
              </select>
            </div>

            {/* Printer Resolution DPI */}
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-slate-700">DPI:</span>
              <select
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value) as 203 | 300)}
                className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-mono"
              >
                <option value={203}>203 DPI (8 dots/mm)</option>
                <option value={300}>300 DPI (12 dots/mm)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Modal Body / Preview Canvas */}
        <div className="flex-1 overflow-y-auto p-6 bg-slate-100/90 flex flex-col items-center justify-start gap-6">
          {/* Machine Compatibility Banner */}
          <div className="w-full max-w-2xl bg-teal-50 border border-teal-200 rounded-xl p-3 text-xs text-teal-900 flex items-start gap-2.5 shadow-2xs">
            <Sparkles className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Hardware Compatibility Note: </span>
              <span>
                Labels are calibrated for standard thermal roll printers (Zebra ZD410/ZD420/GX420, TSC, Brother, Dymo, Godex) with direct gap-sensor detection.
                {selectedPreset.isSheet && ' A4 multi-label sheet mode active for standard laser/inkjet printers.'}
              </span>
            </div>
          </div>

          {/* Raw ZPL Viewer (collapsible) */}
          {showZplCode && (
            <div className="w-full max-w-2xl bg-slate-900 text-slate-100 rounded-xl p-4 font-mono text-xs overflow-x-auto shadow-inner border border-slate-800">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
                <span className="font-bold text-amber-400">ZPL II Machine Code</span>
                <button
                  type="button"
                  onClick={handleCopyZpl}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 rounded text-slate-300 hover:text-white"
                >
                  Copy ZPL
                </button>
              </div>
              <pre className="whitespace-pre-wrap leading-relaxed">{rawZpl}</pre>
            </div>
          )}

          {/* Printable Element & Live Preview */}
          <div className="flex flex-col items-center w-full">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {t('samples.previewTitle') || 'Thermal Label Output Preview'} ({printableList.length} {printableList.length === 1 ? 'Label' : 'Labels'})
              </span>
            </div>

            {/* Thermal Print Ref Container */}
            <div
              ref={printRef}
              className={`bg-white shadow-xl rounded-lg p-6 flex flex-wrap gap-4 items-center justify-center border border-slate-200 ${
                selectedPreset.isSheet ? 'w-[210mm] min-h-[297mm] p-8' : ''
              }`}
            >
              {printableList.map((item, index) => (
                <BarcodeLabel
                  key={`${item.sampleId}-${index}`}
                  data={item}
                  preset={selectedPreset}
                  barcodeFormat={barcodeFormat}
                  className="shadow-sm hover:shadow-md transition-shadow"
                />
              ))}
            </div>
          </div>
        </div>

        {/* Footer Info */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-slate-200 bg-white text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>ISO 15189:2022 §5.4.4.3 Specimen Accession & Barcoding Verification • ISIS Lab LIMS</span>
          </div>
          <div>
            <span>ISIS Lab maintainers</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BarcodePrinterModal;
