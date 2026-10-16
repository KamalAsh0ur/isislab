import { useMemo, useState } from'react';
import { Link } from'react-router-dom';
import { Printer } from 'lucide-react';
import { Layout } from'../components/Layout/Layout';
import { Card } from'../components/common/Card';
import { Button } from'../components/common/Button';
import { ErrorBanner } from'../components/common/ErrorBanner';
import { StatusBadge } from'../components/common/StatusBadge';
import { DetailModal } from'../components/common/DetailModal';
import { DeleteConfirmDialog } from'../components/common/DeleteConfirmDialog';
import { ResultCreateModal } from'../components/Results/ResultCreateModal';
import { ResultEditModal } from'../components/Results/ResultEditModal';
import { ResultEntryGrid } from'../components/Results/ResultEntryGrid';
import { ResultPrintModal } from'../components/Results/ResultPrintModal';
import { getResults, deleteResult, updateResult, reviewResult, validateResult, releaseResult, correctResult } from'../services/results';
import type { TestResult } from'../types/result';
import { WhatsAppShareModal } from '../components/common/WhatsAppShareModal';
import { ClinicalInterpretationModal } from '../components/Interpretations/ClinicalInterpretationModal';
import type { ResultItemSummary } from'../utils/whatsapp';
import { exportToExcel, exportToPdf } from '../utils/exportUtils';
import { getOrderById } from'../services/orders';
import { patientsService } from'../services/patients';
import { RESULT_STATUSES, RESULT_FLAGS } from'../utils/constants';
import { useDocumentTitle } from'../hooks/useDocumentTitle';
import { useAuth } from'../context/AuthContext';
import { useEntityList } from'../hooks/useEntityList';
import { useToast } from'../hooks/useToast';
import { useListParams } from'../hooks/useListParams';
import { useTranslation } from'../i18n';

const toCamelCase = (str: string) => str ? str.toLowerCase().replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()) :'';

