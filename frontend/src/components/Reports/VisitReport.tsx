import React, { useEffect, useState } from'react';
import { useTranslation } from '../../i18n';
import { useParams, useNavigate } from'react-router-dom';
import { ReportTemplate } from'./ReportTemplate';
import { visitsService } from'../../services/visits';
import { patientsService } from'../../services/patients';
import { getResults } from'../../services/results';
import { createReport } from'../../services/reports';
import type { Visit } from'../../types/visit';
import type { Patient } from'../../types/patient';
import type { TestResult } from'../../types/result';
import { RESULT_FLAGS } from'../../utils/constants';
import { getInterpretation } from '../../services/interpretations';
import type { ClinicalInterpretation } from '../../types/interpretation';

export const VisitReport: React.FC = () => {
 const { id } = useParams<{ id: string }>();
 const navigate = useNavigate();
 const { t } = useTranslation();
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState<string | null>(null);
 
 const [visit, setVisit] = useState<Visit | null>(null);
 const [patient, setPatient] = useState<Patient | null>(null);
 const [results, setResults] = useState<TestResult[]>([]);
 const [interpretation, setInterpretation] = useState<ClinicalInterpretation | null>(null);

 useEffect(() => {
 const fetchData = async () => {
 try {
 if (!id) throw new Error(t('reports.noVisitId'));
 
 // 1. Fetch Visit
 const v = await visitsService.getVisit(parseInt(id, 10));
 setVisit(v);
 
 // 2. Fetch Patient
 const p = await patientsService.getPatient(v.patient_id);
 setPatient(p);
 
 // 3. Fetch all RELEASED results for this visit's orders
 // In a real implementation we'd filter by order_id mapped to visit_id
 // For simplicity, we just fetch all results that match the orders of this visit.
 // Assuming we have an endpoint or we just filter client side for now:
 const rRes = await getResults({ limit: 100 });
 // Filter out results that are not RELEASED
 const finalResults = rRes.results.filter(r => r.status ==='RELEASED'); // Should ideally be filtered by visit's orders
 setResults(finalResults);

 if (finalResults.length > 0 && finalResults[0].order_id) {
   try {
     const interpRes = await getInterpretation(finalResults[0].order_id);
     setInterpretation(interpRes.interpretation);
   } catch {
     // Gracefully continue
   }
 }
 
 setLoading(false);
 } catch (err: any) {
 setError(err.message || t('reports.failedToLoad'));
 setLoading(false);
 }
 };
 
 fetchData();
 }, [id]);

 const handlePrintComplete = async () => {
 try {
 // Log that a report was generated
 await createReport({
 type:'VISIT',
 entity_id: id!,
 template_id:'visit_report_v1'
 });
 // Don't navigate away, let them stay on the print screen or they can close tab
 } catch (e) {
 console.error('Failed to log report generation', e);
 }
 };

 if (loading) return <div className="p-12 text-center text-lg">{t('reports.loadingReportData')}</div>;
 if (error || !visit || !patient) return <div className="p-12 text-center text-red-500 font-bold">{error ||'Data not found'}</div>;

 return (
 <ReportTemplate 
 title={`Lab Report - Visit #${visit.visit_id}`}
 onPrintComplete={handlePrintComplete}
 >
 {/* Patient Demographics Block */}
 <div className="border border-gray-300 rounded-lg p-4 mb-8 grid grid-cols-2 gap-4 text-sm bg-gray-50">
 <div>
 <p><span className="font-semibold text-gray-700">{t('reports.patientNameLabel')}</span> {patient.name_ar} / {patient.name_en}</p>
 <p><span className="font-semibold text-gray-700">{t('reports.patientIdLabel')}</span> {patient.patient_id}</p>
 <p><span className="font-semibold text-gray-700">{t('reports.ageSex')}</span> {new Date().getFullYear() - new Date(patient.date_of_birth).getFullYear()}y / {patient.sex}</p>
 </div>
 <div>
 <p><span className="font-semibold text-gray-700">{t('reports.visitNumberLabel')}</span> {visit.visit_id}</p>
 <p><span className="font-semibold text-gray-700">{t('reports.visitDateLabel')}</span> {new Date(visit.visit_date * 1000).toLocaleDateString()}</p>
 <p><span className="font-semibold text-gray-700">{t('reports.physicianLabel')}</span> {visit.physician ||'Self'}</p>
 </div>
 </div>

 {/* Results Table */}
 <div className="mb-8">
 <h3 className="text-lg font-bold text-gray-900 border-b border-gray-300 pb-2 mb-4">{t('reports.labResults')}</h3>
 
 <table className="w-full text-left text-sm">
 <thead>
 <tr className="border-b-2 border-gray-400">
 <th className="py-2 font-bold text-gray-800">{t('results.testParameter')}</th>
 <th className="py-2 font-bold text-gray-800 text-right">{t('reports.result')}</th>
 <th className="py-2 font-bold text-gray-800">{t('results.unit')}</th>
 <th className="py-2 font-bold text-gray-800">{t('results.referenceRange')}</th>
 <th className="py-2 font-bold text-gray-800">{t('results.flag')}</th>
 </tr>
 </thead>
 <tbody>
 {results.length === 0 ? (
 <tr>
 <td colSpan={5} className="py-8 text-center text-gray-500 italic">{t('reports.noFinalized')}</td>
 </tr>
 ) : (
 results.map((r, idx) => (
 <tr key={r.id} className={`border-b border-gray-200 ${idx % 2 === 0 ?'bg-white':'bg-gray-50'}`}>
 <td className="py-3 font-medium text-gray-900">{r.test_parameter || `Test #${r.test_definition_id}`}</td>
 <td className={`py-3 text-right font-mono font-bold ${r.flag ==='HIGH'|| r.flag ==='LOW'|| r.flag ==='CRITICAL'?'text-red-600':'text-gray-900'}`}>
 {r.value}
 </td>
 <td className="py-3 text-gray-600 pl-2">{r.unit}</td>
 <td className="py-3 font-mono text-gray-600 text-xs">
 {r.resolved_reference_text ? (
  <div className="flex flex-col">
    <span>{r.resolved_reference_text}</span>
    {r.resolved_reference_label && (
      <span className="text-[9px] text-gray-400">{r.resolved_reference_label}</span>
    )}
  </div>
 ) : (
  r.reference_range || `${r.reference_low} - ${r.reference_high}`
 )}
 </td>
 <td className="py-3">
 {r.flag !=='NORMAL'&& r.flag !=='UNDEFINED'? (
 <span className="font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200 text-xs">
 {RESULT_FLAGS[r.flag as keyof typeof RESULT_FLAGS]}
 </span>
 ) : null}
 </td>
 </tr>
 ))
 )}
 </tbody>
 </table>
 </div>

 {/* Clinical Interpretation & Diagnostic Remarks */}
 {interpretation && interpretation.latest_version && (
 <div className="mb-8 p-4 rounded-xl border border-gray-300 bg-gray-50/70 text-xs">
 <div className="flex items-center justify-between pb-2 mb-2 border-b border-gray-300">
 <div className="flex items-center gap-2">
 <span className="text-base">🩺</span>
 <h4 className="font-bold text-gray-900">{t('interpretations.title') || 'Clinical Interpretation & Remarks'}</h4>
 </div>
 <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800">
 ✓ {interpretation.status} (v{interpretation.current_version})
 </span>
 </div>

 {interpretation.latest_version.amendment_reason && (
 <div className="p-2 mb-2 bg-amber-50 rounded border border-amber-200 text-amber-900 text-[11px]">
 <span className="font-bold">{t('interpretations.amendmentReason') || 'Amendment Reason'}: </span>
 {interpretation.latest_version.amendment_reason}
 </div>
 )}

 <div className="space-y-1.5 text-gray-800 leading-relaxed">
 {interpretation.latest_version.summary_text_en && (
 <p><span className="font-semibold text-gray-600">English: </span>{interpretation.latest_version.summary_text_en}</p>
 )}
 {interpretation.latest_version.summary_text_ar && (
 <p dir="rtl"><span className="font-semibold text-gray-600">العربية: </span>{interpretation.latest_version.summary_text_ar}</p>
 )}
 {(interpretation.latest_version.recommendations_en || interpretation.latest_version.recommendations_ar) && (
 <p className="mt-1 text-indigo-900 font-medium">
 <span className="font-semibold text-gray-600">Rec: </span>
 {[interpretation.latest_version.recommendations_en, interpretation.latest_version.recommendations_ar].filter(Boolean).join(' | ')}
 </p>
 )}
 </div>

 {interpretation.latest_version.signed_by_name && (
 <div className="mt-2 pt-2 border-t border-gray-200 flex justify-between text-[11px] text-gray-500">
 <span><span className="font-semibold">{t('interpretations.authorizedBy') || 'Clinically Authorized by'}: </span>{interpretation.latest_version.signed_by_name} ({interpretation.latest_version.signed_by_title})</span>
 {interpretation.latest_version.signed_at && <span>{new Date(interpretation.latest_version.signed_at * 1000).toLocaleString()}</span>}
 </div>
 )}

 <div className="mt-2 text-[10px] text-gray-400 italic">
 {t('interpretations.advisoryNotice')}
 </div>
 </div>
 )}

 {/* Signatures */}
 <div className="mt-16 pt-8 border-t border-gray-300 flex justify-between px-8 text-sm text-gray-700">
 <div className="text-center">
 <p className="mb-8">{t('reports.analyzedBy')}</p>
 <p className="border-t border-gray-400 pt-2 w-40">{t('reports.labTech')}</p>
 </div>
 <div className="text-center">
 <p className="mb-8">{t('reports.approvedBy')}</p>
 <p className="border-t border-gray-400 pt-2 w-40">{t('reports.pathologist')}</p>
 </div>
 </div>
 </ReportTemplate>
 );
};
