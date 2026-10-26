import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from '../../i18n/useTranslation';
import { CatalogService } from '../../services/api/catalog';
import { TestDefinition } from '../../types/catalog';
import { FiSearch, FiCheck, FiX, FiTag } from 'react-icons/fi';

interface Props {
  selectedTestIds: number[];
  onSelectionChange: (testIds: number[]) => void;
  singleSelect?: boolean;
  onSelectTest?: (test: TestDefinition) => void;
  onSelectedTestsChange?: (tests: TestDefinition[]) => void;
}

export const TestPicker: React.FC<Props> = ({ 
  selectedTestIds, 
  onSelectionChange,
  singleSelect = false,
  onSelectTest,
  onSelectedTestsChange
}) => {
  const { t } = useTranslation();
  const [tests, setTests] = useState<TestDefinition[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchTests = async () => {
      try {
        const response = await CatalogService.listTestDefinitions();
        const active = (response.data || []).filter(t => t.is_active);
        setTests(active);
      } catch (error) {
        console.error('Failed to load tests', error);
      } finally {
        setLoading(false);
      }
    };
    fetchTests();
  }, []);

  // Compute available departments for filter pills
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
      const q = searchTerm.toLowerCase().trim();
      const matchesSearch = 
        !q ||
        test.test_code.toLowerCase().includes(q) ||
        test.name_ar.toLowerCase().includes(q) ||
        test.name_en.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      if (selectedDept !== 'ALL' && test.department !== selectedDept) {
        return false;
      }

      return true;
    });
  }, [tests, searchTerm, selectedDept]);

  // Selected test objects
  const selectedTestObjects = useMemo(() => {
    return tests.filter(t => t.id && selectedTestIds.includes(t.id));
  }, [tests, selectedTestIds]);

  // Notify parent of selected test objects whenever selection changes
  useEffect(() => {
    if (onSelectedTestsChange) {
      onSelectedTestsChange(selectedTestObjects);
    }
  }, [selectedTestObjects, onSelectedTestsChange]);

  const toggleSelection = (test: TestDefinition) => {
    const testId = test.id!;
    if (onSelectTest) {
      onSelectTest(test);
    }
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

  const removeTest = (testId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    onSelectionChange(selectedTestIds.filter(id => id !== testId));
  };

  return (
    <div className="bg-white rounded-xl border border-slate-200 flex flex-col h-full max-h-[420px] shadow-sm">
      {/* Search Header */}
      <div className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="relative flex-1">
            <FiSearch className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder={t('catalog.searchTests') || 'Search tests by code or name...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full ps-9 pe-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          {selectedTestIds.length > 0 && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 flex-shrink-0">
              {selectedTestIds.length} {selectedTestIds.length === 1 ? 'Test' : 'Tests'}
            </span>
          )}
        </div>

        {/* Department Filter Pills */}
        {departments.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs scrollbar-thin">
            <button
              type="button"
              onClick={() => setSelectedDept('ALL')}
              className={`px-2.5 py-0.5 rounded-full transition-colors flex-shrink-0 font-medium ${
                selectedDept === 'ALL'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
              }`}
            >
              All
            </button>
            {departments.map((dept) => (
              <button
                key={dept}
                type="button"
                onClick={() => setSelectedDept(dept)}
                className={`px-2.5 py-0.5 rounded-full transition-colors flex-shrink-0 font-medium ${
                  selectedDept === dept
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {dept}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Selected Test Chips (if any) */}
      {selectedTestObjects.length > 0 && (
        <div className="px-3 py-2 bg-blue-50/50 border-b border-blue-100 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
          {selectedTestObjects.map((test) => (
            <span
              key={test.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-white text-blue-900 border border-blue-200 shadow-2xs"
            >
              <span className="font-mono font-semibold">{test.test_code}</span>
              <span className="truncate max-w-[120px]">{test.name_en || test.name_ar}</span>
              <button
                type="button"
                onClick={(e) => removeTest(test.id!, e)}
                className="text-blue-400 hover:text-red-500 rounded p-0.5 transition-colors"
                title="Remove test"
              >
                <FiX className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      
      {/* Test List */}
      <div className="flex-1 overflow-y-auto p-2 divide-y divide-slate-100">
        {loading ? (
          <div className="text-center text-xs text-slate-500 py-6">
            {t('catalog.loadingCatalog') || 'Loading tests...'}
          </div>
        ) : filteredTests.length === 0 ? (
          <div className="text-center text-xs text-slate-500 py-6">
            {t('catalog.noTestsFound')}
          </div>
        ) : (
          filteredTests.map((test) => {
            const isSelected = selectedTestIds.includes(test.id!);
            const price = test.price ?? 0;
            const container = test.container || test.specimen_type;

            return (
              <div
                key={test.id}
                onClick={() => toggleSelection(test)}
                className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors text-start ${
                  isSelected 
                    ? 'bg-blue-50/80 border border-blue-200' 
                    : 'hover:bg-slate-50 border border-transparent'
                }`}
              >
                <div className="flex flex-col min-w-0 pr-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-1.5 py-0.2 rounded border border-blue-100">
                      {test.test_code}
                    </span>
                    <span className={`text-xs font-semibold truncate ${isSelected ? 'text-blue-900' : 'text-slate-900'}`}>
                      {test.name_ar}
                    </span>
                    {price > 0 ? (
                      <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                        {price.toFixed(2)} EGP
                      </span>
                    ) : (
                      <span className="text-[10px] text-amber-700 bg-amber-50 px-1 py-0.2 rounded border border-amber-200">
                        Unconfigured
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 text-[11px] text-slate-500 truncate">
                    <span className="truncate">{test.name_en}</span>
                    {container && (
                      <span className="inline-flex items-center gap-0.5 text-slate-600 bg-slate-100 px-1.5 py-0.2 rounded text-[10px] flex-shrink-0">
                        <FiTag className="w-2.5 h-2.5 text-slate-400" />
                        {container}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex-shrink-0 ms-2">
                  <div
                    className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                      isSelected
                        ? 'bg-blue-600 text-white'
                        : 'border border-slate-300 bg-white hover:border-slate-400'
                    }`}
                  >
                    {isSelected && <FiCheck className="w-3.5 h-3.5" />}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
