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
  ExternalLink,
  Lock,
  Globe,
  Database,
  Printer,
  Activity,
  Share2,
  Sun,
  Moon,
  ClipboardPaste
} from 'lucide-react';
import { getLicenseInfo, activateLicense, type LicenseData } from '../../services/system';
import { useLocale } from '../../context/LocaleContext';
import { useTheme } from '../../context/ThemeContext';

interface ActivationGateProps {
  children: React.ReactNode;
}

export const ActivationGate: React.FC<ActivationGateProps> = ({ children }) => {
  const { locale, switchLocale } = useLocale();
  const { isDarkMode, toggleDarkMode } = useTheme();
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
        hwid: 'ISIS-HWID-STANDALONE',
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
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 text-slate-800 dark:text-white font-sans">
        <div className="relative flex items-center justify-center mb-6">
          <div className="w-16 h-16 border-4 border-blue-500/20 border-t-blue-600 rounded-full animate-spin" />
          <Lock className="w-6 h-6 text-blue-600 absolute" />
        </div>
        <p className="text-slate-500 dark:text-slate-400 text-sm tracking-wide animate-pulse">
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
      className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-600 selection:text-white relative overflow-x-hidden flex flex-col justify-between transition-colors duration-200"
    >
      {/* Background Subtle Gradient Accents */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute -top-32 -left-32 w-[34rem] h-[34rem] bg-blue-100/60 dark:bg-blue-600/10 rounded-full blur-[110px]" />
        <div className="absolute top-1/3 -right-32 w-[30rem] h-[30rem] bg-indigo-100/60 dark:bg-teal-500/10 rounded-full blur-[120px]" />
      </div>

      {/* Top Header Bar */}
      <header className="relative z-10 w-full px-4 sm:px-8 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/80 backdrop-blur-md flex items-center justify-between shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-mono text-[11px] tracking-wide">ISO 15189:2022</span>
            <span className="text-emerald-300 dark:text-emerald-500/50">|</span>
            <span>{isAr ? 'نظام طبي معتمد' : 'Clinical Assurance'}</span>
          </div>
          <span className="hidden md:inline-block text-xs text-slate-500 dark:text-slate-400">
            {isAr ? 'محطة تشخيصية غير متصلة بالسحاب (100% Offline Workstation)' : 'Offline Local Workstation Architecture'}
          </span>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {/* Dark / Light Mode Switcher */}
          <button
            type="button"
            onClick={toggleDarkMode}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors shadow-2xs"
            title={isDarkMode ? 'Switch to Light Mode' : 'التحويل للوضع الليلي'}
            aria-label="Toggle Dark Mode"
          >
            {isDarkMode ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-indigo-600" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          {/* Language Switcher */}
          <button
            type="button"
            onClick={() => switchLocale(isAr ? 'en' : 'ar')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors shadow-2xs"
            title={isAr ? 'Switch to English' : 'التحويل إلى العربية'}
          >
            <Globe className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
            <span>{isAr ? 'English' : 'العربية'}</span>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        
        {/* LEFT COLUMN: ISIS Lab Identity & Developer Card */}
        <section className="lg:col-span-5 space-y-6">
          {/* Brand Card */}
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 shadow-xl relative overflow-hidden">
            <div className="p-3 bg-slate-50 dark:bg-slate-800 rounded-2xl border border-slate-100 dark:border-slate-700 inline-block mb-4 shadow-xs">
              <img
                src="/assets/logo.png"
                alt="ISIS Lab - Laboratory Information System"
                className="h-12 sm:h-14 w-auto object-contain"
              />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <span>ISIS Lab</span>
                <span className="text-blue-600 dark:text-cyan-400 font-extrabold text-xs sm:text-sm px-2 py-0.5 rounded-lg bg-blue-50 dark:bg-cyan-950/70 border border-blue-200 dark:border-cyan-800/50">
                  LIMS v1.1.0
                </span>
              </h1>
              <p className="text-sm font-semibold text-blue-700 dark:text-cyan-300">
                {isAr ? 'تبسيط إدارة المعامل • تمكين الرعاية الصحية' : 'Simplifying Labs. Empowering Care.'}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300/80 leading-relaxed pt-1">
                {isAr
                  ? 'معامل أذكى لغدٍ أكثر صحة — نظام متكامل لإدارة المختبرات الطبية والتحاليل التشخيصية وفق أعلى معايير الجودة العالمية ISO 15189.'
                  : 'Smarter Labs, Healthier Tomorrows — A complete, high-reliability Laboratory Information Management System engineered for modern diagnostic accuracy.'}
              </p>
            </div>

            {/* 4 Pillars */}
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5">
                <Database className="w-4 h-4 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-bold text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs">
                    {isAr ? 'سيادة البيانات' : 'Local Sovereignty'}
                  </h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {isAr ? 'قاعدة بيانات محلية 100% بدون سحابة' : '100% offline MinGW SQLite'}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5">
                <Printer className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-bold text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs">
                    {isAr ? 'ربط الأجهزة المباشر' : 'Hardware Integration'}
                  </h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {isAr ? 'طباعة باركود وربط أجهزة RS232' : 'Thermal labels & analyzers'}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-bold text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs">
                    {isAr ? 'مسار تدقيق غير قابل للتلاعب' : 'Audit Integrity'}
                  </h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {isAr ? 'سجلات مشفرة ISO 15189' : 'Cryptographic audit trails'}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5">
                <Share2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-bold text-slate-800 dark:text-slate-200 text-[11px] sm:text-xs">
                    {isAr ? 'شبكة المعامل B2B' : 'B2B Lab Network'}
                  </h2>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                    {isAr ? 'ربط الفروع والزيارات المنزلية' : 'Outsourced tests & visits'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* ISIS Lab maintainers Developer Card */}
          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 shadow-lg space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/logo.png"
                  alt="ISIS Lab maintainers Logo"
                  className="w-10 h-10 object-contain rounded-lg p-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  onError={(e) => {
                    (e.target as HTMLElement).style.display = 'none';
                  }}
                />
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    ISIS Lab maintainers
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    "Simplifying Labs. Empowering Care."
                  </p>
                </div>
              </div>
              <a
                href="https://github.com/KamalAsh0ur/isislab"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-blue-600 dark:text-cyan-400 hover:underline flex items-center gap-1 font-medium"
              >
                <span>Portal</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-2">
              <div className="flex justify-between items-center py-1">
                <span className="text-slate-400">Owner & Developer:</span>
                <span className="font-bold text-slate-900 dark:text-white">Eng. Kamal Ashour</span>
              </div>
              <div className="flex justify-between items-center py-1">
                <span className="text-slate-400">Direct Support:</span>
                <a
                  href="tel:[removed]"
                  className="font-mono font-semibold text-blue-600 dark:text-cyan-400 hover:underline"
                >
                  +20 155 224 0893
                </a>
              </div>
            </div>

            {/* Quick Contact Action Buttons */}
            <div className="grid grid-cols-2 gap-2 pt-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs transition-colors shadow-xs"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
              <a
                href="tel:[removed]"
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-white font-medium text-xs transition-colors border border-slate-200 dark:border-slate-700"
              >
                <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
                <span>Call Phone</span>
              </a>
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Activation Gateway Box (7 Cols) */}
        <section className="lg:col-span-7 space-y-6">
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-6 sm:p-8 shadow-xl relative space-y-6">
            
            {/* Header Alert */}
            <div className="flex items-start gap-3.5 p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs">
              <ShieldAlert className="w-5 h-5 flex-shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div>
                <h4 className="font-bold text-sm text-amber-950 dark:text-amber-100 mb-0.5">
                  {isAr ? 'تأكيد تفعيل المحطة التشخيصية' : 'Workstation Activation Required'}
                </h4>
                <p className="leading-relaxed text-amber-800 dark:text-amber-300/90">
                  {isAr
                    ? 'هذه النسخة تتطلب مفتاح ترخيص رقمي مرتبط بالبصمة العتادية لهذا الجهاز لضمان سلامة وسرية الفحوصات الطبية.'
                    : 'This ISIS Lab installation requires a cryptographic workstation license key linked to this machine signature for audit security.'}
                </p>
              </div>
            </div>

            {/* Hardware ID Display Box */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-blue-600 dark:text-cyan-400" />
                  <span>
                    {isAr ? 'كود الجهاز التعريفي (Hardware Signature / Machine ID)' : 'Workstation Hardware ID (HWID)'}
                  </span>
                </label>
                <span className="text-[11px] text-slate-400">Unique Machine Signature</span>
              </div>

              <div className="flex items-center gap-2 p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl">
                <span className="font-mono text-sm sm:text-base font-bold text-blue-700 dark:text-cyan-300 flex-1 px-2 select-all break-all">
                  {hwid}
                </span>
                <button
                  type="button"
                  onClick={handleCopyHwid}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer flex-shrink-0"
                  aria-label={isAr ? 'نسخ الكود' : 'Copy Code'}
                >
                  {copiedHwid ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>{isAr ? 'تم النسخ!' : 'Copied!'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>{isAr ? 'نسخ الكود' : 'Copy Code'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Activation Instructions */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {isAr ? 'خطوات التفعيل السريع:' : 'Quick Activation Steps:'}
              </div>
              <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
                <li>
                  {isAr
                    ? 'انسخ كود الجهاز التعريفي وأرسله إلى م/ كمال عاشور عبر واتساب أو الاتصال.'
                    : 'Copy the Machine Code above and send it to ISIS Lab maintainers via WhatsApp.'}
                </li>
                <li>
                  {isAr
                    ? 'ستحصل على مفتاح تفعيل رقمي فوري خاص بمختبرك.'
                    : 'Receive your verified cryptographic workstation activation key.'}
                </li>
                <li>
                  {isAr
                    ? 'الصق المفتاح في الحقل أدناه واضغط "تفعيل ISIS Lab الآن".'
                    : 'Paste the license key in the box below and click "Activate ISIS Lab Now".'}
                </li>
              </ol>
            </div>

            {/* Activation Key Submission Form */}
            <form onSubmit={handleActivate} className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {isAr ? 'مفتاح الترخيص / كود التفعيل (Activation Key)' : 'Cryptographic Activation License Key'}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={handlePasteKey}
                    className="text-xs text-blue-600 dark:text-cyan-400 hover:underline flex items-center gap-1"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>{isAr ? 'لصق من الحافظة' : 'Paste'}</span>
                  </button>
                </div>

                <textarea
                  role="textbox"
                  rows={4}
                  value={activationKey}
                  onChange={(e) => setActivationKey(e.target.value)}
                  placeholder={
                    isAr
                      ? 'الصق كود التفعيل هنا (مثال: ISIS-ACT-...)'
                      : 'Paste cryptographic activation key here (e.g. ISIS-ACT-...)'
                  }
                  className="w-full p-3 font-mono text-xs border border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-cyan-500 resize-none shadow-inner"
                />
              </div>

              {/* Error & Success Alerts */}
              {errorMsg && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 flex-shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !activationKey.trim()}
                className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 text-white font-bold text-sm transition-all shadow-md hover:shadow-lg disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-amber-300" />
                    <span>{isAr ? 'تفعيل ISIS Lab الآن' : 'Activate ISIS Lab Now'}</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative z-10 w-full py-4 px-6 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500 dark:text-slate-400 bg-white/60 dark:bg-slate-900/40 backdrop-blur-md">
        <span>© {new Date().getFullYear()} ISIS Lab Desktop — Powered by </span>
        <a
          href="https://github.com/KamalAsh0ur/isislab"
          target="_blank"
          rel="noreferrer"
          className="font-bold text-slate-700 dark:text-slate-300 hover:underline"
        >
          ISIS Lab maintainers
        </a>
        <span> • Offline Local LIMS Architecture</span>
      </footer>
    </div>
  );
};

export default ActivationGate;
