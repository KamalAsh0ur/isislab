import React from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { ReferenceRange } from '../../types/catalog';
import { FiPlus, FiTrash2 } from 'react-icons/fi';

interface Props {
  ranges: ReferenceRange[];
  onChange: (ranges: ReferenceRange[]) => void;
}

export const ReferenceRangeEditor: React.FC<Props> = ({ ranges, onChange }) => {
  const { t } = useTranslation();

  const handleAdd = () => {
    onChange([
      ...ranges,
      {
        sex: 'U',
        min_age_days: 0,
        max_age_days: 36500, // ~100 years default
        low_normal: 0,
        high_normal: 0,
        low_critical: 0,
        high_critical: 0,
      }
    ]);
  };

  const handleRemove = (index: number) => {
    const newRanges = [...ranges];
    newRanges.splice(index, 1);
    onChange(newRanges);
  };

  const handleChange = (index: number, field: keyof ReferenceRange, value: any) => {
    const newRanges = [...ranges];
    newRanges[index] = { ...newRanges[index], [field]: value };
    onChange(newRanges);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t('Reference Ranges')}
        </h3>
        <button
          type="button"
          onClick={handleAdd}
          className="flex items-center text-sm text-blue-600 hover:text-blue-700 dark:text-blue-400"
        >
          <FiPlus className="w-4 h-4 margin-inline-end-1" />
          {t('Add Range')}
        </button>
      </div>

      {ranges.length === 0 ? (
        <div className="text-sm text-gray-500 text-center py-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-dashed border-gray-300 dark:border-gray-600">
          {t('No reference ranges defined')}
        </div>
      ) : (
        <div className="space-y-3">
          {ranges.map((range, idx) => (
            <div key={idx} className="p-3 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 relative group">
              <button
                type="button"
                onClick={() => handleRemove(idx)}
                className="absolute top-2 right-2 rtl:left-2 rtl:right-auto text-gray-400 hover:text-red-500 transition-colors"
                title={t('Remove Range')}
              >
                <FiTrash2 className="w-4 h-4" />
              </button>
              
              <div className="grid grid-cols-3 gap-3 pr-8 rtl:pl-8 rtl:pr-0">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('Sex')}</label>
                  <select
                    value={range.sex}
                    onChange={(e) => handleChange(idx, 'sex', e.target.value)}
                    className="w-full text-sm rounded border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  >
                    <option value="U">{t('Unknown/Both')}</option>
                    <option value="M">{t('Male')}</option>
                    <option value="F">{t('Female')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('Min Age (Days)')}</label>
                  <input
                    type="number"
                    value={range.min_age_days}
                    onChange={(e) => handleChange(idx, 'min_age_days', parseInt(e.target.value) || 0)}
                    className="w-full text-sm rounded border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('Max Age (Days)')}</label>
                  <input
                    type="number"
                    value={range.max_age_days}
                    onChange={(e) => handleChange(idx, 'max_age_days', parseInt(e.target.value) || 0)}
                    className="w-full text-sm rounded border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3 mt-3">
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('Low Normal')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={range.low_normal}
                    onChange={(e) => handleChange(idx, 'low_normal', parseFloat(e.target.value) || 0)}
                    className="w-full text-sm rounded border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-500 mb-1">{t('High Normal')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={range.high_normal}
                    onChange={(e) => handleChange(idx, 'high_normal', parseFloat(e.target.value) || 0)}
                    className="w-full text-sm rounded border-gray-300 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-red-400 mb-1">{t('Low Critical')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={range.low_critical}
                    onChange={(e) => handleChange(idx, 'low_critical', parseFloat(e.target.value) || 0)}
                    className="w-full text-sm rounded border-red-300 dark:border-red-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-red-400 mb-1">{t('High Critical')}</label>
                  <input
                    type="number"
                    step="0.01"
                    value={range.high_critical}
                    onChange={(e) => handleChange(idx, 'high_critical', parseFloat(e.target.value) || 0)}
                    className="w-full text-sm rounded border-red-300 dark:border-red-600 dark:bg-gray-700 dark:text-white"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
