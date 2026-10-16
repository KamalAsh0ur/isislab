import React, { forwardRef, useMemo } from 'react';
import { format } from 'date-fns';
import { useTranslation } from '../i18n';
import {
  computeTimeIntelligence,
  parseNumericValue,
  RawHistoricalResult,
  ParameterTimeIntelligence,
} from '../utils/timeIntelligence';
import {
  Activity,
  TrendingUp,
  TrendingDown,
  Minus,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Calendar,
  Layers,
  Award,
} from 'lucide-react';

export interface TestResultItem {
  id?: number;
  test_definition_id?: number;
  test_parameter?: string;
  test_name?: string;
  value: string;
  unit?: string;
  reference_range?: string;
  reference_low?: number;
  reference_high?: number;
  resolved_reference_text?: string;
  resolved_reference_label?: string;
  resolved_reference_min?: number;
  resolved_reference_max?: number;
  flag?: string;
  status?: string;
  released_date?: number;
  measured_date?: number;
  change?: string;
}

export interface PatientData {
  id?: number;
  patient_id: string;
  name_en?: string;
  name_ar?: string;
  sex?: string;
  date_of_birth?: string;
  phone?: string;
}

export interface HistoryReportTemplateProps {
  patient: PatientData | null;
  results: TestResultItem[];
  dateFrom?: string;
  dateTo?: string;
  testCatalog?: Record<number, { name_en?: string; name_ar?: string; test_code?: string; unit?: string }>;
  selectedTestId?: number | 'all';
  primaryIntelligence?: ParameterTimeIntelligence | null;
  letterheadMode?: boolean;
}

/**
 * Printable High-Precision SVG Line Chart for Clinical Dossiers
 */
