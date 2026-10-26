import React, { useState, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import {
  getInterpretation,
  saveInterpretationDraft,
  signInterpretation,
  amendInterpretation,
} from '../../services/interpretations';
import { getResults } from '../../services/results';
import {
  autoGenerateClinicalInterpretation,
  type TestResultItem,
  type GeneratedInterpretation,
} from '../../utils/clinicalRuleEngine';
import type {
  ClinicalInterpretation,
  ClinicalInterpretationCategory,
  ClinicalInterpretationVersion,
  InterpretationTemplate,
} from '../../types/interpretation';
import { TemplatePickerModal } from './TemplatePickerModal';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../hooks/useToast';
import { useTranslation } from '../../i18n';
import { Button } from '../common/Button';

interface ClinicalInterpretationEditorProps {
  orderId: number | string;
  onInterpretationChange?: (interp: ClinicalInterpretation | null) => void;
  readOnly?: boolean;
}

export const ClinicalInterpretationEditor: React.FC<ClinicalInterpretationEditorProps> = ({
  orderId,
  onInterpretationChange,
  readOnly = false,
}) => {
  const { user } = useAuth();
  const toast = useToast();
  const { t, isRTL } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [signing, setSigning] = useState(false);
  const [amending, setAmending] = useState(false);
  const [isAutoGenerating, setIsAutoGenerating] = useState(false);

  const [interpretation, setInterpretation] = useState<ClinicalInterpretation | null>(null);
  const [versions, setVersions] = useState<ClinicalInterpretationVersion[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);

  // Form Fields
  const [summaryEn, setSummaryEn] = useState('');
  const [summaryAr, setSummaryAr] = useState('');
  const [recommendationsEn, setRecommendationsEn] = useState('');
  const [recommendationsAr, setRecommendationsAr] = useState('');
  const [sourceTemplateCode, setSourceTemplateCode] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ClinicalInterpretationCategory>('DIAGNOSTIC_SUMMARY');

  // Automated pattern detection metadata
  const [detectedPatterns, setDetectedPatterns] = useState<GeneratedInterpretation['detected_patterns']>([]);
  const [orderResultsCount, setOrderResultsCount] = useState<number | null>(null);

  // Active language tab for editor
  const [activeTab, setActiveTab] = useState<'bilingual' | 'en' | 'ar'>('bilingual');

  // Amendment Modal State
  const [isAmendModalOpen, setIsAmendModalOpen] = useState(false);
  const [amendmentReason, setAmendmentReason] = useState('');

  // Sign Confirmation Modal State
  const [isSignConfirmOpen, setIsSignConfirmOpen] = useState(false);

  const canSign = Boolean(user?.can_sign_clinical_reports && user?.clinical_title);
  const isFinalized = interpretation?.status === 'FINAL_SIGNED' || interpretation?.status === 'AMENDED';

  const loadData = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      // 1. Fetch Interpretation
      const res = await getInterpretation(orderId);
      setInterpretation(res.interpretation);
      setVersions(res.versions);

      if (res.interpretation && res.interpretation.latest_version) {
        const lv = res.interpretation.latest_version;
        setSummaryEn(lv.summary_text_en || '');
        setSummaryAr(lv.summary_text_ar || '');
        setRecommendationsEn(lv.recommendations_en || '');
        setRecommendationsAr(lv.recommendations_ar || '');
        setSourceTemplateCode(lv.source_template_code || '');
        setSelectedCategory(lv.category || 'DIAGNOSTIC_SUMMARY');
      } else {
        setSummaryEn('');
        setSummaryAr('');
        setRecommendationsEn('');
        setRecommendationsAr('');
        setSourceTemplateCode('');
      }

      if (onInterpretationChange) {
        onInterpretationChange(res.interpretation);
      }

      // 2. Fetch order's test results to check count and enable smart prompts
      try {
        const resResults = await getResults({ order_id: String(orderId) });
        setOrderResultsCount(resResults.results.length);
      } catch {
        // Non-blocking if results service fails
      }
    } catch (err: any) {
      console.error('Failed to load clinical interpretation:', err);
      toast.error('Failed to load clinical interpretation');
    } finally {
      setLoading(false);
    }
  }, [orderId, onInterpretationChange]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Handle template selection from Macro Library
  const handleSelectTemplate = (template: InterpretationTemplate) => {
    setSummaryEn((prev) => (prev ? `${prev}\n\n${template.template_en}` : template.template_en));
    setSummaryAr((prev) => (prev ? `${prev}\n\n${template.template_ar}` : template.template_ar));
    if (template.recommendations_en) {
      setRecommendationsEn((prev) => (prev ? `${prev}\n\n${template.recommendations_en}` : template.recommendations_en || ''));
    }
    if (template.recommendations_ar) {
      setRecommendationsAr((prev) => (prev ? `${prev}\n\n${template.recommendations_ar}` : template.recommendations_ar || ''));
    }
    setSourceTemplateCode(template.code);
    toast.success(isRTL ? `تم إدراج القالب ${template.code}` : `Inserted macro ${template.code}`);
  };

  // Automated Clinical Interpretation Generation from Order Test Results
  const handleAutoGenerate = async () => {
    if (!orderId) return;
    setIsAutoGenerating(true);
    try {
      const resResults = await getResults({ order_id: String(orderId) });
      const results: TestResultItem[] = resResults.results.map((r) => ({
        test_parameter: r.test_parameter,
        value: r.value,
        unit: r.unit,
        reference_low: r.reference_low,
        reference_high: r.reference_high,
        reference_range: r.reference_range,
        flag: r.flag,
      }));

      const gen = autoGenerateClinicalInterpretation(results);

      setSummaryEn(gen.summary_en);
      setSummaryAr(gen.summary_ar);
      setRecommendationsEn(gen.recommendations_en);
      setRecommendationsAr(gen.recommendations_ar);
      setDetectedPatterns(gen.detected_patterns);
      setSelectedCategory(gen.category);

      const count = gen.detected_patterns.length;
      toast.success(
        isRTL
          ? `تم التوليد التلقائي بنجاح (${count} نمط سريري تم تحليله)`
          : `Synthesized clinical comments from ${count} analyzed pattern(s)`
      );
    } catch (err: any) {
      console.error('Auto-generation failed:', err);
      toast.error(isRTL ? 'تعذر التوليد التلقائي بناءً على النتائج' : 'Failed to auto-generate from results');
    } finally {
      setIsAutoGenerating(false);
    }
  };

  // Save as Draft
  const handleSaveDraft = async () => {
    if (!orderId) return;
    setSaving(true);
    try {
      const res = await saveInterpretationDraft(orderId, {
        summary_text_en: summaryEn,
        summary_text_ar: summaryAr,
        recommendations_en: recommendationsEn,
        recommendations_ar: recommendationsAr,
        source_template_code: sourceTemplateCode,
        category: selectedCategory,
      });
      setInterpretation(res.interpretation);
      setVersions(res.versions);
      toast.success(isRTL ? 'تم حفظ المسودة السريرية بنجاح' : 'Clinical draft saved successfully');
      if (onInterpretationChange) onInterpretationChange(res.interpretation);
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err.message || 'Failed to save draft';
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  // Execute Official Sign & Finalize
  const handleExecuteSign = async () => {
    if (!orderId) return;
    setSigning(true);
    try {
      const res = await signInterpretation(orderId, {
        summary_text_en: summaryEn,
        summary_text_ar: summaryAr,
        recommendations_en: recommendationsEn,
        recommendations_ar: recommendationsAr,
        source_template_code: sourceTemplateCode,
        category: selectedCategory,
      });
      setInterpretation(res.interpretation);
      setVersions(res.versions);
      setIsSignConfirmOpen(false);
      toast.success(isRTL ? 'تم اعتماد وتوقيع التقرير السريري رسمياً (ISO 15189)' : 'Clinical interpretation signed and finalized (ISO 15189)');
      if (onInterpretationChange) onInterpretationChange(res.interpretation);
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err.message || 'Authorization failed';
      toast.error(msg);
    } finally {
      setSigning(false);
    }
  };

  // Execute Official Amendment
  const handleExecuteAmendment = async () => {
    if (!orderId || !amendmentReason.trim()) {
      toast.error(isRTL ? 'يرجى إدخال سبب التعديل الطبي (متطلب إلزامي)' : 'Please enter medical amendment reason');
      return;
    }
    setAmending(true);
    try {
      const res = await amendInterpretation(orderId, {
        amendment_reason: amendmentReason.trim(),
        summary_text_en: summaryEn,
        summary_text_ar: summaryAr,
        recommendations_en: recommendationsEn,
        recommendations_ar: recommendationsAr,
        source_template_code: sourceTemplateCode,
      });
      setInterpretation(res.interpretation);
      setVersions(res.versions);
      setIsAmendModalOpen(false);
      setAmendmentReason('');
      toast.success(isRTL ? 'تم إصدار التقرير السريري المعدل بنجاح' : 'Amended clinical report issued successfully');
      if (onInterpretationChange) onInterpretationChange(res.interpretation);
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err.message || 'Amendment failed';
      toast.error(msg);
    } finally {
      setAmending(false);
    }
  };

  if (loading) {
    return (
      <div className="p-10 bg-slate-50 rounded-3xl border border-slate-200 flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <span className="text-xs font-semibold uppercase tracking-wider">
          {isRTL ? 'جاري تحميل التفسير السريري والمعطيات...' : 'Loading clinical interpretations...'}
        </span>
      </div>
    );
  }

  const latestVer = interpretation?.latest_version;

  return (
    <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
      {/* Top Header Bar (Pure Light Mode) */}
      <div className="px-6 py-4 bg-white border-b border-slate-200 text-slate-900 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-2xl shadow-xs text-indigo-600">
            🩺
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-black text-base sm:text-lg text-slate-900 leading-tight">
                {isRTL ? 'التفسير السريري والملاحظات التشخيصية' : 'Clinical Interpretation & Diagnostic Comments'}
              </h3>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                ISO 15189:2022 §7.4.1.7
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {isRTL
                ? 'استشارة سريرية استرشادية لربط المعطيات المخبرية بالأعراض السريرية مع التوليد الآلي'
                : 'Diagnostic consultative remarks, automated evidence-based analysis, and follow-up guidance'}
            </p>
          </div>
        </div>

        {/* Status Badge & Version Indicator */}
        <div className="flex items-center gap-2">
          {interpretation ? (
            <span
              className={`text-xs px-3 py-1 rounded-full font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-2xs ${
                interpretation.status === 'FINAL_SIGNED'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                  : interpretation.status === 'AMENDED'
                  ? 'bg-amber-50 text-amber-700 border border-amber-300'
                  : 'bg-slate-100 text-slate-700 border border-slate-300'
              }`}
            >
              {interpretation.status === 'FINAL_SIGNED' ? '✓ ' : interpretation.status === 'AMENDED' ? '⚠️ ' : '✎ '}
              {interpretation.status} (v{interpretation.current_version})
            </span>
          ) : (
            <span className="text-xs px-3 py-1 rounded-full font-medium bg-slate-100 text-slate-600 border border-slate-200">
              {isRTL ? 'لا توجد مسودة بعد' : 'No Interpretation Yet'}
            </span>
          )}

          {versions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              className="text-xs px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors flex items-center gap-1.5 border border-slate-200 font-semibold cursor-pointer"
            >
              <span>📜</span>
              <span>{isRTL ? `السجل (${versions.length})` : `Audit Trail (${versions.length})`}</span>
            </button>
          )}
        </div>
      </div>

      {/* Signatory Banner if Finalized */}
      {isFinalized && latestVer?.signed_by_name && (
        <div className="px-6 py-2.5 bg-emerald-50/80 border-b border-emerald-200 flex flex-wrap items-center justify-between text-xs text-emerald-950 gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-base">🔏</span>
            <div>
              <span className="font-bold">{isRTL ? 'معتمد سريرياً بواسطة:' : 'Clinically Authorized by:'}</span>{' '}
              <span className="font-semibold">{latestVer.signed_by_name}</span>
              {latestVer.signed_by_title && (
                <span className="text-emerald-700 font-medium"> — {latestVer.signed_by_title}</span>
              )}
            </div>
          </div>
          <div className="text-emerald-700 font-mono text-[11px]">
            {latestVer.signed_at ? new Date(latestVer.signed_at * 1000).toLocaleString() : ''}
          </div>
        </div>
      )}

      {/* Collapsible Version History Drawer */}
      {showHistory && versions.length > 0 && (
        <div className="p-4 bg-slate-50 border-b border-slate-200 text-xs space-y-3 shrink-0 max-h-60 overflow-y-auto">
          <div className="flex items-center justify-between text-slate-500 font-bold uppercase tracking-wider text-[10px]">
            <span>{isRTL ? 'سجل النسخ السريرية وتاريخ التعديلات (ISO 15189 Audit Trail)' : 'Version Audit Trail'}</span>
            <span>{versions.length} versions</span>
          </div>

          <div className="space-y-2">
            {versions.map((ver) => (
              <div
                key={ver.id}
                className="p-3 bg-white rounded-2xl border border-slate-200 shadow-2xs text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-bold font-mono text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200">
                      v{ver.version_number}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase ${
                        ver.status === 'FINAL_SIGNED'
                          ? 'bg-emerald-100 text-emerald-800'
                          : ver.status === 'AMENDED'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {ver.status}
                    </span>
                    <span className="text-slate-500 text-[11px]">
                      by {ver.author_name} ({ver.author_username})
                    </span>
                  </div>

                  <span className="text-slate-400 font-mono text-[10px]">
                    {ver.created_at ? new Date(ver.created_at * 1000).toLocaleString() : ''}
                  </span>
                </div>

                {ver.amendment_reason && (
                  <div className="mt-1.5 p-2 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-[11px]">
                    <span className="font-bold">{isRTL ? 'سبب التعديل الطبي: ' : 'Amendment Reason: '}</span>
                    {ver.amendment_reason}
                  </div>
                )}

                {ver.signed_by_name && (
                  <div className="mt-1 text-emerald-800 text-[11px] font-medium">
                    <span>{isRTL ? 'وقع واعتمد بواسطة: ' : 'Signed by: '}</span>
                    {ver.signed_by_name} ({ver.signed_by_title})
                  </div>
                )}

                <p className="mt-1 text-slate-600 italic line-clamp-2">
                  {ver.summary_text_en || ver.summary_text_ar}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Editor Body */}
      <div className="p-6 space-y-4 flex-1 overflow-y-auto bg-white">
        {/* Toolbar: Language Switcher & Quick Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          {/* Language Selector Pills */}
          <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
            <button
              type="button"
              onClick={() => setActiveTab('bilingual')}
              className={`px-3.5 py-1 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                activeTab === 'bilingual'
                  ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isRTL ? 'عرض ثنائي (AR / EN)' : 'Bilingual (AR / EN)'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('en')}
              className={`px-3.5 py-1 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                activeTab === 'en'
                  ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English Only
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ar')}
              className={`px-3.5 py-1 text-xs font-bold rounded-xl transition-all cursor-pointer ${
                activeTab === 'ar'
                  ? 'bg-white text-indigo-700 shadow-xs border border-slate-200/80'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              العربية فقط
            </button>
          </div>

          {/* Action Buttons: Auto-Generate + Macro Picker */}
          {!readOnly && (!isFinalized || canSign) && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoGenerate}
                disabled={isAutoGenerating || (isFinalized && !isAmendModalOpen)}
                className="px-4 py-2 text-xs font-bold rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 shadow-xs hover:shadow transition-all flex items-center gap-2 group active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {isAutoGenerating ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <span className="text-sm group-hover:scale-125 transition-transform">⚡</span>
                )}
                <span>{isRTL ? 'توليد تلقائي بناءً على النتائج' : 'Auto-Generate from Results'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowTemplatePicker(true)}
                className="px-3.5 py-2 text-xs font-bold rounded-xl bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-2xs hover:shadow transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <span>📚</span>
                <span>{isRTL ? 'مكتبة القوالب' : 'Macro Library'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Empty State Smart Auto-Prompt if results exist */}
        {!interpretation && summaryEn === '' && summaryAr === '' && orderResultsCount && orderResultsCount > 0 && (
          <div className="p-4 bg-indigo-50/80 border border-indigo-200/90 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 animate-fade-in">
            <div className="flex items-center gap-3">
              <span className="text-2xl">💡</span>
              <div>
                <p className="text-xs font-bold text-indigo-950">
                  {isRTL
                    ? `يتضمن هذا الطلب ${orderResultsCount} نتيجة تحليل جاهزة للتقييم السريري`
                    : `This order contains ${orderResultsCount} laboratory test result(s) ready for clinical evaluation`}
                </p>
                <p className="text-[11px] text-indigo-700">
                  {isRTL
                    ? 'يمكنك النقر على "توليد تلقائي" لاستخراج الملاحظات والأنماط المرضية والتوصيات آلياً.'
                    : 'Click "Auto-Generate from Results" to instantly formulate evidence-based remarks.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAutoGenerate}
              disabled={isAutoGenerating}
              className="px-4 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs shrink-0 flex items-center gap-1.5 cursor-pointer"
            >
              <span>⚡</span>
              <span>{isRTL ? 'توليد الملاحظات الآن' : 'Auto-Generate Now'}</span>
            </button>
          </div>
        )}

        {/* Detected Clinical Findings Banner */}
        {detectedPatterns.length > 0 && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-2">
                <span>⚡</span>
                <span>
                  {isRTL
                    ? 'الأنماط التشخيصية المستنتجة آلياً من نتائج التحاليل:'
                    : 'Algorithmic Clinical Findings Synthesized from Results:'}
                </span>
              </span>
              <span className="text-[11px] text-indigo-600 font-mono font-bold">
                {detectedPatterns.length} {isRTL ? 'نمط مكتشف' : 'pattern(s) matched'}
              </span>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {detectedPatterns.map((p, idx) => (
                <div
                  key={idx}
                  className={`text-[11px] px-3 py-1.5 rounded-xl font-bold flex items-center gap-2 border shadow-2xs ${
                    p.severity === 'critical'
                      ? 'bg-red-50 text-red-900 border-red-200'
                      : p.severity === 'abnormal'
                      ? 'bg-amber-50 text-amber-900 border-amber-200'
                      : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                  }`}
                >
                  <span>{p.severity === 'critical' ? '🚨' : p.severity === 'abnormal' ? '⚠️' : '✓'}</span>
                  <span>{isRTL ? p.name_ar : p.name_en}</span>
                  {p.reference && (
                    <span className="text-[9px] font-normal opacity-75">
                      [{p.reference}]
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Text Areas Grid */}
        <div className={`grid gap-4 ${activeTab === 'bilingual' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
          {/* English Pane */}
          {(activeTab === 'bilingual' || activeTab === 'en') && (
            <div className="space-y-3" dir="ltr">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span>🇬🇧</span>
                    <span>Diagnostic Summary & Observations (English)</span>
                  </span>
                  <span className="text-[10px] font-normal text-slate-400">Formal Medical Remarks</span>
                </label>
                <textarea
                  rows={5}
                  value={summaryEn}
                  onChange={(e) => setSummaryEn(e.target.value)}
                  disabled={readOnly || (isFinalized && !isAmendModalOpen)}
                  placeholder="Enter diagnostic impressions, specimen quality flags, or morphological observations..."
                  className="w-full text-xs p-3.5 bg-slate-50 border border-slate-300 text-slate-900 rounded-2xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all disabled:bg-slate-100 disabled:text-slate-500 font-sans leading-relaxed shadow-2xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Follow-up Recommendations & Suggested Tests
                </label>
                <textarea
                  rows={3}
                  value={recommendationsEn}
                  onChange={(e) => setRecommendationsEn(e.target.value)}
                  disabled={readOnly || (isFinalized && !isAmendModalOpen)}
                  placeholder="e.g. Recommend serum ferritin, repeat testing in 2 weeks, or clinical correlation..."
                  className="w-full text-xs p-3.5 bg-slate-50 border border-slate-300 text-slate-900 rounded-2xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all disabled:bg-slate-100 disabled:text-slate-500 font-sans shadow-2xs"
                />
              </div>
            </div>
          )}

          {/* Arabic Pane */}
          {(activeTab === 'bilingual' || activeTab === 'ar') && (
            <div className="space-y-3" dir="rtl">
              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span>🇸🇦</span>
                    <span>الملاحظات والتفسير السريري (بالعربية)</span>
                  </span>
                  <span className="text-[10px] font-normal text-slate-400">صياغة طبية استرشادية</span>
                </label>
                <textarea
                  rows={5}
                  value={summaryAr}
                  onChange={(e) => setSummaryAr(e.target.value)}
                  disabled={readOnly || (isFinalized && !isAmendModalOpen)}
                  placeholder="اكتب التفسير التشخيصي، أو دلالات صورة الدم، أو تقييم ضبط السكر والدهون..."
                  className="w-full text-xs p-3.5 bg-slate-50 border border-slate-300 text-slate-900 rounded-2xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all disabled:bg-slate-100 disabled:text-slate-500 font-sans leading-relaxed shadow-2xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  التوصيات السريرية والفحوصات التكميلية المقترحة
                </label>
                <textarea
                  rows={3}
                  value={recommendationsAr}
                  onChange={(e) => setRecommendationsAr(e.target.value)}
                  disabled={readOnly || (isFinalized && !isAmendModalOpen)}
                  placeholder="مثال: يوصى بقياس مخزون الحديد، أو إعادة الفحص بعد 6 أسابيع في حالة الصيام..."
                  className="w-full text-xs p-3.5 bg-slate-50 border border-slate-300 text-slate-900 rounded-2xl focus:bg-white focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all disabled:bg-slate-100 disabled:text-slate-500 font-sans shadow-2xs"
                />
              </div>
            </div>
          )}
        </div>

        {/* Clinical Governance Disclaimer Notice */}
        <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl flex items-start gap-2.5 text-xs text-amber-900">
          <span className="text-base mt-0.5">⚖️</span>
          <p className="leading-relaxed">
            <span className="font-bold">
              {isRTL ? 'إشعار الحوكمة الطبية (ISO 15189): ' : 'Clinical Governance Notice (ISO 15189): '}
            </span>
            {isRTL
              ? 'الملاحظات التشخيصية الواردة أعلاه هي استشارات مخبرية استرشادية، ويجب ربطها إكلينيكياً مع الفحص السريري والتاريخ الطبي للمريض بواسطة الطبيب المعالج.'
              : 'Diagnostic remarks provided are consultative and must be clinically integrated with patient history and physical examination by the attending physician.'}
          </p>
        </div>

        {/* Action Buttons Footer */}
        {!readOnly && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500">
              {sourceTemplateCode && (
                <span className="flex items-center gap-1.5 font-mono">
                  <span>Linked Template:</span>
                  <span className="font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg border border-indigo-200">
                    {sourceTemplateCode}
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* If in DRAFT or not yet saved: Show Save Draft */}
              {!isFinalized && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleSaveDraft}
                  disabled={saving || signing}
                >
                  {saving ? (isRTL ? 'جاري الحفظ...' : 'Saving Draft...') : (isRTL ? 'حفظ كمسودة' : 'Save Draft')}
                </Button>
              )}

              {/* If in DRAFT: Show Sign & Finalize */}
              {!isFinalized && (
                <button
                  type="button"
                  onClick={() => setIsSignConfirmOpen(true)}
                  disabled={signing || saving || !canSign}
                  title={
                    !canSign
                      ? (isRTL
                          ? 'يتطلب ترخيص اعتماد سريري وصفة طبية مسجلة بموجب معايير ISO 15189'
                          : 'Requires clinical report signing authority and registered clinical title (ISO 15189)')
                      : undefined
                  }
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    canSign
                      ? 'bg-emerald-600 hover:bg-emerald-700 hover:shadow-sm active:scale-95'
                      : 'bg-slate-300 text-slate-500 cursor-not-allowed opacity-60'
                  }`}
                >
                  <span>🔏</span>
                  <span>{isRTL ? 'اعتماد سريري وتوقيع نهائي' : 'Sign & Finalize Report'}</span>
                </button>
              )}

              {/* If already finalized: Show Issue Amendment */}
              {isFinalized && (
                <button
                  type="button"
                  onClick={() => setIsAmendModalOpen(true)}
                  disabled={amending || !canSign}
                  title={
                    !canSign
                      ? (isRTL
                          ? 'يتطلب ترخيص اعتماد سريري وصفة طبية مسجلة لإصدار تقرير معدل'
                          : 'Requires clinical report signing authority to issue an amended report')
                      : undefined
                  }
                  className={`px-4 py-2 rounded-xl text-xs font-bold text-white shadow-xs transition-all flex items-center gap-1.5 cursor-pointer ${
                    canSign
                      ? 'bg-amber-600 hover:bg-amber-700 hover:shadow-sm active:scale-95'
                      : 'bg-slate-300 text-slate-500 cursor-not-allowed opacity-60'
                  }`}
                >
                  <span>📝</span>
                  <span>{isRTL ? 'إصدار تقرير سريري معدل (Amended)' : 'Issue Clinical Amendment'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Template Picker Modal (Rendered with React Portal to body) */}
      <TemplatePickerModal
        isOpen={showTemplatePicker}
        onClose={() => setShowTemplatePicker(false)}
        onSelectTemplate={handleSelectTemplate}
      />

      {/* Sign Confirmation Modal */}
      {isSignConfirmOpen &&
        ReactDOM.createPortal(
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-fade-in">
            <div
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden"
              dir={isRTL ? 'rtl' : 'ltr'}
            >
              <div className="px-6 py-4 bg-emerald-600 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">🔏</span>
                  <h3 className="font-bold text-base">
                    {isRTL ? 'تأكيد الاعتماد والتوقيع السريري الرسمي' : 'Confirm Clinical Authorization & Sign-off'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSignConfirmOpen(false)}
                  className="text-white/80 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-2">
                  <p className="text-xs text-emerald-950">
                    <span className="font-bold">{isRTL ? 'اسم المعتمد: ' : 'Authorizing Clinician: '}</span>
                    <span className="font-semibold">{user?.full_name || user?.username}</span>
                  </p>
                  <p className="text-xs text-emerald-950">
                    <span className="font-bold">{isRTL ? 'الصفة السريرية المعتمدة: ' : 'Registered Clinical Title: '}</span>
                    <span className="font-semibold text-emerald-800">{user?.clinical_title}</span>
                  </p>
                  <p className="text-[11px] text-emerald-700">
                    {isRTL
                      ? 'سيتم تجميد هذا التقرير وأخذ لقطة تاريخية دائمة وربطها بسلسلة HMAC المشفرة.'
                      : 'A tamper-evident cryptographic snapshot will be finalized and linked into the ISO 15189 audit chain.'}
                  </p>
                </div>

                <div className="text-xs text-slate-600 space-y-1">
                  <p className="font-semibold text-slate-800">
                    {isRTL ? 'إقرار المعتمد الطبي:' : 'Clinician Attestation:'}
                  </p>
                  <p className="italic">
                    {isRTL
                      ? 'أقر بمراجعتي لنتائج التحاليل، ومطابقتها للمعايير والضوابط المخبرية، واعتماد هذا التفسير الاستشاري.'
                      : 'I attest that I have reviewed these analytical findings, verified clinical plausibility, and officially authorize release under ISO 15189:2022.'}
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsSignConfirmOpen(false)}
                    disabled={signing}
                  >
                    {isRTL ? 'إلغاء' : 'Cancel'}
                  </Button>
                  <button
                    type="button"
                    onClick={handleExecuteSign}
                    disabled={signing}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition-all flex items-center gap-2 cursor-pointer"
                  >
                    {signing ? (
                      <span>{isRTL ? 'جاري الاعتماد...' : 'Authorizing...'}</span>
                    ) : (
                      <>
                        <span>🔏</span>
                        <span>{isRTL ? 'تأكيد واعتماد التقرير' : 'Confirm & Finalize'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Amendment Modal */}
      {isAmendModalOpen &&
        ReactDOM.createPortal(
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 animate-fade-in">
            <div
              className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden"
              dir={isRTL ? 'rtl' : 'ltr'}
            >
              <div className="px-6 py-4 bg-amber-600 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">📝</span>
                  <h3 className="font-bold text-base">
                    {isRTL ? 'إصدار تقرير سريري معدل (Amended Report)' : 'Issue Amended Clinical Report'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAmendModalOpen(false)}
                  className="text-white/80 hover:text-white cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 leading-relaxed">
                  <p className="font-bold mb-1">
                    {isRTL ? 'متطلب إلزامي وفق معيار ISO 15189 (البند 7.4.1.8):' : 'Mandatory ISO 15189 Requirement (Clause 7.4.1.8):'}
                  </p>
                  <p>
                    {isRTL
                      ? 'يُحظر تعديل أي تقرير معتمد دون تسجيل سبب التعديل الطبي بوضوح، مع الاحتفاظ بكافة النسخ السابقة في سجل التدقيق.'
                      : 'Clinical reports cannot be altered without an explicit, audit-logged reason explaining the diagnostic revision.'}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    {isRTL ? 'سبب التعديل السريري (إلزامي):' : 'Clinical Amendment Reason (Mandatory):'}
                  </label>
                  <textarea
                    rows={3}
                    value={amendmentReason}
                    onChange={(e) => setAmendmentReason(e.target.value)}
                    placeholder={
                      isRTL
                        ? 'مثال: تم إعادة الفحص بطريقة معيارية بديلة؛ تصحيح تصنيف درجة الأنيميا...'
                        : 'e.g. Repeat test performed via standard hexokinase; revised clinical classification...'
                    }
                    className="w-full text-xs p-3.5 bg-slate-50 border border-slate-300 text-slate-900 rounded-2xl focus:bg-white focus:ring-2 focus:ring-amber-500 focus:border-amber-500 transition-all font-sans"
                  />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsAmendModalOpen(false)}
                    disabled={amending}
                  >
                    {isRTL ? 'إلغاء' : 'Cancel'}
                  </Button>
                  <button
                    type="button"
                    onClick={handleExecuteAmendment}
                    disabled={amending || !amendmentReason.trim()}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-xs transition-all flex items-center gap-2 disabled:bg-slate-300 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {amending ? (
                      <span>{isRTL ? 'جاري الإصدار...' : 'Issuing...'}</span>
                    ) : (
                      <>
                        <span>📝</span>
                        <span>{isRTL ? 'إصدار التعديل رسمياً' : 'Issue Amendment'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
