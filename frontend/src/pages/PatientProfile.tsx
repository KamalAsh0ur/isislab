import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { patientsService } from '../services/patients';
import { visitsService } from '../services/visits';
import type { Patient } from '../types/patient';
import type { Visit } from '../types/visit';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../i18n';
import { formatDate } from '../utils/formatters';
import { VisitCreateModal } from '../components/common/VisitCreateModal';
import { PatientTrendChart } from '../components/Patients/PatientTrendChart';
import { ConsentModal } from '../components/Patients/ConsentModal';
import { WhatsAppShareModal } from '../components/common/WhatsAppShareModal';
import type { ResultItemSummary } from '../utils/whatsapp';

export const PatientProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  
  const [patient, setPatient] = useState<Patient | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isVisitModalOpen, setIsVisitModalOpen] = useState(false);
  const [isConsentModalOpen, setIsConsentModalOpen] = useState(false);
  
  // WhatsApp dispatch modal state
  const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false);
  const [whatsAppVisitConfig, setWhatsAppVisitConfig] = useState<{
    entityId: string;
    visitDate: string;
    results: ResultItemSummary[];
    reportUrl: string;
  } | null>(null);

  useDocumentTitle({ module: patient ? `Patient: ${patient.patient_id}` : 'Patient Profile' });

  const fetchData = async () => {
    if (!id) return;
    try {
      setLoading(true);
      setError(null);
      const patientId = parseInt(id, 10);
      const [patientData, visitsData] = await Promise.all([
        patientsService.getPatient(patientId),
        visitsService.listVisitsByPatient(patientId)
      ]);
      setPatient(patientData);
      setVisits(visitsData);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('patients.failedToLoadProfile');
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [id]);

  const handleOpenWhatsAppForVisit = (visit: Visit) => {
    if (!patient) return;
    const visitId = visit.id || visit.visit_id;
    setWhatsAppVisitConfig({
      entityId: String(visitId),
      visitDate: formatDate(visit.visit_date),
      results: [],
      reportUrl: `${window.location.origin}/print/visit/${visitId}`,
    });
    setWhatsAppModalOpen(true);
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600"></div>
        </div>
      </Layout>
    );
  }

  if (error || !patient) {
    return (
      <Layout>
        <ErrorBanner message={error || t('patients.patientNotFound')} />
        <Button className="mt-4" onClick={() => navigate('/patients')}>
          {t('patients.backToPatients')}
        </Button>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-4">
          <Button variant="secondary" onClick={() => navigate('/patients')} className="inline-flex items-center gap-1.5">
            <span className="rtl:rotate-180 inline-block">&larr;</span> {t('common.back')}
          </Button>
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
            {patient.name_ar || patient.name_en}
          </h2>
          <span className="bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-0.5 rounded">
            {patient.patient_id}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {/* Longitudinal History & Multi-Visit Reports */}
          <Link
            to={`/patients/${patient.id}/history`}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-indigo-600 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-md text-sm font-semibold shadow-sm transition-colors"
            title={t('patients.historyTooltip')}
          >
            <svg className="w-4 h-4 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
            {t('longitudinal.viewHistory') || 'Longitudinal History & Reports'}
          </Link>

          <Button
            variant="secondary"
            onClick={() => setIsConsentModalOpen(true)}
            title={t('patients.consentTooltip')}
          >
            <span className="flex items-center gap-1.5 text-teal-800 font-medium">
              <svg className="w-4 h-4 text-teal-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              {t('patients.informedConsent')}
            </span>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-1">
          <Card>
            <h3 className="text-lg font-semibold text-gray-900 mb-4 border-b pb-2">{t('patients.patientDetails')}</h3>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-gray-500 block">{t('patients.nameAr')}</span>
                <span className="font-medium">{patient.name_ar || '-'}</span>
              </div>
              <div>
                <span className="text-gray-500 block">{t('patients.nameEn')}</span>
                <span className="font-medium">{patient.name_en || '-'}</span>
              </div>
              <div>
                <span className="text-gray-500 block">{t('patients.sex')}</span>
                <span className="font-medium">{patient.sex}</span>
              </div>
              <div>
                <span className="text-gray-500 block">{t('patients.dateOfBirth')}</span>
                <span className="font-medium">{patient.date_of_birth || '-'}</span>
              </div>
              <div>
                <span className="text-gray-500 block">{t('patients.phone')}</span>
                <span className="font-medium">{patient.phone || '-'}</span>
              </div>
              <div>
                <span className="text-gray-500 block">{t('patients.address')}</span>
                <span className="font-medium">{patient.address || '-'}</span>
              </div>
            </div>
            <div className="mt-6">
              <Button variant="secondary" className="w-full">
                {t('patients.editProfile')}
              </Button>
            </div>
          </Card>
        </div>
        
        <div className="md:col-span-2 space-y-6">
          <Card>
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h3 className="text-lg font-semibold text-gray-900">{t('patients.visitHistory')}</h3>
              <Button variant="primary" size="sm" onClick={() => setIsVisitModalOpen(true)} className="inline-flex items-center gap-1">
                <span>+</span> {t('patients.newVisit')}
              </Button>
            </div>
            
            {visits.length === 0 ? (
              <div className="text-center py-8 text-gray-500">
                {t('patients.noVisits')}
              </div>
            ) : (
              <div className="space-y-4">
                {visits.map(visit => (
                  <div key={visit.id} className="p-4 border border-slate-200 rounded-xl bg-white hover:border-blue-200 hover:shadow-xs transition-all">
                    <div className="flex justify-between items-start">
                      <div>
                        <div className="font-semibold text-blue-600">{visit.visit_id}</div>
                        <div className="text-sm text-gray-500 mt-1">
                          {formatDate(visit.visit_date)}
                        </div>
                        {visit.physician && (
                          <div className="text-sm mt-2">
                            <span className="text-gray-500">{t('reports.physicianLabel')}</span> {visit.physician}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col gap-2">
                        <Button variant="secondary" size="sm" onClick={() => window.location.href = `/orders?q=${visit.id || visit.visit_id}`}>
                          {t('patients.viewOrders')}
                        </Button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenWhatsAppForVisit(visit)}
                            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 border border-emerald-300 shadow-xs text-xs font-semibold rounded text-emerald-800 bg-emerald-50 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-colors"
                            title={t('whatsapp.dispatch') || 'Dispatch Visit Report via WhatsApp'}
                          >
                            <svg className="w-3.5 h-3.5 fill-emerald-600" viewBox="0 0 24 24">
                              <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.699c.971.532 1.772.822 2.796.822 3.18 0 5.766-2.587 5.766-5.767.001-3.181-2.585-5.767-5.766-5.767zm7.502 5.766c-.001 4.137-3.364 7.503-7.502 7.503-1.309 0-2.531-.341-3.593-.938l-4.438 1.164 1.185-4.331c-.694-1.125-1.09-2.454-1.09-3.898 0-4.138 3.364-7.503 7.503-7.503 4.137 0 7.501 3.365 7.501 7.503z" />
                            </svg>
                            WhatsApp
                          </button>
                          <a
                            href={`/print/visit/${visit.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 border border-gray-300 shadow-xs text-xs font-medium rounded text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                            </svg>
                            {t('patients.printReport')}
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h3 className="text-lg font-semibold text-gray-900">{t('patients.labTrends')}</h3>
            </div>
            <PatientTrendChart results={[]} parameter="Hemoglobin"/>
          </Card>
        </div>
      </div>
      
      {patient.id && (
        <VisitCreateModal 
          isOpen={isVisitModalOpen} 
          onClose={() => setIsVisitModalOpen(false)} 
          onSuccess={(newVisit) => {
            setIsVisitModalOpen(false);
            setVisits(prev => [newVisit, ...prev]);
          }}
          patientId={patient.id} 
        />
      )}
      {patient && (
        <ConsentModal
          patient={patient}
          isOpen={isConsentModalOpen}
          onClose={() => setIsConsentModalOpen(false)}
          canWrite={canWrite}
        />
      )}

      {patient && whatsAppVisitConfig && (
        <WhatsAppShareModal
          isOpen={whatsAppModalOpen}
          onClose={() => setWhatsAppModalOpen(false)}
          patientId={patient.patient_id || String(patient.id)}
          patientNameEn={patient.name_en}
          patientNameAr={patient.name_ar}
          defaultPhone={patient.phone}
          visitDate={whatsAppVisitConfig.visitDate}
          results={whatsAppVisitConfig.results}
          reportUrl={whatsAppVisitConfig.reportUrl}
          entityId={whatsAppVisitConfig.entityId}
          entityType="REPORT"
        />
      )}
    </Layout>
  );
};
export default PatientProfile;
