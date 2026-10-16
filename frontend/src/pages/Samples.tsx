import { useState } from'react';
import { Layout } from'../components/Layout/Layout';
import { Card } from'../components/common/Card';
import { Button } from'../components/common/Button';
import { ErrorBanner } from'../components/common/ErrorBanner';
import { StatusBadge } from'../components/common/StatusBadge';
import { DetailModal } from'../components/common/DetailModal';
import { DeleteConfirmDialog } from'../components/common/DeleteConfirmDialog';
import { SampleCreateModal } from'../components/Samples/SampleCreateModal';
import { SampleEditModal } from'../components/Samples/SampleEditModal';
import { getSamples, deleteSample } from'../services/samples';
import type { Sample } from'../types/sample';
import { SAMPLE_STATUSES } from'../utils/constants';
import { useDocumentTitle } from'../hooks/useDocumentTitle';
import { useAuth } from'../context/AuthContext';
import { useEntityList } from'../hooks/useEntityList';
import { useToast } from'../hooks/useToast';
import { useListParams } from'../hooks/useListParams';
import { useTranslation } from'../i18n';
import { parseTubeFromDescription, STANDARD_TUBES } from '../components/Samples/TubeColorPicker';
import { exportToExcel, exportToPdf } from '../utils/exportUtils';
import { Barcode, Printer } from 'lucide-react';
import { BarcodePrinterModal } from '../components/Samples/BarcodePrinterModal';
import type { BarcodeLabelData } from '../utils/barcodeUtils';

const toCamelCase = (str: string) => str ? str.toLowerCase().replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()) :'';

