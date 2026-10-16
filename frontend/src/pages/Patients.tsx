import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { patientsService } from '../services/patients';
import type { Patient } from '../types/patient';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n';
import { useToast } from '../hooks/useToast';
import { useListParams } from '../hooks/useListParams';
import { formatDate } from '../utils/formatters';
import { exportToExcel, exportToPdf } from '../utils/exportUtils';
import { ConsentModal } from '../components/Patients/ConsentModal';
import { PatientCreateModal } from '../components/Patients/PatientCreateModal';

// Normalizes Arabic letters (alef variants, teh marbuta, yaa, and diacritics) for clinical search
const normalizeArabic = (text: string): string => {
  return text
    .replace(/[أإآآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F]/g, '');
};

const matchesSearch = (patient: Patient, term: string): boolean => {
  if (!term || !term.trim()) return true;
  const cleanTerm = term.trim().toLowerCase();
  const normTerm = normalizeArabic(cleanTerm);

  // 1. Patient ID match (both MRN patient_id and numeric database id)
  const patientId = (patient.patient_id || '').toLowerCase();
  const dbId = String(patient.id || '');
  if (patientId.includes(cleanTerm) || dbId === cleanTerm || dbId.includes(cleanTerm)) {
    return true;
  }

  // 2. Name match (English and Arabic with normalization)
  const nameEn = (patient.name_en || '').toLowerCase();
  if (nameEn.includes(cleanTerm)) {
    return true;
  }

  const nameAr = (patient.name_ar || '').toLowerCase();
  if (nameAr.includes(cleanTerm) || normalizeArabic(nameAr).includes(normTerm)) {
    return true;
  }

  // 3. Phone match
  const phone = (patient.phone || '').toLowerCase();
  if (phone.includes(cleanTerm)) {
    return true;
  }

  return false;
};

