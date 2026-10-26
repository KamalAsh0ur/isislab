import React, { useState, useEffect } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { TestDefinition } from '../../types/catalog';
import { ReferenceRangeEditor } from './ReferenceRangeEditor';
import { FiX, FiAlertCircle } from 'react-icons/fi';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSave: (test: Partial<TestDefinition>) => Promise<void>;
  initialData?: TestDefinition | null;
}

export const TestDefinitionModal: React.FC<Props> = ({ isOpen, onClose, onSave, initialData }) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState<Partial<TestDefinition>>({
    test_code: '',
    name_ar: '',
    name_en: '',
    department: '',
    specimen_type: '',
    container: '',
    method: '',
    result_type: 'NUMERIC',
    unit: '',
    decimal_precision: 2,
    turnaround_time_mins: 0,
    price: 0,
    is_active: true,
    reference_ranges: []
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen && initialData) {
      setFormData({
        ...initialData,
        price: initialData.price !== undefined ? initialData.price : 0,
        reference_ranges: initialData.reference_ranges || []
      });
    } else if (isOpen) {
      setFormData({
        test_code: '',
        name_ar: '',
        name_en: '',
        department: '',
        specimen_type: '',
        container: '',
        method: '',
        result_type: 'NUMERIC',
        unit: '',
        decimal_precision: 2,
        turnaround_time_mins: 0,
        price: 0,
        is_active: true,
        reference_ranges: []
      });
    }
  }, [isOpen, initialData]);

  if (!isOpen) return null;

  const handleChange = (field: keyof TestDefinition, value: unknown) => {
    if (field === 'price') {
      const num = Math.max(0, typeof value === 'number' ? value : parseFloat(value as string) || 0);
      setFormData(prev => ({ ...prev, price: num }));
      return;
    }
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave({
        ...formData,
        price: Math.max(0, Number(formData.price) || 0)
      });
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const isPriceUnconfigured = !formData.price || formData.price <= 0;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75" onClick={onClose} />
        
        <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>
        
        <div className="relative z-10 inline-block w-full max-w-4xl overflow-hidden text-start align-bottom transition-all transform bg-white rounded-xl shadow-xl sm:my-8 sm:align-middle border border-gray-200">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50">
            <h3 className="text-lg font-medium text-gray-900">
              {initialData ? t('Edit Test') : t('New Test')}
            </h3>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 focus:outline-none transition-colors"
            >
              <FiX className="w-6 h-6" />
            </button>
          </div>

          <form onSubmit={handleSubmit}>
            <div className="px-6 py-4 max-h-[70vh] overflow-y-auto">
              {/* Basic Details */}
              <div className="mb-6">
                <h4 className="text-md font-medium text-gray-900 mb-4 border-b pb-2">{t('results.basicInfo')}</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.code')} *</label>
                    <input
                      type="text"
                      required
                      value={formData.test_code || ''}
                      onChange={e => handleChange('test_code', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('catalog.department')}</label>
                    <input
                      type="text"
                      value={formData.department || ''}
                      onChange={e => handleChange('department', e.target.value)}
                      placeholder="e.g. Hematology, Clinical Chemistry"
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.nameAr')} *</label>
                    <input
                      type="text"
                      required
                      value={formData.name_ar || ''}
                      onChange={e => handleChange('name_ar', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.nameEn')} *</label>
                    <input
                      type="text"
                      required
                      value={formData.name_en || ''}
                      onChange={e => handleChange('name_en', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Pricing & Commercial Settings */}
              <div className="mb-6 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <h4 className="text-md font-semibold text-gray-900 mb-3 flex items-center gap-2">
                  <span>Test Pricing (EGP)</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div>
                    <label htmlFor="catalog_price_input" className="block text-sm font-medium text-gray-700 mb-1">
                      Catalog Price (EGP) *
                    </label>
                    <div className="relative rounded-lg shadow-sm">
                      <input
                        id="catalog_price_input"
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={formData.price !== undefined ? formData.price : 0}
                        onChange={e => handleChange('price', e.target.value)}
                        className="w-full px-3 py-2 border rounded-lg pr-14 font-medium text-slate-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                      />
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none text-slate-500 text-xs font-semibold">
                        EGP
                      </div>
                    </div>
                  </div>

                  {isPriceUnconfigured && (
                    <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs">
                      <FiAlertCircle className="w-5 h-5 flex-shrink-0 text-amber-600 mt-0.5" />
                      <div>
                        <span className="font-semibold">Price is unconfigured (0.00 EGP).</span> Clinical orders will default to 0.00 EGP until set.
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Lab Properties */}
              <div className="mb-6">
                <h4 className="text-md font-medium text-gray-900 mb-4 border-b pb-2">{t('catalog.labSettings')}</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('catalog.resultType')}</label>
                    <select
                      value={formData.result_type}
                      onChange={e => handleChange('result_type', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="NUMERIC">{t('catalog.numeric')}</option>
                      <option value="TEXT">{t('catalog.text')}</option>
                      <option value="QUALITATIVE">{t('catalog.qualitative')}</option>
                      <option value="CULTURE">{t('catalog.culture')}</option>
                      <option value="CALCULATED">{t('catalog.calculated')}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('results.unit')}</label>
                    <input
                      type="text"
                      value={formData.unit || ''}
                      onChange={e => handleChange('unit', e.target.value)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('catalog.specimen')}</label>
                    <input
                      type="text"
                      value={formData.specimen_type || ''}
                      onChange={e => handleChange('specimen_type', e.target.value)}
                      placeholder="e.g. Whole Blood, Serum, Plasma"
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('catalog.container')}</label>
                    <input
                      type="text"
                      value={formData.container || ''}
                      onChange={e => handleChange('container', e.target.value)}
                      placeholder="e.g. Lavender (EDTA), SST"
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('catalog.method')}</label>
                    <input
                      type="text"
                      value={formData.method || ''}
                      onChange={e => handleChange('method', e.target.value)}
                      placeholder="e.g. Spectrophotometry, ECLIA"
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">{t('catalog.tatMins')}</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.turnaround_time_mins || 0}
                      onChange={e => handleChange('turnaround_time_mins', parseInt(e.target.value) || 0)}
                      className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Reference Ranges (only show if Numeric) */}
              {formData.result_type === 'NUMERIC' && (
                <div className="mb-6">
                  <ReferenceRangeEditor
                    ranges={formData.reference_ranges || []}
                    onChange={(ranges) => handleChange('reference_ranges', ranges)}
                  />
                </div>
              )}

              {/* Settings */}
              <div className="mb-2">
                <label className="flex items-center space-x-2 rtl:space-x-reverse cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.is_active !== false}
                    onChange={e => handleChange('is_active', e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm font-medium text-gray-700">
                    {t('common.active')}
                  </span>
                </label>
              </div>

            </div>
            
            <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 rounded-b-xl flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
                disabled={loading}
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50"
              >
                {loading ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
