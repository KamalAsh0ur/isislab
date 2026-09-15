import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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

export const PatientProfile = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user } = useAuth();
  
  const [patient, setPatient] = useState<Patient | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isVisitModalOpen, setIsVisitModalOpen] = useState(false);
  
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
    } catch (err: any) {
      setError(err.message || 'Failed to load patient profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [id]);

  if (loading) {
    return (
      <Layout>
        <div className="flex justify-center items-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </Layout>
    );
  }

  if (error || !patient) {
    return (
      <Layout>
        <ErrorBanner message={error || 'Patient not found'} />
        <Button className="mt-4" onClick={() => navigate('/patients')}>
          Back to Patients
        </Button>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex items-center gap-4 mb-4">
          <Button variant="secondary" onClick={() => navigate('/patients')}>
            &larr; Back
          </Button>
          <h2 className="text-2xl md:text-3xl font-bold text-gray-900">
            {patient.name_ar || patient.name_en}
          </h2>
          <span className="bg-blue-100 text-blue-800 text-xs font-semibold px-2.5 py-0.5 rounded">
            {patient.patient_id}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-1">
            <Card>
              <h3 className="text-lg font-semibold text-gray-900 mb-4 border-b pb-2">Patient Details</h3>
              <div className="space-y-3 text-sm">
                <div>
                  <span className="text-gray-500 block">Name (AR)</span>
                  <span className="font-medium">{patient.name_ar || '-'}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Name (EN)</span>
                  <span className="font-medium">{patient.name_en || '-'}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Sex</span>
                  <span className="font-medium">{patient.sex}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Date of Birth</span>
                  <span className="font-medium">{patient.date_of_birth || '-'}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Phone</span>
                  <span className="font-medium">{patient.phone || '-'}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Address</span>
                  <span className="font-medium">{patient.address || '-'}</span>
                </div>
              </div>
              <div className="mt-6">
                <Button variant="secondary" className="w-full">
                  Edit Profile
                </Button>
              </div>
            </Card>
          </div>
          
          <div className="md:col-span-2 space-y-6">
            <Card>
              <div className="flex justify-between items-center mb-4 border-b pb-2">
                <h3 className="text-lg font-semibold text-gray-900">Visit History</h3>
                <Button variant="primary" size="sm" onClick={() => setIsVisitModalOpen(true)}>
                  + New Visit
                </Button>
              </div>
              
              {visits.length === 0 ? (
                <div className="text-center py-8 text-gray-500">
                  No visits recorded for this patient.
                </div>
              ) : (
                <div className="space-y-4">
                  {visits.map(visit => (
                    <div key={visit.id} className="p-4 border rounded-lg hover:shadow-md transition-shadow">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="font-semibold text-blue-600">{visit.visit_id}</div>
                          <div className="text-sm text-gray-500 mt-1">
                            {formatDate(visit.visit_date)}
                          </div>
                          {visit.physician && (
                            <div className="text-sm mt-2">
                              <span className="text-gray-500">Physician:</span> {visit.physician}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-col gap-2">
                          <Button variant="secondary" size="sm" onClick={() => window.location.href = `/orders?q=${visit.visit_number}`}>
                            View Orders
                          </Button>
                          <a
                            href={`/print/visit/${visit.id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center justify-center px-3 py-1.5 border border-gray-300 shadow-sm text-xs font-medium rounded text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                          >
                            <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                            </svg>
                            Print Report
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card>
              <div className="flex justify-between items-center mb-4 border-b pb-2">
                <h3 className="text-lg font-semibold text-gray-900">Lab Trends</h3>
              </div>
              <PatientTrendChart results={[]} parameter="Hemoglobin" />
            </Card>
          </div>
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
    </Layout>
  );
};
export default PatientProfile;