export const Patients = () => {
  const { t } = useTranslation();
  useDocumentTitle({ module: t('nav.patients') });
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  const { get, setParam } = useListParams();
  const searchQuery = get('q') || '';
  const [searchTerm, setSearchTerm] = useState(searchQuery);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sexFilter, setSexFilter] = useState<'ALL' | 'MALE' | 'FEMALE'>('ALL');
  const [selectedConsentPatient, setSelectedConsentPatient] = useState<Patient | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  // Sync external URL param to local search term
  useEffect(() => {
    setSearchTerm(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (get('create') === 'true') {
      setIsCreateModalOpen(true);
    }
  }, [get]);

  // Debounce search typing to update URL and trigger deep server search
  useEffect(() => {
    const handler = setTimeout(() => {
      if (searchTerm !== searchQuery) {
        setParam('q', searchTerm);
        setCurrentPage(1);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [searchTerm, searchQuery, setParam]);

  const fetchPatients = async (query: string) => {
    try {
      setLoading(true);
      setError(null);
      const data = await patientsService.listPatients(query);
      setPatients(data);
    } catch (err: any) {
      setError(err.message || t('patients.failedToLoad'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPatients(searchQuery);
    setCurrentPage(1);
  }, [searchQuery]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(e.target.value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      setParam('q', searchTerm);
      setCurrentPage(1);
    }
  };

  const handleClearSearch = () => {
    setSearchTerm('');
    setParam('q', '');
    setCurrentPage(1);
  };

  const handlePatientClick = (id: number) => {
    navigate(`/patients/${id}`);
  };

  const filteredPatients = useMemo(() => {
    return patients.filter((patient) => {
      if (sexFilter !== 'ALL' && patient.sex?.toUpperCase() !== sexFilter) {
        return false;
      }
      return matchesSearch(patient, searchTerm);
    });
  }, [patients, sexFilter, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredPatients.length / pageSize));
  const paginatedPatients = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredPatients.slice(start, start + pageSize);
  }, [filteredPatients, currentPage, pageSize]);

  const handleExportExcel = () => {
    const exportColumns = [
      { header: 'Patient ID', accessor: (p: Patient) => p.patient_id },
      { header: 'Full Name (AR)', accessor: (p: Patient) => p.name_ar || '' },
      { header: 'Full Name (EN)', accessor: (p: Patient) => p.name_en || '' },
      { header: 'Sex', accessor: (p: Patient) => p.sex },
      { header: 'Date of Birth', accessor: (p: Patient) => p.date_of_birth },
      { header: 'Phone', accessor: (p: Patient) => p.phone || '' },
    ];
    exportToExcel('isis_lab_patients', exportColumns, filteredPatients);
    toast.success('Patient registry exported to Excel successfully');
  };

  const handleExportPdf = () => {
    const exportColumns = [
      { header: 'Patient ID', accessor: (p: Patient) => p.patient_id },
      { header: 'Patient Name', accessor: (p: Patient) => p.name_en || p.name_ar },
      { header: 'Sex', accessor: (p: Patient) => p.sex },
      { header: 'DOB', accessor: (p: Patient) => p.date_of_birth },
      { header: 'Phone', accessor: (p: Patient) => p.phone || '-' },
    ];
    exportToPdf('ISIS LAB - PATIENT REGISTRY', exportColumns, filteredPatients, {
      subtitle: 'Confidential Patient Master Index (ISO 15189)',
      filterInfo: `Total: ${filteredPatients.length} Patients${sexFilter !== 'ALL' ? ` | Sex: ${sexFilter}` : ''}`,
    });
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">{t('nav.patients')}</h2>
            <p className="text-gray-600 mt-1">{t('patients.manageSubtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="md"
              onClick={handleExportExcel}
              title={t('patients.exportExcelTooltip')}
            >
              <span className="flex items-center gap-1.5">
                <svg className="w-4 h-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                {t('common.exportExcel')}
              </span>
            </Button>
            <Button
              variant="secondary"
              size="md"
              onClick={handleExportPdf}
              title={t('patients.exportPdfTooltip')}
            >
              <span className="flex items-center gap-1.5">
                <svg className="w-4 h-4 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                </svg>
                {t('common.exportPdf')}
              </span>
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                onClick={() => setIsCreateModalOpen(true)}
              >
                + {t('common.create')}
              </Button>
            )}
          </div>
        </div>

        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
            <div className="flex-1 max-w-lg">
              <div className="relative">
                <div className="absolute inset-y-0 ltr:left-0 rtl:right-0 ps-3 flex items-center pointer-events-none text-slate-400">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <input
                  type="text"
                  placeholder={t('patients.searchPlaceholder')}
                  className="w-full ps-9 pe-9 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-white"
                  value={searchTerm}
                  onChange={handleSearchChange}
                  onKeyDown={handleKeyDown}
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="absolute inset-y-0 ltr:right-0 rtl:left-0 pe-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                    title={t('common.clear')}
                    aria-label={t('common.clear')}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5 flex items-center justify-between">
                <span>{t('patients.searchHelp')}</span>
                {searchTerm && (
                  <span className="font-medium text-blue-600">
                    {filteredPatients.length} {t('common.resultsLower')}
                  </span>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">{t('patients.sex')}:</span>
              {(['ALL', 'MALE', 'FEMALE'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSexFilter(s)}
                  className={`px-3 py-1.5 text-xs rounded-md font-medium border transition-colors ${
                    sexFilter === s
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {s === 'ALL' ? t('common.all') : s === 'MALE' ? t('patients.male') : t('patients.female')}
                </button>
              ))}
            </div>
          </div>

          {error && <div className="mb-6"><ErrorBanner message={error} /></div>}

          {loading ? (
            <div className="flex justify-center items-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              {t('patients.noSearchFound')}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200">
                <thead className="bg-slate-50/80">
                  <tr>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('patients.patientId')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('patients.name')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('patients.sex')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('patients.dob')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('patients.phone')}
                    </th>
                    <th className="px-6 py-3 text-end text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('common.actions')}
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200">
                  {paginatedPatients.map((patient, idx) => (
                    <tr
                      key={patient.id}
                      className={`hover:bg-slate-50/80 cursor-pointer transition-colors duration-100 ${idx % 2 === 1 ? 'bg-slate-50/30' : ''}`}
                      onClick={() => patient.id && handlePatientClick(patient.id)}
                    >
                      <td className="px-6 py-3 whitespace-nowrap text-sm font-mono font-bold text-blue-600 border-b border-slate-200">
                        {patient.patient_id}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm text-slate-900 font-semibold border-b border-slate-200">
                        {patient.name_ar || patient.name_en}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm text-slate-500 border-b border-slate-200">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                          patient.sex?.toUpperCase() === 'MALE'
                            ? 'bg-blue-50 text-blue-700'
                            : patient.sex?.toUpperCase() === 'FEMALE'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-gray-100 text-gray-700'
                        }`}>
                          {patient.sex}
                        </span>
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm font-mono text-slate-500 border-b border-slate-200">
                        {patient.date_of_birth}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap text-sm text-slate-500 border-b border-slate-200">
                        {patient.phone || '-'}
                      </td>
                      <td className="px-6 py-3 whitespace-nowrap text-end text-sm font-medium border-b border-slate-200">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              patient.id && handlePatientClick(patient.id);
                            }}
                          >
                            {t('common.view')}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (patient.id) navigate(`/patients/${patient.id}/history`);
                            }}
                            title={t('patients.historyTooltip')}
                          >
                            <span className="flex items-center gap-1 text-teal-700 font-medium">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                              </svg>
                              {t('common.history')}
                            </span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedConsentPatient(patient);
                            }}
                            title={t('patients.consentTooltip')}
                          >
                            <span className="flex items-center gap-1 text-teal-800 font-medium">
                              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                              </svg>
                              {t('common.consent')}
                            </span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {filteredPatients.length > pageSize && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-t border-slate-200 bg-slate-50/70">
                <span className="text-xs text-slate-500 font-medium font-mono">
                  {((currentPage - 1) * pageSize) + 1} - {Math.min(currentPage * pageSize, filteredPatients.length)} / {filteredPatients.length}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    {t('common.previous') || 'Previous'}
                  </Button>
                  <span className="text-xs px-2.5 font-mono font-semibold text-slate-700">
                    {currentPage} / {totalPages}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    {t('common.next') || 'Next'}
                  </Button>
                </div>
              </div>
            )}
            </>
          )}
        </Card>
      </div>

      {selectedConsentPatient && (
        <ConsentModal
          patient={selectedConsentPatient}
          isOpen={!!selectedConsentPatient}
          onClose={() => setSelectedConsentPatient(null)}
          canWrite={canWrite}
        />
      )}

      <PatientCreateModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={() => fetchPatients(searchTerm)}
      />
    </Layout>
  );
};
export default Patients;
