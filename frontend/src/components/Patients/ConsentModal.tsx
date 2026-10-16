import React, { useState, useEffect } from 'react';
import type { Patient } from '../../types/patient';
import type { PatientConsent, ConsentType } from '../../types/consent';
import { CONSENT_TYPE_LABELS } from '../../types/consent';
import { getPatientConsents, createPatientConsent, updatePatientConsent } from '../../services/consent';
import { generateConsentFormPdf } from '../../utils/consentPdf';
import { Button } from '../common/Button';
import { useToast } from '../../hooks/useToast';
import { useTranslation } from '../../i18n';

interface ConsentModalProps {
  patient: Patient;
  isOpen: boolean;
  onClose: () => void;
  canWrite: boolean;
}

export const ConsentModal: React.FC<ConsentModalProps> = ({
  patient,
  isOpen,
  onClose,
  canWrite,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [consents, setConsents] = useState<PatientConsent[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddForm, setShowAddForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // New consent form state
  const [selectedType, setSelectedType] = useState<ConsentType>('GENERAL_TESTING');
  const [witnessName, setWitnessName] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [notes, setNotes] = useState('');

  const fetchConsents = async () => {
    try {
      setLoading(true);
      const data = await getPatientConsents(patient.patient_id);
      setConsents(data);
    } catch (err: any) {
      toast.error('Failed to load patient consent records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchConsents();
      setShowAddForm(false);
    }
  }, [isOpen, patient.patient_id]);

  if (!isOpen) return null;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const expEpoch = expiresAt ? Math.floor(new Date(expiresAt).getTime() / 1000) : undefined;
      await createPatientConsent(patient.patient_id, {
        consent_type: selectedType,
        status: 'GRANTED',
        witness_name: witnessName || undefined,
        expires_at: expEpoch,
        notes: notes || undefined,
      });
      toast.success('Patient consent registered successfully');
      setShowAddForm(false);
      setWitnessName('');
      setExpiresAt('');
      setNotes('');
      fetchConsents();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to register consent');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (consent: PatientConsent) => {
    const reason = window.prompt('Please enter the reason for revoking patient consent:');
    if (reason === null) return;
    try {
      await updatePatientConsent(consent.id, {
        status: 'REVOKED',
        notes: reason ? `${consent.notes ? `${consent.notes} | ` : ''}Revocation reason: ${reason}` : consent.notes,
      });
      toast.success('Consent revoked successfully');
      fetchConsents();
    } catch (err: any) {
      toast.error('Failed to revoke consent');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'GRANTED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{t('consent.statusActive')}</span>
        );
      case 'REVOKED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">{t('consent.statusWithdrawn')}</span>
        );
      case 'EXPIRED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">{t('consent.statusExpired')}</span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-800">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full border border-gray-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-700 to-teal-900 p-6 text-white flex justify-between items-start">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-xs font-bold bg-teal-500/30 text-teal-200 rounded border border-teal-400/30 uppercase tracking-wider">
                ISO 15189
              </span>
              <h2 className="text-xl font-bold">{t('consent.modalTitle')}</h2>
            </div>
            <p className="text-teal-200 text-sm mt-1">
              Patient: <strong className="text-white">{patient.name_en || patient.name_ar}</strong> ({patient.patient_id}) &bull; DOB: {patient.date_of_birth || 'N/A'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-teal-200 hover:text-white p-1 rounded-lg hover:bg-teal-800/50 transition-colors"
          >
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="font-semibold text-gray-900">
                Active & Historical Consents ({consents.length})
              </h3>
              <p className="text-xs text-gray-500">{t('consent.declarationsTitle')}</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => generateConsentFormPdf(patient, consents[0] || null)}
                title={t('consent.viewPdf')}
              >
                <span className="flex items-center gap-1.5 text-rose-600 font-medium">
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                  </svg>{t('consent.viewPdf')}</span>
              </Button>
              {canWrite && !showAddForm && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setShowAddForm(true)}
                >{t('consent.confirmSave')}</Button>
              )}
            </div>
          </div>

          {/* Add form */}
          {showAddForm && (
            <form onSubmit={handleCreateSubmit} className="bg-teal-50/50 border border-teal-200 rounded-lg p-5 space-y-4">
              <div className="flex justify-between items-center">
                <h4 className="font-bold text-teal-900 text-sm">{t('consent.modalTitle')}</h4>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="text-xs text-gray-500 hover:text-gray-700"
                >{t('common.cancel')}</button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">{t('consent.declarationsTitle')}</label>
                  <select
                    value={selectedType}
                    onChange={(e) => setSelectedType(e.target.value as ConsentType)}
                    className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:border-teal-500 focus:ring-teal-500"
                    required
                  >
                    {Object.entries(CONSENT_TYPE_LABELS).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.en}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-500 mt-1">
                    {CONSENT_TYPE_LABELS[selectedType].descEn}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">{t('consent.signeeName')}</label>
                  <input
                    type="text"
                    value={witnessName}
                    onChange={(e) => setWitnessName(e.target.value)}
                    placeholder={t('consent.signeeNamePlaceholder')}
                    className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:border-teal-500 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">{t('consent.statusExpired')}</label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:border-teal-500 focus:ring-teal-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">{t('consent.clinicalNotes')}</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t('consent.notesPlaceholder')}
                    className="w-full text-sm border-gray-300 rounded-md shadow-sm focus:border-teal-500 focus:ring-teal-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setShowAddForm(false)}
                >{t('common.cancel')}</Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={submitting}
                >
                  {submitting ? 'Saving...' : 'Authorize & Register'}
                </Button>
              </div>
            </form>
          )}

          {/* List */}
          {loading ? (
            <div className="text-center py-8 text-gray-500">{t('common.loading')}</div>
          ) : consents.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed border-gray-200 rounded-lg">
              <svg className="w-12 h-12 mx-auto text-gray-400 mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <p className="text-sm font-medium text-gray-700">{t('consent.noHistory')}</p>
              <p className="text-xs text-gray-500 mt-1">{t('consent.declarationsTitle')}</p>
              {canWrite && (
                <div className="mt-4">
                  <Button variant="primary" size="sm" onClick={() => setShowAddForm(true)}>{t('consent.confirmSave')}</Button>
                </div>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-200 border border-gray-200 rounded-lg overflow-hidden">
              {consents.map((c) => {
                const typeMeta = CONSENT_TYPE_LABELS[c.consent_type] || {
                  en: c.consent_type,
                  ar: c.consent_type,
                  descEn: '',
                };
                return (
                  <div key={c.id} className="p-4 bg-white hover:bg-gray-50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {getStatusBadge(c.status)}
                        <span className="font-bold text-gray-900 text-sm">
                          {t('common.language') === 'ar' ? (typeMeta.ar || typeMeta.en) : typeMeta.en}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 flex flex-wrap gap-x-4 gap-y-1">
                        <span>
                          Granted: <strong>{new Date(c.granted_at * 1000).toLocaleDateString()}</strong> by {c.created_by}
                        </span>
                        {c.expires_at && (
                          <span>
                            Expires: <strong>{new Date(c.expires_at * 1000).toLocaleDateString()}</strong>
                          </span>
                        )}
                        {c.witness_name && (
                          <span>
                            Witness: <strong>{c.witness_name}</strong>
                          </span>
                        )}
                      </div>
                      {c.notes && (
                        <p className="text-xs text-gray-600 italic">
                          "{c.notes}"
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => generateConsentFormPdf(patient, c)}
                        title={t('consent.viewPdf')}
                      >
                        <span className="flex items-center gap-1 text-xs text-teal-700">
                          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                          </svg>{t('consent.viewPdf')}</span>
                      </Button>
                      {canWrite && c.status === 'GRANTED' && (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => handleRevoke(c)}
                        >
                          <span className="text-xs">Revoke</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-gray-50 p-4 border-t border-gray-200 flex justify-between items-center text-xs text-gray-500">
          <div>
            ISO 15189:2022 §4.4 &bull; Clinical confidentiality and informed authorization.
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>{t('common.close')}</Button>
        </div>
      </div>
    </div>
  );
};
