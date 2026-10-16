import React, { useState, useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom';
import { getInterpretationTemplates } from '../../services/interpretations';
import type { InterpretationTemplate } from '../../types/interpretation';
import { useTranslation } from '../../i18n';
import { Button } from '../common/Button';

interface TemplatePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTemplate: (template: InterpretationTemplate) => void;
  disciplineFilter?: string;
}

const DISCIPLINES = [
  { key: 'ALL', icon: '🌐', labelEn: 'All Macros', labelAr: 'جميع القوالب' },
  { key: 'Hematology', icon: '🩸', labelEn: 'Hematology', labelAr: 'أمراض الدم' },
  { key: 'Biochemistry', icon: '🧪', labelEn: 'Biochemistry', labelAr: 'الكيمياء الحيوية' },
  { key: 'Lipidology', icon: '🫀', labelEn: 'Lipidology & Cardiac', labelAr: 'الدهون والقلب' },
  { key: 'Endocrinology', icon: '🧬', labelEn: 'Endocrinology', labelAr: 'الغدد والهرمونات' },
  { key: 'Urinalysis', icon: '🔬', labelEn: 'Urinalysis', labelAr: 'تحاليل البول' },
];

export const TemplatePickerModal: React.FC<TemplatePickerModalProps> = ({
  isOpen,
  onClose,
  onSelectTemplate,
  disciplineFilter,
}) => {
  const { t, isRTL } = useTranslation();
  const [templates, setTemplates] = useState<InterpretationTemplate[]>([]);
  const [selectedDiscipline, setSelectedDiscipline] = useState<string>(disciplineFilter || 'ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const fetchTemplates = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await getInterpretationTemplates(
          selectedDiscipline === 'ALL' ? undefined : selectedDiscipline
        );
        setTemplates(data);
      } catch (err: any) {
        setError(err.message || 'Failed to load clinical macro templates.');
      } finally {
        setLoading(false);
      }
    };
    fetchTemplates();
  }, [isOpen, selectedDiscipline]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return templates;
    return templates.filter((tpl) => {
      return (
        tpl.code.toLowerCase().includes(q) ||
        tpl.title_en.toLowerCase().includes(q) ||
        (tpl.title_ar && tpl.title_ar.toLowerCase().includes(q)) ||
        tpl.template_en.toLowerCase().includes(q) ||
        (tpl.template_ar && tpl.template_ar.toLowerCase().includes(q)) ||
        (tpl.applicable_tests && tpl.applicable_tests.toLowerCase().includes(q)) ||
        (tpl.clinical_reference && tpl.clinical_reference.toLowerCase().includes(q))
      );
    });
  }, [templates, searchQuery]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-3 sm:p-6 animate-fade-in"
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col w-full max-w-5xl h-[90vh] max-h-[820px] overflow-hidden"
        dir={isRTL ? 'rtl' : 'ltr'}
      >
        {/* Sticky Clean Light Header */}
        <div className="px-6 py-4 bg-white border-b border-slate-200 text-slate-900 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-2xl shadow-xs text-indigo-600">
              📚
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-slate-900 tracking-tight">
                  {isRTL ? 'مكتبة القوالب السريرية الاسترشادية' : 'Evidence-Based Clinical Macro Library'}
                </h2>
                <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">
                  ISO 15189:2022
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {isRTL
                  ? 'قوالب تشخيصية معتمدة وفق المعايير السريرية الدولية (WHO, ADA, KDIGO, ESC/EAS)'
                  : 'Peer-reviewed diagnostic phrases aligned with international guidelines (WHO, ADA, KDIGO, ESC)'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-all focus:outline-none cursor-pointer"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {/* Toolbar: Discipline Filter Pills + Search */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col md:flex-row gap-3 items-center justify-between shrink-0">
          {/* Discipline Badges */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 scrollbar-none">
            {DISCIPLINES.map((d) => (
              <button
                key={d.key}
                onClick={() => setSelectedDiscipline(d.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-xl transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                  selectedDiscipline === d.key
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>{d.icon}</span>
                <span>{isRTL ? d.labelAr : d.labelEn}</span>
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative w-full md:w-80 shrink-0">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isRTL ? 'بحث بالاسم، الكود، التحليل، المرجع...' : 'Search by name, test code, guideline...'}
              className="w-full pl-9 pr-8 py-2 text-xs bg-white text-slate-800 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all shadow-2xs"
            />
            <span className="absolute left-3 top-2.5 text-slate-400 text-xs">🔍</span>
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Template List Container */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50/60">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500">
              <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3"></div>
              <p className="text-xs font-semibold tracking-wide uppercase">
                {isRTL ? 'جاري تحميل القوالب المعتمدة...' : 'Loading verified clinical templates...'}
              </p>
            </div>
          ) : error ? (
            <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-red-700 text-xs flex items-center gap-3">
              <span className="text-lg">⚠️</span>
              <p className="font-medium">{error}</p>
            </div>
          ) : filteredTemplates.length === 0 ? (
            <div className="text-center py-16 bg-white rounded-2xl border border-dashed border-slate-300 p-8">
              <span className="text-4xl block mb-2">🔍</span>
              <p className="text-sm font-semibold text-slate-700">
                {isRTL ? 'لم يتم العثور على قوالب سريرية مطابقة.' : 'No matching clinical macros found.'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {isRTL ? 'جرب البحث بكلمة مختلفة أو اختر تخصصاً آخر.' : 'Try adjusting your search criteria or discipline filter.'}
              </p>
            </div>
          ) : (
            filteredTemplates.map((tpl) => (
              <div
                key={tpl.id}
                className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 hover:border-indigo-400 shadow-xs hover:shadow transition-all group"
              >
                {/* Header row: Codes + Insert Button */}
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3 pb-3 border-b border-slate-100">
                  <div className="flex-1 min-w-[240px]">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="font-mono text-[11px] font-bold text-indigo-700 bg-indigo-50 px-2.5 py-0.5 rounded-lg border border-indigo-200">
                        {tpl.code}
                      </span>
                      <span className="text-[11px] px-2.5 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-medium">
                        {tpl.discipline}
                      </span>
                      <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-emerald-50 text-emerald-800 border border-emerald-200">
                        ✓ {tpl.status}
                      </span>
                      {tpl.applicable_tests && (
                        <span className="font-mono text-[10px] bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                          {tpl.applicable_tests}
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base leading-snug">
                      {tpl.title_en}
                      {tpl.title_ar ? (
                        <span className="text-slate-500 font-normal mr-2 ml-2">
                          / {tpl.title_ar}
                        </span>
                      ) : null}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onSelectTemplate(tpl);
                      onClose();
                    }}
                    className="px-3.5 py-2 text-xs font-bold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs hover:shadow transition-all group-hover:scale-102 flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <span>{isRTL ? 'إدراج القالب ↵' : 'Insert Macro ↵'}</span>
                  </button>
                </div>

                {/* Bilingual Text Display Columns */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs mb-3">
                  {/* English Column */}
                  <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/80" dir="ltr">
                    <div className="flex items-center gap-1.5 font-bold text-slate-700 mb-1.5">
                      <span>🇬🇧</span>
                      <span>Clinical Diagnostic Remark:</span>
                    </div>
                    <p className="text-slate-800 leading-relaxed font-sans">
                      {tpl.template_en}
                    </p>
                    {tpl.recommendations_en && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200 text-indigo-900 font-medium">
                        <span className="text-slate-500 font-bold">Recommendations:</span>{' '}
                        {tpl.recommendations_en}
                      </div>
                    )}
                  </div>

                  {/* Arabic Column */}
                  <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200/80" dir="rtl">
                    <div className="flex items-center gap-1.5 font-bold text-slate-700 mb-1.5">
                      <span>🇸🇦</span>
                      <span>التعليق السريري التشخيصي:</span>
                    </div>
                    <p className="text-slate-800 leading-relaxed font-sans">
                      {tpl.template_ar}
                    </p>
                    {tpl.recommendations_ar && (
                      <div className="mt-2.5 pt-2 border-t border-slate-200 text-indigo-900 font-medium">
                        <span className="text-slate-500 font-bold">التوصيات الطبية:</span>{' '}
                        {tpl.recommendations_ar}
                      </div>
                    )}
                  </div>
                </div>

                {/* Clinical Governance Footnote */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-4">
                    {tpl.clinical_reference && (
                      <span className="flex items-center gap-1 font-medium text-slate-700">
                        📖 <span className="text-slate-400">Guideline:</span> {tpl.clinical_reference}
                      </span>
                    )}
                    {tpl.reviewed_by_clinician && (
                      <span className="flex items-center gap-1 text-slate-600">
                        🩺 <span className="text-slate-400">Reviewer:</span> {tpl.reviewed_by_clinician}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    Version {tpl.version || 1} • ISO 15189:2022 §7.4.1.2
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>
              {isRTL
                ? `${filteredTemplates.length} قالب سريري معتمد متوفر للاستخدام الفوري`
                : `${filteredTemplates.length} validated clinical macros available for immediate insertion`}
            </span>
          </div>
          <Button variant="secondary" size="sm" onClick={onClose}>
            {isRTL ? 'إغلاق النافذة' : 'Close Library'}
          </Button>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};
