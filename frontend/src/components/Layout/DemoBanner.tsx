import React, { useState } from 'react';
import { isDemoMode, resetDemoDB } from '../../services/demoAdapter';
import { useTranslation } from '../../i18n';
import { RotateCcw, MessageCircle, X } from 'lucide-react';

export const DemoBanner: React.FC = () => {
  const [visible, setVisible] = useState(true);
  const { locale, isRTL } = useTranslation();
  const isArabic = locale === 'ar' || isRTL;

  if (!isDemoMode() || !visible) {
    return null;
  }

  const handleReset = () => {
    if (
      window.confirm(
        isArabic
          ? 'هل تريد استعادة البيانات النموذجية الافتراضية للنظام التجريبي؟'
          : 'Reset demo database to fresh sample records?'
      )
    ) {
      resetDemoDB();
      window.location.reload();
    }
  };

  return (
    <aside
      aria-label="Demo environment notification"
      className="relative z-30 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-slate-100 border-b border-indigo-500/20 shadow-md transition-all duration-300"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      {/* Top subtle cyan accent line */}
      <div className="h-[2px] w-full bg-gradient-to-r from-cyan-500 via-indigo-400 to-purple-500 opacity-80" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Left / Start: Live Badge & Message */}
        <div className="flex items-center gap-3 flex-1 min-w-[280px]">
          {/* Pulsing Live Badge */}
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/30 text-cyan-300 font-bold text-[11px] tracking-wide shrink-0 shadow-xs">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
            </span>
            <span>{isArabic ? 'عرض سحابي تفاعلي' : 'Interactive Cloud Demo'}</span>
          </div>

          {/* Description */}
          <div className="text-xs sm:text-[13px] text-slate-200 leading-normal">
            <span className="font-semibold text-white">
              {isArabic ? 'أنت تتصفح بيئة العرض السحابية' : 'You are exploring the live showcase'}
            </span>
            <span className="text-slate-400 mx-1.5 hidden sm:inline">•</span>
            <span className="text-slate-300 hidden md:inline">
              {isArabic
                ? 'النظام الفعلي يعمل 100% بدون إنترنت داخل شبكة المختبر (ISO 15189).'
                : 'Production ISIS Lab operates 100% offline inside the clinical laboratory.'}
            </span>
          </div>
        </div>

        {/* Right / End: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <a
            href="https://wa.me/200000000000?text=Hello%20Kamal,%20I%20am%20interested%20in%20ISIS%20Lab%20LIMS"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-medium rounded-lg shadow-sm shadow-emerald-950/30 hover:shadow-md hover:scale-[1.02] active:scale-[0.98] transition-all duration-150 text-xs"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>{isArabic ? 'تواصل مع المطور' : 'Contact Developer'}</span>
          </a>

          <button
            onClick={handleReset}
            title={isArabic ? 'إعادة ضبط البيانات النموذجية' : 'Reset sample data'}
            className="group inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white/10 hover:bg-white/15 border border-white/10 text-slate-200 hover:text-white rounded-lg transition-all duration-150 text-xs font-medium"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-300 group-hover:rotate-180 transition-transform" />
            <span>{isArabic ? 'إعادة ضبط' : 'Reset Data'}</span>
          </button>

          <button
            onClick={() => setVisible(false)}
            className="p-1.5 text-slate-400 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
            title={isArabic ? 'إخفاء الإشعار' : 'Dismiss notice'}
            aria-label={isArabic ? 'إخفاء' : 'Dismiss'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default DemoBanner;
