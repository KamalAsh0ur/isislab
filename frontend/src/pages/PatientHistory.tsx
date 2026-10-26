import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from '../i18n';
import { formatDate } from '../utils/formatters';
import { useReactToPrint } from 'react-to-print';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';
import HistoryReportTemplate from '../components/HistoryReportTemplate';
import { LongitudinalDispatchModal } from '../components/Patients/LongitudinalDispatchModal';
import { LongitudinalAnalyticsChart } from '../components/Patients/LongitudinalAnalyticsChart';
import { CatalogService } from '../services/api/catalog';
import type { TestDefinition } from '../types/catalog';
import { computeTimeIntelligence, parseNumericValue, RawHistoricalResult } from '../utils/timeIntelligence';

import {
  Printer,
  ArrowLeft,
  Filter,
  Activity,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  Download,
  Clock,
  X,
  Share2,
  Calendar,
  Search,
  ArrowUpDown,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  RotateCcw,
  ShieldCheck,
  ChevronRight,
  Layers,
} from 'lucide-react';

import { useToast } from '../hooks/useToast';
import api from '../services/api';

interface Patient {
  id: number;
  patient_id: string;
  name_en: string;
  name_ar: string;
  sex: string;
  date_of_birth: string;
  phone?: string;
}

interface TestResult {
  id: number;
  test_definition_id: number;
  test_parameter?: string;
  test_name?: string;
  value: string;
  unit: string;
  reference_range: string;
  reference_low?: number;
  reference_high?: number;
  status: string;
  flag: string;
  released_date: number;
  measured_date?: number;
  resolved_reference_text?: string;
  resolved_at?: number;
  resolved_reference_label?: string;
  change?: string;
}

