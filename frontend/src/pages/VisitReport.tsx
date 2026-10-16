import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "../i18n";
import { useReactToPrint } from "react-to-print";
import { 
  Printer, ArrowLeft, Download, FileText, CheckCircle, Clock 
} from "lucide-react";
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';

import { useToast } from "../hooks/useToast";
import { api } from "../services/api";
import { getInterpretation } from "../services/interpretations";
import type { ClinicalInterpretation } from "../types/interpretation";
import LabReportTemplate from "../components/LabReportTemplate";

const VisitReport = () => {
  const { id } = useParams<{ id: string }>(); // This is the order ID
  const navigate = useNavigate();
  const { t, isRTL } = useTranslation();
  const { showToast } = useToast();
  
  const componentRef = useRef<HTMLDivElement>(null);
  
  const [order, setOrder] = useState<any>(null);
  const [patient, setPatient] = useState<any>(null);
  const [results, setResults] = useState<any[]>([]);
  const [clinicalInterpretation, setClinicalInterpretation] = useState<ClinicalInterpretation | null>(null);
  const [versions, setVersions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isPreliminary, setIsPreliminary] = useState(false);
  const [letterheadMode, setLetterheadMode] = useState(true);

  useEffect(() => {
    fetchData();
  }, [id]);

  const fetchData = async () => {
    try {
      setLoading(true);
      
      // Fetch order
      const orderRes = await api.get(`/orders/${id}`);
      const orderData = orderRes.data?.data || orderRes.data;
      setOrder(orderData);
      
      // Fetch patient if patient_id is valid
      if (orderData?.patient_id && Number(orderData.patient_id) > 0) {
        try {
          const patientRes = await api.get(`/patients/${orderData.patient_id}`);
          setPatient(patientRes.data?.data || patientRes.data);
        } catch (pErr) {
          console.warn("Could not load associated patient record:", pErr);
        }
      }
      
      // Fetch results
      let rawResults: any[] = [];
      try {
        const resultsRes = await api.get(`/results?order_id=${id}`);
        rawResults = Array.isArray(resultsRes.data?.data)
          ? resultsRes.data.data
          : Array.isArray(resultsRes.data?.results)
          ? resultsRes.data.results
          : Array.isArray(resultsRes.data)
          ? resultsRes.data
          : [];
      } catch (rErr) {
        console.warn("Could not load order results:", rErr);
      }
      setResults(rawResults);

      // Check if all results are final
      const allFinal = rawResults.length > 0 && rawResults.every((r: any) => 
        r.status === 'FINAL' || r.status === 'RELEASED' || r.status === 'VALIDATED'
      );
      setIsPreliminary(!allFinal);

      // Fetch clinical interpretation
      try {
        if (id) {
          const interpRes = await getInterpretation(id);
          setClinicalInterpretation(interpRes?.interpretation || null);
        }
      } catch {
        setClinicalInterpretation(null);
      }
      
      // Fetch report versions
      try {
        const versionsRes = await api.get(`/reports/${id}/versions`);
        setVersions(versionsRes.data?.data || versionsRes.data || []);
      } catch (e) {
        console.warn("Failed to fetch versions:", e);
      }
      
    } catch (error: any) {
      console.error("Failed fetching visit report data:", error);
      const msg = error?.response?.data?.message || t("error_fetching_data");
      showToast(msg, "error");
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = useReactToPrint({
    contentRef: componentRef,
    documentTitle: `LabReport_${id}`,
    onAfterPrint: () => {
      // Log audit
      api.post('/audit', {
        action: 'PRINT',
        entity_type: 'ORDER',
        entity_id: id,
        details: 'Printed lab report'
      }).catch(console.error);
    }
  });

  const generatePDF = async () => {
    if (!componentRef.current) return;
    
    setIsGeneratingPdf(true);
    try {
      const canvas = await html2canvas(componentRef.current, {
        scale: 2,
        useCORS: true,
        logging: false
      });
      
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });
      
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`LabReport_${patient?.patient_id}_${id}.pdf`);
      
      showToast(t("pdf_generated"), "success");
      
      // Save report version in backend
      const reportData = {
        order,
        patient,
        results,
        isPreliminary
      };
      
      await api.post('/reports', {
        type: 'LAB_REPORT',
        entity_id: id,
        template_id: 'standard_v1',
        status: isPreliminary ? 'PRELIMINARY' : 'FINAL',
        version: versions.length + 1,
        report_data: JSON.stringify(reportData)
      });
      
      // Refresh versions
      const versionsRes = await api.get(`/reports/${id}/versions`);
      setVersions(versionsRes.data.data);
      
    } catch (error) {
      console.error(error);
      showToast(t("error_generating_pdf"), "error");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  if (loading) {
    return <div className="flex h-screen items-center justify-center text-slate-500">{t('common.loading')}</div>;
  }

  return (
    <div className={`flex flex-col h-full bg-slate-50 ${isRTL ? 'rtl' : 'ltr'}`}>
      {/* Header */}
      <div className="flex items-center justify-between p-6 bg-white border-b border-slate-200 shadow-sm z-10">
        <div className="flex items-center gap-4">
          <button 
            onClick={() => navigate(-1)}
            className="p-2 rounded-full hover:bg-slate-100 transition-colors"
          >
            <ArrowLeft className={`w-5 h-5 ${isRTL ? 'rotate-180' : ''}`} />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-slate-800">
              {t('reports.preview')}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <span className="text-sm text-slate-500">
                Order #{id}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                isPreliminary 
                  ? 'bg-amber-100 text-amber-700'
                  : 'bg-green-100 text-green-700'
              }`}>
                {isPreliminary ? 'PRELIMINARY' : 'FINAL'}
              </span>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLetterheadMode(!letterheadMode)}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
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
          <button 
            onClick={generatePDF}
            disabled={isGeneratingPdf}
            className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors font-medium shadow-xs cursor-pointer"
          >
            {isGeneratingPdf ? <Clock className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {t('reports.savePdf') || 'Save PDF'}
          </button>
          <button 
            onClick={handlePrint}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors font-medium shadow-xs shadow-indigo-200 cursor-pointer"
          >
            <Printer className="w-4 h-4" />{t('patients.printReport')}</button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-6 flex gap-6">
        {/* Main Preview Area */}
        <div className="flex-1 max-w-4xl mx-auto">
          <div className="bg-slate-100/70 border border-slate-200/80 p-8 rounded-xl shadow-inner overflow-auto h-full flex justify-center">
            {/* The actual printable component wrapped in a div with shadow to look like paper */}
            <div className="shadow-xl bg-white overflow-hidden print-wrapper relative w-[210mm] border border-slate-200/60 rounded-xs">
              <LabReportTemplate 
                ref={componentRef}
                order={order}
                patient={patient}
                results={results}
                isPreliminary={isPreliminary}
                clinicalInterpretation={clinicalInterpretation}
                letterheadMode={letterheadMode}
              />
            </div>
          </div>
        </div>
        
        {/* Sidebar - History & Versions */}
        <div className="w-80 flex flex-col gap-4">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
            <h3 className="text-sm font-bold text-slate-800 mb-4 flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-500" />
              {t('reports.reportVersions')}
            </h3>
            
            <div className="space-y-3">
              {versions.length > 0 ? (
                versions.map((v) => (
                  <div key={v.id} className="p-3 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors">
                    <div className="flex justify-between items-center mb-1">
                      <span className="font-semibold text-sm text-slate-800">v{v.version}</span>
                      <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${
                        v.status === 'FINAL' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {v.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex justify-between">
                      <span>{new Date(v.generated_date * 1000).toLocaleDateString()}</span>
                      <button className="text-indigo-600 hover:underline">Reprint</button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-slate-500 text-center py-4">{t('reports.noSavedVersions')}</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VisitReport;