export const Results = () => {
 const { t } = useTranslation();
 useDocumentTitle({ module: t('results.title') });
 const { user } = useAuth();
 const toast = useToast();
 const canWrite = user?.role ==='ADMIN'|| user?.role ==='OPERATOR';
 const { get, page: currentPage, setParam, setPage } = useListParams();
 const searchQuery = get('q');
 const selectedStatus = get('status');
 const selectedFlag = get('flag');
 const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
 const [isEditModalOpen, setIsEditModalOpen] = useState(false);
 const [selectedResult, setSelectedResult] = useState<TestResult | null>(null);
 const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
 const [resultToDelete, setResultToDelete] = useState<TestResult | null>(null);
 const [detailResult, setDetailResult] = useState<TestResult | null>(null);
 const [isEntryMode, setIsEntryMode] = useState(false);
 const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
 const [correctionTarget, setCorrectionTarget] = useState<TestResult | null>(null);
 const [correctionReason, setCorrectionReason] = useState('');
 const [correctionValue, setCorrectionValue] = useState('');
 const [transitioning, setTransitioning] = useState<string | null>(null);
 const [interpretationOrderId, setInterpretationOrderId] = useState<string | null>(null);
 const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
 const [printTargetResult, setPrintTargetResult] = useState<TestResult | null>(null);
 const [printTargetOrderId, setPrintTargetOrderId] = useState<string | null>(null);
 const itemsPerPage = 20;

 const handleOpenPrint = (target: TestResult) => {
 setPrintTargetResult(target);
 setPrintTargetOrderId(target.order_id);
 setIsPrintModalOpen(true);
 };

 const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false);
 const [whatsAppConfig, setWhatsAppConfig] = useState<{
 entityId: string;
 orderId: string;
 patientId: string;
 patientNameEn?: string;
 patientNameAr?: string;
 defaultPhone?: string;
 visitDate?: string;
 validatorName?: string;
 results: ResultItemSummary[];
 reportUrl?: string;
 } | null>(null);

 const handleOpenWhatsApp = async (result: TestResult) => {
 const summaryItem: ResultItemSummary = {
 testName: result.test_parameter || `Test #${result.test_definition_id}`,
 value: result.value,
 unit: result.unit,
 flag: result.flag,
 referenceRange: result.reference_range || (result.reference_low && result.reference_high ? `${result.reference_low} - ${result.reference_high}` : undefined),
 status: result.status,
 };

 const visitDateStr = result.released_date
 ? new Date(result.released_date * 1000).toLocaleDateString()
 : result.validated_date
 ? new Date(result.validated_date * 1000).toLocaleDateString()
 : undefined;

 let patientId = '';
 let patientNameEn: string | undefined;
 let patientNameAr: string | undefined;
 let defaultPhone: string | undefined;

 try {
 const order = await getOrderById(result.order_id);
 if (order?.patient_id) {
 const pat = await patientsService.getPatient(order.patient_id);
 if (pat) {
 patientId = pat.patient_id || String(pat.id);
 patientNameEn = pat.name_en;
 patientNameAr = pat.name_ar;
 defaultPhone = pat.phone;
 }
 }
 } catch {
 // Fallback gracefully
 }

 setWhatsAppConfig({
 entityId: result.result_id,
 orderId: result.order_id,
 patientId: patientId || result.order_id,
 patientNameEn,
 patientNameAr,
 defaultPhone,
 visitDate: visitDateStr,
 validatorName: result.released_by || result.validated_by || undefined,
 results: [summaryItem],
 reportUrl: `${window.location.origin}/orders?q=${encodeURIComponent(result.order_id)}`,
 });
 setWhatsAppModalOpen(true);
 };

 const { data: results, total: totalResults, loading, error, refetch } = useEntityList(
 () =>
 getResults({
 status: selectedStatus || undefined,
 flag: selectedFlag || undefined,
 limit: itemsPerPage,
 offset: (currentPage - 1) * itemsPerPage,
 }).then((r) => ({ data: r.results, total: r.total })),
 [selectedStatus, selectedFlag, currentPage]
 );

 const displayedResults = useMemo(() => {
 const q = searchQuery.trim().toLowerCase();
 if (!q) return results;
 return results.filter(
 (r) =>
 r.result_id.toLowerCase().includes(q) ||
 r.order_id.toLowerCase().includes(q) ||
 (r.test_parameter ||'').toLowerCase().includes(q)
 );
 }, [results, searchQuery]);

 const totalPages = Math.ceil(totalResults / itemsPerPage);

 const handlePageChange = (page: number) => {
 setPage(page);
 window.scrollTo({ top: 0, behavior:'smooth'});
 };

 const handleCreateSuccess = (newResult: TestResult) => {
 toast.success(`Result ${newResult.result_id} created`);
 refetch();
 };

 const handleEditClick = (result: TestResult) => {
 setSelectedResult(result);
 setIsEditModalOpen(true);
 };

 const handleEditSuccess = (updatedResult: TestResult) => {
 toast.success(`Result ${updatedResult.result_id} updated`);
 refetch();
 };

 const handleDeleteClick = (result: TestResult) => {
 setResultToDelete(result);
 setIsDeleteDialogOpen(true);
 };

 const handleDeleteConfirm = async () => {
 if (!resultToDelete) return;
 await deleteResult(resultToDelete.result_id);
 toast.success(`Result ${resultToDelete.result_id} rejected`);
 refetch();
 };

 // ---------------------------------------------------------------------------
 // Lifecycle transition handlers
 // ---------------------------------------------------------------------------
 const handleReview = async (result: TestResult) => {
 setTransitioning(result.result_id);
 try {
 await reviewResult(result.result_id);
 toast.success(`Result ${result.result_id} reviewed ✓`);
 refetch();
 } catch (err: unknown) {
 const msg = err instanceof Error ? err.message :'Review failed';
 toast.error(msg);
 } finally {
 setTransitioning(null);
 }
 };

 const handleValidate = async (result: TestResult) => {
 setTransitioning(result.result_id);
 try {
 await validateResult(result.result_id);
 toast.success(`Result ${result.result_id} validated ✓`);
 refetch();
 } catch (err: unknown) {
 const msg = err instanceof Error ? err.message :'Validation failed';
 toast.error(msg);
 } finally {
 setTransitioning(null);
 }
 };

 const handleRelease = async (result: TestResult) => {
 setTransitioning(result.result_id);
 try {
 await releaseResult(result.result_id);
 toast.success(`Result ${result.result_id} released ✓`);
 refetch();
 } catch (err: unknown) {
 const msg = err instanceof Error ? err.message :'Release failed';
 toast.error(msg);
 } finally {
 setTransitioning(null);
 }
 };

 const openCorrection = (result: TestResult) => {
 setCorrectionTarget(result);
 setCorrectionReason('');
 setCorrectionValue(result.value);
 setIsCorrectionOpen(true);
 };

 const handleCorrectionSubmit = async () => {
 if (!correctionTarget || !correctionReason.trim()) {
 toast.error(t('common.reasonRequired'));
 return;
 }
 setTransitioning(correctionTarget.result_id);
 try {
 await correctResult(correctionTarget.result_id, {
 value: correctionValue,
 reason: correctionReason,
 });
 toast.success(`Correction applied to ${correctionTarget.result_id}`);
 setIsCorrectionOpen(false);
 refetch();
 } catch (err: unknown) {
 const msg = err instanceof Error ? err.message :'Correction failed';
 toast.error(msg);
 } finally {
 setTransitioning(null);
 }
 };

 /** Which lifecycle action button to show for a result */
 const getLifecycleAction = (result: TestResult) => {
 if (result.status ==='ENTERED') return'review';
 if (result.status ==='REVIEWED') return'validate';
 if (result.status ==='VALIDATED') return'release';
 if (result.status ==='RELEASED') return'correct';
 return null;
 };

 const statusBadgeColor = (status: string) => {
 switch (status) {
 case'PENDING': return'bg-yellow-50 text-yellow-800 border-yellow-200';
 case'ENTERED': return'bg-blue-50 text-blue-700 border-blue-200';
 case'REVIEWED': return'bg-indigo-50 text-indigo-700 border-indigo-200';
 case'VALIDATED': return'bg-green-50 text-green-700 border-green-200';
 case'RELEASED': return'bg-emerald-50 text-emerald-800 border-emerald-200';
 case'REJECTED': return'bg-red-50 text-red-700 border-red-200';
 default: return'bg-gray-100 text-gray-600 border-gray-300';
 }
 };

 const formatDate = (ts: number) => {
 if (!ts) return'—';
 return new Date(ts * 1000).toLocaleString();
 };

 const handleExportExcel = () => {
 const exportColumns = [
 { header: 'Result ID', accessor: (r: TestResult) => r.result_id },
 { header: 'Order ID', accessor: (r: TestResult) => r.order_id },
 { header: 'Test Parameter', accessor: (r: TestResult) => r.test_parameter || String(r.test_definition_id) },
 { header: 'Value', accessor: (r: TestResult) => r.value },
 { header: 'Unit', accessor: (r: TestResult) => r.unit || '' },
 { header: 'Reference Range', accessor: (r: TestResult) => r.reference_range || `${r.reference_low} - ${r.reference_high}` },
 { header: 'Flag', accessor: (r: TestResult) => r.flag },
 { header: 'Status', accessor: (r: TestResult) => r.status },
 { header: 'Measured Date', accessor: (r: TestResult) => formatDate(r.measured_date) },
 ];
 exportToExcel('isis_lab_results', exportColumns, displayedResults);
 toast.success('Results exported to Excel successfully');
 };

 const handleExportPdf = () => {
 const exportColumns = [
 { header: 'Result ID', accessor: (r: TestResult) => r.result_id },
 { header: 'Order ID', accessor: (r: TestResult) => r.order_id },
 { header: 'Test Parameter', accessor: (r: TestResult) => r.test_parameter || String(r.test_definition_id) },
 { header: 'Value', accessor: (r: TestResult) => `${r.value} ${r.unit || ''}` },
 { header: 'Ref Range', accessor: (r: TestResult) => r.reference_range || `${r.reference_low} - ${r.reference_high}` },
 { header: 'Flag', accessor: (r: TestResult) => r.flag },
 { header: 'Status', accessor: (r: TestResult) => r.status },
 ];
 exportToPdf('ISIS LAB - TEST RESULTS REGISTER', exportColumns, displayedResults, {
 subtitle: 'ISO 15189 Analytical Results Audit & Register',
 filterInfo: `Status: ${selectedStatus || 'ALL'} | Flag: ${selectedFlag || 'ALL'} | Total: ${displayedResults.length}`,
 });
 };

 return (
 <Layout>
 <div className="space-y-6">
 <div className="flex flex-wrap justify-between items-center gap-3">
 <div>
 <h2 className="text-3xl font-bold text-gray-900">{t('results.title')}</h2>
 <p className="text-xs text-slate-500 mt-1">ISO 15189 Analytical Testing & Clinical Verification</p>
 </div>
 <div className="flex flex-wrap items-center gap-2">
 <Button
 variant="secondary"
 size="md"
 onClick={handleExportExcel}
 title={t('results.exportExcelTooltip') || 'Export test results to Excel CSV'}
 >
 <span className="flex items-center gap-1.5">
 <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
 </svg>
 {t('common.exportExcel') || 'Export Excel'}
 </span>
 </Button>
 <Button
 variant="secondary"
 size="md"
 onClick={handleExportPdf}
 title={t('results.exportPdfTooltip') || 'Print / PDF test results register'}
 >
 <span className="flex items-center gap-1.5">
 <Printer className="w-4 h-4 text-rose-600" />
 {t('common.exportPdf') || 'PDF Register'}
 </span>
 </Button>
 {canWrite && (
 <Button onClick={() => setIsEntryMode(!isEntryMode)} variant="secondary">
 <span className="flex items-center gap-2">
 <svg className="w-5 h-5"fill="none"stroke="currentColor"viewBox="0 0 24 24">
 <path strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"d="M4 6h16M4 10h16M4 14h16M4 18h16"/>
 </svg>
 {isEntryMode ? t('common.listView') : t('common.gridEntryMode')}
 </span>
 </Button>
 )}
 {canWrite && (
 <Button onClick={() => setIsCreateModalOpen(true)}>
 <span className="flex items-center gap-2">
 <svg className="w-5 h-5"fill="none"strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"viewBox="0 0 24 24"stroke="currentColor">
 <path d="M12 4v16m8-8H4"></path>
 </svg>
 {t('results.createResult')}
 </span>
 </Button>
 )}
 </div>
 </div>

 <Card>
 <div className="p-6">
 <div className="flex gap-4 mb-6">
 <div className="flex-1">
 <label className="block text-sm font-medium text-gray-700 mb-2">
 {t('orders.filterStatus')}
 </label>
 <select
 value={selectedStatus}
 onChange={(e) => setParam('status', e.target.value)}
 className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 >
 <option value="">{t('common.allStatuses')}</option>
 {Object.entries(RESULT_STATUSES).map(([key, label]) => (
 <option key={key} value={key}>
 {t(`status.${toCamelCase(key)}`) || label}
 </option>
 ))}
 </select>
 </div>

 <div className="flex-1">
 <label className="block text-sm font-medium text-gray-700 mb-2">
 {t('results.filterFlag')}
 </label>
 <select
 value={selectedFlag}
 onChange={(e) => setParam('flag', e.target.value)}
 className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 >
 <option value="">{t('common.allFlags')}</option>
 {Object.entries(RESULT_FLAGS).map(([key, label]) => (
 <option key={key} value={key}>
 {t(`flags.${toCamelCase(key)}`) || label}
 </option>
 ))}
 </select>
 </div>
 </div>

 <ErrorBanner message={error || null} onRetry={error ? refetch : undefined} />

 {loading ? (
 <div role="status"aria-live="polite"className="flex items-center justify-center py-12">
 <div className="text-center">
 <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto"></div>
 <p className="mt-4 text-gray-600">{t('results.loading')}</p>
 </div>
 </div>
 ) : displayedResults.length === 0 ? (
 <div className="text-center py-12">
 <p className="text-gray-500 text-lg">{t('results.noResults')}</p>
 </div>
 ) : isEntryMode ? (
 <ResultEntryGrid
 results={displayedResults}
 isLoading={loading}
 onSave={async (resultId, value, comment) => {
 await updateResult(resultId, { value, comment });
 refetch();
 }}
 />
 ) : (
 <div className="overflow-x-auto">
 <table className="min-w-full">
 <thead className="bg-slate-50/80">
 <tr>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('results.resultId')}</th>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('results.orderId')}</th>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('results.test')}</th>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('results.value')}</th>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('results.reference')}</th>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('results.flag')}</th>
 <th className="px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('common.status')}</th>
 <th className="px-6 py-3 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">{t('common.actions')}</th>
 </tr>
 </thead>
 <tbody className="bg-white">
 {displayedResults.map((result, idx) => {
 const action = getLifecycleAction(result);
 const isTransitioning = transitioning === result.result_id;
 return (
 <tr key={result.id} className={`hover:bg-slate-50/80 transition-colors duration-100 ${idx % 2 === 1 ?'bg-slate-50/30':''}`}>
 <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono font-bold text-slate-900 border-b border-slate-200">
 {result.result_id}
 </td>
 <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono border-b border-slate-200">
 <Link
 to={`/orders?q=${encodeURIComponent(result.order_id)}`}
 className="text-blue-600 hover:underline"
 title={`View order ${result.order_id}`}
 >
 {result.order_id}
 </Link>
 </td>
 <td className="px-6 py-2.5 whitespace-nowrap text-sm font-medium text-slate-900 border-b border-slate-200">
 {result.test_parameter || result.test_definition_id}
 </td>
 <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono text-slate-900 border-b border-slate-200">
 {result.value} {result.unit}
 </td>
 <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono text-slate-500 border-b border-slate-200">
 {result.reference_range || `${result.reference_low} - ${result.reference_high}`}
 </td>
 <td className="px-6 py-2.5 whitespace-nowrap border-b border-slate-200">
 <StatusBadge colorClass={
 result.flag ==='CRITICAL'?'bg-red-50 text-red-700 border-red-200':
 result.flag ==='HIGH'?'bg-orange-50 text-orange-700 border-orange-200':
 result.flag ==='LOW'?'bg-yellow-50 text-yellow-800 border-yellow-200':
'bg-green-50 text-green-700 border-green-200'
 }>
 {t(`flags.${toCamelCase(result.flag)}`) || RESULT_FLAGS[result.flag as keyof typeof RESULT_FLAGS] || result.flag}
 </StatusBadge>
 </td>
 <td className="px-6 py-2.5 whitespace-nowrap border-b border-slate-200">
 <StatusBadge colorClass={statusBadgeColor(result.status)}>
 {t(`status.${toCamelCase(result.status)}`) || RESULT_STATUSES[result.status as keyof typeof RESULT_STATUSES] || result.status}
 </StatusBadge>
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium border-b border-slate-200">
 <div className="flex items-center justify-end gap-1">
 {/* View */}
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setDetailResult(result)}
 title={t('results.viewDetailsTooltip')}
 >
 <svg className="w-4 h-4"fill="none"strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"viewBox="0 0 24 24"stroke="currentColor">
 <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
 <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
 </svg>
 </Button>

 {/* WhatsApp Result Delivery (ISO 15189) */}
 {['VALIDATED','RELEASED'].includes(result.status) && (
 <Button
 variant="ghost"
 size="sm"
 onClick={() => handleOpenWhatsApp(result)}
 title={t('whatsapp.dispatch') || 'Dispatch via WhatsApp'}
 className="!text-emerald-600 hover:!text-emerald-700 hover:!bg-emerald-50"
 >
 <svg className="w-4 h-4 fill-emerald-600" viewBox="0 0 24 24">
 <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.699c.971.532 1.772.822 2.796.822 3.18 0 5.766-2.587 5.766-5.767.001-3.181-2.585-5.767-5.766-5.767zm7.502 5.766c-.001 4.137-3.364 7.503-7.502 7.503-1.309 0-2.531-.341-3.593-.938l-4.438 1.164 1.185-4.331c-.694-1.125-1.09-2.454-1.09-3.898 0-4.138 3.364-7.503 7.503-7.503 4.137 0 7.501 3.365 7.501 7.503z" />
 </svg>
 </Button>
 )}

 {/* Clinical Interpretation & Remarks */}
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setInterpretationOrderId(result.order_id)}
 title={t('interpretations.title') || 'Clinical Interpretation'}
 className="!text-indigo-600 hover:!text-indigo-700 hover:!bg-indigo-50"
 >
 <span className="text-sm">🩺</span>
 </Button>

 {/* Print Lab Report (ISO 15189) */}
 <Button
 variant="ghost"
 size="sm"
 onClick={() => handleOpenPrint(result)}
 title={t('results.printTooltip') || 'Print Lab Report (ISO 15189)'}
 className="!text-indigo-600 hover:!text-indigo-700 hover:!bg-indigo-50"
 >
 <Printer className="w-4 h-4 text-indigo-600" />
 </Button>

 {/* Lifecycle action button */}
 {canWrite && action ==='review'&& (
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handleReview(result)}
 disabled={isTransitioning}
 title={t('results.reviewTooltip')}
 className="!bg-indigo-50 !text-indigo-700 !border-indigo-200 hover:!bg-indigo-100"
 >
 {isTransitioning ?'…':'✓ Review'}
 </Button>
 )}
 {canWrite && action ==='validate'&& (
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handleValidate(result)}
 disabled={isTransitioning}
 title={t('results.validateTooltip')}
 className="!bg-green-50 !text-green-700 !border-green-200 hover:!bg-green-100"
 >
 {isTransitioning ? '…' : t('results.validate')}
 </Button>
 )}
 {canWrite && action ==='release'&& (
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handleRelease(result)}
 disabled={isTransitioning}
 title={t('results.releaseTooltip')}
 className="!bg-emerald-50 !text-emerald-800 !border-emerald-200 hover:!bg-emerald-100"
 >
 {isTransitioning ? '…' : t('results.release')}
 </Button>
 )}
 {canWrite && action ==='correct'&& (
 <Button
 variant="secondary"
 size="sm"
 onClick={() => openCorrection(result)}
 title={t('results.correctTooltip')}
 className="!bg-amber-50 !text-amber-800 !border-amber-200 hover:!bg-amber-100"
 >
 {t('results.correct')}
 </Button>
 )}

 {/* Edit (only pre-release) */}
 {canWrite && !['VALIDATED','RELEASED','REJECTED'].includes(result.status) && (
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handleEditClick(result)}
 >
 <svg className="w-4 h-4"fill="none"strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"viewBox="0 0 24 24"stroke="currentColor">
 <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path>
 </svg>
 </Button>
 )}

 {/* Delete (only pre-validation) */}
 {canWrite && !['VALIDATED','RELEASED','REJECTED'].includes(result.status) && (
 <Button
 variant="ghost"
 size="sm"
 onClick={() => handleDeleteClick(result)}
 title={t('results.deleteTooltip')}
 >
 <svg className="w-4 h-4 text-red-500"fill="none"strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"viewBox="0 0 24 24"stroke="currentColor">
 <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
 </svg>
 </Button>
 )}
 </div>
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>
 )}

 {totalPages > 1 && (
 <div className="flex items-center justify-between border-t border-gray-200 bg-white px-4 py-3 sm:px-6 mt-6">
 <div>
 <p className="text-sm text-gray-700">
 {t('common.showing')} <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to{''}
 <span className="font-medium">{Math.min(currentPage * itemsPerPage, totalResults)}</span> of{''}
 <span className="font-medium">{totalResults}</span> results
 </p>
 </div>
 <div>
 <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm">
 <button
 onClick={() => handlePageChange(currentPage - 1)}
 disabled={currentPage === 1}
 className="relative inline-flex items-center rounded-l-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
 >
 {t('common.previous')}
 </button>
 {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
 let pageNum;
 if (totalPages <= 5) { pageNum = i + 1; }
 else if (currentPage <= 3) { pageNum = i + 1; }
 else if (currentPage >= totalPages - 2) { pageNum = totalPages - 4 + i; }
 else { pageNum = currentPage - 2 + i; }
 return (
 <button key={pageNum} onClick={() => handlePageChange(pageNum)}
 className={`relative inline-flex items-center px-4 py-2 text-sm font-semibold ${
 currentPage === pageNum ?'z-10 bg-blue-600 text-white':'text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50'
 }`}
 >{pageNum}</button>
 );
 })}
 <button
 onClick={() => handlePageChange(currentPage + 1)}
 disabled={currentPage === totalPages}
 className="relative inline-flex items-center rounded-r-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
 >
 {t('common.next')}
 </button>
 </nav>
 </div>
 </div>
 )}
 </div>
 </Card>
 </div>

 <ResultCreateModal
  isOpen={isCreateModalOpen}
  onClose={() => setIsCreateModalOpen(false)}
  onSuccess={handleCreateSuccess}
  onOpenPrint={(res) => handleOpenPrint(res)}
 />

 <ResultEditModal
 isOpen={isEditModalOpen}
 onClose={() => {
 setIsEditModalOpen(false);
 setSelectedResult(null);
 }}
 result={selectedResult}
 onSuccess={handleEditSuccess}
 />

 <DeleteConfirmDialog
 isOpen={isDeleteDialogOpen}
 onClose={() => {
 setIsDeleteDialogOpen(false);
 setResultToDelete(null);
 }}
 onConfirm={handleDeleteConfirm}
 title={t('results.rejectTooltip')}
 message="Reject this test result?"
 itemName={resultToDelete?.result_id}
 confirmText="Reject"
 outcomeNote="The result is marked REJECTED (soft-delete). Its audit history is retained."
 />

 {/* Correction Dialog */}
 {isCorrectionOpen && correctionTarget && (
 <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
 <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4 p-6">
 <h3 className="text-lg font-bold text-gray-900 mb-2">
 {t('results.postReleaseCorrection')}
 </h3>
 <p className="text-sm text-gray-600 mb-4">
 {t('results.correctingResult')} <span className="font-mono font-bold">{correctionTarget.result_id}</span>.
 The result will be reset to <strong>{t('results.entered')}</strong> and must go through the full
 Review → Validate → Release cycle again.
 </p>

 <div className="space-y-4">
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">
 {t('results.newValue')}
 </label>
 <input
 type="text"
 value={correctionValue}
 onChange={(e) => setCorrectionValue(e.target.value)}
 className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
 />
 </div>

 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">
 {t('results.reasonCorrection')} <span className="text-red-500">*</span>
 </label>
 <textarea
 value={correctionReason}
 onChange={(e) => setCorrectionReason(e.target.value)}
 rows={3}
 placeholder={t('results.isoReason')}
 className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
 required
 />
 </div>
 </div>

 <div className="flex justify-end gap-3 mt-6">
 <Button
 variant="secondary"
 onClick={() => setIsCorrectionOpen(false)}
 >
 {t('common.cancel')}
 </Button>
 <Button
 onClick={handleCorrectionSubmit}
 disabled={!correctionReason.trim() || transitioning === correctionTarget.result_id}
 className="!bg-amber-600 hover:!bg-amber-700 !text-white"
 >
 {transitioning === correctionTarget.result_id ? t('common.applying') : t('common.applyCorrection')}
 </Button>
 </div>
 </div>
 </div>
 )}

 <DetailModal
 isOpen={detailResult !== null}
 onClose={() => setDetailResult(null)}
 title={`Result ${detailResult?.result_id ??''}`}
 fields={detailResult ? [
 { label: t('results.resultId'), value: detailResult.result_id, mono: true },
 { label: t('results.orderId'), value: detailResult.order_id, mono: true },
 { label: t('results.test'), value: detailResult.test_parameter || String(detailResult.test_definition_id) },
 { label: t('results.value'), value: `${detailResult.value}${detailResult.unit ?''+ detailResult.unit :''}`, mono: true },
 { label: t('results.referenceRange'), value: detailResult.reference_range || `${detailResult.reference_low} – ${detailResult.reference_high}`, mono: true },
 { label: t('results.flag'), value: detailResult.flag },
 { label: t('common.status'), value: detailResult.status },
 { label: t('results.measuredBy'), value: detailResult.measured_by },
 { label: t('results.measuredDate'), value: formatDate(detailResult.measured_date) },
 { label: t('results.reviewedBy'), value: detailResult.reviewed_by ||'—'},
 { label: t('results.reviewedDate'), value: formatDate(detailResult.reviewed_date) },
 { label: t('results.validatedBy'), value: detailResult.validated_by ||'—'},
 { label: t('results.validatedDate'), value: formatDate(detailResult.validated_date) },
 { label: t('results.releasedBy'), value: detailResult.released_by ||'—'},
 { label: t('results.releasedDate'), value: formatDate(detailResult.released_date) },
 { label: t('results.comment'), value: detailResult.comment },
 ] : []}
 actions={detailResult ? (
 <div className="flex items-center gap-2">
 <Button
 variant="secondary"
 onClick={() => setInterpretationOrderId(detailResult.order_id)}
 className="!bg-indigo-50 !text-indigo-800 !border-indigo-300 hover:!bg-indigo-100 flex items-center gap-1.5"
 title={t('interpretations.title') || 'Clinical Interpretation'}
 >
 <span className="text-sm">🩺</span>
 <span>{t('interpretations.title') || 'Interpretation'}</span>
 </Button>
 {['VALIDATED', 'RELEASED'].includes(detailResult.status) && (
 <Button
 variant="secondary"
 onClick={() => {
   handleOpenWhatsApp(detailResult);
 }}
 className="!bg-emerald-50 !text-emerald-800 !border-emerald-300 hover:!bg-emerald-100 flex items-center gap-1.5"
 title={t('whatsapp.dispatch') || 'Dispatch via WhatsApp'}
 >
 <svg className="w-4 h-4 fill-emerald-700" viewBox="0 0 24 24">
 <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.699c.971.532 1.772.822 2.796.822 3.18 0 5.766-2.587 5.766-5.767.001-3.181-2.585-5.767-5.766-5.767zm7.502 5.766c-.001 4.137-3.364 7.503-7.502 7.503-1.309 0-2.531-.341-3.593-.938l-4.438 1.164 1.185-4.331c-.694-1.125-1.09-2.454-1.09-3.898 0-4.138 3.364-7.503 7.503-7.503 4.137 0 7.501 3.365 7.501 7.503z" />
 </svg>
 <span>{t('whatsapp.delivery') || 'WhatsApp'}</span>
 </Button>
 )}
 <Button
 variant="secondary"
 onClick={() => {
 handleOpenPrint(detailResult);
 }}
 className="!bg-indigo-50 !text-indigo-800 !border-indigo-300 hover:!bg-indigo-100 flex items-center gap-1.5"
 title={t('results.printTooltip') || 'Print Lab Report (ISO 15189)'}
 >
 <Printer className="w-4 h-4 text-indigo-700" />
 <span>{t('results.printReport') || 'Print Report'}</span>
 </Button>
 </div>
 ) : undefined}
 />

 {whatsAppConfig && (
 <WhatsAppShareModal
 isOpen={whatsAppModalOpen}
 onClose={() => setWhatsAppModalOpen(false)}
 patientId={whatsAppConfig.patientId}
 patientNameEn={whatsAppConfig.patientNameEn}
 patientNameAr={whatsAppConfig.patientNameAr}
 defaultPhone={whatsAppConfig.defaultPhone}
 orderId={whatsAppConfig.orderId}
 visitDate={whatsAppConfig.visitDate}
 validatorName={whatsAppConfig.validatorName}
 results={whatsAppConfig.results}
 reportUrl={whatsAppConfig.reportUrl}
 entityId={whatsAppConfig.entityId}
 entityType="RESULT"
 />
 )}

 <ClinicalInterpretationModal
 isOpen={Boolean(interpretationOrderId)}
 orderId={interpretationOrderId}
 onClose={() => setInterpretationOrderId(null)}
 />

 <ResultPrintModal
 isOpen={isPrintModalOpen}
 onClose={() => {
 setIsPrintModalOpen(false);
 setPrintTargetResult(null);
 setPrintTargetOrderId(null);
 }}
 result={printTargetResult}
 orderId={printTargetOrderId}
 onOpenWhatsApp={handleOpenWhatsApp}
 />
 </Layout>
 );
};

export default Results;
