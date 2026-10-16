import React, { useState, useEffect } from'react';
import { useTranslation } from'../../i18n/useTranslation';
import { TestProfile } from'../../types/catalog';
import { TestPicker } from'./TestPicker';
import { FiX } from'react-icons/fi';

interface Props {
 isOpen: boolean;
 onClose: () => void;
 onSave: (profile: Partial<TestProfile>) => Promise<void>;
 initialData?: TestProfile | null;
}

export const ProfileDefinitionModal: React.FC<Props> = ({ isOpen, onClose, onSave, initialData }) => {
 const { t } = useTranslation();
 const [formData, setFormData] = useState<Partial<TestProfile>>({
 profile_code:'',
 name_ar:'',
 name_en:'',
 is_active: true,
 tests: []
 });
 
 const [selectedTestIds, setSelectedTestIds] = useState<number[]>([]);
 const [loading, setLoading] = useState(false);

 useEffect(() => {
 if (isOpen && initialData) {
 setFormData({
 ...initialData
 });
 // Extract test IDs from the profile's tests array
 setSelectedTestIds(initialData.tests?.map(test => test.id!) || []);
 } else if (isOpen) {
 setFormData({
 profile_code:'',
 name_ar:'',
 name_en:'',
 is_active: true,
 tests: []
 });
 setSelectedTestIds([]);
 }
 }, [isOpen, initialData]);

 if (!isOpen) return null;

 const handleChange = (field: keyof TestProfile, value: any) => {
 setFormData(prev => ({ ...prev, [field]: value }));
 };

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 setLoading(true);
 try {
 // API expects test IDs to link
 // Since catalog API might expect tests as array of IDs or objects, we'll map the IDs
 const payload = {
 ...formData,
 tests: selectedTestIds.map(id => ({ id })) // Send minimal objects with just ID
 };
 await onSave(payload as any);
 onClose();
 } finally {
 setLoading(false);
 }
 };

 return (
 <div className="fixed inset-0 z-50 overflow-y-auto">
 <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
 <div className="fixed inset-0 transition-opacity bg-gray-500 bg-opacity-75"onClick={onClose} />
 
 <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>
 
 <div className="relative z-10 inline-block w-full max-w-4xl overflow-hidden text-start align-bottom transition-all transform bg-white rounded-xl shadow-xl sm:my-8 sm:align-middle border border-gray-200">
 <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200 bg-gray-50 flex-shrink-0">
 <h3 className="text-lg font-medium text-gray-900">
 {initialData ? t('catalog.editProfile') : t('catalog.newProfile')}
 </h3>
 <button
 onClick={onClose}
 className="text-gray-400 hover:text-gray-500 focus:outline-none transition-colors"
 >
 <FiX className="w-6 h-6"/>
 </button>
 </div>

 <form onSubmit={handleSubmit} className="flex flex-col max-h-[90vh] overflow-hidden">
 <div className="px-6 py-4 overflow-y-auto flex flex-col md:flex-row gap-6">
 
 {/* Left Column: Basic Details */}
 <div className="flex-1 space-y-4">
 <h4 className="text-md font-medium text-gray-900 mb-4 border-b pb-2">{t('results.basicInfo')}</h4>
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.code')} *</label>
 <input
 type="text"
 required
 value={formData.profile_code}
 onChange={e => handleChange('profile_code', e.target.value)}
 className="w-full px-3 py-2 border rounded-lg"
 />
 </div>
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.nameAr')} *</label>
 <input
 type="text"
 required
 value={formData.name_ar}
 onChange={e => handleChange('name_ar', e.target.value)}
 className="w-full px-3 py-2 border rounded-lg"
 />
 </div>
 <div>
 <label className="block text-sm font-medium text-gray-700 mb-1">{t('common.nameEn')} *</label>
 <input
 type="text"
 required
 value={formData.name_en}
 onChange={e => handleChange('name_en', e.target.value)}
 className="w-full px-3 py-2 border rounded-lg"
 />
 </div>
 
 <div className="pt-4">
 <label className="flex items-center space-x-2 rtl:space-x-reverse cursor-pointer">
 <input
 type="checkbox"
 checked={formData.is_active}
 onChange={e => handleChange('is_active', e.target.checked)}
 className="rounded text-blue-600 focus:ring-blue-500"
 />
 <span className="text-sm font-medium text-gray-700">
 {t('common.active')}
 </span>
 </label>
 </div>
 </div>

 {/* Right Column: Tests Selection */}
 <div className="flex-1 flex flex-col h-[400px] md:h-auto border-t md:border-t-0 md:border-l rtl:md:border-r rtl:md:border-l-0 pt-4 md:pt-0 md:pl-6 rtl:md:pr-6">
 <h4 className="text-md font-medium text-gray-900 mb-2 flex justify-between items-center">
 <span>{t('catalog.includedTests')}</span>
 <span className="text-xs bg-blue-100 text-blue-800 px-2 py-1 rounded-full">
 {selectedTestIds.length} Selected
 </span>
 </h4>
 <div className="text-xs text-gray-500 mb-4">{t('catalog.selectDefs')}</div>
 
 <div className="flex-1 overflow-hidden">
 <TestPicker 
 selectedTestIds={selectedTestIds} 
 onSelectionChange={setSelectedTestIds} 
 />
 </div>
 </div>
 </div>
 
 <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex justify-end gap-3 flex-shrink-0">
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
