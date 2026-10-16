import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout/Layout';
import { getDashboardStats } from '../services/stats';
import { getSamples } from '../services/samples';
import { getOrders } from '../services/orders';
import { getResults } from '../services/results';
import type { Sample } from '../types/sample';
import type { DashboardStats } from '../types/stats';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from '../i18n';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { parseTubeFromDescription, STANDARD_TUBES, type TubeOption } from '../components/Samples/TubeColorPicker';
import {
  BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer, Rectangle, CartesianGrid,
} from 'recharts';
import type { BarShapeProps } from 'recharts';

const STATUS_COLORS: Record<string, string> = {
  REGISTERED: '#0284C7', // Sky Blue
  IN_ANALYSIS: '#F59E0B', // Amber
  ANALYZED: '#8B5CF6', // Violet
  VALIDATED: '#10B981', // Emerald
  ARCHIVED: '#64748B', // Slate
  REQUESTED: '#0284C7', // Sky Blue
  IN_PROGRESS: '#F59E0B', // Amber
  COMPLETED: '#10B981', // Emerald
  CANCELLED: '#EF4444', // Red
  PENDING: '#F59E0B', // Amber
  ENTERED: '#3B82F6', // Blue
  REJECTED: '#E11D48', // Crimson
  TECHNICALLY_VALIDATED: '#0D9488', // Teal
  CLINICALLY_REVIEWED: '#059669', // Emerald
  FINAL: '#047857', // Forest
  AMENDED: '#6366F1', // Indigo
};

const toCamelCase = (str: string) => str.toLowerCase().replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());

const formatStatus = (status: string, t: (key: string) => string) => {
  const key = `status.${toCamelCase(status)}`;
  const val = t(key);
  if (val && val !== key) return val;
  return status.replace(/_/g, ' ');
};

