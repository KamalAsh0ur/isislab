import React, { useRef } from 'react';
import Barcode from 'react-barcode';
import { Button } from '../common/Button';

interface BarcodePrinterProps {
  sampleId: string;
  patientName: string;
  testCode?: string;
  onClose?: () => void;
}

export const BarcodePrinter: React.FC<BarcodePrinterProps> = ({ 
  sampleId, 
  patientName,
  testCode,
  onClose 
}) => {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    if (!printRef.current) return;
    
    // Simple window.print mechanism for the specific element
    const printContent = printRef.current.innerHTML;
    const originalContent = document.body.innerHTML;

    document.body.innerHTML = `
      <div style="display: flex; justify-content: center; padding: 20px;">
        ${printContent}
      </div>
    `;
    
    window.print();
    
    // Restore original content
    document.body.innerHTML = originalContent;
    window.location.reload(); // Quick way to restore React bindings
  };

  return (
    <div className="flex flex-col items-center p-4 bg-white dark:bg-gray-800 rounded-lg shadow">
      <div ref={printRef} className="bg-white p-4 text-center border-2 border-dashed border-gray-300 rounded mb-4">
        <div className="text-sm font-bold text-gray-900 mb-1">{patientName}</div>
        {testCode && <div className="text-xs text-gray-600 mb-1">{testCode}</div>}
        <Barcode value={sampleId} width={1.5} height={50} fontSize={14} />
      </div>
      
      <div className="flex gap-2">
        <Button onClick={handlePrint} variant="primary">
          Print Barcode
        </Button>
        {onClose && (
          <Button onClick={onClose} variant="secondary">
            Close
          </Button>
        )}
      </div>
    </div>
  );
};
