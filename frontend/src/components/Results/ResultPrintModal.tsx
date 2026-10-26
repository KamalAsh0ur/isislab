import React, { useEffect, useState, useRef } from 'react';
import { useReactToPrint } from 'react-to-print';
import { 
  Printer, 
  Download, 
  ExternalLink, 
  X, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Layers,
  Sparkles
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';

import { useToast } from '../../hooks/useToast';
import { useTranslation } from '../../i18n';
import api from '../../services/api';
import { getOrderById } from '../../services/orders';
import { patientsService } from '../../services/patients';
import { getResults } from '../../services/results';
import { getInterpretation } from '../../services/interpretations';
import LabReportTemplate from '../LabReportTemplate';
import type { TestResult } from '../../types/result';
import type { Order } from '../../types/order';
import type { Patient } from '../../types/patient';
import type { ClinicalInterpretation } from '../../types/interpretation';

export interface ResultPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  result?: TestResult | null;
  orderId?: string | null;
  onOpenWhatsApp?: (result: TestResult) => void;
}

export const ResultPrintModal: React.FC<ResultPrintModalProps> = ({
  isOpen,
  onClose,
  result,
  orderId: propOrderId,
  onOpenWhatsApp,
}) => {
  const { t, isRTL } = useTranslation();
  const toast = useToast();
  const componentRef = useRef<HTMLDivElement>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [allResults, setAllResults] = useState<TestResult[]>([]);
  const [clinicalInterpretation, setClinicalInterpretation] = useState<ClinicalInterpretation | null>(null);
  const [isPreliminary, setIsPreliminary] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [printScope, setPrintScope] = useState<'all' | 'single'>('all');
  const [letterheadMode, setLetterheadMode] = useState(true);

  const targetOrderId = result?.order_id || propOrderId || (order?.order_id);

  useEffect(() => {
    if (!isOpen) return;
    setPrintScope('all');
    fetchReportData();
  }, [isOpen, result?.order_id, propOrderId]);

  const fetchReportData = async () => {
    const oid = result?.order_id || propOrderId;
    if (!oid) return;

    const isAuthExpired = (err: unknown): boolean => {
      if (err instanceof Error && (err.message === 'Token expired' || err.message.includes('401'))) return true;
      if (err && typeof err === 'object' && 'response' in err) {
        return (err as { response?: { status?: number } }).response?.status === 401;
      }
      return false;
    };

    try {
      setLoading(true);
      setError(null);

      // 1. Fetch Order
      let fetchedOrder: Order | null = null;
      try {
        fetchedOrder = await getOrderById(oid);
        setOrder(fetchedOrder);
      } catch (err) {
        if (isAuthExpired(err)) {
          onClose();
          return;
        }
        console.warn('Could not fetch order by ID:', err);
      }

      // 2. Fetch Patient if patient_id is available and valid
      if (fetchedOrder?.patient_id && String(fetchedOrder.patient_id) !== '0' && String(fetchedOrder.patient_id) !== 'UNKNOWN') {
        try {
          const pat = await patientsService.getPatient(fetchedOrder.patient_id);
          setPatient(pat);
        } catch (err) {
          if (isAuthExpired(err)) {
            onClose();
            return;
          }
          console.warn('Could not fetch patient profile:', err);
        }
      }

      // 3. Fetch results for this order
      let fetchedResults: TestResult[] = [];
      try {
        const resResponse = await getResults({ order_id: oid, limit: 100 });
        fetchedResults = resResponse.results;
        // If empty or filtered by order_id was client side, fallback:
        if (fetchedResults.length === 0 && result) {
          fetchedResults = [result];
        }
        setAllResults(fetchedResults);

        // Determine if report is preliminary
        const anyPendingOrEntered = fetchedResults.some(
          (r) => r.status === 'PENDING' || r.status === 'ENTERED' || r.status === 'REVIEWED'
        );
        setIsPreliminary(anyPendingOrEntered || fetchedResults.length === 0);
      } catch (err) {
        if (isAuthExpired(err)) {
          onClose();
          return;
        }
        console.warn('Failed fetching order results:', err);
        if (result) {
          setAllResults([result]);
        }
      }

      // 4. Fetch Clinical Interpretation for the Order
      try {
        const interpRes = await getInterpretation(oid);
        setClinicalInterpretation(interpRes.interpretation);
      } catch (err) {
        if (isAuthExpired(err)) {
          onClose();
          return;
        }
        setClinicalInterpretation(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load report data';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  // Determine which results to display in the printable template
  const displayedResults = React.useMemo(() => {
    if (printScope === 'single' && result) {
      return [result];
    }
    return allResults;
  }, [printScope, result, allResults]);

  // Log ISO 15189 print audit trail entry
  const logPrintAudit = () => {
    if (!targetOrderId) return;
    api.post('/audit', {
      action: 'PRINT',
      entity_type: result ? 'RESULT' : 'ORDER',
      entity_id: result?.result_id || targetOrderId,
      details: `Printed ${printScope === 'single' ? `single test ${result?.test_parameter}` : 'complete order'} lab report for order ${targetOrderId} (ISO 15189)`
    }).catch((e) => console.error('Failed to log print audit:', e));
  };

  // React-to-print hook
  const handlePrint = useReactToPrint({
    contentRef: componentRef,
    documentTitle: `ISIS_Lab_Report_${patient?.patient_id || 'PAT'}_${targetOrderId || 'ORD'}`,
    onAfterPrint: () => {
      logPrintAudit();
      toast.success(t('reports.auditLogged') || 'Report printed and logged in ISO 15189 audit trail');
    }
  });

  // PDF generation and instant download
  const handleDownloadPdf = async () => {
    if (!componentRef.current) return;
    setIsGeneratingPdf(true);

    try {
      const canvas = await html2canvas(componentRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;

      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, Math.min(pdfHeight, pdf.internal.pageSize.getHeight()));
      pdf.save(`ISIS_Lab_Report_${patient?.patient_id || 'PAT'}_${targetOrderId || 'ORD'}.pdf`);

      logPrintAudit();
      toast.success(t('reports.pdfGenerated') || 'PDF report generated and downloaded successfully');
    } catch (err) {
      console.error('PDF generation error:', err);
      toast.error(t('reports.errorGeneratingPdf') || 'Failed to generate PDF');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 sm:p-6 overflow-y-auto">
      <div 
        className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        {/* Top Header Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-sm shadow-indigo-200">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900">
                  {t('reports.printModalTitle') || 'Laboratory Report Preview'}
                </h3>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                  isPreliminary
                    ? 'bg-amber-100 text-amber-800 border border-amber-300'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                }`}>
                  {isPreliminary ? (isRTL ? 'أولي' : 'PRELIMINARY') : (isRTL ? 'معتمد نهائي' : 'FINAL')}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                {targetOrderId ? `Order #${targetOrderId}` : ''} 
                {patient ? ` • ${patient.name_en || patient.name_ar} (${patient.patient_id})` : ''}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Scope Switcher if launched from specific result */}
            {result && allResults.length > 1 && (
              <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setPrintScope('all')}
                  className={`px-3 py-1.5 rounded-md transition-all ${
                    printScope === 'all'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5" />
                    {t('reports.allOrderTests') || `All Tests (${allResults.length})`}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setPrintScope('single')}
                  className={`px-3 py-1.5 rounded-md transition-all ${
                    printScope === 'single'
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    {t('reports.singleTestOnly') || 'This Test Only'}
                  </span>
                </button>
              </div>
            )}

            {/* Letterhead Mode Toggle (Pre-printed paper vs Digital Branding) */}
            <button
              type="button"
              onClick={() => setLetterheadMode(!letterheadMode)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                letterheadMode
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300 shadow-2xs'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
              title={
                letterheadMode
                  ? (isRTL ? 'وضع الورق المروّس نشط (رأس وتذييل فارغين لطباعة هوية المعمل)' : 'Letterhead Mode Active (Empty header & footer for pre-printed paper)')
                  : (isRTL ? 'عرض الترويسة الرقمية الكاملة' : 'Show Full Digital Letterhead')
              }
            >
              <span>{letterheadMode ? '📄' : '🖨️'}</span>
              <span>
                {letterheadMode
                  ? (isRTL ? 'ورق مروّس (بدون ترويسة)' : 'Pre-printed Stationery')
                  : (isRTL ? 'ترويسة رقمية' : 'Digital Letterhead')}
              </span>
            </button>

            {/* Print Button */}
            <button
              type="button"
              onClick={() => handlePrint()}
              disabled={loading || displayedResults.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white rounded-lg font-semibold text-sm shadow-xs shadow-indigo-200 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{t('reports.print') || 'Print Report'}</span>
            </button>

            {/* Download PDF Button */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={loading || isGeneratingPdf || displayedResults.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer shadow-2xs"
            >
              <Download className={`w-4 h-4 ${isGeneratingPdf ? 'animate-bounce text-indigo-600' : 'text-slate-600'}`} />
              <span>{isGeneratingPdf ? (isRTL ? 'جاري التحميل...' : 'Generating...') : (t('reports.downloadPdf') || 'Save PDF')}</span>
            </button>

            {/* Open Full-Page Tab */}
            {targetOrderId && (
              <a
                href={`/reports/order/${encodeURIComponent(targetOrderId)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-sm font-medium transition-colors"
                title={t('reports.openInNewTab') || 'Open Report in Full Page Tab'}
              >
                <ExternalLink className="w-4 h-4" />
              </a>
            )}

            {/* Close Modal */}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
              title={t('common.close') || 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body / Report Canvas */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-100/80 flex justify-center">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600 mb-4"></div>
              <p className="text-sm font-medium">{t('reports.loadingReportData') || 'Preparing ISO 15189 accredited report...'}</p>
            </div>
          ) : error ? (
            <div className="max-w-md w-full bg-red-50 border border-red-200 rounded-xl p-6 text-center my-auto">
              <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
              <h4 className="text-base font-bold text-red-900 mb-1">{t('reports.failedToLoad') || 'Failed to Load Report'}</h4>
              <p className="text-sm text-red-700 mb-4">{error}</p>
              <button
                type="button"
                onClick={fetchReportData}
                className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-semibold hover:bg-red-700"
              >
                {t('common.retry') || 'Retry'}
              </button>
            </div>
          ) : (
            <div className="w-full flex justify-center">
              {/* Paper styled report sheet with exact A4 boundaries */}
              <div className="shadow-2xl bg-white overflow-hidden print-wrapper relative w-[210mm] min-h-[297mm] border border-slate-200/80 rounded-sm">
                <LabReportTemplate
                  ref={componentRef}
                  order={order || (result ? { order_id: result.order_id } : {})}
                  patient={patient || {}}
                  results={displayedResults}
                  isPreliminary={isPreliminary}
                  clinicalInterpretation={clinicalInterpretation}
                  letterheadMode={letterheadMode}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Bar */}
        <div className="flex items-center justify-between px-6 py-3 border-t border-slate-200 bg-white text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>ISO 15189:2022 §7.4 Laboratory Information Management Compliance • ISIS Lab LIMS</span>
          </div>
          <div className="flex items-center gap-4">
            {result && onOpenWhatsApp && (
              <button
                type="button"
                onClick={() => onOpenWhatsApp(result)}
                className="text-emerald-700 hover:text-emerald-800 font-semibold inline-flex items-center gap-1 hover:underline"
              >
                <span>Dispatch to Patient WhatsApp</span>
              </button>
            )}
            <span>ISIS Lab maintainers</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ResultPrintModal;