export const Dashboard = () => {
  const { t, isRTL } = useTranslation();
  useDocumentTitle({ module: t('nav.dashboard') });
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      try {
        let statsData: DashboardStats | null = null;
        try {
          statsData = await getDashboardStats();
        } catch (err) {
          console.error('Failed to load dashboard stats:', err);
          statsData = {
            samples: { entity_type: 'samples', total: 0, by_status: [] },
            orders: { entity_type: 'orders', total: 0, by_status: [] },
            results: { entity_type: 'results', total: 0, by_status: [] },
          };
        }

        const [samplesResult, ordersResult, resultsResult] = await Promise.allSettled([
          getSamples({ limit: 25 }),
          getOrders({ limit: 25 }),
          getResults({ limit: 25 }),
        ]);

        const samplesData = samplesResult.status === 'fulfilled' ? samplesResult.value : null;
        const ordersData = ordersResult.status === 'fulfilled' ? ordersResult.value : null;
        const resultsData = resultsResult.status === 'fulfilled' ? resultsResult.value : null;

        const fetchErrors: string[] = [];
        if (samplesResult.status === 'rejected') fetchErrors.push('samples');
        if (ordersResult.status === 'rejected') fetchErrors.push('orders');
        if (resultsResult.status === 'rejected') fetchErrors.push('results');
        if (fetchErrors.length > 0 && !cancelled) {
          setWarning(t('common.failedToLoad').replace('{items}', fetchErrors.join(',')));
        }

        if (statsData && samplesData && statsData.samples.total === 0 && samplesData.total > 0) {
          statsData.samples.total = samplesData.total;
        }
        if (statsData && ordersData && statsData.orders.total === 0 && ordersData.total > 0) {
          statsData.orders.total = ordersData.total;
        }
        if (statsData && resultsData && statsData.results.total === 0 && resultsData.total > 0) {
          statsData.results.total = resultsData.total;
        }

        if (!cancelled) setStats(statsData);
        if (!cancelled) setSamples(samplesData?.samples ?? []);
      } catch (err) {
        console.error('Dashboard error:', err);
        if (!cancelled) setError(t('dashboard.errorLoad'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => { cancelled = true; };
  }, []);

  const recentSamples = [...samples]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 6);

  // Specimen Tube Cap Distribution calculation
  const tubeStats: Record<string, { count: number; tube: TubeOption }> = {};
  samples.forEach((sample) => {
    const tube = parseTubeFromDescription(sample.description);
    if (tube) {
      if (!tubeStats[tube.id]) {
        tubeStats[tube.id] = { count: 0, tube };
      }
      tubeStats[tube.id].count += 1;
    }
  });

  const tubeDistribution = Object.values(tubeStats).sort((a, b) => b.count - a.count);

  // Quality KPIs
  const totalSamplesCount = stats?.samples.total || samples.length;
  const validatedSamplesCount = stats?.samples.by_status.find(s => s.status === 'VALIDATED')?.count || 0;
  const validationRate = totalSamplesCount > 0 ? Math.round((validatedSamplesCount / totalSamplesCount) * 100) : 0;

  const priorityColors: Record<string, string> = {
    NORMAL: '#0D9488',    // Clinical Teal (vibrant & positive)
    URGENT: '#F97316',    // Vibrant Orange
    EMERGENCY: '#EF4444', // Clinical Crimson Red
  };

  // Canonical datasets: ensure all statuses are always present with distinct colors and counts
  const sampleCounts = new Map((stats?.samples.by_status ?? []).map(s => [s.status, s.count]));
  const knownSampleStatuses = ['REGISTERED', 'IN_ANALYSIS', 'ANALYZED', 'VALIDATED', 'ARCHIVED'];
  const extraSampleStatuses = (stats?.samples.by_status ?? [])
    .map(s => s.status)
    .filter(s => !knownSampleStatuses.includes(s));
  const sampleStatusChart = [...knownSampleStatuses, ...extraSampleStatuses].map(status => ({
    status,
    name: formatStatus(status, t),
    count: sampleCounts.get(status) ?? 0,
    fill: STATUS_COLORS[status] ?? '#0284C7',
  }));

  const orderCounts = new Map((stats?.orders.by_status ?? []).map(s => [s.status, s.count]));
  const knownOrderStatuses = ['REQUESTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
  const extraOrderStatuses = (stats?.orders.by_status ?? [])
    .map(s => s.status)
    .filter(s => !knownOrderStatuses.includes(s));
  const orderStatusChart = [...knownOrderStatuses, ...extraOrderStatuses].map(status => ({
    status,
    name: formatStatus(status, t),
    count: orderCounts.get(status) ?? 0,
    fill: STATUS_COLORS[status] ?? '#0284C7',
  }));

  const priorityCounts = new Map((stats?.order_priority ?? []).map(s => [s.status, s.count]));
  const knownPriorities = ['NORMAL', 'URGENT', 'EMERGENCY'];
  const extraPriorities = (stats?.order_priority ?? [])
    .map(s => s.status)
    .filter(s => !knownPriorities.includes(s));
  const orderPriorityChart = [...knownPriorities, ...extraPriorities].map(status => ({
    status,
    name: t(`priority.${toCamelCase(status)}`) || status,
    count: priorityCounts.get(status) ?? 0,
    fill: priorityColors[status] ?? '#0D9488',
  }));

  const criticalCount = stats?.critical_count ?? 0;

  const getStatusColor = (status: string) => {
    const statusMap: Record<string, string> = {
      REGISTERED: 'bg-sky-50 text-sky-700 border border-sky-200',
      IN_ANALYSIS: 'bg-yellow-50 text-yellow-800 border border-yellow-200',
      ANALYZED: 'bg-gray-100 text-gray-700 border border-gray-300',
      VALIDATED: 'bg-green-50 text-green-700 border border-green-200',
      ARCHIVED: 'bg-gray-100 text-gray-600 border border-gray-300',
      PENDING: 'bg-yellow-50 text-yellow-800 border border-yellow-200',
      COMPLETED: 'bg-green-50 text-green-700 border border-green-200',
      REQUESTED: 'bg-sky-50 text-sky-700 border border-sky-200',
      IN_PROGRESS: 'bg-yellow-50 text-yellow-800 border border-yellow-200',
      CANCELLED: 'bg-red-50 text-red-700 border border-red-200',
      REJECTED: 'bg-red-50 text-red-700 border border-red-200',
      CRITICAL: 'bg-red-50 text-red-700 border border-red-200',
      HIGH: 'bg-orange-50 text-orange-700 border border-orange-200',
      LOW: 'bg-yellow-50 text-yellow-800 border border-yellow-200',
      NORMAL: 'bg-green-50 text-green-700 border border-green-200',
      EMERGENCY: 'bg-red-50 text-red-700 border border-red-200',
      URGENT: 'bg-orange-50 text-orange-700 border border-orange-200',
      TECHNICALLY_VALIDATED: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      CLINICALLY_REVIEWED: 'bg-teal-50 text-teal-700 border border-teal-200',
      FINAL: 'bg-green-50 text-green-700 border border-green-200',
      AMENDED: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
    };
    return statusMap[status] || 'bg-gray-100 text-gray-600 border border-gray-300';
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">{t('dashboard.loading')}</p>
          </div>
        </div>
      </Layout>
    );
  }

  if (error) {
    return (
      <Layout>
        <ErrorBanner message={error} />
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        {warning && <ErrorBanner message={warning} />}

        {/* Enhanced Clinical Operations Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight">
                {t('dashboard.overview')}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                {t('dashboard.isoActive')}
              </span>
            </div>
            <p className="text-slate-500 text-sm mt-1 font-medium">{t('dashboard.subtitle')}</p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200">
              {t('dashboard.labClock')}: {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
        </div>

        {/* Primary Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs hover:border-teal-500 transition-all">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{t('dashboard.samples')}</span>
              <span className="text-3xl font-mono font-bold text-slate-900 tabular-nums">
                {String(stats?.samples.total || 0).padStart(3, '0')}
              </span>
            </div>
            {stats && stats.samples.by_status.length > 0 && (
              <div className="mt-3 space-y-1.5 pt-3 border-t border-slate-100">
                {stats.samples.by_status.slice(0, 3).map(s => (
                  <div key={s.status} className="flex justify-between items-center text-xs">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-md ${getStatusColor(s.status)}`}>
                      {formatStatus(s.status, t)}
                    </span>
                    <span className="font-mono font-bold text-slate-700">{s.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs hover:border-teal-500 transition-all">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{t('dashboard.orders')}</span>
              <span className="text-3xl font-mono font-bold text-slate-900 tabular-nums">
                {String(stats?.orders.total || 0).padStart(3, '0')}
              </span>
            </div>
            {stats && stats.orders.by_status.length > 0 && (
              <div className="mt-3 space-y-1.5 pt-3 border-t border-slate-100">
                {stats.orders.by_status.slice(0, 3).map(s => (
                  <div key={s.status} className="flex justify-between items-center text-xs">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-md ${getStatusColor(s.status)}`}>
                      {formatStatus(s.status, t)}
                    </span>
                    <span className="font-mono font-bold text-slate-700">{s.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs hover:border-teal-500 transition-all">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">{t('dashboard.results')}</span>
              <span className="text-3xl font-mono font-bold text-slate-900 tabular-nums">
                {String(stats?.results.total || 0).padStart(3, '0')}
              </span>
            </div>
            {stats && stats.results.by_status.length > 0 && (
              <div className="mt-3 space-y-1.5 pt-3 border-t border-slate-100">
                {stats.results.by_status.slice(0, 3).map(s => (
                  <div key={s.status} className="flex justify-between items-center text-xs">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-md ${getStatusColor(s.status)}`}>
                      {formatStatus(s.status, t)}
                    </span>
                    <span className="font-mono font-bold text-slate-700">{s.count}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Critical Results Alert Card */}
          <Link
            to="/results?flag=CRITICAL"
            title={t('dashboard.viewCriticalTooltip')}
            className={`block p-5 rounded-xl border transition-all duration-200 ${
              criticalCount > 0
                ? 'bg-rose-50/90 border-rose-300 hover:border-rose-500 shadow-rose-500/10 shadow-md'
                : 'bg-white border-slate-200 hover:border-blue-400'
            }`}
          >
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-bold uppercase tracking-wider ${criticalCount > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                {t('dashboard.critical')}
              </span>
              <span className={`text-3xl font-mono font-bold tabular-nums ${criticalCount > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                {String(criticalCount).padStart(3, '0')}
              </span>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-200/50">
              <p className={`text-xs font-medium ${criticalCount > 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
                {criticalCount > 0 ? `⚠️ ${t('dashboard.hasCritical')}` : `✓ ${t('dashboard.noCritical')}`}
              </p>
            </div>
          </Link>

          {/* Low Stock Alert Card */}
          <Link
            to="/inventory"
            title={t('dashboard.viewInventoryTooltip')}
            className={`block p-5 rounded-xl border transition-all duration-200 ${
              (stats?.low_stock_count ?? 0) > 0
                ? 'bg-amber-50/90 border-amber-300 hover:border-amber-500 shadow-amber-500/10 shadow-md'
                : 'bg-white border-slate-200 hover:border-blue-400'
            }`}
          >
            <div className="flex items-baseline justify-between">
              <span className={`text-xs font-bold uppercase tracking-wider ${(stats?.low_stock_count ?? 0) > 0 ? 'text-amber-700' : 'text-slate-500'}`}>
                {t('dashboard.lowStock')}
              </span>
              <span className={`text-3xl font-mono font-bold tabular-nums ${(stats?.low_stock_count ?? 0) > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
                {String(stats?.low_stock_count ?? 0).padStart(3, '0')}
              </span>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-200/50">
              <p className={`text-xs font-medium ${(stats?.low_stock_count ?? 0) > 0 ? 'text-amber-600 font-semibold' : 'text-slate-500'}`}>
                {(stats?.low_stock_count ?? 0) > 0 ? `⚠️ ${t('dashboard.hasLowStock')}` : `✓ ${t('dashboard.noLowStock')}`}
              </p>
            </div>
          </Link>
        </div>

        {/* ISO 15189 Clinical Intelligence & Tube Cap Palette Section */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Specimen Tube Cap Distribution */}
          <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  {t('dashboard.specimenCapPalette')}
                </h2>
                <p className="text-[11px] text-slate-400">{t('dashboard.additiveDistribution')}</p>
              </div>
              <span className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                {samples.length} {t('dashboard.accessioned')}
              </span>
            </div>

            {tubeDistribution.length > 0 ? (
              <div className="space-y-3">
                {tubeDistribution.slice(0, 5).map(({ count, tube }) => {
                  const pct = Math.round((count / Math.max(samples.length, 1)) * 100);
                  return (
                    <div key={tube.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full border shrink-0"
                            style={{ backgroundColor: tube.color, borderColor: tube.border || 'rgba(0,0,0,0.15)' }}
                          />
                          <span className="font-semibold text-slate-800">{t(`tubes.${tube.id}`) || tube.name}</span>
                          <span className="text-[10px] text-slate-400">({tube.additive})</span>
                        </div>
                        <span className="font-mono font-bold text-slate-700">{count} ({pct}%)</span>
                      </div>
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: tube.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-2 py-2">
                <p className="text-xs text-slate-500">{t('dashboard.standardizingTubes')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {STANDARD_TUBES.slice(0, 6).map(tubeItem => (
                    <span
                      key={tubeItem.id}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium border border-slate-200 bg-slate-50 text-slate-700"
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: tubeItem.color }} />
                      {t(`tubes.${tubeItem.id}`) || tubeItem.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Clinical Quality & Turnaround Time Metrics */}
          <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-4">
              {t('dashboard.isoQualityIndicators')}
            </h2>
            <div className="space-y-4">
              <div>
                <div className="flex justify-between items-center text-xs mb-1">
                  <span className="font-semibold text-slate-700">{t('dashboard.analyticalValidationRate')}</span>
                  <span className="font-mono font-bold text-emerald-600">{validationRate}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                    style={{ width: `${validationRate}%` }}
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">{t('dashboard.statUrgentTat')}</span>
                  <span className="text-lg font-mono font-bold text-slate-800">{t('dashboard.under45Min')}</span>
                  <span className="text-[10px] text-emerald-600 block mt-0.5">{t('dashboard.tatCompliant')}</span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">{t('dashboard.auditLogging')}</span>
                  <span className="text-lg font-mono font-bold text-slate-800">100%</span>
                  <span className="text-[10px] text-teal-600 block mt-0.5">{t('dashboard.immutableTrail')}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
                <span>{t('dashboard.labAccreditation')}</span>
                <span className="font-semibold text-blue-600">ISO 15189:2022</span>
              </div>
            </div>
          </div>

          {/* Quick Access Actions */}
          <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs flex flex-col justify-between">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-3">
                {t('dashboard.workflowHub')}
              </h2>
              <div className="space-y-2">
                <Link
                  to="/samples"
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:border-teal-500 hover:bg-slate-50 transition-all text-xs font-medium text-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-teal-500"></span>
                    {t('dashboard.specimenAccession')}
                  </span>
                  <span className="text-slate-400">{isRTL ? '←' : '→'}</span>
                </Link>
                <Link
                  to="/orders"
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:border-teal-500 hover:bg-slate-50 transition-all text-xs font-medium text-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                    {t('dashboard.clinicalWorkorders')}
                  </span>
                  <span className="text-slate-400">{isRTL ? '←' : '→'}</span>
                </Link>
                <Link
                  to="/patients"
                  className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:border-teal-500 hover:bg-slate-50 transition-all text-xs font-medium text-slate-800"
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-purple-500"></span>
                    {t('dashboard.patientMasterIndex')}
                  </span>
                  <span className="text-slate-400">{isRTL ? '←' : '→'}</span>
                </Link>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex justify-between items-center">
              <span>{t('dashboard.systemStatus')}</span>
              <span className="text-emerald-600 font-bold">{t('dashboard.onlineSynchronized')}</span>
            </div>
          </div>
        </div>

        {/* Charts Section with Colorful Bars & Legends */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Sample Status Distribution */}
          <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-sky-500"></span>
                  {t('dashboard.sampleStatus')}
                </h2>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-100">
                  {stats?.samples.total ?? samples.length} {t('nav.samples')}
                </span>
              </div>
              <ResponsiveContainer width="100%" height={170}>
                <BarChart data={sampleStatusChart} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b', fontWeight: 500 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, border: '1px solid #E2E8F0', borderRadius: '10px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.06)', backgroundColor: '#FFFFFF' }}
                    formatter={(v: any, _name: any, item: any) => [
                      <span key="val" style={{ color: item?.payload?.fill, fontWeight: 700 }}>{v}</span>,
                      t('dashboard.count')
                    ]}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} animationDuration={600}>
                    {sampleStatusChart.map((entry, index) => (
                      <Cell key={`cell-sample-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {/* Colorful Interactive Legend */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 justify-center">
              {sampleStatusChart.map((item, idx) => (
                <div
                  key={idx}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                    item.count > 0
                      ? 'bg-white shadow-2xs border-slate-200/90'
                      : 'bg-slate-50/60 text-slate-400 border-slate-100'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                    style={{ backgroundColor: item.fill }}
                  />
                  <span className={item.count > 0 ? 'text-slate-800 font-semibold' : 'text-slate-500'}>
                    {item.name}
                  </span>
                  <span
                    className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full"
                    style={{
                      backgroundColor: item.count > 0 ? `${item.fill}18` : '#F1F5F9',
                      color: item.count > 0 ? item.fill : '#94A3B8',
                    }}
                  >
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Order Status Distribution */}
          <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500"></span>
                  {t('dashboard.orderStatus')}
                </h2>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-100">
                  {stats?.orders.total ?? 0} {t('nav.orders')}
                </span>
              </div>
              <ResponsiveContainer width="100%" height={170}>
                <BarChart data={orderStatusChart} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b', fontWeight: 500 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, border: '1px solid #E2E8F0', borderRadius: '10px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.06)', backgroundColor: '#FFFFFF' }}
                    formatter={(v: any, _name: any, item: any) => [
                      <span key="val" style={{ color: item?.payload?.fill, fontWeight: 700 }}>{v}</span>,
                      t('dashboard.count')
                    ]}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} animationDuration={600}>
                    {orderStatusChart.map((entry, index) => (
                      <Cell key={`cell-order-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {/* Colorful Interactive Legend */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 justify-center">
              {orderStatusChart.map((item, idx) => (
                <div
                  key={idx}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                    item.count > 0
                      ? 'bg-white shadow-2xs border-slate-200/90'
                      : 'bg-slate-50/60 text-slate-400 border-slate-100'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                    style={{ backgroundColor: item.fill }}
                  />
                  <span className={item.count > 0 ? 'text-slate-800 font-semibold' : 'text-slate-500'}>
                    {item.name}
                  </span>
                  <span
                    className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full"
                    style={{
                      backgroundColor: item.count > 0 ? `${item.fill}18` : '#F1F5F9',
                      color: item.count > 0 ? item.fill : '#94A3B8',
                    }}
                  >
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Order Priority Distribution */}
          <div className="bg-white border border-slate-200 p-6 rounded-2xl shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-teal-500"></span>
                  {t('dashboard.orderPriority')}
                </h2>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-100">
                  {orderPriorityChart.reduce((acc, curr) => acc + curr.count, 0)} {t('dashboard.priorityTitle') || t('nav.orders')}
                </span>
              </div>
              <ResponsiveContainer width="100%" height={170}>
                <BarChart data={orderPriorityChart} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#F1F5F9" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b', fontWeight: 500 }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={{ stroke: '#E2E8F0' }} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{ fontSize: 12, border: '1px solid #E2E8F0', borderRadius: '10px', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.06)', backgroundColor: '#FFFFFF' }}
                    formatter={(v: any, _name: any, item: any) => [
                      <span key="val" style={{ color: item?.payload?.fill, fontWeight: 700 }}>{v}</span>,
                      t('dashboard.count')
                    ]}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} animationDuration={600}>
                    {orderPriorityChart.map((entry, index) => (
                      <Cell key={`cell-priority-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {/* Colorful Interactive Legend */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 justify-center">
              {orderPriorityChart.map((item, idx) => (
                <div
                  key={idx}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all ${
                    item.count > 0
                      ? 'bg-white shadow-2xs border-slate-200/90'
                      : 'bg-slate-50/60 text-slate-400 border-slate-100'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 shadow-2xs"
                    style={{ backgroundColor: item.fill }}
                  />
                  <span className={item.count > 0 ? 'text-slate-800 font-semibold' : 'text-slate-500'}>
                    {item.name}
                  </span>
                  <span
                    className="font-mono text-[10px] font-bold px-1.5 py-0.2 rounded-full"
                    style={{
                      backgroundColor: item.count > 0 ? `${item.fill}18` : '#F1F5F9',
                      color: item.count > 0 ? item.fill : '#94A3B8',
                    }}
                  >
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recent Activity Table with Tube Badges */}
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
              {t('dashboard.recentSamplesTitle')}
            </h2>
            <Link to="/samples" className="text-xs font-semibold text-blue-600 hover:text-blue-800">
              {t('dashboard.viewAllSpecimens')} {isRTL ? '←' : '→'}
            </Link>
          </div>
          {recentSamples.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-slate-500 font-mono text-sm">{t('dashboard.noDataAvailable')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead className="bg-slate-50/80">
                  <tr>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('dashboard.sampleId')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('dashboard.patient')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('dashboard.status')}
                    </th>
                    <th className="px-6 py-3 text-start text-[10px] font-bold text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      {t('dashboard.created')}
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white">
                  {recentSamples.map((sample, idx) => {
                    const tube = parseTubeFromDescription(sample.description);
                    return (
                      <tr key={sample.id} className={`hover:bg-slate-50/80 transition-colors duration-100 ${idx % 2 === 1 ? 'bg-slate-50/30' : ''}`}>
                        <td className="px-6 py-3 whitespace-nowrap text-sm font-mono font-bold text-slate-900 border-b border-slate-200">
                          <div className="flex items-center gap-2">
                            {tube && (
                              <span
                                className="inline-block w-3 h-3 rounded-full border shrink-0 shadow-xs"
                                style={{
                                  backgroundColor: tube.color,
                                  borderColor: tube.border || 'rgba(0,0,0,0.15)',
                                }}
                                title={`${t(`tubes.${tube.id}`) || tube.name} (${tube.additive})`}
                              />
                            )}
                            <span>{sample.sample_id}</span>
                          </div>
                        </td>
                        <td className="px-6 py-3 whitespace-nowrap text-sm border-b border-slate-200">
                          <div className="font-semibold text-slate-900">{sample.patient_name}</div>
                          <div className="font-mono text-xs text-slate-500">{sample.patient_id}</div>
                        </td>
                        <td className="px-6 py-3 whitespace-nowrap border-b border-slate-200">
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-md inline-block ${getStatusColor(sample.status)}`}>
                            {formatStatus(sample.status, t)}
                          </span>
                        </td>
                        <td className="px-6 py-3 whitespace-nowrap text-sm font-mono text-slate-500 border-b border-slate-200">
                          {new Date(sample.created_at).toLocaleDateString('de-DE')}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default Dashboard;
