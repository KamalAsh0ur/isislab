import React, { useState, useEffect, useMemo } from 'react';
import { Layout } from "../components/Layout/Layout";
import { useTranslation } from '../i18n/useTranslation';
import { TestDefinitionModal } from '../components/Catalog/TestDefinitionModal';
import { CatalogService } from '../services/api/catalog';
import { TestDefinition } from "../types/catalog";
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';
import {
  FiPlus,
  FiSearch,
  FiEdit2,
  FiActivity,
  FiClock,
  FiCheckCircle,
  FiXCircle,
  FiAlertTriangle,
  FiFilter
} from 'react-icons/fi';

const CatalogTests: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [tests, setTests] = useState<TestDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [pricingFilter, setPricingFilter] = useState<'ALL' | 'PRICED' | 'UNCONFIGURED'>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTest, setEditingTest] = useState<TestDefinition | null>(null);

  const canEditCatalog = user?.role === 'ADMIN' || (user as any)?.role === 'LAB_DIRECTOR';

  useEffect(() => {
    fetchTests();
  }, []);

  const fetchTests = async () => {
    try {
      const response = await CatalogService.listTestDefinitions();
      setTests(response.data);
    } catch {
      toast.error(t('catalog.errorLoadingTests'));
    } finally {
      setLoading(false);
    }
  };

  const departments = useMemo(() => {
    const set = new Set<string>();
    tests.forEach(test => {
      if (test.department && test.department.trim()) {
        set.add(test.department.trim());
      }
    });
    return Array.from(set).sort();
  }, [tests]);

  const filteredTests = useMemo(() => {
    return tests.filter(test => {
      // Search term filter
      const matchesSearch = 
        !searchTerm.trim() ||
        test.test_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        test.name_ar.toLowerCase().includes(searchTerm.toLowerCase()) ||
        test.name_en.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchesSearch) return false;

      // Department filter
      if (selectedDepartment !== 'ALL' && test.department !== selectedDepartment) {
        return false;
      }

      // Status filter
      if (statusFilter === 'ACTIVE' && !test.is_active) return false;
      if (statusFilter === 'INACTIVE' && test.is_active) return false;

      // Pricing filter
      const hasPrice = test.price !== undefined && test.price > 0;
      if (pricingFilter === 'PRICED' && !hasPrice) return false;
      if (pricingFilter === 'UNCONFIGURED' && hasPrice) return false;

      return true;
    });
  }, [tests, searchTerm, selectedDepartment, statusFilter, pricingFilter]);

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
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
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
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors shadow-sm font-medium"
        >
          <FiPlus className="w-5 h-5 me-2" />
          {t('catalog.newTest')}
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden">
        {/* Filters Header */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            {/* Search */}
            <div className="relative md:col-span-1">
              <FiSearch className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder={t('catalog.searchTests')}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full ps-10 pe-4 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white"
              />
            </div>

            {/* Department Filter */}
            <div>
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-slate-700"
              >
                <option value="ALL">All Departments ({departments.length})</option>
                {departments.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter */}
            <div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="INACTIVE">Inactive Only</option>
              </select>
            </div>

            {/* Pricing Status Filter */}
            <div>
              <select
                value={pricingFilter}
                onChange={(e) => setPricingFilter(e.target.value as any)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white text-slate-700"
              >
                <option value="ALL">All Pricing</option>
                <option value="PRICED">Priced Only</option>
                <option value="UNCONFIGURED">⚠️ Unconfigured Pricing</option>
              </select>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50/80 border-b border-slate-200">
              <tr>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('common.code')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('common.name')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('catalog.department')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Price (EGP)
                </th>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('results.unit')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('catalog.tat')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('common.status')}
                </th>
                <th className="px-6 py-3 text-end text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  {t('common.actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                    <FiActivity className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-500" />
                    {t('catalog.loadingCatalog')}
                  </td>
                </tr>
              ) : filteredTests.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                    {t('catalog.noTestsFound')}
                  </td>
                </tr>
              ) : (
                filteredTests.map((test) => {
                  const hasPrice = test.price !== undefined && test.price > 0;
                  return (
                    <tr key={test.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="font-mono text-sm font-semibold text-slate-900">
                          {test.test_code}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-col">
                          <span className="font-semibold text-slate-900">{test.name_ar}</span>
                          <span className="text-xs text-slate-500">{test.name_en}</span>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                        {test.department ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-800">
                            {test.department}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {hasPrice ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            {test.price!.toFixed(2)} EGP
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-amber-50 text-amber-800 border border-amber-200" title="Price is 0.00 EGP or not configured">
                            <FiAlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            Unconfigured
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                        {test.unit || '-'}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center text-sm text-slate-600">
                          <FiClock className="w-4 h-4 me-1 text-slate-400" />
                          {test.turnaround_time_mins} {t('catalog.mins')}
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {test.is_active ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                            <FiCheckCircle className="w-3 h-3 me-1" />
                            {t('common.active')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
                            <FiXCircle className="w-3 h-3 me-1" />
                            {t('common.inactive')}
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-end text-sm font-medium">
                        <button
                          onClick={() => handleEdit(test)}
                          className="text-blue-600 hover:text-blue-900 transition-colors p-1 rounded-md hover:bg-blue-50"
                          title="Edit test and pricing"
                        >
                          <FiEdit2 className="w-5 h-5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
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
