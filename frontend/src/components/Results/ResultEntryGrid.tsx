import React, { useState, useEffect, useRef } from 'react';
import type { TestResult } from '../../types/result';
import { StatusBadge } from '../common/StatusBadge';
import { RESULT_FLAGS } from '../../utils/constants';

interface ResultEntryGridProps {
  results: TestResult[];
  onSave: (resultId: string, value: string, comment: string) => Promise<void>;
  isLoading: boolean;
}

export const ResultEntryGrid: React.FC<ResultEntryGridProps> = ({ results, onSave, isLoading }) => {
  const [localValues, setLocalValues] = useState<Record<string, { value: string, comment: string }>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  
  // Refs for keyboard navigation
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    // Initialize local values from props
    const newLocal = { ...localValues };
    results.forEach(r => {
      if (!newLocal[r.result_id]) {
        newLocal[r.result_id] = { value: r.value || '', comment: r.comment || '' };
      }
    });
    setLocalValues(newLocal);
  }, [results]);

  const handleChange = (resultId: string, field: 'value' | 'comment', val: string) => {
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, rowIndex: number, field: 'value' | 'comment') => {
    if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      const nextInput = inputRefs.current[`${rowIndex + 1}-${field}`];
      if (nextInput) nextInput.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevInput = inputRefs.current[`${rowIndex - 1}-${field}`];
      if (prevInput) prevInput.focus();
    }
  };

  return (
    <div className="overflow-x-auto shadow ring-1 ring-black ring-opacity-5 md:rounded-lg">
      <table className="min-w-full divide-y divide-gray-300">
        <thead className="bg-[#F4F5F7]">
          <tr>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Order ID</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Test</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Value</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Unit</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Reference</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Flag</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Comment</th>
            <th scope="col" className="px-4 py-3.5 text-left text-sm font-semibold text-gray-900">Previous</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200 bg-white">
          {results.map((result, idx) => {
            const local = localValues[result.result_id] || { value: '', comment: '' };
            const isSaving = savingId === result.result_id;
            
            return (
              <tr key={result.result_id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAFBFC]'}>
                <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-900 font-mono">
                  {result.order_id}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-sm font-medium text-gray-900">
                  {result.test_definition_id}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500">
                  <input
                    ref={el => { if (el) inputRefs.current[`${idx}-value`] = el; }}
                    type="text"
                    className={`block w-24 rounded-md border-0 py-1.5 text-gray-900 shadow-sm ring-1 ring-inset ${
                      isSaving ? 'ring-blue-300 bg-blue-50' : 'ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-blue-600'
                    } sm:text-sm sm:leading-6 text-right px-2 font-mono`}
                    value={local.value}
                    onChange={(e) => handleChange(result.result_id, 'value', e.target.value)}
                    onBlur={() => handleBlur(result.result_id)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 'value')}
                    disabled={isSaving || result.status === 'VALIDATED'}
                  />
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500 font-mono">
                  {result.unit}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500 font-mono">
                  {result.reference_range || `${result.reference_low} - ${result.reference_high}`}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-sm text-gray-500">
                  <StatusBadge colorClass={
                    result.flag === 'CRITICAL' ? 'bg-red-50 text-red-700 border-red-200' :
                    result.flag === 'HIGH' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                    result.flag === 'LOW' ? 'bg-yellow-50 text-yellow-800 border-yellow-200' :
                    result.flag === 'UNDEFINED' ? 'bg-gray-100 text-gray-600 border-gray-300' :
                    'bg-green-50 text-green-700 border-green-200'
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
                    onChange={(e) => handleChange(result.result_id, 'comment', e.target.value)}
                    onBlur={() => handleBlur(result.result_id)}
                    onKeyDown={(e) => handleKeyDown(e, idx, 'comment')}
                    disabled={isSaving || result.status === 'VALIDATED'}
                    placeholder="Optional comment"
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
          No results match the current filters.
        </div>
      )}
    </div>
  );
};
