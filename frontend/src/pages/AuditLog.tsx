import { useEffect, useRef, useState } from'react';
import { Layout } from'../components/Layout/Layout';
import { Card } from'../components/common/Card';
import { Input } from'../components/common/Input';
import { getAuditLog } from'../services/audit';
import api from'../services/api';
import type { AuditEntry, AuditLogFilter, AuditAction, AuditEntity } from'../types/audit';
import { AUDIT_ACTIONS, AUDIT_ENTITIES, ACTION_COLORS } from'../types/audit';
import { useDocumentTitle } from'../hooks/useDocumentTitle';
import { ErrorBanner } from'../components/common/ErrorBanner';
import { useTranslation } from'../i18n';

export const AuditLog = () => {
 const { t } = useTranslation();
 useDocumentTitle({ module:'Audit Log'});
 const [entries, setEntries] = useState<AuditEntry[]>([]);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [exportError, setExportError] = useState('');
 const [filter, setFilter] = useState<AuditLogFilter>({
 limit: 50,
 });
 const cancelRef = useRef<(() => void) | null>(null);
 const mountedRef = useRef(true);
 useEffect(() => {
 mountedRef.current = true;
 return () => { mountedRef.current = false; };
 }, []);

 const extractMsg = (err: unknown): string => {
 if (err && typeof err ==='object'&&'response'in err)
 return (err as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message ||'Failed to load audit log';
 return err instanceof Error ? err.message :'Failed to load audit log';
 };

 const runFetch = (f: AuditLogFilter) => {
 let cancelled = false;
 setLoading(true);
 setError('');
 getAuditLog(f)
 .then(data => { if (!cancelled && mountedRef.current) setEntries(data); })
 .catch(err => { if (!cancelled && mountedRef.current) setError(extractMsg(err)); })
 .finally(() => { if (!cancelled && mountedRef.current) setLoading(false); });
 return () => { cancelled = true; };
 };

 useEffect(() => {
 cancelRef.current = runFetch(filter);
 return () => { cancelRef.current?.(); };
 }, []); // eslint-disable-line react-hooks/exhaustive-deps

 const handleApplyFilter = () => {
 cancelRef.current?.();
 cancelRef.current = runFetch(filter);
 };

 const handleResetFilter = () => {
 const resetFilter = { limit: 50 };
 setFilter(resetFilter);
 cancelRef.current?.();
 cancelRef.current = runFetch(resetFilter);
 };

 if (loading) {
 return (
 <Layout>
 <div className="flex items-center justify-center h-64">
 <div className="text-center">
 <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto"></div>
 <p className="mt-4 text-gray-600">{t('audit.loadingAuditLog')}</p>
 </div>
 </div>
 </Layout>
 );
 }

 return (
 <Layout>
 <div className="space-y-6">
 <div>
 <div className="flex flex-wrap items-center justify-between gap-3">
 <h2 className="text-2xl md:text-3xl font-bold text-gray-900">{t('audit.title')}</h2>
 <button
 onClick={() => {
 setExportError('');
 api.get('/audit/export', { responseType:'blob'})
 .then(response => {
 const url = URL.createObjectURL(response.data as Blob);
 const a = document.createElement('a');
 a.href = url;
 a.download ='audit-log.csv';
 document.body.appendChild(a);
 a.click();
 document.body.removeChild(a);
 setTimeout(() => URL.revokeObjectURL(url), 100);
 })
 .catch(err => {
 console.error('Export failed:', err);
 if (mountedRef.current) setExportError(`${t('audit.exportFailed')} ${extractMsg(err)}`);
 });
 }}
 className="inline-flex items-center gap-2 px-3 py-1.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors"
 >
 <svg className="w-4 h-4"fill="none"viewBox="0 0 24 24"stroke="currentColor">
 <path strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"/>
 </svg>
 {t('audit.exportCsv')}
 </button>
 </div>
 <p className="text-gray-600 mt-1">{t('audit.subtitle')}</p>
 {exportError && (
 <div className="bg-red-50 border border-red-200 rounded p-2 mt-2">
 <p className="text-red-700 text-sm">{exportError}</p>
 </div>
 )}
 </div>

 <ErrorBanner message={error || null} />

 {/* Filters */}
 <Card title={t('audit.filters')}>
 <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
 <Input
 type="text"
 label={t('audit.user')}
 placeholder={t('audit.filterByUsername')}
 value={filter.user ||''}
 onChange={(e) => setFilter({ ...filter, user: e.target.value || undefined })}
 />

 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">
 {t('audit.action')}
 </label>
 <select
 value={filter.action ||''}
 onChange={(e) => setFilter({ ...filter, action: (e.target.value as AuditAction) || undefined })}
 className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 >
 <option value="">{t('common.allActions')}</option>
 {Object.entries(AUDIT_ACTIONS).map(([value, label]) => (
 <option key={value} value={value}>{label}</option>
 ))}
 </select>
 </div>

 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">
 {t('audit.entity')}
 </label>
 <select
 value={filter.entity ||''}
 onChange={(e) => setFilter({ ...filter, entity: (e.target.value as AuditEntity) || undefined })}
 className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 >
 <option value="">{t('common.allEntities')}</option>
 {Object.entries(AUDIT_ENTITIES).map(([value, label]) => (
 <option key={value} value={value}>{label}</option>
 ))}
 </select>
 </div>

 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">
 {t('audit.limit')}
 </label>
 <select
 value={filter.limit || 50}
 onChange={(e) => setFilter({ ...filter, limit: parseInt(e.target.value) })}
 className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 >
 <option value="25">25 entries</option>
 <option value="50">50 entries</option>
 <option value="100">100 entries</option>
 <option value="250">250 entries</option>
 </select>
 </div>
 </div>

 <div className="flex justify-end gap-3 mt-4">
 <button
 onClick={handleResetFilter}
 className="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
 >
 {t('audit.reset')}
 </button>
 <button
 onClick={handleApplyFilter}
 className="px-4 py-2 text-sm font-medium text-white bg-blue-600 border border-transparent rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
 >
 {t('audit.applyFilters')}
 </button>
 </div>
 </Card>

 {/* Audit Log Table */}
 <Card title={`${t('audit.entriesCount')} (${entries.length})`} noPadding>
 {entries.length === 0 ? (
 <p className="text-gray-500 text-center py-8">{t('audit.noEntries')}</p>
 ) : (
 <div className="overflow-x-auto">
 <table className="min-w-full divide-y divide-gray-200">
 <thead className="bg-slate-50/80 border-b border-slate-200">
 <tr>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
 {t('audit.timestamp')}
 </th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
 {t('audit.user')}
 </th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
 {t('audit.action')}
 </th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
 {t('audit.entity')}
 </th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
 {t('audit.entityId')}
 </th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
 {t('audit.details')}
 </th>
 </tr>
 </thead>
 <tbody className="bg-white divide-y divide-slate-100">
 {entries.map((entry) => (
 <tr key={entry.id} className="hover:bg-slate-50/60 transition-colors">
 <td className="px-6 py-4 whitespace-nowrap text-sm font-mono text-slate-600">
 {new Date(entry.timestamp * 1000).toLocaleString()}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-800">
 {entry.user}
 </td>
 <td className="px-6 py-4 whitespace-nowrap">
 <span className={`px-3 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${ACTION_COLORS[entry.action]}`}>
 {AUDIT_ACTIONS[entry.action]}
 </span>
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
 {AUDIT_ENTITIES[entry.entity]}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm font-mono text-blue-600">
 {entry.entity_id}
 </td>
 <td className="px-6 py-4 text-sm text-slate-600 max-w-md truncate"title={entry.details}>
 {entry.details ||'-'}
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}
 </Card>
 </div>
 </Layout>
 );
};

export default AuditLog;