const PatientHistory: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { t, locale } = useTranslation();
  const { showToast } = useToast();

  const [patient, setPatient] = useState<Patient | null>(null);
  const [results, setResults] = useState<TestResult[]>([]);
  const [testCatalog, setTestCatalog] = useState<Record<number, TestDefinition>>({});
  const [loading, setLoading] = useState(true);
  const [selectedResultIds, setSelectedResultIds] = useState<Set<number>>(new Set());
  const [showPreview, setShowPreview] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isDispatchModalOpen, setIsDispatchModalOpen] = useState(false);
  const [letterheadMode, setLetterheadMode] = useState(false);

  const componentRef = React.useRef<HTMLDivElement>(null);

  // Filters & Search
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedTestId, setSelectedTestId] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'FINAL' | 'AMENDED'>('all');
  const [flagFilter, setFlagFilter] = useState<'all' | 'abnormal' | 'normal'>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const isRTL = locale === 'ar';

  // Load Test Definitions Map
  useEffect(() => {
    CatalogService.listTestDefinitions()
      .then((res) => {
        if (res?.data && Array.isArray(res.data)) {
          const map: Record<number, TestDefinition> = {};
          res.data.forEach((td) => {
            map[td.id] = td;
          });
          setTestCatalog(map);
        }
      })
      .catch((err) => {
        console.warn('Could not load test definitions:', err);
      });
  }, []);

  useEffect(() => {
    fetchData();
  }, [id, dateFrom, dateTo, selectedTestId]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const patientRes = await api.get(`/patients/${id}`);
      const pData = patientRes.data?.data || patientRes.data;
      if (pData) {
        setPatient({
          ...pData,
          patient_id: pData.patient_id || pData.mrn || String(pData.id || id),
          sex: pData.sex || pData.gender || 'M',
          name_en: pData.name_en || `${pData.first_name || ''} ${pData.last_name || ''}`.trim() || 'Patient',
          name_ar: pData.name_ar || pData.name_en || '',
        });
      }

      let query = `?`;
      if (dateFrom) query += `date_from=${dateFrom}&`;
      if (dateTo) query += `date_to=${dateTo}&`;
      if (selectedTestId !== 'all') query += `test_definition_id=${selectedTestId}`;

      const historyRes = await api.get(`/patients/${id}/history${query}`);
      const rawData = Array.isArray(historyRes.data?.data)
        ? historyRes.data.data
        : Array.isArray(historyRes.data)
        ? historyRes.data
        : [];
      const rawResults: TestResult[] = rawData;

      // Build name lookup for test catalog
      const nameToDefId: Record<string, number> = {};
      Object.values(testCatalog).forEach((td) => {
        if (td.test_code) nameToDefId[td.test_code.trim().toUpperCase()] = td.id;
        if (td.name_en) nameToDefId[td.name_en.trim().toUpperCase()] = td.id;
        if (td.name_ar) nameToDefId[td.name_ar.trim()] = td.id;
      });

      let syntheticCounter = -1;
      const unmappedCatalog: Record<number, TestDefinition> = {};
      const unmappedNameToId: Record<string, number> = {};

      const resolvedResults = rawResults.map((r) => {
        let tId = r.test_definition_id;
        if (!tId || tId <= 0) {
          const paramName = (r.test_parameter || r.test_name || '').trim();
          const cleanParam = paramName.replace(/^\(/, '').replace(/\)$/, '').trim().toUpperCase();
          const matchedId = nameToDefId[paramName.toUpperCase()] || nameToDefId[cleanParam];
          if (matchedId) {
            tId = matchedId;
          } else if (paramName) {
            if (!unmappedNameToId[paramName]) {
              const synthId = syntheticCounter--;
              unmappedNameToId[paramName] = synthId;
              unmappedCatalog[synthId] = {
                id: synthId,
                test_code: paramName,
                name_en: paramName,
                name_ar: paramName,
                unit: r.unit || '',
              } as TestDefinition;
            }
            tId = unmappedNameToId[paramName];
          }
        }
        return { ...r, test_definition_id: tId };
      });

      if (Object.keys(unmappedCatalog).length > 0) {
        setTestCatalog((prev) => ({ ...prev, ...unmappedCatalog }));
      }

      // Annotate with delta changes when sorted chronologically
      const annotated = calculateDeltas(resolvedResults);
      setResults(annotated);
      setSelectedResultIds(new Set(annotated.map((r) => r.id)));
    } catch (err: any) {
      console.error("Failed fetching patient history data:", err);
      const msg = err?.response?.data?.message || t('error_fetching_data') || 'Error fetching history data';
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const calculateDeltas = (items: TestResult[]): TestResult[] => {
    const byTest: Record<number, TestResult[]> = {};
    items.forEach((item) => {
      if (!byTest[item.test_definition_id]) byTest[item.test_definition_id] = [];
      byTest[item.test_definition_id].push(item);
    });

    Object.values(byTest).forEach((group) => {
      group.sort((a, b) => (a.released_date || a.measured_date || 0) - (b.released_date || b.measured_date || 0));
      for (let i = 0; i < group.length; i++) {
        if (i === 0) {
          group[i].change = undefined;
        } else {
          const prevVal = parseNumericValue(group[i - 1].value);
          const currVal = parseNumericValue(group[i].value);
          if (prevVal !== null && currVal !== null) {
            const diff = currVal - prevVal;
            const sign = diff > 0 ? '+' : '';
            const percent = prevVal !== 0 ? ` (${((diff / Math.abs(prevVal)) * 100).toFixed(1)}%)` : '';
            group[i].change = `${sign}${diff.toFixed(2)}${percent}`;
          }
        }
      }
    });

    return items;
  };

  // Quick Date Range Filter presets
  const handleQuickFilter = (range: '7d' | '30d' | '3m' | '6m' | '1y' | 'all') => {
    const now = new Date();
    const toStr = now.toISOString().split('T')[0];
    setDateTo(toStr);

    if (range === 'all') {
      setDateFrom('');
      setDateTo('');
      return;
    }

    const past = new Date();
    if (range === '7d') past.setDate(now.getDate() - 7);
    else if (range === '30d') past.setDate(now.getDate() - 30);
    else if (range === '3m') past.setMonth(now.getMonth() - 3);
    else if (range === '6m') past.setMonth(now.getMonth() - 6);
    else if (range === '1y') past.setFullYear(now.getFullYear() - 1);

    setDateFrom(past.toISOString().split('T')[0]);
  };

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedResultIds(new Set(filteredResults.map((r) => r.id)));
    } else {
      setSelectedResultIds(new Set());
    }
  };

  const handleSelectResult = (rId: number) => {
    const newSet = new Set(selectedResultIds);
    if (newSet.has(rId)) {
      newSet.delete(rId);
    } else {
      newSet.add(rId);
    }
    setSelectedResultIds(newSet);
  };

  const handlePrint = useReactToPrint({
    contentRef: componentRef,
    documentTitle: `ISISLab_History_${patient?.patient_id || id}`,
    onAfterPrint: () => {
      api
        .post('/audit', {
          action: 'HISTORY_PRINT',
          entity_type: 'REPORT',
          entity_id: String(id),
          details: `Printed patient history report (${selectedResultIds.size} results)`,
        })
        .catch(console.error);
    },
  });

  const generatePDF = async () => {
    if (!componentRef.current) return;

    setIsGeneratingPdf(true);
    try {
      const canvas = await html2canvas(componentRef.current, {
        scale: 2,
        useCORS: true,
        logging: false,
      });

      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      const pageHeight = pdf.internal.pageSize.getHeight();
      let heightLeft = pdfHeight;
      let position = 0;

      pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - pdfHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'PNG', 0, position, pdfWidth, pdfHeight);
        heightLeft -= pageHeight;
      }

      pdf.save(`ISISLab_History_${patient?.patient_id || id}.pdf`);
      showToast(t('pdf_generated') || 'PDF generated successfully', 'success');

      api
        .post('/audit', {
          action: 'HISTORY_EXPORT',
          entity_type: 'REPORT',
          entity_id: String(id),
          details: `Exported patient history to PDF (${selectedResultIds.size} results)`,
        })
        .catch(console.error);
    } catch (error) {
      console.error(error);
      showToast(t('error_generating_pdf') || 'Error generating PDF', 'error');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Distinct biomarkers
  const uniqueTests = useMemo(() => {
    return Array.from(
      new Set(
        results
          .map((r) => r.test_definition_id)
          .filter((tId) => typeof tId === 'number' && tId !== 0)
      )
    );
  }, [results]);

  // Find most recent result ID for each biomarker
  const latestResultByTest = useMemo(() => {
    const map: Record<number, number> = {};
    results.forEach((r) => {
      const existingId = map[r.test_definition_id];
      if (!existingId) {
        map[r.test_definition_id] = r.id;
      } else {
        const existing = results.find((x) => x.id === existingId);
        const currTs = r.released_date || r.measured_date || 0;
        const prevTs = existing ? (existing.released_date || existing.measured_date || 0) : 0;
        if (currTs > prevTs) {
          map[r.test_definition_id] = r.id;
        }
      }
    });
    return map;
  }, [results]);

  // Last update timestamp
  const lastUpdatedDate = useMemo(() => {
    if (results.length === 0) return null;
    const maxTs = Math.max(...results.map((r) => r.released_date || r.measured_date || 0));
    return maxTs > 0 ? maxTs : null;
  }, [results]);

  // Active biomarker for line chart & clinical strip
  const activeIntelligenceTestId = useMemo(() => {
    if (selectedTestId !== 'all') return selectedTestId;
    const numericTest = uniqueTests.find((tId) =>
      results.some(
        (r) =>
          r.test_definition_id === tId &&
          parseNumericValue(r.value) !== null &&
          (r.released_date || r.measured_date || 0) > 0
      )
    );
    return numericTest !== undefined ? numericTest : (uniqueTests.length > 0 ? uniqueTests[0] : 0);
  }, [selectedTestId, uniqueTests, results]);

  const timeIntelligence = useMemo(() => {
    if (!activeIntelligenceTestId || results.length === 0) return null;
    const td = testCatalog[activeIntelligenceTestId];
    const fallbackName = td?.name_en || td?.name_ar || `Test #${activeIntelligenceTestId}`;
    return computeTimeIntelligence(
      activeIntelligenceTestId,
      results as RawHistoricalResult[],
      fallbackName
    );
  }, [activeIntelligenceTestId, results, testCatalog]);

  // Active Biomarker Clinician Strip Summary (Answers the 5 clinician questions)
  const activeBiomarkerStrip = useMemo(() => {
    if (!timeIntelligence || timeIntelligence.dataPoints.length === 0) return null;
    const dps = timeIntelligence.dataPoints;
    const latest = dps[dps.length - 1];
    const previous = dps.length > 1 ? dps[dps.length - 2] : null;

    return {
      latest,
      previous,
      parameterName: timeIntelligence.parameterName,
      unit: timeIntelligence.unit,
      refText: timeIntelligence.refText || (timeIntelligence.refLow !== undefined && timeIntelligence.refHigh !== undefined ? `${timeIntelligence.refLow} - ${timeIntelligence.refHigh} ${timeIntelligence.unit}` : null),
      trajectory: timeIntelligence.clinicalTrajectory,
      netShiftValue: timeIntelligence.netShiftValue,
      netShiftPercent: timeIntelligence.netShiftPercent,
    };
  }, [timeIntelligence]);

  // Filtered & Sorted results for Zone 3 Table
  const filteredResults = useMemo(() => {
    const list = results.filter((r) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const td = testCatalog[r.test_definition_id];
        const nameEn = (td?.name_en || r.test_name || '').toLowerCase();
        const nameAr = (td?.name_ar || '').toLowerCase();
        const code = (td?.test_code || r.test_parameter || '').toLowerCase();
        const val = (r.value || '').toLowerCase();
        if (!nameEn.includes(q) && !nameAr.includes(q) && !code.includes(q) && !val.includes(q)) {
          return false;
        }
      }

      // 2. Status Filter
      if (statusFilter !== 'all' && r.status !== statusFilter) {
        return false;
      }

      // 3. Flag Filter
      if (flagFilter === 'abnormal') {
        const isAbn = r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED';
        if (!isAbn) return false;
      } else if (flagFilter === 'normal') {
        const isAbn = r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED';
        if (isAbn) return false;
      }

      return true;
    });

    // 4. Sort
    list.sort((a, b) => {
      const tsA = a.released_date || a.measured_date || 0;
      const tsB = b.released_date || b.measured_date || 0;
      return sortOrder === 'desc' ? tsB - tsA : tsA - tsB;
    });

    return list;
  }, [results, searchQuery, statusFilter, flagFilter, sortOrder, testCatalog]);

  const abnormalCount = useMemo(() => {
    return results.filter(
      (r) => r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED'
    ).length;
  }, [results]);

  const selectedForDispatch = useMemo(() => {
    return results
      .filter((r) => selectedResultIds.has(r.id))
      .map((r) => ({
        testName:
          r.test_name ||
          testCatalog[r.test_definition_id]?.name_en ||
          r.test_parameter ||
          `Test #${r.test_definition_id}`,
        value: r.value,
        unit: r.unit,
        flag: r.flag,
        date: formatDate(new Date((r.released_date || r.measured_date || 0) * 1000)),
      }));
  }, [results, selectedResultIds, testCatalog]);

  const clearAllFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setFlagFilter('all');
    setDateFrom('');
    setDateTo('');
    setSelectedTestId('all');
  };

  return (
    <div className={`flex flex-col h-full bg-slate-50 ${isRTL ? 'rtl' : 'ltr'}`}>
      
      {/* ========================================================= */}
      {/* ZONE 1: Patient Header & Summary (ملخص المريض والسجل)       */}
      {/* ========================================================= */}
      <div className="bg-white border-b border-slate-200">
        
        {/* Top Demographics Bar */}
        <div className="flex flex-wrap items-center justify-between p-5 lg:px-8 gap-4 border-b border-slate-100">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => navigate(`/patients/${id}`)}
              className="p-2 rounded-xl hover:bg-slate-100 text-slate-600 transition-colors border border-slate-200"
              title={t('history.backToProfile') || 'Back to Patient Profile'}
            >
              <ArrowLeft className={`w-5 h-5 ${isRTL ? 'rotate-180' : ''}`} />
            </button>
            
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black text-slate-900 tracking-tight">
                  {patient?.name_en || 'Patient History'}{' '}
                  {patient?.name_ar ? `(${patient.name_ar})` : ''}
                </h1>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  ISO 15189
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1">
                <span>
                  MRN: <strong className="font-mono text-slate-800">{patient?.patient_id || id}</strong>
                </span>
                <span className="text-slate-300">•</span>
                <span>
                  {patient?.date_of_birth ? `${patient.date_of_birth}` : 'N/A'} ({patient?.sex || 'N/A'})
                </span>
                {patient?.phone && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="font-mono text-slate-600">{patient.phone}</span>
                  </>
                )}
                {lastUpdatedDate && (
                  <>
                    <span className="text-slate-300">•</span>
                    <span className="text-slate-500 font-medium">
                      {isRTL ? 'آخر تحديث للسجل:' : 'Last updated:'}{' '}
                      <strong className="text-slate-700">
                        {formatDate(new Date(lastUpdatedDate * 1000))}
                      </strong>
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsDispatchModalOpen(true)}
              disabled={selectedResultIds.size === 0}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-xs transition-all cursor-pointer"
              title={t('history.dispatchTooltip') || 'Share via WhatsApp or Email'}
            >
              <Share2 className="w-4 h-4" />
              <span>{t('history.dispatchButton') || 'Dispatch'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPreview(true)}
              disabled={selectedResultIds.size === 0}
              className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-xl font-bold text-xs shadow-xs transition-all cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print / PDF ({selectedResultIds.size})</span>
            </button>
          </div>
        </div>

        {/* Unified Clinical KPI Summary Strip (4 Focused Cards) */}
        <div className="p-5 lg:px-8 bg-slate-50/70">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {/* KPI 1: Total Observations */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                {t('history.totalTests') || 'Total Observations'}
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-slate-900">{results.length}</span>
                <span className="text-xs text-slate-500 font-medium">
                  {filteredResults.length !== results.length && `(${filteredResults.length} filtered)`}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {isRTL ? 'إجمالي القراءات المسجلة بالسجل' : 'All recorded laboratory visits'}
              </p>
            </div>

            {/* KPI 2: Abnormal Findings (Requiring Review) */}
            <div
              onClick={() => setFlagFilter(flagFilter === 'abnormal' ? 'all' : 'abnormal')}
              className={`p-3.5 rounded-xl border shadow-2xs cursor-pointer transition-all ${
                flagFilter === 'abnormal'
                  ? 'bg-rose-50 border-rose-300 ring-2 ring-rose-400'
                  : 'bg-white border-slate-200/90 hover:border-rose-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('history.abnormalFlags') || 'Abnormal Findings'}
                </span>
                {abnormalCount > 0 && <AlertTriangle className="w-4 h-4 text-rose-600" />}
              </div>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-2xl font-black text-rose-600">{abnormalCount}</span>
                <span className="text-[11px] text-slate-500">
                  ({results.length > 0 ? Math.round((abnormalCount / results.length) * 100) : 0}%)
                </span>
              </div>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {isRTL ? 'تتطلب مراجعة سريرية (انقر للتصفية)' : 'Require clinical review (Click to filter)'}
              </p>
            </div>

            {/* KPI 3: Monitored Biomarkers */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                {t('history.uniqueTypes') || 'Tracked Biomarkers'}
              </span>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-indigo-700">{uniqueTests.length}</span>
                <span className="text-xs text-slate-500 font-medium">{isRTL ? 'فحصاً مفرداً' : 'distinct tests'}</span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {isRTL ? 'مؤشرات حيوية متابعة زمنياً' : 'Evaluated laboratory parameters'}
              </p>
            </div>

            {/* KPI 4: Selected for Export */}
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t('history.selectedForExport') || 'Selected for Export'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedResultIds.size === results.length) {
                      setSelectedResultIds(new Set());
                    } else {
                      setSelectedResultIds(new Set(results.map((r) => r.id)));
                    }
                  }}
                  className="text-[10px] font-bold text-indigo-600 hover:text-indigo-800"
                >
                  {selectedResultIds.size === results.length
                    ? (isRTL ? 'إلغاء الكل' : 'Clear all')
                    : (isRTL ? 'تحديد الكل' : 'Select all')}
                </button>
              </div>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-2xl font-black text-emerald-600">{selectedResultIds.size}</span>
                <span className="text-xs text-slate-500 font-medium">/ {results.length}</span>
              </div>
              <p className="text-[10px] text-slate-400 mt-0.5">
                {isRTL ? 'جاهزة للتضمين بتقرير PDF والطباعة' : 'Ready for PDF generation & print'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-auto p-5 lg:p-8">
        <div className="max-w-7xl mx-auto space-y-6">

          {/* ========================================================= */}
          {/* ZONE 2: Biomarker Evolution (تطور النتائج والمسار السريري) */}
          {/* ========================================================= */}
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 p-5 lg:p-6 space-y-4">
            
            {/* Header: Title & Quick Date Range Filters */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-slate-900 tracking-tight">
                    {isRTL ? 'تطور النتائج والمسار السريري للمؤشرات' : 'Biomarker Evolution & Clinical Trajectory'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isRTL
                      ? 'متابعة تغير القيم عبر الزمن مع المجالات المرجعية المعتمدة ومؤشرات الاستقرار'
                      : 'Track longitudinal variations, reference envelopes, and trajectory compliance'}
                  </p>
                </div>
              </div>

              {/* Quick Range Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-400 text-[11px] mr-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  {isRTL ? 'الفترة:' : 'Range:'}
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickFilter('7d')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    dateFrom && dateTo ? 'bg-slate-100 hover:bg-slate-200 text-slate-700' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {t('history.last7Days') || '7d'}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFilter('30d')}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
                >
                  {t('history.last30Days') || '30d'}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFilter('3m')}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
                >
                  {t('history.last3Months') || '3m'}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFilter('1y')}
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-all"
                >
                  {t('history.lastYear') || '1y'}
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickFilter('all')}
                  className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold transition-colors"
                >
                  {t('history.allHistory') || 'All Time'}
                </button>
              </div>
            </div>

            {/* Clinician Fast-Answer Strip (5 Core Clinical Answers at a glance) */}
            {activeBiomarkerStrip && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 p-3.5 bg-gradient-to-r from-slate-50 to-indigo-50/30 rounded-xl border border-slate-200/90 text-xs">
                {/* 1. Latest Reading */}
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">
                    {t('history.latestReading') || 'Latest Observation'}
                  </span>
                  <div className="flex items-baseline gap-1.5 mt-0.5">
                    <span className="text-lg font-black font-mono text-slate-900">
                      {activeBiomarkerStrip.latest.value}
                    </span>
                    <span className="text-xs font-mono text-slate-500">
                      {activeBiomarkerStrip.unit}
                    </span>
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${
                        activeBiomarkerStrip.latest.isAbnormal
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {activeBiomarkerStrip.latest.flag || 'NORMAL'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 block">
                    {activeBiomarkerStrip.latest.dateStr}
                  </span>
                </div>

                {/* 2. Previous Reading */}
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">
                    {t('history.previousReading') || 'Previous Observation'}
                  </span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    {activeBiomarkerStrip.previous ? (
                      <>
                        <span className="text-lg font-bold font-mono text-slate-700">
                          {activeBiomarkerStrip.previous.value}
                        </span>
                        <span className="text-xs font-mono text-slate-500">
                          {activeBiomarkerStrip.unit}
                        </span>
                        <span className="text-[10px] text-slate-400 font-medium">
                          ({activeBiomarkerStrip.previous.dateStr})
                        </span>
                      </>
                    ) : (
                      <span className="text-slate-400 font-medium">— (قراءة أولى / Baseline)</span>
                    )}
                  </div>
                  {activeBiomarkerStrip.latest.deltaDays !== undefined && (
                    <span className="text-[10px] text-slate-400 block">
                      {Math.round(activeBiomarkerStrip.latest.deltaDays)} {isRTL ? 'يوماً مضت' : 'days elapsed'}
                    </span>
                  )}
                </div>

                {/* 3. Clinical Delta Shift */}
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">
                    {t('history.deltaChange') || 'Clinical Shift (Delta)'}
                  </span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    {activeBiomarkerStrip.latest.deltaValue !== undefined ? (
                      <span
                        className={`text-lg font-black font-mono flex items-center gap-0.5 ${
                          activeBiomarkerStrip.latest.deltaValue > 0
                            ? 'text-amber-600'
                            : activeBiomarkerStrip.latest.deltaValue < 0
                            ? 'text-indigo-600'
                            : 'text-slate-600'
                        }`}
                      >
                        {activeBiomarkerStrip.latest.deltaValue > 0 ? (
                          <TrendingUp className="w-4 h-4 inline" />
                        ) : activeBiomarkerStrip.latest.deltaValue < 0 ? (
                          <TrendingDown className="w-4 h-4 inline" />
                        ) : (
                          <Minus className="w-4 h-4 inline" />
                        )}
                        {activeBiomarkerStrip.latest.deltaValue > 0 ? `+${activeBiomarkerStrip.latest.deltaValue.toFixed(1)}` : activeBiomarkerStrip.latest.deltaValue.toFixed(1)}
                        <span className="text-xs font-normal">
                          ({activeBiomarkerStrip.latest.percentChange?.toFixed(1)}%)
                        </span>
                      </span>
                    ) : (
                      <span className="text-slate-400 font-medium">— (خط الأساس)</span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 block">
                    {activeBiomarkerStrip.trajectory === 'IMPROVING'
                      ? (isRTL ? 'مسار سريري في تحسن' : 'Improving trend')
                      : activeBiomarkerStrip.trajectory === 'DETERIORATING'
                      ? (isRTL ? 'مسار يتطلب انتباه' : 'Requires attention')
                      : (isRTL ? 'مسار منضبط ومستقر' : 'Stable trajectory')}
                  </span>
                </div>

                {/* 4. Verified Reference Interval */}
                <div>
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">
                    {t('history.referenceInterval') || 'Verified Reference Range'}
                  </span>
                  <div className="mt-0.5">
                    <span className="text-sm font-bold font-mono text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 inline-block">
                      {activeBiomarkerStrip.refText || 'Standard physiological range'}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    {isRTL ? 'معتمد وفق العمر والجنس' : 'Demographics verified limits'}
                  </span>
                </div>
              </div>
            )}

            {/* Interactive Longitudinal Line Chart Component */}
            <LongitudinalAnalyticsChart
              intelligence={timeIntelligence}
              allResults={results as RawHistoricalResult[]}
              availableTestIds={uniqueTests}
              testCatalog={testCatalog}
              selectedTestId={selectedTestId}
              onSelectTestId={(id) => setSelectedTestId(id)}
            />
          </div>

          {/* ========================================================= */}
          {/* ZONE 3: Complete Historical Ledger (سجل التاريخ الكامل)   */}
          {/* ========================================================= */}
          <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 overflow-hidden space-y-0">
            
            {/* Table Control Bar: Search, Filters, Sorters */}
            <div className="p-4 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
                {/* Live Search Input */}
                <div className="relative flex-1 min-w-[200px] max-w-md">
                  <Search className={`w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 ${isRTL ? 'right-3' : 'left-3'}`} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('history.searchPlaceholder') || 'Search by test name or code...'}
                    className={`w-full bg-white border border-slate-300 rounded-xl py-1.5 text-xs text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 ${
                      isRTL ? 'pr-9 pl-3' : 'pl-9 pr-3'
                    }`}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className={`absolute top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 ${
                        isRTL ? 'left-2.5' : 'right-2.5'
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Flag Filter */}
                <select
                  value={flagFilter}
                  onChange={(e) => setFlagFilter(e.target.value as any)}
                  className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">{isRTL ? 'جميع النتائج' : 'All Results'}</option>
                  <option value="abnormal">{t('history.abnormalOnly') || 'Abnormal Only'}</option>
                  <option value="normal">{t('history.normalOnly') || 'Normal Only'}</option>
                </select>

                {/* Status Filter */}
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                  className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="all">{isRTL ? 'جميع الحالات' : 'All Statuses'}</option>
                  <option value="FINAL">FINAL (نهائي)</option>
                  <option value="AMENDED">AMENDED (معدل)</option>
                </select>

                {/* Biomarker Specific Filter Dropdown */}
                <select
                  value={selectedTestId}
                  onChange={(e) =>
                    setSelectedTestId(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
                  }
                  className="bg-white border border-slate-300 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none focus:ring-2 focus:ring-indigo-500 max-w-[180px]"
                >
                  <option value="all">{isRTL ? 'كل الفحوصات' : 'All Biomarkers'}</option>
                  {uniqueTests.map((tId) => {
                    const td = testCatalog[tId];
                    const label = td?.name_en || td?.name_ar || `Test #${tId}`;
                    return (
                      <option key={tId} value={tId}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Sorting and Clear Button */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSortOrder(sortOrder === 'desc' ? 'asc' : 'desc')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                  title="Toggle Chronological Sort"
                >
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
                  <span>{sortOrder === 'desc' ? (t('history.sortNewest') || 'Newest First') : (t('history.sortOldest') || 'Oldest First')}</span>
                </button>

                {(searchQuery || flagFilter !== 'all' || statusFilter !== 'all' || selectedTestId !== 'all' || dateFrom || dateTo) && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-rose-600 hover:bg-rose-50 rounded-xl font-bold transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{isRTL ? 'إلغاء الفلاتر' : 'Reset'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Results Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100/90 text-slate-600 border-b border-slate-200 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-3.5 w-10">
                      <input
                        type="checkbox"
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        checked={filteredResults.length > 0 && selectedResultIds.size >= filteredResults.length}
                        onChange={handleSelectAll}
                      />
                    </th>
                    <th className="px-4 py-3.5 whitespace-nowrap">{t('common.date') || 'Date'}</th>
                    <th className="px-4 py-3.5">{t('history.testParameter') || 'Test Parameter'}</th>
                    <th className="px-4 py-3.5">{t('common.results') || 'Result & Unit'}</th>
                    <th className="px-4 py-3.5">{t('history.deltaChange') || 'Clinical Shift (Delta)'}</th>
                    <th className="px-4 py-3.5">{t('history.historicalReferenceRange') || 'Reference Range'}</th>
                    <th className="px-4 py-3.5">{t('common.flag') || 'Flag'}</th>
                    <th className="px-4 py-3.5">{t('common.status') || 'Status'}</th>
                    <th className="px-4 py-3.5 text-center">{isRTL ? 'المسار' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredResults.map((result) => {
                    const td = testCatalog[result.test_definition_id];
                    const testTitle =
                      td?.name_en ||
                      result.test_name ||
                      result.test_parameter ||
                      `Test #${result.test_definition_id}`;
                    const subtitle = td?.name_ar || td?.test_code || '';
                    const isAbnormal =
                      result.flag && result.flag !== 'NORMAL' && result.flag !== 'UNDEFINED';
                    const isCritical =
                      result.flag === 'CRITICAL' || result.flag === 'PANIC' || result.flag === 'ALERT';
                    const isLatest = latestResultByTest[result.test_definition_id] === result.id;
                    const dateTs = result.released_date || result.measured_date || 0;

                    return (
                      <tr
                        key={result.id}
                        className={`hover:bg-slate-50 transition-colors ${
                          selectedResultIds.has(result.id) ? 'bg-indigo-50/20' : ''
                        }`}
                      >
                        {/* Checkbox */}
                        <td className="px-4 py-3.5">
                          <input
                            type="checkbox"
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            checked={selectedResultIds.has(result.id)}
                            onChange={() => handleSelectResult(result.id)}
                          />
                        </td>

                        {/* Date */}
                        <td className="px-4 py-3.5 text-slate-800 whitespace-nowrap font-medium">
                          {formatDate(new Date(dateTs * 1000))}
                        </td>

                        {/* Test Parameter */}
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-2">
                            <div>
                              <span className="font-bold text-slate-900 text-sm block">
                                {testTitle}
                              </span>
                              {subtitle && (
                                <span className="text-[11px] text-slate-500 block">
                                  {subtitle}
                                </span>
                              )}
                            </div>
                            {isLatest && (
                              <span className="text-[9px] font-black uppercase tracking-wider bg-indigo-600 text-white px-1.5 py-0.5 rounded shadow-2xs">
                                {t('history.latestBadge') || 'Latest'}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Result & Unit (Unified Visual Token) */}
                        <td className="px-4 py-3.5">
                          <div className="flex items-baseline gap-1.5">
                            <span
                              className={`font-black text-base font-mono ${
                                isCritical
                                  ? 'text-red-700 bg-red-100 px-1.5 py-0.5 rounded'
                                  : isAbnormal
                                  ? 'text-rose-600'
                                  : 'text-slate-900'
                              }`}
                            >
                              {result.value}
                            </span>
                            <span className="text-xs text-slate-500 font-mono font-medium">
                              {result.unit}
                            </span>
                          </div>
                        </td>

                        {/* Delta Change */}
                        <td className="px-4 py-3.5 font-mono text-xs">
                          {result.change ? (
                            <span
                              className={`px-2 py-0.5 rounded-lg font-bold text-[11px] inline-block ${
                                result.change.startsWith('+')
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-blue-50 text-blue-800 border border-blue-200'
                              }`}
                            >
                              {result.change}
                            </span>
                          ) : (
                            <span className="text-slate-300 font-normal">—</span>
                          )}
                        </td>

                        {/* Reference Range */}
                        <td className="px-4 py-3.5 text-slate-700 text-xs">
                          {result.resolved_reference_text ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono">{result.resolved_reference_text}</span>
                              {result.resolved_reference_label && (
                                <span className="text-[10px] text-indigo-600 font-semibold">
                                  ({result.resolved_reference_label})
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="font-mono">{result.reference_range || '—'}</span>
                          )}
                        </td>

                        {/* Flag Badge (Visual & Semantic distinction) */}
                        <td className="px-4 py-3.5">
                          {isCritical ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-600 text-white animate-pulse">
                              <AlertOctagon className="w-3 h-3" />
                              {result.flag}
                            </span>
                          ) : isAbnormal ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <AlertTriangle className="w-3 h-3 text-rose-600" />
                              {result.flag}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              {isRTL ? 'طبيعي' : 'NORMAL'}
                            </span>
                          )}
                        </td>

                        {/* Workflow Status */}
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                              result.status === 'AMENDED'
                                ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            <ShieldCheck className="w-3 h-3 text-slate-500" />
                            {result.status || 'FINAL'}
                          </span>
                        </td>

                        {/* Action: Focus on Line Chart */}
                        <td className="px-4 py-3.5 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTestId(result.test_definition_id);
                              window.scrollTo({ top: 300, behavior: 'smooth' });
                            }}
                            className="p-1.5 hover:bg-indigo-50 text-indigo-600 rounded-lg transition-colors inline-flex items-center gap-1 text-[11px] font-bold"
                            title={t('history.showInChart') || 'View in Chart'}
                          >
                            <Activity className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{isRTL ? 'المسار' : 'Chart'}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredResults.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-6 py-12 text-center text-slate-500">
                        <div className="flex flex-col items-center justify-center">
                          <div className="p-3 bg-slate-100 rounded-2xl mb-2 text-slate-400">
                            <Search className="w-6 h-6" />
                          </div>
                          <p className="font-bold text-slate-700 text-sm">
                            {isRTL ? 'لا توجد نتائج تطابق معايير البحث والتصفية' : 'No results match your search or filter criteria'}
                          </p>
                          <p className="text-xs text-slate-400 mt-1">
                            {isRTL ? 'جرب تغيير كلمة البحث أو إعادة تعيين الفلاتر' : 'Try adjusting the search query or reset filters'}
                          </p>
                          <button
                            type="button"
                            onClick={clearAllFilters}
                            className="mt-3 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl text-xs transition-colors"
                          >
                            {isRTL ? 'إعادة ضبط كل الفلاتر' : 'Reset All Filters'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      </div>

      {/* Print Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-5xl h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
            <div className="flex items-center justify-between p-4 bg-white border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-800">
                {t('reports.preview') || 'Preview'} ({selectedResultIds.size}{' '}
                {t('history.resultsSelected') || 'results selected'})
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLetterheadMode(!letterheadMode)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs border transition-all cursor-pointer ${
                    letterheadMode
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                  title={
                    letterheadMode
                      ? (locale === 'ar' ? 'وضع الورق المروّس نشط (رأس وتذييل فارغين لطباعة هوية المعمل)' : 'Letterhead Mode Active (Empty header & footer for pre-printed paper)')
                      : (locale === 'ar' ? 'عرض الترويسة الرقمية الكاملة' : 'Show Full Digital Letterhead')
                  }
                >
                  <span>{letterheadMode ? '📄' : '🖨️'}</span>
                  <span>
                    {letterheadMode
                      ? (locale === 'ar' ? 'ورق مروّس (بدون ترويسة)' : 'Pre-printed Stationery')
                      : (locale === 'ar' ? 'ترويسة رقمية' : 'Digital Letterhead')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={generatePDF}
                  disabled={isGeneratingPdf}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl font-bold text-xs cursor-pointer"
                >
                  {isGeneratingPdf ? <Clock className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                  {t('reports.savePdf') || 'Save PDF'}
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs shadow-xs cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  {t('patients.printReport') || 'Print'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreview(false)}
                  className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-500 transition-colors ml-2 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-8 flex justify-center bg-slate-100/70 border-t border-slate-100">
              <div className="shadow-xl bg-white overflow-hidden print-wrapper relative w-[210mm] border border-slate-200/60 rounded-xs">
                <HistoryReportTemplate
                  ref={componentRef}
                  patient={patient}
                  results={results.filter((r) => selectedResultIds.has(r.id))}
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  testCatalog={testCatalog}
                  selectedTestId={selectedTestId}
                  primaryIntelligence={timeIntelligence}
                  letterheadMode={letterheadMode}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Multi-channel WhatsApp / Email Dispatch Modal */}
      {isDispatchModalOpen && patient && (
        <LongitudinalDispatchModal
          isOpen={isDispatchModalOpen}
          onClose={() => setIsDispatchModalOpen(false)}
          patientId={patient.patient_id}
          patientNameEn={patient.name_en}
          patientNameAr={patient.name_ar}
          defaultPhone={patient.phone}
          dateFrom={dateFrom}
          dateTo={dateTo}
          results={selectedForDispatch}
          onTriggerPrint={handlePrint}
          onTriggerPdf={generatePDF}
        />
      )}
    </div>
  );
};

export default PatientHistory;
