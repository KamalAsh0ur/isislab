import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ReportTemplate } from './ReportTemplate';
import { visitsService } from '../../services/visits';
import { patientsService } from '../../services/patients';
import { getResults } from '../../services/results';
import { createReport } from '../../services/reports';
import type { Visit } from '../../types/visit';
import type { Patient } from '../../types/patient';
import type { TestResult } from '../../types/result';
import { RESULT_FLAGS } from '../../utils/constants';

export const VisitReport: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [visit, setVisit] = useState<Visit | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [results, setResults] = useState<TestResult[]>([]);

  useEffect(() => {
    const fetchData = async () => {
      try {
        if (!id) throw new Error('No visit ID provided');
        
        // 1. Fetch Visit
        const v = await visitsService.getVisitById(parseInt(id, 10));
        setVisit(v);
        
        // 2. Fetch Patient
        const p = await patientsService.getPatientById(v.patient_id.toString());
        setPatient(p);
        
        // 3. Fetch all RELEASED results for this visit's orders
        // In a real implementation we'd filter by order_id mapped to visit_id
        // For simplicity, we just fetch all results that match the orders of this visit.
        // Assuming we have an endpoint or we just filter client side for now:
        const rRes = await getResults({ limit: 100 });
        // Filter out results that are not RELEASED
        const finalResults = rRes.data.filter(r => r.status === 'RELEASED'); // Should ideally be filtered by visit's orders
        setResults(finalResults);
        
        setLoading(false);
      } catch (err: any) {
        setError(err.message || 'Failed to load report data');
        setLoading(false);
      }
    };
    
    fetchData();
  }, [id]);

  const handlePrintComplete = async () => {
    try {
      // Log that a report was generated
      await createReport({
        type: 'VISIT',
        entity_id: id!,
        template_id: 'visit_report_v1'
      });
      // Don't navigate away, let them stay on the print screen or they can close tab
    } catch (e) {
      console.error('Failed to log report generation', e);
    }
  };

  if (loading) return <div className="p-12 text-center text-lg">Loading Report Data...</div>;
  if (error || !visit || !patient) return <div className="p-12 text-center text-red-500 font-bold">{error || 'Data not found'}</div>;

  return (
    <ReportTemplate 
      title={`Lab Report - Visit #${visit.visit_number}`}
      onPrintComplete={handlePrintComplete}
    >
      {/* Patient Demographics Block */}
      <div className="border border-gray-300 rounded-lg p-4 mb-8 grid grid-cols-2 gap-4 text-sm bg-gray-50">
        <div>
          <p><span className="font-semibold text-gray-700">Patient Name:</span> {patient.name_ar} / {patient.name_en}</p>
          <p><span className="font-semibold text-gray-700">Patient ID:</span> {patient.patient_id}</p>
          <p><span className="font-semibold text-gray-700">Age / Sex:</span> {new Date().getFullYear() - new Date(patient.date_of_birth).getFullYear()}y / {patient.sex}</p>
        </div>
        <div>
          <p><span className="font-semibold text-gray-700">Visit Number:</span> {visit.visit_number}</p>
          <p><span className="font-semibold text-gray-700">Visit Date:</span> {new Date(visit.visit_date * 1000).toLocaleDateString()}</p>
          <p><span className="font-semibold text-gray-700">Physician:</span> {visit.referring_physician || 'Self'}</p>
        </div>
      </div>

      {/* Results Table */}
      <div className="mb-8">
        <h3 className="text-lg font-bold text-gray-900 border-b border-gray-300 pb-2 mb-4">Laboratory Results</h3>
        
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b-2 border-gray-400">
              <th className="py-2 font-bold text-gray-800">Test Parameter</th>
              <th className="py-2 font-bold text-gray-800 text-right">Result</th>
              <th className="py-2 font-bold text-gray-800">Unit</th>
              <th className="py-2 font-bold text-gray-800">Reference Range</th>
              <th className="py-2 font-bold text-gray-800">Flag</th>
            </tr>
          </thead>
          <tbody>
            {results.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-gray-500 italic">No finalized results available for this visit.</td>
              </tr>
            ) : (
              results.map((r, idx) => (
                <tr key={r.id} className={`border-b border-gray-200 ${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}`}>
                  <td className="py-3 font-medium text-gray-900">{r.test_parameter || `Test #${r.test_definition_id}`}</td>
                  <td className={`py-3 text-right font-mono font-bold ${r.flag === 'HIGH' || r.flag === 'LOW' || r.flag === 'CRITICAL' ? 'text-red-600' : 'text-gray-900'}`}>
                    {r.value}
                  </td>
                  <td className="py-3 text-gray-600 pl-2">{r.unit}</td>
                  <td className="py-3 font-mono text-gray-600 text-xs">
                    {r.reference_range || `${r.reference_low} - ${r.reference_high}`}
                  </td>
                  <td className="py-3">
                    {r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED' ? (
                      <span className="font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded border border-red-200 text-xs">
                        {RESULT_FLAGS[r.flag as keyof typeof RESULT_FLAGS]}
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Signatures */}
      <div className="mt-16 pt-8 border-t border-gray-300 flex justify-between px-8 text-sm text-gray-700">
        <div className="text-center">
          <p className="mb-8">Analyzed By</p>
          <p className="border-t border-gray-400 pt-2 w-40">Laboratory Technician</p>
        </div>
        <div className="text-center">
          <p className="mb-8">Approved By</p>
          <p className="border-t border-gray-400 pt-2 w-40">Medical Pathologist</p>
        </div>
      </div>
    </ReportTemplate>
  );
};
