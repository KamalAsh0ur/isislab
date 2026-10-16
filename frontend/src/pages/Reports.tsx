import { useState } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { getReports } from '../services/reports';
import type { Report } from '../types/report';
import { useEntityList } from '../hooks/useEntityList';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { useTranslation } from '../i18n';
import { WhatsAppShareModal } from '../components/common/WhatsAppShareModal';
import type { ResultItemSummary } from '../utils/whatsapp';
import { visitsService } from '../services/visits';
import { patientsService } from '../services/patients';

export const Reports = () => {
  const { t } = useTranslation();
  useDocumentTitle({ module: 'Reports Audit' });
  const { user } = useAuth();
  const canView = user?.role === 'ADMIN' || user?.role === 'OPERATOR' || user?.role === 'PATHOLOGIST' || user?.role === 'SUPPORT';

  const [whatsAppModalOpen, setWhatsAppModalOpen] = useState(false);
  const [whatsAppConfig, setWhatsAppConfig] = useState<{
    entityId: string;
    orderId?: string;
    patientId: string;
    patientNameEn?: string;
    patientNameAr?: string;
    defaultPhone?: string;
    visitDate?: string;
    validatorName?: string;
    results: ResultItemSummary[];
    reportUrl?: string;
  } | null>(null);

  const { data: reports, loading, error, refetch } = useEntityList(
    () => getReports(100),
    []
  );

  const formatDate = (ts: number) => new Date(ts * 1000).toLocaleString();

  const handleOpenWhatsApp = async (report: Report) => {
    let patientId = '';
    let patientNameEn: string | undefined;
    let patientNameAr: string | undefined;
    let defaultPhone: string | undefined;
    let visitDateStr: string | undefined;

    if (report.type === 'VISIT') {
      try {
        const visitId = parseInt(report.entity_id, 10);
        if (!isNaN(visitId)) {
          const visit = await visitsService.getVisit(visitId);
          if (visit) {
            visitDateStr = new Date(visit.visit_date * 1000).toLocaleDateString();
            if (visit.patient_id) {
              const pat = await patientsService.getPatient(visit.patient_id);
              if (pat) {
                patientId = pat.patient_id || String(pat.id);
                patientNameEn = pat.name_en;
                patientNameAr = pat.name_ar;
                defaultPhone = pat.phone;
              }
            }
          }
        }
      } catch {
        // Fallback
      }
    }

    setWhatsAppConfig({
      entityId: report.entity_id,
      patientId: patientId || report.entity_id,
      patientNameEn,
      patientNameAr,
      defaultPhone,
      visitDate: visitDateStr || new Date(report.generated_date * 1000).toLocaleDateString(),
      validatorName: report.generated_by,
      results: [],
      reportUrl: `${window.location.origin}/print/visit/${report.entity_id}`,
    });
    setWhatsAppModalOpen(true);
  };

  if (!canView) {
    return (
      <Layout>
        <div className="p-8 text-center text-red-500">{t('reports.accessDenied')}</div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-3xl font-bold text-gray-900">{t('reports.auditLog')}</h2>
        </div>

        <Card noPadding>
          {error && (
            <div className="p-6 border-b border-slate-200">
              <ErrorBanner message={error} onRetry={refetch} />
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600"></div>
            </div>
          ) : reports.length === 0 ? (
            <div className="text-center py-12 text-slate-500">{t('reports.noReports')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead className="bg-slate-50/80 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('reports.reportId')}</th>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('reports.type')}</th>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('audit.entityId')}</th>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('reports.template')}</th>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('common.status')}</th>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('reports.generatedBy')}</th>
                    <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('common.date')}</th>
                    <th className="px-6 py-3.5 text-end text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('audit.action')}</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-100">
                  {reports.map((report) => (
                    <tr key={report.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-6 py-3.5 whitespace-nowrap text-sm font-mono font-medium text-slate-900">{report.id}</td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-sm font-medium text-slate-800">{report.type}</td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-sm font-mono text-blue-600 hover:underline">
                        {report.entity_id}
                      </td>
                      <td className="px-6 py-3.5 whitespace-nowrap text-sm text-slate-600">{report.template_id}</td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${
                            report.status === 'FINAL' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
                          }`}>
                            {report.status}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{report.generated_by}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{formatDate(report.generated_date)}</td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                          {report.type === 'VISIT' && (
                            <div className="flex items-center justify-end gap-3">
                              <button
                                type="button"
                                onClick={() => handleOpenWhatsApp(report)}
                                className="text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 font-semibold text-xs bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded border border-emerald-200 transition-colors shadow-sm"
                                title={t('whatsapp.dispatch') || 'Dispatch via WhatsApp'}
                              >
                                <svg className="w-3.5 h-3.5 fill-emerald-600" viewBox="0 0 24 24">
                                  <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.699c.971.532 1.772.822 2.796.822 3.18 0 5.766-2.587 5.766-5.767.001-3.181-2.585-5.767-5.766-5.767zm7.502 5.766c-.001 4.137-3.364 7.503-7.502 7.503-1.309 0-2.531-.341-3.593-.938l-4.438 1.164 1.185-4.331c-.694-1.125-1.09-2.454-1.09-3.898 0-4.138 3.364-7.503 7.503-7.503 4.137 0 7.501 3.365 7.501 7.503z" />
                                </svg>
                                WhatsApp
                              </button>

                              <a
                                href={`/print/visit/${report.entity_id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 hover:text-blue-900 inline-flex items-center gap-1 font-medium text-xs px-2 py-1 rounded hover:bg-blue-50"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                                </svg>
                                {t('reports.reprint')}
                              </a>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Card>
      </div>

      {whatsAppConfig && (
        <WhatsAppShareModal
          isOpen={whatsAppModalOpen}
          onClose={() => setWhatsAppModalOpen(false)}
          patientId={whatsAppConfig.patientId}
          patientNameEn={whatsAppConfig.patientNameEn}
          patientNameAr={whatsAppConfig.patientNameAr}
          defaultPhone={whatsAppConfig.defaultPhone}
          orderId={whatsAppConfig.orderId}
          visitDate={whatsAppConfig.visitDate}
          validatorName={whatsAppConfig.validatorName}
          results={whatsAppConfig.results}
          reportUrl={whatsAppConfig.reportUrl}
          entityId={whatsAppConfig.entityId}
          entityType="REPORT"
        />
      )}
    </Layout>
  );
};

export default Reports;
