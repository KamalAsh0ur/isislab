import React from 'react';
import Barcode from 'react-barcode';
import type { BarcodeLabelData, LabelPreset } from '../../utils/barcodeUtils';

export interface BarcodeLabelProps {
  data: BarcodeLabelData;
  preset: LabelPreset;
  barcodeFormat?: 'CODE128' | 'CODE39';
  className?: string;
  style?: React.CSSProperties;
  showBorder?: boolean;
}

export const BarcodeLabel: React.FC<BarcodeLabelProps> = ({
  data,
  preset,
  barcodeFormat = 'CODE128',
  className = '',
  style = {},
  showBorder = true,
}) => {
  const isMini = preset.id === 'cryo-30-15';
  const isPediatric = preset.id === 'pediatric-40-20';

  // Responsive barcode scaling for label sizes
  const barcodeWidth = isMini ? 1.0 : isPediatric ? 1.2 : 1.4;
  const barcodeHeight = isMini ? 26 : isPediatric ? 34 : 44;
  const barcodeFontSize = isMini ? 8 : isPediatric ? 9 : 11;

  const dateStr = data.collectionDate
    ? new Date(data.collectionDate).toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleDateString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

  return (
    <div
      className={`barcode-label bg-white text-black font-sans box-border select-none overflow-hidden relative flex flex-col justify-between ${
        showBorder ? 'border border-slate-300' : ''
      } ${className}`}
      style={{
        width: `${preset.widthMm}mm`,
        height: `${preset.heightMm}mm`,
        padding: isMini ? '1.5mm' : '2mm 2.5mm',
        pageBreakAfter: 'always',
        breakAfter: 'page',
        ...style,
      }}
    >
      {/* Top Header: Patient & MRN */}
      <div className="flex items-start justify-between gap-1 leading-tight shrink-0">
        <div className="truncate flex-1">
          <div className={`font-bold truncate text-slate-900 ${isMini ? 'text-[8px]' : isPediatric ? 'text-[10px]' : 'text-xs'}`}>
            {data.patientName || data.patientNameAr || 'UNASSIGNED PATIENT'}
          </div>
          <div className={`font-mono text-slate-700 ${isMini ? 'text-[7px]' : 'text-[9px]'}`}>
            {data.patientId ? `ID: ${data.patientId}` : ''} {dateStr}
          </div>
        </div>

        {/* Visual Tube Cap Color Indicator */}
        {data.tubeColor && (
          <div className="shrink-0 flex items-center gap-1">
            <span
              className="inline-block rounded-full border border-black/40 shadow-2xs"
              style={{
                width: isMini ? '6px' : '9px',
                height: isMini ? '6px' : '9px',
                backgroundColor: data.tubeColor,
              }}
              title={data.tubeType || 'Specimen Tube'}
            />
          </div>
        )}
      </div>

      {/* Middle: Code 128 High-Contrast Barcode */}
      <div className="flex-1 flex items-center justify-center my-0.5 overflow-hidden">
        <div className="max-w-full scale-100 flex justify-center">
          <Barcode
            value={String(data.sampleId || 'SMP-0000').replace(/[^\x20-\x7E]/g, '').trim() || 'SMP-0000'}
            format={barcodeFormat}
            width={barcodeWidth}
            height={barcodeHeight}
            fontSize={barcodeFontSize}
            margin={0}
            displayValue={!isMini}
            background="#ffffff"
            lineColor="#000000"
          />
        </div>
      </div>

      {/* Bottom Footer: Department, Test Code & ISO Tag */}
      <div className="flex items-center justify-between text-[8px] font-semibold text-slate-800 leading-tight border-t border-slate-200/80 pt-0.5 shrink-0">
        <span className="truncate max-w-[65%]">
          {data.department || data.tubeType || 'SPECIMEN'}
          {data.testCode ? ` • ${data.testCode}` : ''}
        </span>
        <span className="font-mono text-[7px] text-slate-500 uppercase tracking-tighter">
          ISIS LAB
        </span>
      </div>
    </div>
  );
};
