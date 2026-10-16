import React, { useState, useEffect } from'react';
import { Layout } from"../components/Layout/Layout";
import { Button } from"../components/common/Button";
import { useTranslation } from'../i18n/useTranslation';
import { TestDefinitionModal } from '../components/Catalog/TestDefinitionModal';
import { CatalogService } from'../services/api/catalog';
import { TestDefinition } from "../types/catalog";
import toast from'react-hot-toast';
import {
 FiPlus,
 FiSearch,
 FiEdit2,
 FiActivity,
 FiClock,
 FiCheckCircle,
 FiXCircle
} from'react-icons/fi';

const CatalogTests: React.FC = () => {
 const { t } = useTranslation();
 const [tests, setTests] = useState<TestDefinition[]>([]);
 const [loading, setLoading] = useState(true);
 const [searchTerm, setSearchTerm] = useState('');
 const [isModalOpen, setIsModalOpen] = useState(false);
 const [editingTest, setEditingTest] = useState<TestDefinition | null>(null);

 useEffect(() => {
 fetchTests();
 }, []);

 const fetchTests = async () => {
 try {
 const response = await CatalogService.listTestDefinitions();
 setTests(response.data);
 } catch (error) {
 toast.error(t('catalog.errorLoadingTests'));
 } finally {
 setLoading(false);
 }
 };

 const filteredTests = tests.filter(test => 
 test.test_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
 test.name_ar.toLowerCase().includes(searchTerm.toLowerCase()) ||
 test.name_en.toLowerCase().includes(searchTerm.toLowerCase())
 );


 const handleSaveTest = async (testData: Partial<TestDefinition>) => {
 try {
 if (editingTest?.id) {
 await CatalogService.updateTestDefinition(editingTest.id, testData);
 toast.success(t('catalog.testUpdated'));
 } else {
 await CatalogService.createTestDefinition(testData);
 toast.success(t('catalog.testCreated'));
 }
 fetchTests();
 } catch (error: any) {
 toast.error(error.response?.data?.error || t('common.error'));
 throw error;
 }
 };

 const handleEdit = (test: TestDefinition) => {
 setEditingTest(test);
 setIsModalOpen(true);
 };

 return (
 <Layout>
 <div className="flex justify-between items-center mb-6">
 <div>
 <h1 className="text-2xl font-bold text-slate-900">
 {t('catalog.testCatalog')}
 </h1>
 <p className="text-sm text-slate-500 mt-1">
 {t('catalog.testCatalogDesc')}
 </p>
 </div>
 <button
 onClick={() => {
 setEditingTest(null);
 setIsModalOpen(true);
 }}
 className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors shadow-sm"
 >
 <FiPlus className="w-5 h-5 me-2"/>
 {t('catalog.newTest')}
 </button>
 </div>

 <div className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden">
 <div className="p-4 border-b border-slate-200 bg-slate-50/70">
 <div className="relative max-w-md">
 <FiSearch className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-400"/>
 <input
 type="text"
 placeholder={t('catalog.searchTests')}
 value={searchTerm}
 onChange={(e) => setSearchTerm(e.target.value)}
 className="w-full ps-10 pe-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 />
 </div>
 </div>

 <div className="overflow-x-auto">
 <table className="w-full">
 <thead className="bg-slate-50/80 border-b border-slate-200">
 <tr>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.code')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.name')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('catalog.department')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('results.unit')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('catalog.tat')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.status')}
 </th>
 <th className="px-6 py-3 text-end text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.actions')}
 </th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200/80">
 {loading ? (
 <tr>
 <td colSpan={7} className="px-6 py-12 text-center text-slate-500">
 <FiActivity className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-500"/>
 {t('catalog.loadingCatalog')}
 </td>
 </tr>
 ) : filteredTests.length === 0 ? (
 <tr>
 <td colSpan={7} className="px-6 py-12 text-center text-slate-500">
 {t('catalog.noTestsFound')}
 </td>
 </tr>
 ) : (
 filteredTests.map((test) => (
 <tr key={test.id} className="hover:bg-slate-50/70 transition-colors">
 <td className="px-6 py-4 whitespace-nowrap">
 <span className="font-mono text-sm font-medium text-slate-900">
 {test.test_code}
 </span>
 </td>
 <td className="px-6 py-4">
 <div className="flex flex-col">
 <span className="font-medium text-slate-900">{test.name_ar}</span>
 <span className="text-sm text-slate-500">{test.name_en}</span>
 </div>
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
 {test.department ||'-'}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
 {test.unit ||'-'}
 </td>
 <td className="px-6 py-4 whitespace-nowrap">
 <div className="flex items-center text-sm text-slate-600">
 <FiClock className="w-4 h-4 me-1 text-slate-400"/>
 {test.turnaround_time_mins} {t('catalog.mins')}
 </div>
 </td>
 <td className="px-6 py-4 whitespace-nowrap">
 {test.is_active ? (
 <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
 <FiCheckCircle className="w-3 h-3 me-1"/>
 {t('common.active')}
 </span>
 ) : (
 <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
 <FiXCircle className="w-3 h-3 me-1"/>
 {t('common.inactive')}
 </span>
 )}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-end text-sm font-medium">
 <button
 onClick={() => handleEdit(test)}
 className="text-blue-600 hover:text-blue-900 transition-colors"
 >
 <FiEdit2 className="w-5 h-5"/>
 </button>
 </td>
 </tr>
 ))
 )}
 </tbody>
 </table>
 </div>
 </div>
 
 
 <TestDefinitionModal 
 isOpen={isModalOpen}
 onClose={() => setIsModalOpen(false)}
 onSave={handleSaveTest}
 initialData={editingTest}
 />

 </Layout>
 );
};

export default CatalogTests;