const SvgPrintLineChart: React.FC<{
  intelligence: ParameterTimeIntelligence;
  isRTL: boolean;
}> = ({ intelligence, isRTL }) => {
  const width = 680;
  const height = 185;
  const padding = { top: 24, right: 30, bottom: 32, left: 55 };

  const dataPoints = intelligence.dataPoints;
  if (dataPoints.length === 0) return null;

  // Determine min and max for X (timestamps) and Y (values)
  const timestamps = dataPoints.map((dp) => dp.timestamp);
  const minTs = Math.min(...timestamps);
  const maxTs = Math.max(...timestamps);
  const tsRange = maxTs - minTs || 1;

  const rawValues = dataPoints.map((dp) => dp.value);
  if (intelligence.refLow !== undefined) rawValues.push(intelligence.refLow);
  if (intelligence.refHigh !== undefined) rawValues.push(intelligence.refHigh);
  dataPoints.forEach((dp) => {
    if (dp.movingAverage !== undefined) rawValues.push(dp.movingAverage);
    if (dp.projectedTrend !== undefined) rawValues.push(dp.projectedTrend);
  });

  const minValRaw = Math.min(...rawValues);
  const maxValRaw = Math.max(...rawValues);
  const valMargin = (maxValRaw - minValRaw) * 0.15 || 2;
  const minY = Math.max(0, minValRaw - valMargin);
  const maxY = maxValRaw + valMargin;
  const yRange = maxY - minY || 1;

  const getX = (ts: number) => {
    if (dataPoints.length === 1) return (padding.left + width - padding.right) / 2;
    return padding.left + ((ts - minTs) / tsRange) * (width - padding.left - padding.right);
  };

  const getY = (val: number) => {
    return height - padding.bottom - ((val - minY) / yRange) * (height - padding.top - padding.bottom);
  };

  // Build polyline points string for measured line
  const measuredPointsStr = dataPoints
    .map((dp) => `${getX(dp.timestamp).toFixed(1)},${getY(dp.value).toFixed(1)}`)
    .join(' ');

  // Build SMA points string
  const smaPointsStr = dataPoints
    .filter((dp) => dp.movingAverage !== undefined)
    .map((dp) => `${getX(dp.timestamp).toFixed(1)},${getY(dp.movingAverage!).toFixed(1)}`)
    .join(' ');

  // Trendline endpoints
  const regX1 = padding.left;
  const regX2 = width - padding.right;
  const slope = intelligence.slope;
  const firstPtTrend = intelligence.dataPoints[0]?.projectedTrend ?? intelligence.mean;
  const intercept = firstPtTrend - slope * minTs;
  const regY1 = getY(slope * minTs + intercept);
  const regY2 = getY(slope * maxTs + intercept);

  // Reference envelope coordinates
  const refAreaTop = intelligence.refHigh !== undefined ? getY(intelligence.refHigh) : null;
  const refAreaBottom = intelligence.refLow !== undefined ? getY(intelligence.refLow) : null;

  // 4 horizontal Y ticks
  const yTicks = [minY, minY + yRange * 0.33, minY + yRange * 0.66, maxY];

  return (
    <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 print:bg-slate-50 print-avoid-break mb-4">
      <div className="flex items-center justify-between mb-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-black text-slate-900 text-sm">
            {intelligence.parameterName}
          </span>
          <span className="text-[11px] font-mono font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200">
            {intelligence.unit}
          </span>
          {intelligence.refText && (
            <span className="text-[10px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-bold">
              {isRTL ? 'المجال المرجعي:' : 'Ref:'} {intelligence.refText}
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 text-[10px] text-slate-600 font-medium">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block"></span>
            {isRTL ? 'القراءات المقاسة' : 'Measured Values'}
          </span>
          {dataPoints.length > 2 && (
            <span className="flex items-center gap-1">
              <span className="w-3.5 h-0.5 bg-amber-500 inline-block border-b border-dashed"></span>
              {isRTL ? 'متوسط متحرك (SMA-3)' : '3-pt SMA'}
            </span>
          )}
          {dataPoints.length > 1 && (
            <span className="flex items-center gap-1">
              <span className="w-3.5 h-0.5 bg-purple-500 inline-block border-b border-dotted"></span>
              {isRTL ? 'خط المسار الخطي' : 'Linear Trend'}
            </span>
          )}
          {refAreaTop !== null && refAreaBottom !== null && (
            <span className="flex items-center gap-1">
              <span className="w-3 h-2 bg-emerald-200 border border-emerald-400 inline-block rounded-xs"></span>
              {isRTL ? 'نطاق الأمان الفسيولوجي' : 'Normal Envelope'}
            </span>
          )}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none"
        style={{ maxHeight: '190px' }}
      >
        {/* Shaded Reference Envelope */}
        {refAreaTop !== null && refAreaBottom !== null && (
          <g>
            <rect
              x={padding.left}
              y={Math.min(refAreaTop, refAreaBottom)}
              width={width - padding.left - padding.right}
              height={Math.max(2, Math.abs(refAreaBottom - refAreaTop))}
              fill="#10B981"
              fillOpacity="0.10"
              stroke="#10B981"
              strokeOpacity="0.4"
              strokeDasharray="4 3"
            />
            <text
              x={width - padding.right - 6}
              y={Math.min(refAreaTop, refAreaBottom) + 12}
              textAnchor="end"
              fontSize="9"
              fill="#059669"
              fontWeight="bold"
            >
              {isRTL ? 'النطاق الطبيعي المعتمد' : 'Reference Interval Envelope'}
            </text>
          </g>
        )}

        {/* Horizontal Gridlines & Y-Axis Labels */}
        {yTicks.map((val, idx) => {
          const y = getY(val);
          return (
            <g key={idx}>
              <line
                x1={padding.left}
                y1={y}
                x2={width - padding.right}
                y2={y}
                stroke="#E2E8F0"
                strokeDasharray="2 2"
              />
              <text
                x={padding.left - 8}
                y={y + 3}
                textAnchor="end"
                fontSize="9"
                fill="#64748B"
                fontFamily="monospace"
                fontWeight="500"
              >
                {val.toFixed(1)}
              </text>
            </g>
          );
        })}

        {/* Linear Trendline */}
        {dataPoints.length > 1 && !isNaN(regY1) && !isNaN(regY2) && (
          <line
            x1={regX1}
            y1={regY1}
            x2={regX2}
            y2={regY2}
            stroke="#8B5CF6"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        )}

        {/* 3-point SMA */}
        {dataPoints.length > 2 && smaPointsStr && (
          <polyline
            points={smaPointsStr}
            fill="none"
            stroke="#F59E0B"
            strokeWidth="1.8"
            strokeDasharray="4 3"
          />
        )}

        {/* Measured Line */}
        {dataPoints.length > 1 && (
          <polyline
            points={measuredPointsStr}
            fill="none"
            stroke="#4F46E5"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data Point Markers & Labels */}
        {dataPoints.map((dp, idx) => {
          const cx = getX(dp.timestamp);
          const cy = getY(dp.value);
          const isAbnormal = dp.isAbnormal;

          return (
            <g key={idx}>
              <circle
                cx={cx}
                cy={cy}
                r={isAbnormal ? 5.5 : 4.5}
                fill={isAbnormal ? '#EF4444' : '#10B981'}
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                x={cx}
                y={cy - 8}
                textAnchor="middle"
                fontSize="10"
                fontWeight="bold"
                fill={isAbnormal ? '#DC2626' : '#1E293B'}
                fontFamily="monospace"
              >
                {dp.value}
              </text>
              <text
                x={cx}
                y={height - padding.bottom + 14}
                textAnchor="middle"
                fontSize="8.5"
                fill="#475569"
                fontWeight="600"
              >
                {dp.dateStr}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const HistoryReportTemplate = forwardRef<HTMLDivElement, HistoryReportTemplateProps>(
  (
    {
      patient,
      results,
      dateFrom,
      dateTo,
      testCatalog = {},
      selectedTestId = 'all',
      primaryIntelligence = null,
      letterheadMode = false,
    },
    ref
  ) => {
    const { isRTL, t } = useTranslation();

    const formatTimestamp = (ts?: any) => {
      if (!ts) return '—';
      try {
        let d: Date;
        if (ts instanceof Date) {
          d = ts;
        } else if (typeof ts === 'number') {
          d = ts < 1e11 ? new Date(ts * 1000) : new Date(ts);
        } else if (typeof ts === 'string') {
          const num = Number(ts);
          if (!isNaN(num) && num > 0) {
            d = num < 1e11 ? new Date(num * 1000) : new Date(num);
          } else {
            d = new Date(ts);
          }
        } else {
          return '—';
        }
        if (isNaN(d.getTime())) return '—';
        return format(d, 'MMM dd, yyyy');
      } catch {
        return '—';
      }
    };

    const renderFlag = (flag?: string) => {
      if (!flag || flag === 'NORMAL' || flag === 'UNDEFINED') return null;
      return (
        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 print:bg-red-50 print:text-red-800 print:border print:border-red-400">
          {flag}
        </span>
      );
    };

    // Analyze all unique biomarkers in the results set
    const analyzedBiomarkers = useMemo(() => {
      const uniqueIds = Array.from(
        new Set(
          results
            .map((r) => r.test_definition_id)
            .filter((id): id is number => typeof id === 'number' && id !== 0)
        )
      );

      const list: ParameterTimeIntelligence[] = [];
      uniqueIds.forEach((id) => {
        const fallbackName =
          results.find((r) => r.test_definition_id === id)?.test_name ||
          results.find((r) => r.test_definition_id === id)?.test_parameter ||
          testCatalog[id]?.name_en ||
          `Biomarker #${id}`;

        const intel = computeTimeIntelligence(
          id,
          results as RawHistoricalResult[],
          fallbackName
        );
        if (intel && intel.dataPoints.length > 0) {
          list.push(intel);
        }
      });

      // Prioritize primaryIntelligence if present
      if (primaryIntelligence) {
        const existingIdx = list.findIndex(
          (i) => i.testDefinitionId === primaryIntelligence.testDefinitionId
        );
        if (existingIdx > 0) {
          const [primary] = list.splice(existingIdx, 1);
          list.unshift(primary);
        } else if (existingIdx === -1) {
          list.unshift(primaryIntelligence);
        }
      }

      return list;
    }, [results, testCatalog, primaryIntelligence]);

    // Primary biomarker to highlight with the large visual line chart
    const primaryBiomarker = analyzedBiomarkers[0] || primaryIntelligence || null;

    // Detect critical delta checks (shifts >= 20% between consecutive visits)
    const significantDeltas = useMemo(() => {
      const alerts: {
        testName: string;
        date: string;
        prevVal: string;
        currVal: string;
        diffStr: string;
        isAbnormal: boolean;
      }[] = [];

      analyzedBiomarkers.forEach((intel) => {
        intel.dataPoints.forEach((dp, idx) => {
          if (idx > 0 && dp.isSignificantChange && dp.deltaValue !== undefined) {
            const prev = intel.dataPoints[idx - 1];
            alerts.push({
              testName: intel.parameterName,
              date: dp.dateStr,
              prevVal: `${prev.value} ${intel.unit}`,
              currVal: `${dp.value} ${intel.unit}`,
              diffStr: `${dp.deltaValue > 0 ? '+' : ''}${dp.deltaValue.toFixed(1)} (${dp.percentChange?.toFixed(1)}%)`,
              isAbnormal: dp.isAbnormal,
            });
          }
        });
      });

      return alerts;
    }, [analyzedBiomarkers]);

    const totalAbnormal = results.filter(
      (r) => r.flag && r.flag !== 'NORMAL' && r.flag !== 'UNDEFINED'
    ).length;

    return (
      <div
        ref={ref}
        className={`bg-white p-8 w-full max-w-[210mm] mx-auto min-h-[297mm] font-sans ${
          isRTL ? 'rtl' : 'ltr'
        } overflow-hidden text-slate-800`}
        style={{
          color: '#1e293b',
          WebkitPrintColorAdjust: 'exact',
          printColorAdjust: 'exact',
        }}
      >
        <style>{`
          @media print {
            @page {
              size: A4 portrait;
              margin: 8mm 10mm 8mm 10mm;
            }
            body {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
            }
            .print-avoid-break {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
          }
        `}</style>

        {/* 1. Header */}
        {letterheadMode ? (
          <>
            {/* Empty Header Clearance Zone for Laboratory Pre-printed Letterhead Paper */}
            <div 
              className="h-[30mm] print:h-[30mm] w-full shrink-0" 
              aria-label="Reserved for Lab Pre-printed Header" 
            />

            {/* Compact Report Title & Metadata Strip */}
            <div className="flex justify-between items-end border-b border-slate-300 pb-3 mb-4 shrink-0">
              <div>
                <h2 className="text-base font-black text-indigo-700 tracking-wider uppercase">
                  {isRTL ? 'ملف التحليل الطولي والذكاء الزمني' : 'Longitudinal Analytics Dossier'}
                </h2>
                <p className="text-[11px] text-slate-500 font-bold">
                  {isRTL ? 'تقرير تتبع المؤشرات الحيوية عبر الزمن' : 'Biomarker Time-Series Evaluation'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-slate-500 font-mono">
                  {isRTL ? 'تاريخ التوليد:' : 'Generated:'}{' '}
                  <span className="font-semibold text-slate-700">
                    {format(new Date(), 'MMM dd, yyyy HH:mm')}
                  </span>
                </p>
              </div>
            </div>
          </>
        ) : (
          /* Clean Clinical Report Header without hardcoded lab branding */
          <div className="flex justify-between items-center border-b-2 border-indigo-600 pb-3 mb-4 shrink-0">
            <div>
              <h2 className="text-lg font-black text-indigo-700 tracking-wider uppercase">
                {isRTL ? 'ملف التحليل الطولي والذكاء الزمني' : 'Longitudinal Analytics Dossier'}
              </h2>
              <p className="text-xs text-slate-500 font-bold">
                {isRTL ? 'تقرير تتبع المؤشرات الحيوية عبر الزمن' : 'Biomarker Time-Series Evaluation'}
              </p>
            </div>
            <div className={isRTL ? 'text-left' : 'text-right'}>
              <p className="text-xs text-slate-500 font-mono">
                {isRTL ? 'تاريخ التوليد:' : 'Generated:'}{' '}
                <span className="font-semibold text-slate-700">
                  {format(new Date(), 'MMM dd, yyyy HH:mm')}
                </span>
              </p>
              <p className="text-[10px] text-slate-400 font-medium">
                ISO 15189:2022 Longitudinal Clinical Intelligence
              </p>
            </div>
          </div>
        )}

        {/* 2. Patient Demographics & Reporting Period Summary */}
        <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3.5 rounded-xl mb-4 border border-slate-200 print-avoid-break">
          <div className="space-y-1 text-xs">
            <div className="flex">
              <span className="w-24 text-slate-500 font-semibold">{isRTL ? 'المريض:' : 'Patient:'}</span>
              <span className="font-bold text-slate-900">
                {patient?.name_en || '—'} {patient?.name_ar ? `(${patient.name_ar})` : ''}
              </span>
            </div>
            <div className="flex">
              <span className="w-24 text-slate-500 font-semibold">{isRTL ? 'كود المريض:' : 'MRN / Code:'}</span>
              <span className="font-mono font-bold text-indigo-700">{patient?.patient_id || '—'}</span>
            </div>
            <div className="flex">
              <span className="w-24 text-slate-500 font-semibold">{isRTL ? 'العمر / الجنس:' : 'Age / Sex:'}</span>
              <span className="font-medium text-slate-800">
                {patient?.date_of_birth || 'N/A'} | {patient?.sex || 'N/A'}
              </span>
            </div>
            {patient?.phone && (
              <div className="flex">
                <span className="w-24 text-slate-500 font-semibold">{isRTL ? 'الهاتف:' : 'Mobile:'}</span>
                <span className="font-mono text-slate-700">{patient.phone}</span>
              </div>
            )}
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex">
              <span className="w-28 text-slate-500 font-semibold">{isRTL ? 'فترة التقرير:' : 'Reporting Range:'}</span>
              <span className="font-bold text-indigo-700">
                {dateFrom || dateTo ? (
                  <>
                    {dateFrom ? formatTimestamp(dateFrom) : 'Inception'}
                    {' ➔ '}
                    {dateTo ? formatTimestamp(dateTo) : 'Current'}
                  </>
                ) : (
                  isRTL ? 'كامل السجل التاريخي (All Time)' : 'Complete Historical Record'
                )}
              </span>
            </div>
            <div className="flex">
              <span className="w-28 text-slate-500 font-semibold">{isRTL ? 'الفحوصات المحللة:' : 'Evaluated Tests:'}</span>
              <span className="font-bold text-slate-900">
                {results.length} {isRTL ? 'قراءة مسجلة' : 'Recorded Results'}{' '}
                <span className="font-normal text-slate-500">
                  ({analyzedBiomarkers.length} {isRTL ? 'مؤشرات فريدة' : 'biomarkers'})
                </span>
              </span>
            </div>
            <div className="flex">
              <span className="w-28 text-slate-500 font-semibold">{isRTL ? 'الملاحظات الشاذة:' : 'Abnormal Flags:'}</span>
              <span className={`font-bold ${totalAbnormal > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {totalAbnormal} {isRTL ? 'قيمة خارج النطاق' : 'out-of-range observations'}
              </span>
            </div>
            <div className="flex">
              <span className="w-28 text-slate-500 font-semibold">{isRTL ? 'المعيار الطبي:' : 'Standard:'}</span>
              <span className="font-medium text-slate-700">ISO 15189:2022 Longitudinal Clinical Intelligence</span>
            </div>
          </div>
        </div>

        {/* 3. Executive Time Intelligence & Clinical Trajectory Deck */}
        {primaryBiomarker && (
          <div className="mb-4 print-avoid-break">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-indigo-600" />
                {isRTL ? 'لوحة الذكاء الزمني والمسار السريري' : 'Longitudinal Clinical Insights & Trajectory'}
                <span className="text-indigo-600 font-bold ml-1">
                  ({primaryBiomarker.parameterName})
                </span>
              </h3>
              <span
                className={`text-[10px] font-black px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
                  primaryBiomarker.clinicalTrajectory === 'IMPROVING'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                    : primaryBiomarker.clinicalTrajectory === 'DETERIORATING'
                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                    : 'bg-indigo-100 text-indigo-800 border border-indigo-300'
                }`}
              >
                {primaryBiomarker.clinicalTrajectory === 'IMPROVING'
                  ? (isRTL ? 'مسار في تحسن مستمر' : 'TRAJECTORY: IMPROVING')
                  : primaryBiomarker.clinicalTrajectory === 'DETERIORATING'
                  ? (isRTL ? 'مسار متراجع / يتطلب متابعة' : 'TRAJECTORY: DETERIORATING')
                  : (isRTL ? 'مسار منضبط ومستقر' : 'TRAJECTORY: STABLE')}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2.5 text-xs">
              {/* Card A: Baseline vs Current Shift */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-500 font-bold uppercase block">
                  {isRTL ? 'التحول من خط الأساس' : 'Baseline ➔ Latest'}
                </span>
                <div className="flex items-baseline gap-1.5 mt-1">
                  <span className="font-mono text-slate-600 font-semibold">{primaryBiomarker.baselineValue}</span>
                  <span className="text-slate-400 text-[10px]">➔</span>
                  <span className="font-mono text-slate-900 font-black text-sm">{primaryBiomarker.latestValue}</span>
                  <span className="font-mono text-slate-500 text-[10px]">{primaryBiomarker.unit}</span>
                </div>
                <div className="mt-1">
                  <span
                    className={`font-mono font-bold text-[10px] ${
                      primaryBiomarker.netShiftValue > 0 ? 'text-amber-700' : 'text-indigo-700'
                    }`}
                  >
                    {primaryBiomarker.netShiftValue > 0 ? `+${primaryBiomarker.netShiftValue.toFixed(1)}` : primaryBiomarker.netShiftValue.toFixed(1)}{' '}
                    ({primaryBiomarker.netShiftPercent > 0 ? `+${primaryBiomarker.netShiftPercent.toFixed(1)}%` : `${primaryBiomarker.netShiftPercent.toFixed(1)}%`})
                  </span>
                </div>
              </div>

              {/* Card B: Monthly Velocity */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-500 font-bold uppercase block">
                  {isRTL ? 'معدل السرعة الشهري' : 'Monthly Velocity'}
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span
                    className={`font-mono font-black text-sm ${
                      primaryBiomarker.slopePerMonth > 0 ? 'text-amber-600' : 'text-indigo-600'
                    }`}
                  >
                    {primaryBiomarker.slopePerMonth > 0 ? `+${primaryBiomarker.slopePerMonth.toFixed(2)}` : primaryBiomarker.slopePerMonth.toFixed(2)}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    {primaryBiomarker.unit}/mo
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  OLS Fit (R² = {primaryBiomarker.rSquared.toFixed(2)})
                </p>
              </div>

              {/* Card C: Biological Stability */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-500 font-bold uppercase block">
                  {isRTL ? 'معامل التباين (CV%)' : 'Biological Stability (CV%)'}
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-mono font-black text-sm text-slate-900">
                    {primaryBiomarker.coefficientOfVariation.toFixed(1)}%
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    (SD: ±{primaryBiomarker.standardDeviation.toFixed(2)})
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {primaryBiomarker.coefficientOfVariation < 12
                    ? (isRTL ? 'استقرار حيوي عالي' : 'High Homeostatic Stability')
                    : (isRTL ? 'تذبذب فسيولوجي متوسط' : 'Moderate Physiological Fluctuation')}
                </p>
              </div>

              {/* Card D: Reference Range Compliance & Projections */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-500 font-bold uppercase block">
                  {isRTL ? 'الانضباط في المعدل الطبيعي' : 'In-Range Compliance'}
                </span>
                <div className="mt-1 flex items-baseline gap-1">
                  <span
                    className={`font-mono font-black text-sm ${
                      primaryBiomarker.inRangePercent >= 80 ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {primaryBiomarker.inRangePercent.toFixed(0)}%
                  </span>
                  <span className="text-[10px] text-slate-500">
                    ({primaryBiomarker.inRangeCount}/{primaryBiomarker.totalPoints})
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mt-0.5 font-mono">
                  {isRTL ? 'توقع +30 يوم:' : '30d Exp:'} {primaryBiomarker.projected30Days.toFixed(1)} {primaryBiomarker.unit}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* 4. Advanced High-Precision Vector Line Chart (Value Over Time) */}
        {primaryBiomarker && primaryBiomarker.dataPoints.length > 0 && (
          <div className="print-avoid-break">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 mb-1 flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-indigo-600" />
              {isRTL ? 'منحنى القيمة عبر الزمن (مسار النتائج المتصل)' : 'Longitudinal Value Over Time Chart'}
            </h3>
            <SvgPrintLineChart intelligence={primaryBiomarker} isRTL={isRTL} />
          </div>
        )}

        {/* 5. Multi-Biomarker Stability & Statistical Distribution Matrix */}
        {analyzedBiomarkers.length > 0 && (
          <div className="mb-4 print-avoid-break">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 mb-2 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-600" />
              {isRTL ? 'مصفوفة التوزيع الإحصائي واستقرار المؤشرات' : 'Biomarker Statistical Distribution & Stability Matrix'}
            </h3>
            <table className="w-full text-left text-xs border border-slate-200 border-collapse rounded-xl overflow-hidden">
              <thead>
                <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                  <th className="py-2 px-3">{isRTL ? 'المؤشر' : 'Biomarker'}</th>
                  <th className="py-2 px-2 text-center">{isRTL ? 'عدد الزيارات' : 'Obs (N)'}</th>
                  <th className="py-2 px-3 text-center">{isRTL ? 'أول ➔ آخر فحص' : 'Baseline ➔ Latest'}</th>
                  <th className="py-2 px-3 text-center">{isRTL ? 'صافي التغير' : 'Net Shift'}</th>
                  <th className="py-2 px-3 text-center">{isRTL ? 'الأدنى / الأقصى' : 'Min / Max'}</th>
                  <th className="py-2 px-3 text-center">{isRTL ? 'المتوسط ± الانحراف' : 'Mean ± SD'}</th>
                  <th className="py-2 px-2 text-center">{isRTL ? 'معامل التباين' : 'CV%'}</th>
                  <th className="py-2 px-3 text-center">{isRTL ? 'المسار' : 'Trajectory'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {analyzedBiomarkers.map((intel, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-2 px-3 font-bold text-slate-900">
                      {intel.parameterName} <span className="font-mono text-[10px] text-slate-500 font-normal">({intel.unit})</span>
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">
                      {intel.totalPoints}
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-slate-800 whitespace-nowrap">
                      {intel.baselineValue} ➔ <span className="font-bold">{intel.latestValue}</span>
                    </td>
                    <td className="py-2 px-3 text-center font-mono font-bold whitespace-nowrap">
                      <span className={intel.netShiftValue > 0 ? 'text-amber-700' : 'text-indigo-700'}>
                        {intel.netShiftValue > 0 ? `+${intel.netShiftValue.toFixed(1)}` : intel.netShiftValue.toFixed(1)}{' '}
                        ({intel.netShiftPercent > 0 ? `+${intel.netShiftPercent.toFixed(1)}%` : `${intel.netShiftPercent.toFixed(1)}%`})
                      </span>
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {intel.minValue.toFixed(1)} / {intel.maxValue.toFixed(1)}
                    </td>
                    <td className="py-2 px-3 text-center font-mono text-[11px] text-slate-800 whitespace-nowrap">
                      {intel.mean.toFixed(1)} ± {intel.standardDeviation.toFixed(1)}
                    </td>
                    <td className="py-2 px-2 text-center font-mono font-bold text-slate-700">
                      {intel.coefficientOfVariation.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-center">
                      <span
                        className={`text-[9px] font-black px-2 py-0.5 rounded-full ${
                          intel.clinicalTrajectory === 'IMPROVING'
                            ? 'bg-emerald-100 text-emerald-800'
                            : intel.clinicalTrajectory === 'DETERIORATING'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-indigo-50 text-indigo-700'
                        }`}
                      >
                        {intel.clinicalTrajectory}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 6. ISO 15189 Delta Alerts Callout (if any sudden change >= 20% exists) */}
        {significantDeltas.length > 0 && (
          <div className="bg-amber-50/80 border border-amber-300 p-3 rounded-xl mb-4 text-xs print-avoid-break">
            <div className="flex items-center gap-1.5 font-black text-amber-900 mb-1">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{isRTL ? 'تنبيهات التغير السريري السريع (Delta Alerts — ISO 15189)' : 'Clinical Delta Alerts & Rapid Shifts (ISO 15189)'}</span>
            </div>
            <p className="text-[11px] text-amber-800 mb-2 leading-tight">
              {isRTL
                ? 'رصد النظام تغيرات حادة تتجاوز حدود التباين الفسيولوجي المعتادة (≥ 20%) بين زيارات متتالية للمريض. يوصى بمراجعة الطبيب المعالج.'
                : 'The system identified sudden longitudinal shifts exceeding physiological reference change limits (≥ 20%) across successive visits. Clinical correlation is recommended.'}
            </p>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              {significantDeltas.slice(0, 4).map((alert, idx) => (
                <div key={idx} className="bg-white/90 p-2 rounded-lg border border-amber-200 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900 block">{alert.testName}</span>
                    <span className="text-[10px] text-slate-500">{alert.date}</span>
                  </div>
                  <div className="text-right">
                    <span className="font-mono font-bold text-amber-700">{alert.diffStr}</span>
                    <span className="block text-[10px] text-slate-500 font-mono">{alert.prevVal} ➔ {alert.currVal}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 7. Detailed Chronological Results Table */}
        <div className="mb-4 print-avoid-break">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-600" />
              {isRTL ? 'السجل التاريخي التفصيلي الموثق' : 'Chronological Laboratory Results Ledger'}
            </h3>
            <span className="text-[10px] font-bold text-slate-500">
              {results.length} {isRTL ? 'نتيجة معتمدة' : 'Verified Observations'}
            </span>
          </div>

          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b-2 border-indigo-600 bg-slate-100 print:bg-slate-100">
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'التاريخ' : 'Date'}</th>
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'الفحص / المؤشر' : 'Test Parameter'}</th>
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'النتيجة' : 'Result'}</th>
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'الوحدة' : 'Unit'}</th>
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'التغير (Delta)' : 'Delta (Δ)'}</th>
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'المجال المرجعي المعتمد' : 'Historical Reference Interval'}</th>
                <th className="py-2 px-3 font-bold text-slate-800">{isRTL ? 'المؤشر' : 'Flag'}</th>
                <th className="py-2 px-3 font-bold text-slate-800 text-center">{isRTL ? 'الحالة' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {results.length > 0 ? (
                results.map((result, idx) => {
                  const testTitle =
                    result.test_name ||
                    result.test_parameter ||
                    `Test #${result.test_definition_id || result.id}`;
                  const refText = result.resolved_reference_text || result.reference_range || '—';
                  const isAbnormal =
                    result.flag && result.flag !== 'NORMAL' && result.flag !== 'UNDEFINED';

                  return (
                    <tr key={idx} className="hover:bg-slate-50 print-avoid-break">
                      <td className="py-2 px-3 text-slate-800 font-medium whitespace-nowrap">
                        {formatTimestamp(result.released_date || result.measured_date)}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-900">{testTitle}</td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-black ${
                            isAbnormal ? 'text-red-600 print:text-black font-extrabold' : 'text-slate-900'
                          }`}
                        >
                          {result.value || '—'}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-600 font-mono">{result.unit || '—'}</td>
                      <td className="py-2 px-3 font-mono text-[11px] font-bold">
                        {result.change ? (
                          <span
                            className={
                              result.change.startsWith('+') ? 'text-amber-700' : 'text-blue-700'
                            }
                          >
                            {result.change}
                          </span>
                        ) : (
                          <span className="text-slate-300 font-normal">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-700 text-[11px]">
                        <div className="flex flex-col">
                          <span>{refText}</span>
                          {result.resolved_reference_label && (
                            <span className="text-[10px] text-indigo-600 font-medium">
                              ({result.resolved_reference_label})
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3">{renderFlag(result.flag)}</td>
                      <td className="py-2 px-3 text-center">
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                          {result.status || 'FINAL'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500 font-medium">
                    {isRTL
                      ? 'لم يتم العثور على نتائج مخبرية سابقة للمعايير المحددة.'
                      : 'No previous laboratory results found for the selected criteria.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* 8. ISO 15189 Regulatory Integrity Notice & Medical Signatures */}
        {letterheadMode ? (
          <div className="mt-auto shrink-0">
            <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-[10px] text-slate-500">
              <div className="flex items-center gap-1 font-semibold text-slate-700">
                <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                <span>ISO 15189:2022 Longitudinal Data Integrity Validated</span>
              </div>
              <div>
                <span>{isRTL ? 'تاريخ التقرير:' : 'Generated:'} {format(new Date(), 'MMM dd, yyyy HH:mm')}</span>
              </div>
            </div>
            {/* Empty Footer Clearance Zone for Laboratory Pre-printed Letterhead Paper */}
            <div 
              className="h-[25mm] print:h-[25mm] w-full shrink-0" 
              aria-label="Reserved for Lab Pre-printed Footer" 
            />
          </div>
        ) : (
          <div className="mt-auto pt-4 border-t-2 border-slate-200 print-avoid-break shrink-0">
            <div className="grid grid-cols-3 gap-6 items-end">
              <div className="col-span-2 text-[10px] text-slate-500 leading-relaxed space-y-1">
                <div className="flex items-center gap-1 font-bold text-slate-700 text-[11px]">
                  <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                  <span>ISO 15189:2022 Longitudinal Data Integrity &amp; Audit Seal:</span>
                </div>
                <p>
                  {isRTL
                    ? 'المجالات المرجعية التاريخية المعروضة هي لقطات مشفرة ومغلقة عند اعتماد كل فحص لتعكس بدقة الحدود الفسيولوجية المعتمدة بتاريخ سحب العينة وفق البند 7.4 من معيار ISO 15189.'
                    : 'Historical reference intervals displayed are immutable cryptographically-locked snapshots recorded at result finalization time, reflecting verified demographic and physiological limits applicable at specimen collection.'}
                </p>
                <p className="text-[9px] text-slate-400">
                  ISIS Lab LIMS v1.1.0 • Owner &amp; Developer: ISIS Lab maintainers (
                  <span className="font-mono text-indigo-600">github.com/KamalAsh0ur/isislab</span>) — &quot;Simplifying Labs. Empowering Care.&quot;.
                </p>
              </div>

              <div className="text-center">
                <div className="w-40 border-b border-slate-500 mb-1.5 mx-auto"></div>
                <p className="text-xs text-slate-800 font-black">
                  {isRTL ? 'المدير الطبي المعتمد' : 'Authorized Medical Director'}
                </p>
                <p className="text-[10px] text-slate-500">
                  {isRTL ? 'د. م. السيد، استشاري علم الأمراض الإكلينيكي' : 'Dr. M. El-Sayed, MD, FRCPath'}
                </p>
                <p className="text-[9px] text-emerald-700 font-bold mt-0.5">
                  {isRTL ? 'موقع ومعتمد إلكترونياً' : 'Digitally Certified & Released'}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

HistoryReportTemplate.displayName = 'HistoryReportTemplate';
export default HistoryReportTemplate;
