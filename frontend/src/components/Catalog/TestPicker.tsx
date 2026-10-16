import React, { useState, useEffect } from'react';
import { useTranslation } from'../../i18n/useTranslation';
import { CatalogService } from'../../services/api/catalog';
import { TestDefinition } from'../../types/catalog';
import { FiSearch, FiCheck, FiX } from'react-icons/fi';

interface Props {
 selectedTestIds: number[];
 onSelectionChange: (testIds: number[]) => void;
 singleSelect?: boolean;
}

export const TestPicker: React.FC<Props> = ({ 
 selectedTestIds, 
 onSelectionChange,
 singleSelect = false
}) => {
 const { t } = useTranslation();
 const [tests, setTests] = useState<TestDefinition[]>([]);
 const [searchTerm, setSearchTerm] = useState('');
 const [loading, setLoading] = useState(true);

 useEffect(() => {
 const fetchTests = async () => {
 try {
 const response = await CatalogService.listTestDefinitions();
 setTests(response.data.filter(t => t.is_active)); // Only active tests
 } catch (error) {
 console.error('Failed to load tests', error);
 } finally {
 setLoading(false);
 }
 };
 fetchTests();
 }, []);

 const filteredTests = tests.filter(test => 
 test.test_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
 test.name_ar.toLowerCase().includes(searchTerm.toLowerCase()) ||
 test.name_en.toLowerCase().includes(searchTerm.toLowerCase())
 );

 const toggleSelection = (testId: number) => {
 if (singleSelect) {
 onSelectionChange([testId]);
 } else {
 if (selectedTestIds.includes(testId)) {
 onSelectionChange(selectedTestIds.filter(id => id !== testId));
 } else {
 onSelectionChange([...selectedTestIds, testId]);
 }
 }
 };

 return (
 <div className="bg-white rounded-lg border border-gray-200 flex flex-col h-full max-h-96">
 <div className="p-3 border-b border-gray-200">
 <div className="relative">
 <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400"/>
 <input
 type="text"
 placeholder={t('Search tests...')}
 value={searchTerm}
 onChange={(e) => setSearchTerm(e.target.value)}
 className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded bg-gray-50 text-gray-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
 />
 </div>
 </div>
 
 <div className="flex-1 overflow-y-auto p-2">
 {loading ? (
 <div className="text-center text-sm text-gray-500 py-4">
 {t('Loading...')}
 </div>
 ) : filteredTests.length === 0 ? (
 <div className="text-center text-sm text-gray-500 py-4">
 {t('catalog.noTestsFound')}
 </div>
 ) : (
 <div className="space-y-1">
 {filteredTests.map((test) => {
 const isSelected = selectedTestIds.includes(test.id!);
 return (
 <div
 key={test.id}
 onClick={() => toggleSelection(test.id!)}
 className={`flex items-center justify-between p-2 rounded cursor-pointer transition-colors ${
 isSelected 
 ?'bg-blue-50 border border-blue-200'
 :'hover:bg-gray-50 border border-transparent'
 }`}
 >
 <div className="flex flex-col">
 <span className={`text-sm font-medium ${isSelected ?'text-blue-700':'text-gray-900'}`}>
 {test.test_code} - {test.name_ar}
 </span>
 <span className="text-xs text-gray-500">{test.name_en}</span>
 </div>
 {isSelected && (
 <FiCheck className="text-blue-600 w-5 h-5"/>
 )}
 </div>
 );
 })}
 </div>
 )}
 </div>
 </div>
 );
};
