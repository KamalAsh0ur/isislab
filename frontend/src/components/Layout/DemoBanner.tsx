import React, { useState } from 'react';
import { isDemoMode, resetDemoDB } from '../../services/demoAdapter';
import { useTranslation } from '../../i18n';
import { Sparkles, RotateCcw, MessageCircle, X, ExternalLink } from 'lucide-react';

export const DemoBanner: React.FC = () => {
  const [visible, setVisible] = useState(true);
  const { currentLanguage } = useTranslation();
  const isArabic = currentLanguage === 'ar';

  if (!isDemoMode() || !visible) {
    return null;
  }

  const handleReset = () => {
    if (window.confirm(isArabic ? 'هل تريد استعادة البيانات النموذجية الافتراضية؟' : 'Reset demo database to fresh sample records?')) {
      resetDemoDB();
      window.location.reload();
    }
  };

  return (
    <aside
      aria-label="Demo environment notification"
      className="bg-gradient-to-r from-blue-700 via-indigo-700 to-purple-800 text-white px-4 py-2.5 shadow-md relative z-50 text-xs sm:text-sm font-medium flex flex-wrap items-center justify-between gap-3 border-b border-indigo-500/30"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      <div className="flex items-center gap-2.5 flex-1 min-w-[280px]">
        <span className="p-1.5 bg-white/15 rounded-lg shrink-0 flex items-center justify-center animate-pulse">
          <Sparkles className="w-4 h-4 text-amber-300" />
        </span>
        <div className="leading-tight">
          <span className="font-bold tracking-wide uppercase bg-amber-400/20 text-amber-200 px-2 py-0.5 rounded text-[11px] mr-2">
            {isArabic ? 'عرض تفاعلي' : 'Interactive Showcase'}
          </span>
          <span>
            {isArabic
              ? 'أنت تستخدم نسخة العرض السحابية. النظام التجاري الفعلي يعمل 100% بدون إنترنت داخل المختبر.'
              : 'You are exploring the cloud showcase. Production ISIS Lab operates 100% offline inside the clinical laboratory.'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <a
          href="https://wa.me/2[removed]?text=Hello%20Kamal,%20I%20am%20interested%20in%20ISIS%20Lab%20LIMS"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-3 py-1 bg-emerald-500 hover:bg-emerald-600 text-white font-semibold rounded-md shadow-sm transition-colors text-xs"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>{isArabic ? 'تواصل مع المطور' : 'Contact Developer'}</span>
        </a>

        <button
          onClick={handleReset}
          title={isArabic ? 'إعادة ضبط البيانات' : 'Reset sample data'}
          className="flex items-center gap-1 px-2.5 py-1 bg-white/10 hover:bg-white/20 text-white rounded-md transition-colors text-xs"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{isArabic ? 'إعادة ضبط' : 'Reset Data'}</span>
        </button>

        <button
          onClick={() => setVisible(false)}
          className="p-1 text-white/70 hover:text-white hover:bg-white/10 rounded transition-colors"
          title={isArabic ? 'إخفاء' : 'Dismiss'}
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
};

export default DemoBanner;