export const Samples = () => {
 const { t } = useTranslation();
 useDocumentTitle({ module:'Samples'});
 const { user } = useAuth();
 const toast = useToast();
 const canWrite = user?.role ==='ADMIN'|| user?.role ==='OPERATOR';
 const { get, page: currentPage, setParam, setPage } = useListParams();
 const searchQuery = get('q');
 const selectedStatus = get('status');

 const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
 const [isEditModalOpen, setIsEditModalOpen] = useState(false);
 const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
 const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
 const [sampleToDelete, setSampleToDelete] = useState<Sample | null>(null);
 const [detailSample, setDetailSample] = useState<Sample | null>(null);
 const [selectedTubeFilter, setSelectedTubeFilter] = useState<string>('');
 const [selectedSampleIds, setSelectedSampleIds] = useState<Set<string>>(new Set());
 const [barcodeModalSamples, setBarcodeModalSamples] = useState<Sample[] | null>(null);
 const itemsPerPage = 20;

 const convertToBarcodeData = (s: Sample): BarcodeLabelData => {
 const tube = parseTubeFromDescription(s.description);
 const cleanDesc = s.description ? s.description.replace(/\[Tube:[^\]]+\]\s*/g, '').trim() : '';
 return {
 sampleId: s.sample_id,
 patientId: s.patient_id,
 patientName: s.patient_name,
 collectionDate: s.created_at,
 tubeType: tube?.name || 'Specimen',
 tubeColor: tube?.color,
 department: tube?.department || cleanDesc || 'LAB',
 };
 };

 const { data: samples, total: totalSamples, loading, error, refetch } = useEntityList(
 () =>
 getSamples({
 q: searchQuery || undefined,
 status: selectedStatus || undefined,
 limit: itemsPerPage,
 offset: (currentPage - 1) * itemsPerPage,
 }).then((r) => ({ data: r.samples, total: r.total })),
 [searchQuery, selectedStatus, currentPage]
 );

 const totalPages = Math.ceil(totalSamples / itemsPerPage);

 const handleStatusFilter = (status: string) => {
 setParam('status', status);
 };

 const handlePageChange = (page: number) => {
 setPage(page);
 window.scrollTo({ top: 0, behavior:'smooth'});
 };

 const handleCreateSuccess = (newSample: Sample) => {
 toast.success(`Sample ${newSample.sample_id} created`);
 refetch();
 };

 const handleEditClick = (sampleId: string) => {
 setSelectedSampleId(sampleId);
 setIsEditModalOpen(true);
 };

 const handleEditSuccess = (updatedSample: Sample) => {
 toast.success(`Sample ${updatedSample.sample_id} updated`);
 refetch();
 };

 const handleDeleteClick = (sample: Sample) => {
 setSampleToDelete(sample);
 setIsDeleteDialogOpen(true);
 };

 // Errors propagate to DeleteConfirmDialog, which shows them inline and keeps
 // itself open; on success the dialog calls onClose (which clears the state).
 const handleDeleteConfirm = async () => {
 if (!sampleToDelete) return;
 await deleteSample(sampleToDelete.sample_id);
 toast.success(`Sample ${sampleToDelete.sample_id} archived`);
 refetch();
 };

 const filteredSamples = samples.filter((sample) => {
 if (!selectedTubeFilter) return true;
 const tube = parseTubeFromDescription(sample.description);
 return tube && (tube.id === selectedTubeFilter || tube.name.toLowerCase() === selectedTubeFilter.toLowerCase());
 });

 const handleExportExcel = () => {
 const exportColumns = [
 { header: 'Sample ID', accessor: (s: Sample) => s.sample_id },
 { header: 'Patient ID', accessor: (s: Sample) => s.patient_id },
 { header: 'Patient Name', accessor: (s: Sample) => s.patient_name || '' },
 { 
 header: 'Tube Type / Cap', 
 accessor: (s: Sample) => {
 const t = parseTubeFromDescription(s.description);
 return t ? `${t.name} (${t.additive})` : 'Standard Specimen';
 } 
 },
 { 
 header: 'Description', 
 accessor: (s: Sample) => (s.description ? s.description.replace(/\[Tube:[^\]]+\]\s*/g, '').trim() : '') 
 },
 { header: 'Status', accessor: (s: Sample) => s.status },
 { header: 'Created At', accessor: (s: Sample) => new Date(s.created_at).toLocaleString('de-DE') },
 ];
 exportToExcel('isis_lab_samples', exportColumns, filteredSamples);
 toast.success('Sample registry exported to Excel successfully');
 };

 const handleExportPdf = () => {
 const exportColumns = [
 { header: 'Sample ID', accessor: (s: Sample) => s.sample_id },
 { header: 'Patient ID', accessor: (s: Sample) => s.patient_id },
 { header: 'Patient Name', accessor: (s: Sample) => s.patient_name || '' },
 { 
 header: 'Tube Cap', 
 accessor: (s: Sample) => {
 const t = parseTubeFromDescription(s.description);
 return t ? t.name : '-';
 } 
 },
 { header: 'Status', accessor: (s: Sample) => s.status },
 { header: 'Created', accessor: (s: Sample) => new Date(s.created_at).toLocaleDateString('de-DE') },
 ];
 exportToPdf('ISIS LAB - SAMPLES REGISTRY', exportColumns, filteredSamples, {
 subtitle: 'ISO 15189 Specimen Audit & Accession Log',
 filterInfo: `Status: ${selectedStatus || 'ALL'}${selectedTubeFilter ? ` | Cap: ${selectedTubeFilter}` : ''} | Total: ${filteredSamples.length}`,
 });
 };

 return (
 <Layout>
 <div className="space-y-6">
 <div className="flex flex-wrap justify-between items-center gap-3">
 <div>
 <h2 className="text-2xl md:text-3xl font-bold text-gray-900">{t('samples.title')}</h2>
 <p className="text-gray-600 mt-1">{t('app.subtitle')}</p>
 </div>
 <div className="flex items-center gap-2">
 {selectedSampleIds.size > 0 && (
 <Button
 variant="secondary"
 size="md"
 onClick={() => {
 const selected = samples.filter((s) => selectedSampleIds.has(s.sample_id));
 setBarcodeModalSamples(selected);
 }}
 className="bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100"
 title={t('samples.printSelectedBarcodes') || 'Print Barcodes for Selected Samples'}
 >
 <span className="flex items-center gap-1.5 font-semibold">
 <Barcode className="w-4 h-4 text-teal-700" />
 <span>{t('samples.printSelected') || 'Print Labels'} ({selectedSampleIds.size})</span>
 </span>
 </Button>
 )}
 <Button
 variant="secondary"
 size="md"
 onClick={handleExportExcel}
 title={t('samples.exportExcelTooltip')}
 >
 <span className="flex items-center gap-1.5">
 <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
 </svg>
 {t('common.exportExcel')}
 </span>
 </Button>
 <Button
 variant="secondary"
 size="md"
 onClick={handleExportPdf}
 title={t('samples.exportPdfTooltip')}
 >
 <span className="flex items-center gap-1.5">
 <svg className="w-4 h-4 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
 </svg>
 {t('common.exportPdf')}
 </span>
 </Button>
 {canWrite && (
 <Button
 variant="primary"
 onClick={() => setIsCreateModalOpen(true)}
 >
 <span className="flex items-center gap-2">
 <svg
 className="w-5 h-5"
 fill="none"
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth="2"
 viewBox="0 0 24 24"
 stroke="currentColor"
 >
 <path d="M12 4v16m8-8H4"></path>
 </svg>
 {t('samples.createSample')}
 </span>
 </Button>
 )}
 </div>
 </div>

 <Card>
 {searchQuery && (
 <div className="mb-4 flex items-center gap-2 text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded px-3 py-2">
 <svg className="w-4 h-4 shrink-0"fill="none"viewBox="0 0 24 24"stroke="currentColor"><path strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
 <span>{t('common.search').replace('...','')}: <strong>{searchQuery}</strong></span>
 <button className="ml-auto text-blue-500 hover:text-blue-700"aria-label={t('common.clearSearch')}onClick={() => setParam('q','')}>✕</button>
 </div>
 )}
 <div className="mb-6">
 <label className="block text-sm font-medium text-gray-700 mb-2">
 {t('common.filter')} {t('common.status')}
 </label>
 <div className="flex flex-wrap gap-2">
 <Button
 variant={selectedStatus ===''?'primary':'secondary'}
 size="sm"
 onClick={() => handleStatusFilter('')}
 >
 {t('common.all')}
 </Button>
 {Object.entries(SAMPLE_STATUSES).map(([key, label]) => (
 <Button
 key={key}
 variant={selectedStatus === key ?'primary':'secondary'}
 size="sm"
 onClick={() => handleStatusFilter(key)}
 >
 {t(`status.${toCamelCase(key)}`) || label}
 </Button>
 ))}
 </div>
 </div>

 <div className="mt-4 pt-3 border-t border-gray-100">
 <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
 {t('samples.standardTubeCap')}
 </label>
 <div className="flex flex-wrap gap-1.5 items-center">
 <button
 type="button"
 onClick={() => setSelectedTubeFilter('')}
 className={`px-2.5 py-1 text-xs rounded-full border transition-all ${
 selectedTubeFilter === ''
 ? 'bg-blue-600 text-white border-blue-600 font-medium shadow-xs'
 : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
 }`}
 >
 {t('samples.allTubes')}
 </button>
 {STANDARD_TUBES.map((tube) => {
 const isSelected = selectedTubeFilter === tube.id;
 return (
 <button
 key={tube.id}
 type="button"
 onClick={() => setSelectedTubeFilter(isSelected ? '' : tube.id)}
 className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-full border transition-all ${
 isSelected
 ? 'ring-2 ring-blue-500 ring-offset-1 font-bold bg-blue-50 text-blue-900 border-blue-300 shadow-xs'
 : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
 }`}
 title={`${tube.name} - ${tube.additive} (${tube.department})`}
 >
 <span
 className="w-2.5 h-2.5 rounded-full shrink-0 border"
 style={{ backgroundColor: tube.color, borderColor: tube.border || 'rgba(0,0,0,0.2)' }}
 />
 <span>{tube.name}</span>
 </button>
 );
 })}
 </div>
 </div>

 <ErrorBanner message={error || null} onRetry={error ? refetch : undefined} />

 {loading ? (
 <div role="status"aria-live="polite"className="flex items-center justify-center py-12">
 <div className="text-center">
 <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto"></div>
 <p className="mt-4 text-gray-600">{t('common.loading')}</p>
 </div>
 </div>
 ) : samples.length === 0 ? (
 <div className="text-center py-12">
 <p className="text-gray-500 text-lg">{t('common.noData')}</p>
 <p className="text-gray-400 mt-2"></p>
 </div>
 ) : (
 <>
 <div className="overflow-x-auto">
 <table className="min-w-full">
 <thead className="bg-slate-50/80">
 <tr>
 <th className="px-3 md:px-4 py-3 w-10 text-center border-b border-slate-200">
 <input
 type="checkbox"
 checked={filteredSamples.length > 0 && filteredSamples.every((s) => selectedSampleIds.has(s.sample_id))}
 onChange={(e) => {
 if (e.target.checked) {
 setSelectedSampleIds(new Set(filteredSamples.map((s) => s.sample_id)));
 } else {
 setSelectedSampleIds(new Set());
 }
 }}
 aria-label="Select all samples"
 className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
 />
 </th>
 <th className="px-3 md:px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('orders.sampleId')}
 </th>
 <th className="px-3 md:px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('patients.patientId')}
 </th>
 <th className="px-3 md:px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('samples.patientName')}
 </th>
 <th className="hidden md:table-cell px-3 md:px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('common.description')}
 </th>
 <th className="px-3 md:px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('common.status')}
 </th>
 <th className="px-3 md:px-6 py-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('samples.created')}
 </th>
 <th className="px-3 md:px-6 py-3 text-right text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
 {t('common.actions')}
 </th>
 </tr>
 </thead>
 <tbody className="bg-white">
 {filteredSamples.map((sample, idx) => {
 const tube = parseTubeFromDescription(sample.description);
 const cleanDesc = sample.description ? sample.description.replace(/\[Tube:[^\]]+\]\s*/g, '').trim() : '';
 return (
 <tr key={sample.id} className={`hover:bg-slate-50/80 transition-colors duration-100 ${idx % 2 === 1 ?'bg-slate-50/30':''}`}>
 <td className="px-3 md:px-4 py-2 md:py-2.5 w-10 text-center border-b border-slate-200">
 <input
 type="checkbox"
 checked={selectedSampleIds.has(sample.sample_id)}
 onChange={(e) => {
 const next = new Set(selectedSampleIds);
 if (e.target.checked) {
 next.add(sample.sample_id);
 } else {
 next.delete(sample.sample_id);
 }
 setSelectedSampleIds(next);
 }}
 aria-label={`Select sample ${sample.sample_id}`}
 className="rounded border-slate-300 text-teal-600 focus:ring-teal-500 cursor-pointer"
 />
 </td>
 <td className="px-3 md:px-6 py-2 md:py-2.5 whitespace-nowrap text-sm font-mono font-bold text-slate-900 border-b border-slate-200">
 <div className="flex items-center gap-2">
 {tube && (
 <span
 className="inline-block w-3 h-3 rounded-full border shrink-0 shadow-xs"
 style={{
 backgroundColor: tube.color,
 borderColor: tube.border || 'rgba(0,0,0,0.2)',
 }}
 title={`${tube.name}: ${tube.additive} - ${tube.department}`}
 />
 )}
 <span>{sample.sample_id}</span>
 </div>
 </td>
 <td className="px-3 md:px-6 py-2 md:py-2.5 whitespace-nowrap text-sm font-mono text-slate-500 border-b border-slate-200">
 {sample.patient_id}
 </td>
 <td className="px-3 md:px-6 py-2 md:py-2.5 whitespace-nowrap text-sm font-medium text-slate-900 border-b border-slate-200">
 {sample.patient_name}
 </td>
 <td className="hidden md:table-cell px-3 md:px-6 py-2 md:py-2.5 text-sm text-slate-500 max-w-xs truncate border-b border-slate-200">
 <div className="flex items-center gap-1.5 truncate">
 {tube && (
 <span
 className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold shrink-0"
 style={{
 backgroundColor: `${tube.color}15`,
 color: tube.color === '#f8fafc' ? '#475569' : tube.color,
 border: `1px solid ${tube.border || `${tube.color}30`}`,
 }}
 >
 <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: tube.color }} />
 {tube.name}
 </span>
 )}
 <span className="truncate">{cleanDesc || (!tube ? '-' : '')}</span>
 </div>
 </td>
 <td className="px-3 md:px-6 py-2 md:py-2.5 whitespace-nowrap border-b border-slate-200">
 <StatusBadge colorClass={
 sample.status ==='REGISTERED'?'bg-blue-50 text-blue-700 border-blue-200':
 sample.status ==='IN_ANALYSIS'?'bg-yellow-50 text-yellow-800 border-yellow-200':
 sample.status ==='VALIDATED'?'bg-green-50 text-green-700 border-green-200':
'bg-gray-100 text-gray-700 border-gray-300'
 }>
 {t(`status.${toCamelCase(sample.status)}`) || sample.status.replace('_','')}
 </StatusBadge>
 </td>
 <td className="px-3 md:px-6 py-2 md:py-2.5 whitespace-nowrap text-sm font-mono text-slate-500 border-b border-slate-200">
 {new Date(sample.created_at).toLocaleDateString('de-DE')}
 </td>
 <td className="px-3 md:px-6 py-2 md:py-4 whitespace-nowrap text-right text-sm font-medium">
 <div className="flex items-center justify-end gap-2">
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setDetailSample(sample)}
 title={t('samples.viewDetailsTooltip')}
 >
 <span className="flex items-center gap-1">
 <svg className="w-4 h-4"fill="none"strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"viewBox="0 0 24 24"stroke="currentColor">
 <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
 <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"/>
 </svg>
 {t('common.view')}
 </span>
 </Button>
 <Button
 variant="ghost"
 size="sm"
 onClick={() => setBarcodeModalSamples([sample])}
 title={t('samples.printBarcode') || 'Print Barcode Label'}
 className="text-teal-700 hover:text-teal-800 hover:bg-teal-50"
 >
 <span className="flex items-center gap-1">
 <Barcode className="w-4 h-4 text-teal-600" />
 <span className="hidden xl:inline">{t('samples.barcode') || 'Barcode'}</span>
 </span>
 </Button>
 {canWrite && <>
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handleEditClick(sample.sample_id)}
 disabled={sample.status ==='VALIDATED'|| sample.status ==='ARCHIVED'}
 title={
 sample.status ==='VALIDATED'?'Validated samples are immutable (ISO 15189)':
 sample.status ==='ARCHIVED'?'Archived samples are read-only':
 undefined
 }
 >
 <span className="flex items-center gap-1">
 <svg
 className="w-4 h-4"
 fill="none"
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth="2"
 viewBox="0 0 24 24"
 stroke="currentColor"
 >
 <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path>
 </svg>
 {t('common.edit')}
 </span>
 </Button>
 <Button
 variant="ghost"
 size="sm"
 onClick={() => handleDeleteClick(sample)}
 disabled={sample.status ==='ARCHIVED'|| sample.status ==='VALIDATED'|| sample.status ==='IN_ANALYSIS'|| sample.status ==='ANALYZED'}
 title={
 sample.status ==='ARCHIVED'?'Archived samples cannot be deleted':
 sample.status ==='VALIDATED'?'Validated samples are immutable (ISO 15189)':
 sample.status ==='IN_ANALYSIS'?'Sample is currently in analysis':
 sample.status ==='ANALYZED'?'Analyzed samples must be validated or archived first':
 t('samples.deleteSample')
 }
 >
 <span className="flex items-center gap-1">
 <svg
 className="w-4 h-4"
 fill="none"
 strokeLinecap="round"
 strokeLinejoin="round"
 strokeWidth="2"
 viewBox="0 0 24 24"
 stroke="currentColor"
 >
 <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
 </svg>
 {t('common.delete')}
 </span>
 </Button>
 </>}
 </div>
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 </div>

 {totalPages > 1 && (
 <div className="mt-6 flex items-center justify-between border-t border-gray-200 pt-4">
 <div className="text-sm text-gray-700">
 {t('common.showing')} {(currentPage - 1) * itemsPerPage + 1} {t('common.to')} 
 {Math.min(currentPage * itemsPerPage, totalSamples)} {t('common.of')} {totalSamples}
 </div>
 <div className="flex gap-2">
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handlePageChange(currentPage - 1)}
 disabled={currentPage === 1}
 >
 {t('common.previous')}
 </Button>
 <div className="flex items-center gap-1">
 {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
 let pageNum;
 if (totalPages <= 5) {
 pageNum = i + 1;
 } else if (currentPage <= 3) {
 pageNum = i + 1;
 } else if (currentPage >= totalPages - 2) {
 pageNum = totalPages - 4 + i;
 } else {
 pageNum = currentPage - 2 + i;
 }
 return (
 <Button
 key={pageNum}
 variant={currentPage === pageNum ?'primary':'secondary'}
 size="sm"
 onClick={() => handlePageChange(pageNum)}
 >
 {pageNum}
 </Button>
 );
 })}
 </div>
 <Button
 variant="secondary"
 size="sm"
 onClick={() => handlePageChange(currentPage + 1)}
 disabled={currentPage === totalPages}
 >
 {t('common.next')}
 </Button>
 </div>
 </div>
 )}
 </>
 )}
 </Card>
 </div>

 <SampleCreateModal
 isOpen={isCreateModalOpen}
 onClose={() => setIsCreateModalOpen(false)}
 onSuccess={handleCreateSuccess}
 />

 <SampleEditModal
 isOpen={isEditModalOpen}
 sampleId={selectedSampleId}
 onClose={() => {
 setIsEditModalOpen(false);
 setSelectedSampleId(null);
 }}
 onSuccess={handleEditSuccess}
 />

 <DeleteConfirmDialog
 isOpen={isDeleteDialogOpen}
 onClose={() => {
 setIsDeleteDialogOpen(false);
 setSampleToDelete(null);
 }}
 onConfirm={handleDeleteConfirm}
 title={t('common.delete')}
 message={t('common.deleteConfirm')}
 itemName={sampleToDelete?.sample_id}
 confirmText={t('common.confirm')}
 outcomeNote="The sample is marked ARCHIVED (soft-delete). Its audit history is retained."
 />

 <DetailModal
 isOpen={detailSample !== null}
 onClose={() => setDetailSample(null)}
 title={`${t('samples.title')} ${detailSample?.sample_id ??''}`}
 fields={detailSample ? [
 { label: t('samples.sampleId'), value: detailSample.sample_id, mono: true },
 { label: t('samples.patientId'), value: detailSample.patient_id, mono: true },
 { label: t('samples.patientName'), value: detailSample.patient_name },
 ...(parseTubeFromDescription(detailSample.description) ? [{
 label: t('dashboard.specimenCapPalette'),
 value: `${parseTubeFromDescription(detailSample.description)!.name} (${parseTubeFromDescription(detailSample.description)!.additive}) — ${parseTubeFromDescription(detailSample.description)!.department}`
 }] : []),
 { label: t('common.status'), value: detailSample.status },
 { 
 label: t('common.description'), 
 value: detailSample.description ? detailSample.description.replace(/\[Tube:[^\]]+\]\s*/g, '').trim() || '-' : '-' 
 },
 { label: t('common.date'), value: new Date(detailSample.created_at).toLocaleString('de-DE'), mono: true },
 ] : []}
 actionButton={detailSample ? {
 label: t('samples.printBarcode') || 'Print Barcode',
 icon: <Barcode className="w-4 h-4" />,
 onClick: () => {
 setBarcodeModalSamples([detailSample]);
 },
 variant: 'primary',
 } : undefined}
 />

 {barcodeModalSamples && (
 <BarcodePrinterModal
 isOpen={true}
 onClose={() => setBarcodeModalSamples(null)}
 items={barcodeModalSamples.map(convertToBarcodeData)}
 />
 )}
 </Layout>
 );
};

export default Samples;
