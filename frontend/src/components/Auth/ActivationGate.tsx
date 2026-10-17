import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  KeyRound,
  Cpu,
  Copy,
  Check,
  MessageSquare,
  Phone,
  Sparkles,
  Building,
  RefreshCw,
  ExternalLink,
  Lock,
  Award
} from 'lucide-react';
import { getLicenseInfo, activateLicense, type LicenseData } from '../../services/system';
import { useLocale } from '../../context/LocaleContext';

interface ActivationGateProps {
  children: React.ReactNode;
}

export const ActivationGate: React.FC<ActivationGateProps> = ({ children }) => {
  const { locale } = useLocale();
  const isAr = locale === 'ar';

  const [license, setLicense] = useState<LicenseData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [activationKey, setActivationKey] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedHwid, setCopiedHwid] = useState<boolean>(false);

  const fetchLicense = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const data = await getLicenseInfo();
      setLicense(data);
    } catch (err: unknown) {
      console.error('[ActivationGate] Failed to fetch license status', err);
      // Fallback object to show screen and allow activation
      setLicense({
        product: 'ISIS-LAB',
        license_id: '',
        edition: 'COMMERCIAL',
        customer_id: '',
        customer_name: '',
        issued_at: 0,
        maintenance_end: 0,
        max_workstations: 1,
        device_id: '',
        features: [],
        status: 'NO_LICENSE',
        status_message: isAr
          ? 'لم يتم العثور على ترخيص صالح للنظام. يلزم تفعيل النظام للمتابعة.'
          : 'No valid license found. Workstation activation is required to continue.',
        is_valid: false,
        perpetual: true,
        developer: {
          name: 'Kamal Ashour',
          company: 'ISIS Lab maintainers',
          phone: '[removed]',
          whatsapp: '[removed]',
          website: 'https://github.com/KamalAsh0ur/isislab'
        }
      });
    } finally {
      setLoading(false);
    }
  }, [isAr]);

  useEffect(() => {
    fetchLicense();
  }, [fetchLicense]);

  const handleCopyHwid = () => {
    if (!license?.hwid) return;
    navigator.clipboard.writeText(license.hwid);
    setCopiedHwid(true);
    setTimeout(() => setCopiedHwid(false), 2500);
  };

  const handlePasteKey = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setActivationKey(text.trim());
      }
    } catch {
      // Clipboard read denied, user can paste normally
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = activationKey.trim();
    if (!trimmed) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال كود التفعيل أو مفتاح الترخيص المستلم من المطور.'
          : 'Please enter the activation key received from the developer.'
      );
      return;
    }

    try {
      setSubmitting(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      const res = await activateLicense(trimmed);
      setSuccessMsg(
        isAr
          ? 'تم تفعيل ISIS Lab بنجاح! جاري فتح النظام...'
          : 'ISIS Lab activated successfully! Unlocking system...'
      );
      setLicense(res.license);
      setTimeout(() => {
        // Trigger a fresh state update
        fetchLicense();
      }, 1200);
    } catch (err: unknown) {
      const resp = (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error;
      const message = resp?.message || (err instanceof Error ? err.message : String(err));
      setErrorMsg(
        isAr
          ? `فشل التفعيل: ${message}`
          : `Activation failed: ${message}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  // If loading license status initially
  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-6 text-white">
        <div className="relative flex items-center justify-center mb-6">
          <div className="w-16 h-16 border-4 border-teal-500/20 border-t-teal-500 rounded-full animate-spin" />
          <Lock className="w-6 h-6 text-teal-400 absolute" />
        </div>
        <p className="text-slate-400 text-sm tracking-wide animate-pulse">
          {isAr ? 'جاري التحقق من أمان وترخيص النظام...' : 'Verifying workstation cryptographic license...'}
        </p>
      </div>
    );
  }

  // If system is already activated and valid, render application normally
  if (license?.is_valid) {
    return <>{children}</>;
  }

  // Workstation Hardware ID fallback
  const hwid = license?.hwid || 'ISIS-HWID-STANDALONE';
  const whatsappText = encodeURIComponent(
    isAr
      ? `السلام عليكم م/ كمال عاشور (ISIS Lab maintainers)،\nأرغب في الحصول على كود تفعيل نظام ISIS Lab LIMS.\nكود الجهاز التعريفي (Machine Code):\n${hwid}`
      : `Hello Eng. Kamal Ashour (ISIS Lab maintainers),\nI would like to request an activation key for ISIS Lab LIMS.\nMachine Code:\n${hwid}`
  );
  const whatsappUrl = `https://wa.me/2[removed]?text=${whatsappText}`;

  return (
    <div
      dir={isAr ? 'rtl' : 'ltr'}
      className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 flex flex-col items-center justify-center p-4 sm:p-6 text-slate-100 font-sans selection:bg-teal-500 selection:text-white"
    >
      {/* Background radial glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-3xl bg-slate-900/90 border border-slate-800/80 backdrop-blur-2xl rounded-2xl shadow-2xl overflow-hidden z-10 transition-all duration-300">
        {/* Top Header Banner */}
        <div className="px-6 py-6 border-b border-slate-800/80 bg-gradient-to-r from-slate-900 via-teal-950/40 to-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-13 h-13 rounded-xl bg-gradient-to-br from-teal-500 to-cyan-600 flex items-center justify-center shadow-lg shadow-teal-500/20 text-white font-black text-xl">
              ISIS
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-white tracking-tight">
                  ISIS Lab <span className="text-teal-400 font-normal text-sm">LIMS</span>
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <ShieldAlert className="w-3 h-3 animate-pulse" />
                  {isAr ? 'تفعيل النظام مطلوب' : 'Activation Required'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                ISO 15189:2022 Compliant Laboratory Information Management System
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400 sm:text-right">
            <Award className="w-4 h-4 text-teal-400 shrink-0" />
            <div>
              <span className="block font-medium text-slate-200">ISIS Lab maintainers</span>
              <span className="text-[11px] text-slate-400">Kamal Ashour ([removed])</span>
            </div>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Explanation Banner */}
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-start gap-3 text-amber-200 text-sm">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-amber-300">
                {isAr
                  ? 'هذه النسخة غير مفعلة على هذا الجهاز'
                  : 'This workstation is currently not activated'}
              </p>
              <p className="text-xs text-amber-200/80 mt-1 leading-relaxed">
                {isAr
                  ? 'لتأمين وحماية البيانات الطبية وتفعيل التراخيص الدائمة أو التجريبية، يرجى نسخ كود الجهاز التعريفي أدناه وإرساله للمطور المعتمد للحصول على مفتاح التفعيل المعتمد.'
                  : 'To ensure clinical data security and activate your permanent or trial license, please copy your workstation machine code below and send it to the developer to receive your activation key.'}
              </p>
            </div>
          </div>

          {/* Machine HWID Box */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
              <span className="flex items-center gap-1.5 text-teal-400">
                <Cpu className="w-4 h-4" />
                {isAr ? 'كود الجهاز التعريفي (بصمة العتاد)' : 'Workstation Hardware Machine Code (HWID)'}
              </span>
              <span className="text-[11px] text-slate-500">
                {isAr ? 'ارسل هذا الكود للمطور' : 'Send this code to developer'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 font-mono text-sm sm:text-base font-bold bg-slate-900 border border-slate-700/80 rounded-lg px-4 py-2.5 text-cyan-300 tracking-wider overflow-x-auto select-all">
                {hwid}
              </div>
              <button
                type="button"
                onClick={handleCopyHwid}
                className="px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-500 active:scale-95 text-white font-medium text-xs sm:text-sm flex items-center gap-1.5 transition-all shadow-md shadow-teal-600/20 cursor-pointer"
                title={isAr ? 'نسخ الكود' : 'Copy Code'}
              >
                {copiedHwid ? (
                  <>
                    <Check className="w-4 h-4 text-teal-200" />
                    <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>{isAr ? 'نسخ الكود' : 'Copy Code'}</span>
                  </>
                )}
              </button>
            </div>

            {/* Quick Contact Developer Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/30 text-[#25D366] text-xs font-semibold transition-all hover:scale-[1.02] cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{isAr ? 'إرسال عبر واتساب (Kamal Ashour)' : 'Send via WhatsApp ([removed])'}</span>
              </a>

              <a
                href="tel:[removed]"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium transition-all cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5 text-cyan-400" />
                <span>{isAr ? 'اتصال بالمطور ([removed])' : 'Call Developer ([removed])'}</span>
              </a>

              <a
                href="https://github.com/KamalAsh0ur/isislab"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-slate-400 hover:text-slate-200 text-xs transition-colors ms-auto cursor-pointer"
              >
                <Building className="w-3.5 h-3.5 text-teal-400" />
                <span>ISIS Lab maintainers</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {/* Activation Form */}
          <form onSubmit={handleActivate} className="space-y-4">
            <div className="flex items-center justify-between">
              <label htmlFor="activationKeyInput" className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-teal-400" />
                {isAr ? 'مفتاح التفعيل (Activation Key / License)' : 'Activation Key / License String'}
              </label>
              <button
                type="button"
                onClick={handlePasteKey}
                className="text-xs text-teal-400 hover:text-teal-300 underline underline-offset-2 flex items-center gap-1 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                {isAr ? 'لصق من الحافظة' : 'Paste from clipboard'}
              </button>
            </div>

            <textarea
              id="activationKeyInput"
              rows={4}
              value={activationKey}
              onChange={(e) => setActivationKey(e.target.value)}
              placeholder={
                isAr
                  ? 'الصق مفتاح التفعيل هنا (مثل: ISIS-ACT-... أو نص الترخيص المشفر)...'
                  : 'Paste your activation key here (e.g. ISIS-ACT-... or cryptographic license block)...'
              }
              className="w-full bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 text-xs sm:text-sm font-mono text-cyan-200 placeholder-slate-600 focus:outline-none focus:ring-2 focus:ring-teal-500/50 focus:border-teal-500 transition-all resize-y"
              required
            />

            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-xs flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-lg bg-teal-500/15 border border-teal-500/30 text-teal-200 text-xs flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-teal-400 shrink-0" />
                <span className="font-semibold">{successMsg}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                <span>
                  {isAr
                    ? 'التفعيل الحالي دائم مدى الحياة (Lifetime) وقابل للتجديد والتحديث'
                    : 'Standard activation is Lifetime Perpetual, extensible for trial & updates'}
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={fetchLicense}
                  disabled={loading || submitting}
                  className="px-3.5 py-2.5 rounded-xl border border-slate-700 bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
                  title={isAr ? 'تحديث الحالة' : 'Refresh Status'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span>{isAr ? 'تحديث' : 'Refresh'}</span>
                </button>

                <button
                  type="submit"
                  disabled={submitting || !activationKey.trim()}
                  className="flex-1 sm:flex-none px-6 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-cyan-600 hover:from-teal-400 hover:to-cyan-500 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-teal-500/25 active:scale-95 disabled:opacity-50 disabled:pointer-events-none transition-all cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                      <span>{isAr ? 'جاري التحقق والتفعيل...' : 'Activating...'}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>{isAr ? 'تفعيل ISIS Lab الآن' : 'Activate ISIS Lab Now'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-950/70 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-500 gap-2">
          <span>
            {isAr
              ? 'تطوير وتشغيل: ISIS Lab maintainers — جميع الحقوق محفوظة © 2026'
              : 'Developed & Powered by ISIS Lab maintainers — All Rights Reserved © 2026'}
          </span>
          <div className="flex items-center gap-3">
            <span>{isAr ? 'المهندس: كمال عاشور' : 'Developer: Kamal Ashour'}</span>
            <span>•</span>
            <span className="font-mono text-slate-400">[removed]</span>
          </div>
        </div>
      </div>
    </div>
  );
};
