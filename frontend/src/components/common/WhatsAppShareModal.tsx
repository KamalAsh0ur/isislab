import React, { useState, useMemo } from 'react';
import {
  normalizePhoneNumber,
  generateResultWhatsAppMessage,
  openWhatsAppUrl,
  logDispatchAudit,
  ResultItemSummary,
} from '../../utils/whatsapp';
import { useToast } from '../../hooks/useToast';
import { useTranslation } from '../../i18n';
import { getInterpretation } from '../../services/interpretations';
import type { ClinicalInterpretation } from '../../types/interpretation';

export interface WhatsAppShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  patientId: string;
  patientNameEn?: string;
  patientNameAr?: string;
  defaultPhone?: string;
  orderId?: string;
  visitDate?: string;
  validatorName?: string;
  results: ResultItemSummary[];
  reportUrl?: string;
  entityId: string;
  entityType?: 'RESULT' | 'REPORT' | 'PATIENT';
}

export const WhatsAppShareModal: React.FC<WhatsAppShareModalProps> = ({
  isOpen,
  onClose,
  patientId,
  patientNameEn,
  patientNameAr,
  defaultPhone = '',
  orderId,
  visitDate,
  validatorName,
  results,
  reportUrl,
  entityId,
  entityType = 'RESULT',
}) => {
  const { t } = useTranslation();
  const toast = useToast();

  const [phone, setPhone] = useState(defaultPhone);
  const [language, setLanguage] = useState<'bilingual' | 'en' | 'ar'>('bilingual');
  const [isSending, setIsSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [interpretation, setInterpretation] = useState<ClinicalInterpretation | null>(null);
  const [includeInterpretation, setIncludeInterpretation] = useState(false);

  // Sync phone when defaultPhone changes
  React.useEffect(() => {
    if (defaultPhone) {
      setPhone(defaultPhone);
    }
  }, [defaultPhone]);

  // Fetch clinical interpretation if orderId is provided
  React.useEffect(() => {
    if (isOpen && orderId) {
      getInterpretation(orderId)
        .then((res) => setInterpretation(res.interpretation))
        .catch(() => setInterpretation(null));
    } else {
      setInterpretation(null);
      setIncludeInterpretation(false);
    }
  }, [isOpen, orderId]);

  const phoneValidation = useMemo(() => {
    return normalizePhoneNumber(phone);
  }, [phone]);

  const messageText = useMemo(() => {
    const hasFinalInterp = interpretation && (interpretation.status === 'FINAL_SIGNED' || interpretation.status === 'AMENDED');
    return generateResultWhatsAppMessage({
      patientId,
      patientNameEn,
      patientNameAr,
      orderId,
      visitDate,
      validatorName,
      results,
      reportUrl,
      language,
      clinicalInterpretation: hasFinalInterp
        ? {
            summaryEn: interpretation.latest_version?.summary_text_en,
            summaryAr: interpretation.latest_version?.summary_text_ar,
            recommendationsEn: interpretation.latest_version?.recommendations_en,
            recommendationsAr: interpretation.latest_version?.recommendations_ar,
            signedByName: interpretation.latest_version?.signed_by_name,
            signedByTitle: interpretation.latest_version?.signed_by_title,
            status: interpretation.status,
            version: interpretation.current_version,
            includeInMessage: includeInterpretation,
          }
        : undefined,
    });
  }, [patientId, patientNameEn, patientNameAr, orderId, visitDate, validatorName, results, reportUrl, language, interpretation, includeInterpretation]);

  if (!isOpen) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      toast.success(t('whatsapp.copied') || 'Message copied to clipboard');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Failed to copy to clipboard');
    }
  };

  const handleSend = async () => {
    if (!phoneValidation.isValid) {
      toast.error(phoneValidation.error || 'Please enter a valid phone number');
      return;
    }

    try {
      setIsSending(true);
      // Log immutable ISO 15189 audit entry
      await logDispatchAudit(
        'WHATSAPP',
        entityType,
        entityId,
        phoneValidation.formattedDisplay,
        `Dispatched ${results.length} results for Patient ${patientId}`
      );

      // Open WhatsApp Click-to-Chat in new tab
      openWhatsAppUrl(phoneValidation.cleanDigits, messageText);

      toast.success(t('whatsapp.dispatched') || 'WhatsApp delivery initiated');
      onClose();
    } catch (err) {
      console.error(err);
      toast.error('Failed to dispatch via WhatsApp');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="px-6 py-4 bg-emerald-600 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shadow-inner">
              <svg className="w-6 h-6 fill-current" viewBox="0 0 24 24">
                <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.699c.971.532 1.772.822 2.796.822 3.18 0 5.766-2.587 5.766-5.767.001-3.181-2.585-5.767-5.766-5.767zm7.502 5.766c-.001 4.137-3.364 7.503-7.502 7.503-1.309 0-2.531-.341-3.593-.938l-4.438 1.164 1.185-4.331c-.694-1.125-1.09-2.454-1.09-3.898 0-4.138 3.364-7.503 7.503-7.503 4.137 0 7.501 3.365 7.501 7.503z" />
              </svg>
            </div>
            <div>
              <h3 className="font-bold text-lg leading-tight flex items-center gap-2">{t('dispatch.whatsAppTitle')}<span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 bg-emerald-500/40 rounded border border-white/20">
                  ISO 15189
                </span>
              </h3>
              <p className="text-xs text-emerald-100">{t('dispatch.whatsAppSubtitle')}</p>
            </div>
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

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh]">
          
          {/* Recipient Input & Language Selection */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('dispatch.recipientMobile')}<span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={t('dispatch.recipientMobilePlaceholder')}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono transition-colors outline-none ${
                    phone && !phoneValidation.isValid
                      ? 'border-red-400 bg-red-50/50 text-red-900'
                      : 'border-slate-300 bg-slate-50 text-slate-900 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-200'
                  }`}
                />
              </div>
              <div className="mt-1 text-xs">
                {phoneValidation.isValid ? (
                  <span className="text-emerald-600 font-medium flex items-center gap-1">
                    ✓ Valid E.164: {phoneValidation.formattedDisplay}
                  </span>
                ) : phone ? (
                  <span className="text-red-600 font-medium">
                    ⚠ {phoneValidation.error}
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Include country code if international (e.g. 010... defaults to +20 Egypt)
                  </span>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">{t('dispatch.messageLanguage')}</label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setLanguage('bilingual')}
                  className={`py-2 px-3 text-xs font-medium rounded-xl border transition-all ${
                    language === 'bilingual'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >{t('dispatch.bilingual')}</button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`py-2 px-3 text-xs font-medium rounded-xl border transition-all ${
                    language === 'en'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >{t('dispatch.englishOnly')}</button>
                <button
                  type="button"
                  onClick={() => setLanguage('ar')}
                  className={`py-2 px-3 text-xs font-medium rounded-xl border transition-all ${
                    language === 'ar'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 font-bold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  العربية فقط
                </button>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{t('dispatch.languageDisclaimer')}</p>
            </div>
          </div>

          {/* Optional Clinical Remarks Checkbox (ISO 15189 strictly controlled) */}
          {interpretation && (interpretation.status === 'FINAL_SIGNED' || interpretation.status === 'AMENDED') && (
            <div className="p-3.5 bg-indigo-50/80 rounded-xl border border-indigo-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <input
                  type="checkbox"
                  id="include-clin-interp"
                  checked={includeInterpretation}
                  onChange={(e) => setIncludeInterpretation(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-indigo-300 cursor-pointer"
                />
                <label htmlFor="include-clin-interp" className="text-xs font-semibold text-indigo-950 cursor-pointer">
                  {t('interpretations.includeInWhatsApp') || 'Include finalized clinical remarks in patient message'}
                  <span className="block text-[10px] font-normal text-indigo-700">
                    ISO 15189:2022 §5.3.3 • Authorized by {interpretation.latest_version?.signed_by_name || 'Consultant'} (v{interpretation.current_version})
                  </span>
                </label>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-100 text-emerald-800 uppercase">
                ✓ {interpretation.status}
              </span>
            </div>
          )}

          {/* Clinical Summary & Patient Card */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between text-xs gap-3">
            <div>
              <span className="text-slate-500 block">Patient</span>
              <span className="font-bold text-slate-800 text-sm">
                {patientNameEn || patientNameAr || patientId}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">{t('dispatch.patientId')}</span>
              <span className="font-mono font-medium text-slate-700">
                {patientId}
              </span>
            </div>
            {orderId && (
              <div>
                <span className="text-slate-500 block">Order</span>
                <span className="font-mono font-medium text-slate-700">
                  {orderId}
                </span>
              </div>
            )}
            <div>
              <span className="text-slate-500 block">{t('dispatch.testsInSummary')}</span>
              <span className="font-bold text-emerald-600">
                {results.length} Test{results.length !== 1 ? 's' : ''}
              </span>
            </div>
          </div>

          {/* WhatsApp Chat Preview Bubble */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>{t('dispatch.whatsappLivePreview')}</label>
              <button
                type="button"
                onClick={handleCopy}
                className="text-xs text-slate-500 hover:text-emerald-600 font-medium flex items-center gap-1 transition-colors"
              >
                {copied ? (
                  <span className="text-emerald-600 font-bold">✓ Copied!</span>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>{t('dispatch.copyText')}</>
                )}
              </button>
            </div>
            
            <div className="bg-[#efeae2] p-4 rounded-2xl border border-slate-300 shadow-inner">
              <div className="bg-white p-4 rounded-2xl rounded-tl-sm shadow-sm max-w-lg text-slate-800 text-xs font-sans whitespace-pre-wrap leading-relaxed border-l-4 border-emerald-500">
                {messageText}
                <div className="text-[10px] text-slate-400 text-right mt-2 flex items-center justify-end gap-1">
                  <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  <span className="text-emerald-500">✓✓</span>
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors"
          >{t('common.cancel')}</button>
          
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleCopy}
              className="px-4 py-2 text-sm font-medium border border-slate-300 text-slate-700 hover:bg-white rounded-xl transition-colors shadow-sm"
            >
              {copied ? 'Copied!' : 'Copy Summary'}
            </button>
            <button
              type="button"
              onClick={handleSend}
              disabled={isSending || !phoneValidation.isValid}
              className="flex items-center gap-2 px-5 py-2 text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-all shadow-md shadow-emerald-600/20 active:scale-95"
            >
              <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.711 2.598 2.664-.699c.971.532 1.772.822 2.796.822 3.18 0 5.766-2.587 5.766-5.767.001-3.181-2.585-5.767-5.766-5.767zm7.502 5.766c-.001 4.137-3.364 7.503-7.502 7.503-1.309 0-2.531-.341-3.593-.938l-4.438 1.164 1.185-4.331c-.694-1.125-1.09-2.454-1.09-3.898 0-4.138 3.364-7.503 7.503-7.503 4.137 0 7.501 3.365 7.501 7.503z" />
              </svg>
              {isSending ? 'Dispatching...' : 'Dispatch to WhatsApp'}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};

export default WhatsAppShareModal;
