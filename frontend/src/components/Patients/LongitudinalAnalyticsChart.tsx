import React, { useState, useMemo, useEffect } from 'react';
import { useTranslation } from '../../i18n';
import type { ParameterTimeIntelligence, RawHistoricalResult } from '../../utils/timeIntelligence';
import {
  buildMultiBiomarkerNormalizedMatrix,
} from '../../utils/timeIntelligence';
import {
  ResponsiveContainer,
  ComposedChart,
  LineChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ReferenceArea,
  ReferenceLine,
} from 'recharts';
import {
  Activity,
  Layers,
  Calendar,
  Sliders,
  Maximize2,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';

interface LongitudinalAnalyticsChartProps {
  intelligence: ParameterTimeIntelligence | null;
  allResults: RawHistoricalResult[];
  availableTestIds: number[];
  testCatalog: Record<number, { name_en?: string; name_ar?: string; test_code?: string; unit?: string }>;
  selectedTestId: number | 'all';
  onSelectTestId: (id: number | 'all') => void;
}

export const LongitudinalAnalyticsChart: React.FC<LongitudinalAnalyticsChartProps> = ({
  intelligence,
  allResults,
  availableTestIds,
  testCatalog,
  selectedTestId,
  onSelectTestId,
}) => {
  const { t, locale } = useTranslation();
  const isRTL = locale === 'ar';

  // Interactive Overlays Toggles
  const [showEnvelope, setShowEnvelope] = useState(true);
  const [showSMA, setShowSMA] = useState(true);
  const [showTrendline, setShowTrendline] = useState(true);

  // Chart View Mode: 'deep-dive' | 'multi-marker' | 'timeline'
  const [viewMode, setViewMode] = useState<'deep-dive' | 'multi-marker' | 'timeline'>('deep-dive');

  // Multi-marker selection
  const [selectedMultiTestIds, setSelectedMultiTestIds] = useState<number[]>(
    availableTestIds.slice(0, 4)
  );

  // Sync selectedMultiTestIds whenever availableTestIds arrives/updates
  useEffect(() => {
    if (availableTestIds.length > 0) {
      setSelectedMultiTestIds((prev) => {
        const valid = prev.filter((id) => availableTestIds.includes(id));
        if (valid.length > 0) return valid;
        return availableTestIds.slice(0, Math.min(4, availableTestIds.length));
      });
    }
  }, [availableTestIds]);

  // Sync viewMode when selectedTestId changes from parent
  useEffect(() => {
    if (selectedTestId !== 'all') {
      setViewMode('deep-dive');
    }
  }, [selectedTestId]);

  // Curated color palette for multi-marker chart
  const multiColors = ['#6366F1', '#10B981', '#F59E0B', '#EC4899', '#06B6D4', '#8B5CF6'];

  // Single test chart data
  const chartData = useMemo(() => {
    if (!intelligence) return [];
    return intelligence.dataPoints.map((dp) => ({
      ...dp,
      date: dp.dateStr,
      measured: dp.value,
      sma: dp.movingAverage,
      trend: dp.projectedTrend,
      refLow: dp.refLow,
      refHigh: dp.refHigh,
    }));
  }, [intelligence]);

  // Multi-marker chart data
  const multiMatrixData = useMemo(() => {
    return buildMultiBiomarkerNormalizedMatrix(allResults, selectedMultiTestIds);
  }, [allResults, selectedMultiTestIds]);

  const toggleMultiTest = (id: number) => {
    if (selectedMultiTestIds.includes(id)) {
      if (selectedMultiTestIds.length > 1) {
        setSelectedMultiTestIds(selectedMultiTestIds.filter((tId) => tId !== id));
      }
    } else {
      setSelectedMultiTestIds([...selectedMultiTestIds, id]);
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-xs border border-slate-200/90 p-6 space-y-5">
      
      {/* Studio Header & View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 tracking-tight">
                {viewMode === 'multi-marker'
                  ? t('history.viewMulti')
                  : viewMode === 'timeline'
                  ? t('history.viewTimeline')
                  : `${t('history.viewSingle')} — ${intelligence?.parameterName || 'Analysis'}`}
              </h3>
              <p className="text-xs text-slate-500">
                {t('history.timeIntelligenceSubtitle')}
              </p>
            </div>
          </div>
        </div>

        {/* View Mode Navigation Pills */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setViewMode('deep-dive')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              viewMode === 'deep-dive'
                ? 'bg-white text-indigo-700 shadow-xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>{t('history.viewSingle')}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('multi-marker')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              viewMode === 'multi-marker'
                ? 'bg-white text-indigo-700 shadow-xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t('history.viewMulti')}</span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              viewMode === 'timeline'
                ? 'bg-white text-indigo-700 shadow-xs font-black'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>{t('history.viewTimeline')}</span>
          </button>
        </div>
      </div>

      {/* View Mode 1: Single Biomarker Value Over Time Line Chart */}
      {viewMode === 'deep-dive' && (
        <div className="space-y-4">
          
          {/* Biomarker Selector Chips for Value Over Time Line Chart */}
          {availableTestIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 p-2.5 bg-slate-50/80 rounded-xl border border-slate-100 text-xs">
              <span className="text-slate-500 font-bold flex items-center gap-1 mr-1">
                <Activity className="w-3.5 h-3.5 text-indigo-500" />
                {t('history.testParameter')}:
              </span>
              {availableTestIds.map((tId) => {
                const td = testCatalog[tId];
                const name = td?.name_en || td?.name_ar || td?.test_code || `Test #${tId}`;
                const isCurrent = tId === intelligence?.testDefinitionId;
                return (
                  <button
                    key={tId}
                    type="button"
                    onClick={() => onSelectTestId(tId)}
                    className={`px-3 py-1 rounded-full font-bold transition-all cursor-pointer ${
                      isCurrent
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'bg-white hover:bg-slate-200 text-slate-700 border border-slate-200'
                    }`}
                  >
                    {name}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => onSelectTestId('all')}
                className={`px-3 py-1 rounded-full font-bold transition-all cursor-pointer ${
                  selectedTestId === 'all'
                    ? 'bg-slate-800 text-white shadow-xs'
                    : 'bg-white hover:bg-slate-200 text-slate-700 border border-slate-200'
                }`}
              >
                {isRTL ? 'كل الفحوصات في الجدول' : 'All in Table'}
              </button>
            </div>
          )}

          {!intelligence || chartData.length === 0 ? (
            <div className="h-72 w-full flex flex-col items-center justify-center p-6 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200">
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl mb-3 shadow-xs">
                <TrendingUp className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-slate-800 mb-1">
                {isRTL ? 'لا تتوفر نتائج عددية لرسم المنحنى' : 'No Numeric Data for Line Chart'}
              </h4>
              <p className="text-xs text-slate-500 max-w-sm">
                {isRTL
                  ? 'يتطلب رسم منحنى القيمة عبر الزمن نتائج فحص رقمية مسجلة في زيارات المريض.'
                  : 'A line chart over time requires numeric test results recorded across patient visits.'}
              </p>
            </div>
          ) : (
            <>
              {/* Interactive Feature Overlay Toggles */}
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50/70 p-3 rounded-xl border border-slate-100">
                <span className="text-slate-500 font-bold flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-indigo-500" />
                  Chart Overlays:
                </span>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium select-none">
                    <input
                      type="checkbox"
                      checked={showEnvelope}
                      onChange={(e) => setShowEnvelope(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="flex items-center gap-1">
                      <span className="w-3 h-2 rounded bg-emerald-200 border border-emerald-400 inline-block"></span>
                      {t('history.envelope')}
                    </span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium select-none">
                    <input
                      type="checkbox"
                      checked={showSMA}
                      onChange={(e) => setShowSMA(e.target.checked)}
                      className="rounded border-slate-300 text-amber-500 focus:ring-amber-500"
                    />
                    <span className="flex items-center gap-1">
                      <span className="w-3.5 h-0.5 bg-amber-500 inline-block"></span>
                      {t('history.sma')}
                    </span>
                  </label>

                  <label className="flex items-center gap-1.5 cursor-pointer text-slate-700 font-medium select-none">
                    <input
                      type="checkbox"
                      checked={showTrendline}
                      onChange={(e) => setShowTrendline(e.target.checked)}
                      className="rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                    />
                    <span className="flex items-center gap-1">
                      <span className="w-3.5 h-0.5 bg-purple-500 border-dotted inline-block"></span>
                      {t('history.trendline')}
                    </span>
                  </label>
                </div>
              </div>

              {chartData.length === 1 && (
                <div className="flex items-center gap-2 p-2.5 bg-blue-50/70 border border-blue-200/60 rounded-xl text-xs text-blue-800">
                  <AlertCircle className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>
                    {isRTL
                      ? `تم تسجيل قراءة واحدة فقط لهذا الفحص (${chartData[0].measured} ${intelligence.unit}) في ${chartData[0].date}. سيتم تفعيل حسابات التغير والاتجاه تلقائياً عند إضافة قراءات جديدة.`
                      : `Single observation recorded (${chartData[0].measured} ${intelligence.unit}) on ${chartData[0].date}. Trendlines and velocity calculations activate automatically once additional visits are recorded.`}
                  </span>
                </div>
              )}

              {/* Deep-Dive Composed Chart */}
              <div className="h-72 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 15, right: 30, left: 5, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                  domain={[
                    (dataMin: number) => Math.max(0, Math.floor(dataMin * 0.85)),
                    (dataMax: number) => Math.ceil(dataMax * 1.15),
                  ]}
                />

                <RechartsTooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      const dataPoint = payload[0].payload;
                      return (
                        <div className="bg-white/95 backdrop-blur-md p-4 rounded-xl shadow-xl border border-slate-200 text-xs space-y-2 min-w-[220px]">
                          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
                            <span className="font-bold text-slate-900">{label}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                dataPoint.isAbnormal
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              {dataPoint.flag || 'NORMAL'}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between">
                            <span className="text-slate-500">{intelligence.parameterName}:</span>
                            <span className="font-black text-slate-900 text-sm font-mono">
                              {dataPoint.value} {intelligence.unit}
                            </span>
                          </div>

                          {dataPoint.refText && (
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span>Ref Range:</span>
                              <span className="font-mono text-slate-700">{dataPoint.refText}</span>
                            </div>
                          )}

                          {dataPoint.deltaValue !== undefined && (
                            <div className="pt-1.5 border-t border-slate-100 space-y-1 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-500">Delta from Prev:</span>
                                <span
                                  className={`font-mono font-bold ${
                                    dataPoint.deltaValue > 0
                                      ? 'text-amber-600'
                                      : 'text-indigo-600'
                                  }`}
                                >
                                  {dataPoint.deltaValue > 0 ? `+${dataPoint.deltaValue.toFixed(2)}` : dataPoint.deltaValue.toFixed(2)} ({dataPoint.percentChange?.toFixed(1)}%)
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-slate-400 text-[10px]">
                                <span>Elapsed:</span>
                                <span>{Math.round(dataPoint.deltaDays || 0)} days</span>
                              </div>
                            </div>
                          )}

                          {dataPoint.movingAverage !== undefined && showSMA && (
                            <div className="flex items-center justify-between text-[11px] text-amber-600 font-mono">
                              <span>3-pt SMA:</span>
                              <span>{dataPoint.movingAverage.toFixed(2)} {intelligence.unit}</span>
                            </div>
                          )}
                        </div>
                      );
                    }
                    return null;
                  }}
                />

                {/* Shaded Reference Interval Envelope */}
                {showEnvelope && intelligence.refLow !== undefined && intelligence.refHigh !== undefined && (
                  <ReferenceArea
                    y1={intelligence.refLow}
                    y2={intelligence.refHigh}
                    fill="#10B981"
                    fillOpacity={0.08}
                    stroke="#10B981"
                    strokeOpacity={0.3}
                    strokeDasharray="4 4"
                  />
                )}

                {/* 3-Point Rolling Moving Average (SMA) */}
                {showSMA && (
                  <Line
                    type="monotone"
                    dataKey="sma"
                    name="Moving Avg (SMA-3)"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                    activeDot={false}
                  />
                )}

                {/* OLS Linear Trendline */}
                {showTrendline && (
                  <Line
                    type="linear"
                    dataKey="trend"
                    name="Linear Trendline"
                    stroke="#8B5CF6"
                    strokeWidth={1.5}
                    strokeDasharray="2 2"
                    dot={false}
                    activeDot={false}
                  />
                )}

                {/* Actual Measured Values */}
                <Line
                  type="monotone"
                  dataKey="measured"
                  name={intelligence.parameterName}
                  stroke="#4F46E5"
                  strokeWidth={3}
                  dot={(props: any) => {
                    const { cx, cy, payload } = props;
                    const isAbnormal = payload.isAbnormal;
                    return (
                      <circle
                        key={props.key || `${cx}-${cy}`}
                        cx={cx}
                        cy={cy}
                        r={isAbnormal ? 5 : 4}
                        fill={isAbnormal ? '#EF4444' : '#10B981'}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                      />
                    );
                  }}
                  activeDot={{ r: 7, fill: '#4F46E5', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Statistical Moments Summary Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100 text-xs">
            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">{t('history.minMax')}</span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="font-mono font-bold text-slate-900">{intelligence.minValue.toFixed(1)}</span>
                <span className="text-slate-400 text-[10px]">to</span>
                <span className="font-mono font-bold text-slate-900">{intelligence.maxValue.toFixed(1)}</span>
                <span className="text-slate-400 font-mono text-[10px]">{intelligence.unit}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">{t('history.meanAndMedian')}</span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="font-mono font-bold text-indigo-700">{intelligence.mean.toFixed(1)}</span>
                <span className="text-slate-400 text-[10px]">/</span>
                <span className="font-mono font-bold text-slate-700">{intelligence.median.toFixed(1)}</span>
                <span className="text-slate-400 font-mono text-[10px]">{intelligence.unit}</span>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">Pearson Fit (R²)</span>
              <span className="font-mono font-black text-purple-700 mt-0.5 block">
                {intelligence.rSquared.toFixed(3)}{' '}
                <span className="text-[10px] font-normal text-slate-400">
                  {intelligence.rSquared > 0.7 ? '(Strong Fit)' : '(Variable)'}
                </span>
              </span>
            </div>

            <div className="p-3 bg-slate-50 rounded-xl">
              <span className="text-[10px] text-slate-500 font-bold uppercase block">ISO 15189 Points</span>
              <span className="font-mono font-black text-slate-900 mt-0.5 block">
                {intelligence.totalPoints} Visits Tracked
              </span>
            </div>
          </div>

            </>
          )}

        </div>
      )}

      {/* View Mode 2: Multi-Marker Comparative Matrix */}
      {viewMode === 'multi-marker' && (
        <div className="space-y-4">
          
          {/* Biomarkers Selector Chips */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-bold mr-1">{t('history.selectMarkers')}:</span>
            {availableTestIds.length === 0 ? (
              <span className="text-slate-400 italic text-xs">
                {isRTL ? 'لا توجد مؤشرات مسجلة' : 'No markers available'}
              </span>
            ) : (
              availableTestIds.map((testId, idx) => {
                const isSelected = selectedMultiTestIds.includes(testId);
                const td = testCatalog[testId];
                const name = td?.name_en || td?.name_ar || td?.test_code || `Test #${testId}`;
                const color = multiColors[idx % multiColors.length];

                return (
                  <button
                    key={testId}
                    type="button"
                    onClick={() => toggleMultiTest(testId)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full font-bold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-slate-900 text-white shadow-xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: color }}
                    ></span>
                    <span>{name}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Multi-Marker Line Chart or Empty State */}
          {multiMatrixData.length === 0 ? (
            <div className="h-72 w-full flex flex-col items-center justify-center p-6 text-center bg-slate-50/70 rounded-2xl border border-dashed border-slate-200">
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-2xl mb-3 shadow-xs">
                <Layers className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-slate-800 mb-1">
                {isRTL ? 'لا تتوفر بيانات متعددة للمقارنة' : 'No Multi-Marker Data Available'}
              </h4>
              <p className="text-xs text-slate-500 max-w-sm">
                {isRTL
                  ? 'يرجى اختيار مؤشرات من القائمة أعلاه أو التحقق من نطاق التاريخ لعرض المنحنيات المتعددة.'
                  : 'Please select one or more markers from the options above or adjust the date range to compare longitudinal trajectories.'}
              </p>
            </div>
          ) : (
            <div className="h-72 w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={multiMatrixData}
                  margin={{ top: 15, right: 30, left: 5, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis
                    dataKey="dateStr"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <RechartsTooltip
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.08)',
                      backgroundColor: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />

                  {selectedMultiTestIds.map((testId, idx) => {
                    const td = testCatalog[testId];
                    const name = td?.name_en || td?.name_ar || td?.test_code || `Test #${testId}`;
                    const color = multiColors[idx % multiColors.length];

                    return (
                      <Line
                        key={testId}
                        type="monotone"
                        dataKey={`test_${testId}`}
                        name={name}
                        stroke={color}
                        strokeWidth={2.5}
                        dot={{ r: 4, strokeWidth: 2, fill: color }}
                        activeDot={{ r: 6, stroke: '#FFFFFF', strokeWidth: 2 }}
                      />
                    );
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="p-3 bg-indigo-50/60 rounded-xl border border-indigo-100 flex items-center gap-2 text-xs text-indigo-900">
            <Layers className="w-4 h-4 text-indigo-600 shrink-0" />
            <span>
              Comparative Multi-Marker View correlates changes across interconnected biological axes (e.g. Glycemic + Lipid + Renal parameters).
            </span>
          </div>

        </div>
      )}

      {/* View Mode 3: Visit Chronology & Milestones */}
      {viewMode === 'timeline' && (
        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {allResults.slice(0, 8).map((res, i) => (
              <div
                key={res.id || i}
                className="bg-slate-50 hover:bg-slate-100/80 p-3.5 rounded-xl border border-slate-200 transition-colors"
              >
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span className="font-mono font-bold text-slate-700">
                    {res.test_name || res.test_parameter}
                  </span>
                  <span className="text-[10px]">
                    {new Date((res.released_date || res.measured_date || 0) * 1000).toLocaleDateString()}
                  </span>
                </div>
                <div className="flex items-baseline gap-1.5 my-1">
                  <span
                    className={`text-xl font-black ${
                      res.flag && res.flag !== 'NORMAL' ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {res.value}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">{res.unit}</span>
                  {res.flag && (
                    <span
                      className={`ml-auto text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                        res.flag === 'NORMAL'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {res.flag}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 truncate">
                  {res.resolved_reference_text || res.reference_range || 'Normal range'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
