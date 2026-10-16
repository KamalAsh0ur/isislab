import React, { useState, useMemo } from 'react';
import {
  normalizePhoneNumber,
  generateLongitudinalWhatsAppMessage,
  generateLongitudinalEmail,
  openWhatsAppUrl,
  logDispatchAudit,
  ResultItemSummary,
} from '../../utils/whatsapp';
import { useToast } from '../../hooks/useToast';
import { useTranslation } from '../../i18n';

export interface LongitudinalDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  patientNameEn?: string;
  patientNameAr?: string;
  defaultPhone?: string;
  defaultEmail?: string;
  dateFrom?: string;
  dateTo?: string;
  totalVisits?: number;
  results: ResultItemSummary[];
  onTriggerPrint?: () => void;
  onTriggerPdf?: () => void;
}

export const LongitudinalDispatchModal: React.FC<LongitudinalDispatchModalProps> = ({
  isOpen,
  onClose,
  patientId,
  patientNameEn,
  patientNameAr,
  defaultPhone = '',
  defaultEmail = '',
  dateFrom,
  dateTo,
  totalVisits,
  results,
  onTriggerPrint,
  onTriggerPdf,
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<'whatsapp' | 'email' | 'export'>('whatsapp');
  const [phone, setPhone] = useState(defaultPhone);
  const [email, setEmail] = useState(defaultEmail);
  const [isSending, setIsSending] = useState(false);
  const [copied, setCopied] = useState(false);

  React.useEffect(() => {
    if (defaultPhone) setPhone(defaultPhone);
    if (defaultEmail) setEmail(defaultEmail);
  }, [defaultPhone, defaultEmail]);

  const phoneValidation = useMemo(() => {
    return normalizePhoneNumber(phone);
  }, [phone]);

  const portalReportUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/patients/${patientId}/history`
    : `https://isislab.med/patients/${patientId}/history`;

  const whatsAppMessage = useMemo(() => {
    return generateLongitudinalWhatsAppMessage({
      patientId,
      patientNameEn,
      patientNameAr,
      dateFrom,
      dateTo,
      totalVisits,
      totalResults: results.length,
      keyResults: results,
      reportUrl: portalReportUrl,
      language: 'bilingual',
    });
  }, [patientId, patientNameEn, patientNameAr, dateFrom, dateTo, totalVisits, results, portalReportUrl]);

  const emailData = useMemo(() => {
    return generateLongitudinalEmail({
      patientId,
      patientNameEn,
      patientNameAr,
      recipientEmail: email,
      dateFrom,
      dateTo,
      totalResults: results.length,
      keyResults: results,
      reportUrl: portalReportUrl,
    });
  }, [patientId, patientNameEn, patientNameAr, email, dateFrom, dateTo, results, portalReportUrl]);

  if (!isOpen) return null;

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(t('common.copied') || 'Copied to clipboard');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleSendWhatsApp = async () => {
    if (!phoneValidation.isValid) {
      toast.error(phoneValidation.error || 'Please enter a valid phone number');
      return;
    }

    try {
      setIsSending(true);
      await logDispatchAudit(
        'WHATSAPP',
        'REPORT',
        patientId,
        phoneValidation.formattedDisplay,
        `Longitudinal history dispatch (${results.length} tests)`
      );

      openWhatsAppUrl(phoneValidation.cleanDigits, whatsAppMessage);
      toast.success(t('whatsapp.dispatched') || 'WhatsApp delivery initiated');
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Failed to dispatch via WhatsApp');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendEmail = async () => {
    try {
      setIsSending(true);
      await logDispatchAudit(
        'EMAIL',
        'REPORT',
        patientId,
        email || 'patient email',
        `Longitudinal history dispatch (${results.length} tests)`
      );

      window.open(emailData.mailtoUrl, '_blank');
      toast.success(t('email.clientOpened') || 'Email client launched');
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Failed to open email client');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="px-6 py-4 bg-indigo-600 text-white flex items-center justify-between">
          <div>
            <h3 className="font-bold text-lg leading-tight flex items-center gap-2">{t('dispatch.modalTitle')}<span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-indigo-500/40 rounded border border-white/20">
                {t('patients.visits')}
              </span>
            </h3>
            <p className="text-xs text-indigo-100">{t('dispatch.modalSubtitle')}</p>
          </div>
          <button
            onClick={onClose}
            className="text-white/80 hover:text-white hover:bg-white/10 rounded-lg p-1.5 transition-colors"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-6 pt-3 gap-2">
          <button
            onClick={() => setActiveTab('whatsapp')}
            className={`pb-3 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'whatsapp'
                ? 'border-emerald-500 text-emerald-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>{t('dispatch.channelWhatsApp')}</button>
          <button
            onClick={() => setActiveTab('email')}
            className={`pb-3 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'email'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-blue-500"></span>{t('dispatch.channelEmail')}</button>
          <button
            onClick={() => setActiveTab('export')}
            className={`pb-3 px-3 text-xs font-bold flex items-center gap-2 border-b-2 transition-colors ${
              activeTab === 'export'
                ? 'border-indigo-500 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-indigo-500"></span>{t('dispatch.channelPdf')}</button>
        </div>

        {/* Tab Contents */}
        <div className="p-6 space-y-4 overflow-y-auto max-h-[70vh]">
          
          {/* TAB 1: WHATSAPP */}
          {activeTab === 'whatsapp' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('dispatch.recipientMobile')}</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t('dispatch.recipientMobilePlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-sm font-mono outline-none focus:border-emerald-500"
                />
                <div className="mt-1 text-xs">
                  {phoneValidation.isValid ? (
                    <span className="text-emerald-600 font-medium">
                      ✓ Ready: {phoneValidation.formattedDisplay}
                    </span>
                  ) : phone ? (
                    <span className="text-red-500 font-medium">⚠ {phoneValidation.error}</span>
                  ) : (
                    <span className="text-slate-400">{t('dispatch.recipientMobilePlaceholder')}</span>
                  )}
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-700">{t('dispatch.whatsappLivePreview')}</label>
                  <button
                    type="button"
                    onClick={() => handleCopy(whatsAppMessage)}
                    className="text-xs text-slate-500 hover:text-emerald-600 font-medium"
                  >
                    {copied ? t('dispatch.textCopied') : t('dispatch.copyText')}
                  </button>
                </div>
                <div className="bg-[#efeae2] p-4 rounded-xl border border-slate-300 shadow-inner">
                  <div className="bg-white p-3.5 rounded-xl shadow-sm text-xs font-sans whitespace-pre-wrap leading-relaxed text-slate-800 border-l-4 border-emerald-500">
                    {whatsAppMessage}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleCopy(whatsAppMessage)}
                  className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-xl hover:bg-slate-50 text-slate-700"
                >{t('dispatch.copyText')}</button>
                <button
                  type="button"
                  onClick={handleSendWhatsApp}
                  disabled={isSending || !phoneValidation.isValid}
                  className="px-5 py-2 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl transition-all shadow-md shadow-emerald-600/20"
                >
                  {isSending ? 'Dispatching...' : 'Send to Patient WhatsApp'}
                </button>
              </div>
            </div>
          )}

          {/* TAB 2: EMAIL */}
          {activeTab === 'email' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('dispatch.recipientEmail')}</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={t('dispatch.recipientEmailPlaceholder')}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t('dispatch.emailSubject')}</label>
                <input
                  type="text"
                  readOnly
                  value={emailData.subject}
                  className="w-full px-3.5 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium border border-slate-200"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-xs font-semibold text-slate-700">{t('dispatch.emailLivePreview')}</label>
                  <button
                    type="button"
                    onClick={() => handleCopy(emailData.body)}
                    className="text-xs text-slate-500 hover:text-blue-600 font-medium"
                  >
                    {copied ? '✓ Copied' : 'Copy Body'}
                  </button>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                  <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                    {emailData.body}
                  </pre>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleCopy(emailData.body)}
                  className="px-4 py-2 text-sm font-medium border border-slate-300 rounded-xl hover:bg-slate-50 text-slate-700"
                >{t('dispatch.copyText')}</button>
                <button
                  type="button"
                  onClick={handleSendEmail}
                  className="px-5 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-all shadow-md shadow-blue-600/20"
                >{t('dispatch.openEmailClient')}</button>
              </div>
            </div>
          )}

          {/* TAB 3: EXPORT & PRINT */}
          {activeTab === 'export' && (
            <div className="space-y-4 text-center py-4">
              <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-600 mx-auto flex items-center justify-center">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h4 className="font-bold text-slate-800 text-base">{t('dispatch.channelPdf')}</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">{t('dispatch.pdfDescription')}</p>
              
              <div className="flex justify-center gap-4 pt-4">
                {onTriggerPdf && (
                  <button
                    type="button"
                    onClick={() => {
                      onTriggerPdf();
                      onClose();
                    }}
                    className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md shadow-indigo-600/20"
                  >{t('dispatch.downloadPdf')}</button>
                )}
                {onTriggerPrint && (
                  <button
                    type="button"
                    onClick={() => {
                      onTriggerPrint();
                      onClose();
                    }}
                    className="flex items-center gap-2 px-5 py-2.5 text-sm font-bold border border-slate-300 hover:bg-slate-100 rounded-xl text-slate-800"
                  >{t('dispatch.printReport')}</button>
                )}
              </div>
            </div>
          )}

        </div>

      </div>
    </div>
  );
};

export default LongitudinalDispatchModal;
