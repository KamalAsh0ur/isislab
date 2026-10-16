import React from 'react';
import { useTranslation } from '../../i18n';
import type { ParameterTimeIntelligence } from '../../utils/timeIntelligence';
import {
  TrendingUp,
  TrendingDown,
  Activity,
  ShieldCheck,
  AlertTriangle,
  Zap,
  Target,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
} from 'lucide-react';

interface TimeIntelligenceDeckProps {
  intelligence: ParameterTimeIntelligence;
}

export const TimeIntelligenceDeck: React.FC<TimeIntelligenceDeckProps> = ({ intelligence }) => {
  const { t, locale } = useTranslation();
  const isRTL = locale === 'ar';

  const {
    parameterName,
    unit,
    baselineValue,
    baselineDate,
    latestValue,
    latestDate,
    netShiftValue,
    netShiftPercent,
    slopePerMonth,
    mean,
    standardDeviation,
    coefficientOfVariation,
    inRangePercent,
    highCount,
    lowCount,
    clinicalTrajectory,
    projected30Days,
    dataPoints,
  } = intelligence;

  // Find if there is any critical delta jump between consecutive visits
  const criticalJump = dataPoints.find((dp) => dp.isSignificantChange);

  // Direction styling
  const isNetShiftPositive = netShiftValue > 0;
  const isVelocityPositive = slopePerMonth > 0;

  // Stability badge
  let stabilityLabel = t('history.stable') || 'Clinically Stable';
  let stabilityBadgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (coefficientOfVariation > 25) {
    stabilityLabel = t('history.fluctuating') || 'High Fluctuation';
    stabilityBadgeColor = 'bg-rose-50 text-rose-700 border-rose-200';
  } else if (coefficientOfVariation > 12) {
    stabilityLabel = t('history.moderate') || 'Moderate Variability';
    stabilityBadgeColor = 'bg-amber-50 text-amber-700 border-amber-200';
  }

  // Trajectory styling
  let trajectoryColor = 'bg-indigo-50 text-indigo-700 border-indigo-200';
  let trajectoryIcon = <Minus className="w-3.5 h-3.5" />;
  let trajectoryText = t('history.trajectoryStable') || 'Controlled / Stable';

  if (clinicalTrajectory === 'IMPROVING') {
    trajectoryColor = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    trajectoryIcon = <TrendingDown className="w-3.5 h-3.5" />;
    trajectoryText = t('history.improving') || 'Improving';
  } else if (clinicalTrajectory === 'DETERIORATING') {
    trajectoryColor = 'bg-rose-50 text-rose-700 border-rose-200';
    trajectoryIcon = <TrendingUp className="w-3.5 h-3.5" />;
    trajectoryText = t('history.deteriorating') || 'Deteriorating';
  }

  return (
    <div className="space-y-4">
      {/* Top Banner: Time Intelligence Hero Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Baseline vs Current Shift */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-indigo-50/50 rounded-full blur-xl pointer-events-none group-hover:scale-110 transition-transform"></div>
          
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t('history.currentVsBaseline')}
            </span>
            <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600">
              <Activity className="w-4 h-4" />
            </div>
          </div>

          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-3xl font-black text-slate-900 tracking-tight">
              {latestValue.toFixed(1)}
            </span>
            <span className="text-xs font-mono text-slate-500 font-semibold">{unit}</span>
            
            <span
              className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-xs font-extrabold ml-auto ${
                netShiftValue < 0
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}
            >
              {isNetShiftPositive ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
              {netShiftPercent > 0 ? `+${netShiftPercent.toFixed(1)}%` : `${netShiftPercent.toFixed(1)}%`}
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {t('history.baseline')}: <strong className="text-slate-700 font-mono">{baselineValue.toFixed(1)} {unit}</strong>
            </span>
            <span className="text-slate-400 font-mono text-[10px]">{baselineDate}</span>
          </div>
        </div>

        {/* Card 2: Velocity of Change (Trend Speed) */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-50/50 rounded-full blur-xl pointer-events-none group-hover:scale-110 transition-transform"></div>

          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t('history.velocity')}
            </span>
            <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600">
              <Zap className="w-4 h-4" />
            </div>
          </div>

          <div className="flex items-baseline gap-1.5 mb-2">
            <span className="text-3xl font-black text-slate-900 tracking-tight">
              {isVelocityPositive ? `+${slopePerMonth.toFixed(2)}` : slopePerMonth.toFixed(2)}
            </span>
            <span className="text-[11px] font-mono text-slate-500 font-semibold">
              {unit} {t('history.perMonth')}
            </span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
            <span className="text-[11px] text-slate-500">{t('history.trend')}:</span>
            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${trajectoryColor}`}>
              {trajectoryIcon}
              <span>{trajectoryText}</span>
            </span>
          </div>
        </div>

        {/* Card 3: Physiological Stability & CV% */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-50/50 rounded-full blur-xl pointer-events-none group-hover:scale-110 transition-transform"></div>

          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t('history.stability')}
            </span>
            <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600">
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>

          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-2xl font-black text-slate-900 font-mono">
              {mean.toFixed(1)} <span className="text-sm font-normal text-slate-400">± {standardDeviation.toFixed(1)}</span>
            </span>
            <span className="text-[11px] font-mono text-slate-500 font-semibold">{unit}</span>
          </div>

          <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between">
            <span className="text-[11px] text-slate-500 font-mono">
              {t('history.cv')}: <strong>{coefficientOfVariation.toFixed(1)}%</strong>
            </span>
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${stabilityBadgeColor}`}>
              {stabilityLabel}
            </span>
          </div>
        </div>

        {/* Card 4: Normal Reference Compliance */}
        <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md transition-all relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-50/50 rounded-full blur-xl pointer-events-none group-hover:scale-110 transition-transform"></div>

          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              {t('history.compliance')}
            </span>
            <div className="p-1.5 rounded-lg bg-purple-50 text-purple-600">
              <Target className="w-4 h-4" />
            </div>
          </div>

          <div className="flex items-baseline gap-2 mb-2">
            <span className="text-3xl font-black text-indigo-700 tracking-tight">
              {inRangePercent}%
            </span>
            <span className="text-xs text-slate-500 font-medium">
              ({intelligence.inRangeCount} / {intelligence.totalPoints} {t('history.inRange')})
            </span>
          </div>

          {/* Mini progress bar */}
          <div className="w-full bg-slate-100 rounded-full h-2 mb-2 overflow-hidden flex">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${inRangePercent}%` }}
              title={`In Range: ${inRangePercent}%`}
            ></div>
            {highCount > 0 && (
              <div
                className="bg-red-400 h-full transition-all duration-500"
                style={{ width: `${(highCount / intelligence.totalPoints) * 100}%` }}
                title={`High: ${highCount}`}
              ></div>
            )}
            {lowCount > 0 && (
              <div
                className="bg-amber-400 h-full transition-all duration-500"
                style={{ width: `${(lowCount / intelligence.totalPoints) * 100}%` }}
                title={`Low: ${lowCount}`}
              ></div>
            )}
          </div>

          <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-mono">
            <span>High: <strong className="text-red-600">{highCount}</strong></span>
            <span>Low: <strong className="text-amber-600">{lowCount}</strong></span>
            <span>Normal: <strong className="text-emerald-600">{intelligence.inRangeCount}</strong></span>
          </div>
        </div>

      </div>

      {/* ISO 15189 Delta Alert or Predictive Projection Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        
        {/* 30-Day Predictive Projection */}
        <div className="bg-gradient-to-br from-indigo-900 to-slate-900 rounded-2xl p-5 text-white shadow-md relative overflow-hidden">
          <div className="absolute top-0 right-0 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl"></div>
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-200">
              {t('history.projection')}
            </h4>
          </div>
          <div className="flex items-baseline gap-2 mb-1">
            <span className="text-3xl font-black text-white font-mono">
              ~{projected30Days.toFixed(1)}
            </span>
            <span className="text-xs font-mono text-indigo-300">{unit}</span>
            <span className="text-xs text-indigo-200 ml-auto font-mono">
              R² = {intelligence.rSquared.toFixed(2)}
            </span>
          </div>
          <p className="text-[11px] text-indigo-200/80 leading-relaxed">
            {t('history.projectionDesc')}.{' '}
            <span className="text-amber-200">
              Estimated 90-day trajectory: ~{intelligence.projected90Days.toFixed(1)} {unit}.
            </span>
          </p>
        </div>

        {/* Delta Alert or Physiological Range Banner */}
        {criticalJump ? (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-rose-900 shadow-xs flex items-start gap-3">
            <div className="p-2 rounded-xl bg-rose-100 text-rose-700 shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-rose-800">
                {t('history.deltaAlert')}
              </h4>
              <p className="text-xs text-rose-700 leading-relaxed">
                {t('history.deltaAlertDesc')}
              </p>
              <div className="inline-flex items-center gap-2 text-[11px] font-mono font-bold text-rose-800 bg-rose-100/60 px-2.5 py-1 rounded-lg mt-1">
                <span>{criticalJump.dateStr}: {criticalJump.value} {unit}</span>
                <span>({criticalJump.percentChange !== undefined && criticalJump.percentChange > 0 ? `+${criticalJump.percentChange.toFixed(1)}%` : `${criticalJump.percentChange?.toFixed(1)}%`} shift)</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 text-slate-700 shadow-xs flex items-start gap-3">
            <div className="p-2 rounded-xl bg-indigo-100 text-indigo-700 shrink-0 mt-0.5">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                ISO 15189 Delta Validation
              </h4>
              <p className="text-xs text-slate-600 leading-relaxed">
                All chronological transitions remain within expected biological variation limits. No unexpected velocity spikes observed.
              </p>
              <div className="text-[11px] font-mono text-slate-500 pt-1">
                Min: <strong className="text-slate-800">{intelligence.minValue.toFixed(1)}</strong> ({intelligence.minDate}) · 
                Max: <strong className="text-slate-800">{intelligence.maxValue.toFixed(1)}</strong> ({intelligence.maxDate})
              </div>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
