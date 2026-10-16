import React from 'react';
import ReactDOM from 'react-dom';
import { ClinicalInterpretationEditor } from './ClinicalInterpretationEditor';
import { useTranslation } from '../../i18n';

interface ClinicalInterpretationModalProps {
  isOpen: boolean;
  orderId: number | string | null;
  onClose: () => void;
}

export const ClinicalInterpretationModal: React.FC<ClinicalInterpretationModalProps> = ({
  isOpen,
  orderId,
  onClose,
}) => {
  const { isRTL } = useTranslation();

  if (!isOpen || !orderId) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-6 animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-5xl w-full h-[92vh] max-h-[880px] overflow-hidden flex flex-col"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        <div className="overflow-y-auto flex-1 p-1">
          <ClinicalInterpretationEditor orderId={orderId} />
        </div>
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-between items-center text-xs text-slate-500">
          <span className="flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="w-2 h-2 rounded-full bg-indigo-600"></span>
            {isRTL ? 'نظام التحقق السريري والتشخيصي ISO 15189' : 'ISIS Lab ISO 15189 Clinical Verification System'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-all shadow-xs cursor-pointer"
          >
            {isRTL ? 'إغلاق النافذة' : 'Close Window'}
          </button>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};
