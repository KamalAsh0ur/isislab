import React from 'react';
import { BarcodePrinterModal } from './BarcodePrinterModal';
import type { BarcodeLabelData } from '../../utils/barcodeUtils';

export interface BarcodePrinterProps {
  sampleId: string;
  patientName: string;
  testCode?: string;
  patientId?: string;
  tubeType?: string;
  tubeColor?: string;
  department?: string;
  onClose?: () => void;
}

export const BarcodePrinter: React.FC<BarcodePrinterProps> = ({ 
  sampleId, 
  patientName,
  testCode,
  patientId,
  tubeType,
  tubeColor,
  department,
  onClose 
}) => {
  const item: BarcodeLabelData = {
    sampleId,
    patientName,
    testCode,
    patientId,
    tubeType,
    tubeColor,
    department,
  };

  return (
    <BarcodePrinterModal
      isOpen={true}
      onClose={onClose || (() => {})}
      items={[item]}
      onPrinted={onClose}
    />
  );
};

export default BarcodePrinter;
