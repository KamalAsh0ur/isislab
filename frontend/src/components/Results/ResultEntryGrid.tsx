import { useTranslation } from'../../i18n';
import React, { useState, useEffect, useRef } from'react';
import type { TestResult } from'../../types/result';
import { StatusBadge } from'../common/StatusBadge';
import { RESULT_FLAGS } from'../../utils/constants';
import { DynamicResultInput } from'./DynamicResultInput';

interface ResultEntryGridProps {
 results: TestResult[];
 onSave: (resultId: string, value: string, comment: string) => Promise<void>;
 isLoading: boolean;
}

export const ResultEntryGrid: React.FC<ResultEntryGridProps> = ({ results, onSave, isLoading }) => {
 const { t } = useTranslation();

 const [localValues, setLocalValues] = useState<Record<string, { value: string, comment: string }>>({});
 const [savingId, setSavingId] = useState<string | null>(null);
 
 // Refs for keyboard navigation
 const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

 useEffect(() => {
 // Initialize local values from props
 const newLocal = { ...localValues };
 results.forEach(r => {
 if (!newLocal[r.result_id]) {
 newLocal[r.result_id] = { value: r.value ||'', comment: r.comment ||''};
 }
 });
 setLocalValues(newLocal);
 }, [results]);

 const handleChange = (resultId: string, field:'value'|'comment', val: string) => {
 setLocalValues(prev => ({
 ...prev,
 [resultId]: { ...prev[resultId], [field]: val }
 }));
 };

 const handleBlur = async (resultId: string) => {
 const original = results.find(r => r.result_id === resultId);
 const local = localValues[resultId];
 if (original && local && (original.value !== local.value || original.comment !== local.comment)) {
 setSavingId(resultId);
 try {
 await onSave(resultId, local.value, local.comment);
 } catch (err) {
 console.error("Failed to save", err);
 } finally {
 setSavingId(null);
 }
 }
 };

 const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, rowIndex: number, field:'value'|'comment') => {
 if (e.key ==='ArrowDown'|| e.key ==='Enter') {
 e.preventDefault();
 const nextInput = inputRefs.current[`${rowIndex + 1}-${field}`];
 if (nextInput) nextInput.focus();
 } else if (e.key ==='ArrowUp') {
 e.preventDefault();
 const prevInput = inputRefs.current[`${rowIndex - 1}-${field}`];
 if (prevInput) prevInput.focus();
 }
 };

 return (
  <div className="overflow-x-auto data-card animate-slide-up">
  <table className="min-w-full">
  <thead>
  <tr>
  <th>{t('orders.orderId')}</th>
  <th>{t('results.test')}</th>
  <th>{t('results.value')}</th>
  <th>{t('results.unit')}</th>
  <th>{t('results.reference')}</th>
  <th>{t('results.flag')}</th>
  <th>{t('results.comment')}</th>
  <th>{t('common.previous')}</th>
  </tr>
  </thead>
  <tbody className="bg-white/40">
 {results.map((result, idx) => {
 const local = localValues[result.result_id] || { value:'', comment:''};
 const isSaving = savingId === result.result_id;
 
  return (
  <tr key={result.result_id} className="animate-row" style={{ animationDelay: `${idx * 40}ms` }}>
 <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-900 font-mono">
 {result.order_id}
 </td>
 <td className="whitespace-nowrap px-4 py-2 text-sm font-medium text-gray-900">
 {result.test_definition_id}
 </td>
 <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500">
 <DynamicResultInput
 value={local.value}
 onChange={(val) => handleChange(result.result_id,'value', val)}
 onBlur={() => handleBlur(result.result_id)}
 onKeyDown={(e) => handleKeyDown(e as any, idx,'value')}
 disabled={isSaving || result.status ==='VALIDATED'}
 isSaving={isSaving}
 />
 </td>
 <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500 font-mono">
 {result.resolved_reference_unit || result.unit}
 </td>
 <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500 font-mono">
 {result.resolved_reference_text || (result.resolved_reference_min != null && result.resolved_reference_max != null ? `${result.resolved_reference_min} - ${result.resolved_reference_max}` : (result.reference_range || `${result.reference_low} - ${result.reference_high}`))}
 </td>
  <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500">
  <StatusBadge colorClass={
  result.flag ==='CRITICAL'?'bg-rose-100 text-rose-800 border-rose-300 shadow-[0_0_10px_rgba(225,29,72,0.4)] font-bold':
  result.flag ==='HIGH'?'bg-amber-100 text-amber-800 border-amber-300 shadow-[0_0_8px_rgba(217,119,6,0.3)] font-semibold':
  result.flag ==='LOW'?'bg-amber-100 text-amber-800 border-amber-300 shadow-[0_0_8px_rgba(217,119,6,0.3)] font-semibold':
  result.flag ==='UNDEFINED'?'bg-slate-100 text-slate-600 border-slate-300':
 'bg-emerald-50 text-emerald-700 border-emerald-200 shadow-sm'
  }>
 {RESULT_FLAGS[result.flag] || result.flag}
 </StatusBadge>
 </td>
 <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500">
 <input
 ref={el => { if (el) inputRefs.current[`${idx}-comment`] = el; }}
 type="text"
 className="block w-full min-w-[150px] rounded-md border-0 py-1.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-blue-600 sm:text-sm sm:leading-6 px-2"
 value={local.comment}
 onChange={(e) => handleChange(result.result_id,'comment', e.target.value)}
 onBlur={() => handleBlur(result.result_id)}
 onKeyDown={(e) => handleKeyDown(e, idx,'comment')}
 disabled={isSaving || result.status ==='VALIDATED'}
 placeholder={t('results.optionalComment')}
 />
 </td>
 <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500 italic">
 — 
 </td>
 </tr>
 );
 })}
 </tbody>
 </table>
 {results.length === 0 && !isLoading && (
 <div className="text-center py-8 text-gray-500">
 {t('results.noResultsMatch')}
 </div>
 )}
 </div>
 );
};
