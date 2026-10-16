import React, { ReactNode, useEffect, useState } from'react';
import { useTranslation } from'../../i18n/useTranslation';

interface ReportTemplateProps {
 children: ReactNode;
 headerContent?: ReactNode;
 footerContent?: ReactNode;
 title: string;
 onPrintComplete?: () => void;
}

export const ReportTemplate: React.FC<ReportTemplateProps> = ({
 children,
 headerContent,
 footerContent,
 title,
 onPrintComplete
}) => {
 const { t } = useTranslation();

 const { direction: dir } = useTranslation();
 const [isReady, setIsReady] = useState(false);

 useEffect(() => {
 // Small delay to ensure styles and fonts are loaded before allowing print
 const timer = setTimeout(() => setIsReady(true), 500);
 return () => clearTimeout(timer);
 }, []);

 const handlePrint = () => {
 if (!isReady) return;
 window.print();
 if (onPrintComplete) {
 // Allow the print dialog to close before calling complete
 setTimeout(onPrintComplete, 1000);
 }
 };

 return (
 <div className="bg-gray-100 min-h-screen py-8 print:bg-white print:py-0 print:m-0"dir={dir}>
 {/* Print action bar (hidden in print mode) */}
 <div className="max-w-[210mm] mx-auto mb-4 flex justify-between items-center print:hidden">
 <h2 className="text-xl font-bold text-gray-800">{title}</h2>
 <div className="space-x-2 space-x-reverse">
 <button
 onClick={() => window.close()}
 className="px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300"
 >
 {t('common.cancel')}
 </button>
 <button
 onClick={handlePrint}
 disabled={!isReady}
 className="px-4 py-2 bg-navy text-white rounded hover:bg-blue disabled:opacity-50 flex items-center gap-2"
 >
 <svg className="w-5 h-5"fill="none"stroke="currentColor"viewBox="0 0 24 24">
 <path strokeLinecap="round"strokeLinejoin="round"strokeWidth="2"d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z"/>
 </svg>
 {isReady ?'Print / Save PDF': t('common.loading')}
 </button>
 </div>
 </div>

 {/* A4 Page Container */}
 <div 
 className="bg-white mx-auto shadow-2xl print:shadow-none relative"
 style={{
 width:'210mm',
 minHeight:'297mm',
 padding:'20mm',
 boxSizing:'border-box'
 }}
 >
 {/* Style tag specifically for print media */}
 <style>{`
 @media print {
 @page {
 size: A4;
 margin: 0;
 }
 body {
 -webkit-print-color-adjust: exact;
 print-color-adjust: exact;
 }
 /* Hide everything outside the template */
 body > *:not(#report-root) {
 display: none;
 }
 }
 `}</style>

 <div id="report-root"className="flex flex-col h-full">
 {/* Header */}
 <div className="border-b-2 border-gray-800 pb-4 mb-6 shrink-0">
 {headerContent || (
 <div className="flex justify-between items-start">
 <div className="flex items-center gap-3">
 <img src="/assets/logo.png"alt="ISIS lab"className="h-10 w-auto print:brightness-0"/>
 <div>
 <h1 className="text-2xl font-black text-gray-900 tracking-tight">{t('reports.clinicName')}</h1>
 <p className="text-xs text-gray-500 font-medium mt-1">{t('login.title')}</p>
 </div>
 </div>
 <div className="text-right">
 <p className="text-sm font-bold text-gray-800">{t('reports.clinicSubtitle')}</p>
 <p className="text-xs text-gray-600">123 Health Avenue, Medical District</p>
 <p className="text-xs text-gray-600">Contact: +1 234 567 890</p>
 </div>
 </div>
 )}
 </div>

 {/* Main Content */}
 <div className="flex-1">
 {children}
 </div>

 {/* Footer */}
 <div className="border-t border-gray-300 pt-4 mt-8 shrink-0 text-center text-xs text-gray-500 flex justify-between">
 {footerContent || (
 <>
 <span>{t('reports.generatedBy')}</span>
 <span>{t('reports.pageOf')}</span>
 <span>Date: {new Date().toLocaleString()}</span>
 </>
 )}
 </div>
 </div>
 </div>
 </div>
 );
};
