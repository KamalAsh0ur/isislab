import React, { useState, useEffect, useMemo } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n';
import qcService, { QcLot, QcRun, CreateQcLotInput } from '../services/qc';
import toast from 'react-hot-toast';
import {
  FiActivity,
  FiPlus,
  FiAlertTriangle,
  FiCheckCircle,
  FiXCircle,
  FiTrendingUp,
  FiShield,
  FiRefreshCw,
  FiCalendar,
  FiEdit3,
  FiClock,
  FiSliders,
  FiTag
} from 'react-icons/fi';

export const QualityControl: React.FC = () => {
  const { t, isRTL } = useTranslation();
  const [lots, setLots] = useState<QcLot[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [runs, setRuns] = useState<QcRun[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [runsLoading, setRunsLoading] = useState<boolean>(false);

  // Modals
  const [isLogRunModalOpen, setIsLogRunModalOpen] = useState(false);
  const [isNewLotModalOpen, setIsNewLotModalOpen] = useState(false);
  const [isCapaModalOpen, setIsCapaModalOpen] = useState(false);
  const [activeRunForCapa, setActiveRunForCapa] = useState<QcRun | null>(null);
  const [capaText, setCapaText] = useState('');

  // Hover state for interactive chart tooltip
  const [hoveredRun, setHoveredRun] = useState<{
    run: QcRun;
    index: number;
    x: number;
    y: number;
  } | null>(null);

  // Form states
  const [runValue, setRunValue] = useState<string>('');
  const [operatorName, setOperatorName] = useState<string>('Lab Specialist');

  const [newLot, setNewLot] = useState<CreateQcLotInput>({
    lot_number: '',
    analyte_name: '',
    control_level: 'Normal',
    target_mean: 100,
    standard_deviation: 4,
    unit: 'mg/dL',
    expiration_date: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString().split('T')[0],
    manufacturer: 'Bio-Rad Lyphochek',
    active: true
  });

  // Selected Lot
  const selectedLot = useMemo(() => {
    return lots.find(l => l.id === selectedLotId) || lots[0] || null;
  }, [lots, selectedLotId]);

  // Load Lots
  const loadLots = async () => {
    try {
      setLoading(true);
      const data = await qcService.getLots(false);
      setLots(data);
      if (data.length > 0 && !selectedLotId) {
        setSelectedLotId(data[0].id);
      }
    } catch {
      toast.error('Failed to load QC lots');
    } finally {
      setLoading(false);
    }
  };

  // Load Runs for selected lot
  const loadRuns = async (lotId: number) => {
    try {
      setRunsLoading(true);
      const data = await qcService.getRuns(lotId, 40);
      setRuns(data);
    } catch {
      toast.error('Failed to load QC runs');
    } finally {
      setRunsLoading(false);
    }
  };

  useEffect(() => {
    loadLots();
  }, []);

  useEffect(() => {
    if (selectedLot?.id) {
      loadRuns(selectedLot.id);
    }
  }, [selectedLot?.id]);

  // Handle Log Run
  const handleLogRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLot) return;
    const val = parseFloat(runValue);
    if (isNaN(val)) {
      toast.error('Please enter a valid numeric value');
      return;
    }

    try {
      const res = await qcService.recordRun({
        lot_id: selectedLot.id,
        value: val,
        operator_name: operatorName.trim() || 'Lab Specialist'
      });

      if (res.status === 'ACCEPTED') {
        toast.success(`${t('qc.runLoggedSuccess') || 'QC Run Logged: In Control'} (z=${res.z_score.toFixed(2)})`);
      } else if (res.status === 'WARNING') {
        toast((tObj) => (
          <div className="flex items-center gap-2 text-amber-700">
            <FiAlertTriangle className="w-5 h-5 shrink-0" />
            <span>{t('qc.runWarning') || 'QC Warning'}: {res.rules_violated.join(', ')}</span>
          </div>
        ), { duration: 4000 });
      } else {
        toast.error(`${t('qc.runOutOfControl') || 'QC OUT OF CONTROL'}: ${res.rules_violated.join(', ')} (z=${res.z_score.toFixed(2)})`);
      }

      setRunValue('');
      setIsLogRunModalOpen(false);
      loadRuns(selectedLot.id);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to record QC run');
    }
  };

  // Handle New Lot
  const handleCreateLot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLot.lot_number || !newLot.analyte_name) {
      toast.error('Lot number and Analyte name are required');
      return;
    }

    try {
      const res = await qcService.createLot(newLot);
      toast.success(t('qc.lotCreatedSuccess') || 'Control Lot created successfully');
      setIsNewLotModalOpen(false);
      await loadLots();
      setSelectedLotId(res.id);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create lot');
    }
  };

  // Handle CAPA Save
  const handleSaveCapa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRunForCapa || !capaText.trim()) return;

    try {
      await qcService.recordCorrectiveAction(activeRunForCapa.id, capaText.trim());
      toast.success(t('qc.capaSuccess') || 'ISO 15189 CAPA Corrective Action recorded');
      setIsCapaModalOpen(false);
      setActiveRunForCapa(null);
      setCapaText('');
      if (selectedLot?.id) loadRuns(selectedLot.id);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to record corrective action');
    }
  };

  // Calculated Stats
  const stats = useMemo(() => {
    if (!selectedLot) return { cv: '0.00', mean: 0, sd: 0, total: 0, warnings: 0, rejections: 0 };
    const cv = selectedLot.target_mean > 0 ? (selectedLot.standard_deviation / selectedLot.target_mean) * 100 : 0;
    const total = runs.length;
    const warnings = runs.filter(r => r.status === 'WARNING').length;
    const rejections = runs.filter(r => r.status === 'REJECTED').length;
    return {
      cv: cv.toFixed(2),
      mean: selectedLot.target_mean,
      sd: selectedLot.standard_deviation,
      total,
      warnings,
      rejections
    };
  }, [selectedLot, runs]);

  // Levey-Jennings SVG Geometry
  const chartHeight = 320;
  const chartWidth = 740;
  const padding = { top: 25, right: 35, bottom: 40, left: 65 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  // Y-axis spans -3.5 SD to +3.5 SD
  const getY = (zScore: number) => {
    const clampedZ = Math.max(-3.5, Math.min(3.5, zScore));
    return padding.top + ((3.5 - clampedZ) / 7.0) * plotHeight;
  };

  const getX = (index: number, count: number) => {
    if (count <= 1) return padding.left + plotWidth / 2;
    return padding.left + (index / (count - 1)) * plotWidth;
  };

  const getLevelBadgeClass = (level: string) => {
    const lower = level.toLowerCase();
    if (lower.includes('normal') || lower.includes('level 1')) {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (lower.includes('abnormal') || lower.includes('level 2')) {
      return 'bg-amber-50 text-amber-700 border-amber-200';
    }
    return 'bg-purple-50 text-purple-700 border-purple-200';
  };

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Modern Clinical Header Banner */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="p-2 bg-teal-50 text-teal-600 rounded-xl border border-teal-100 flex items-center justify-center">
                <FiActivity className="w-6 h-6" />
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight mb-0">
                {t('qc.title')}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200/80">
                <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse"></span>
                {t('qc.isoBadge')}
              </span>
            </div>
            <p className="text-slate-500 text-sm mt-1.5 font-medium">
              {t('qc.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              onClick={() => setIsNewLotModalOpen(true)}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs text-sm"
            >
              <FiPlus className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'}`} />
              {t('qc.newLot')}
            </Button>
            <Button
              className="bg-teal-600 hover:bg-teal-700 text-white shadow-sm shadow-teal-600/20 text-sm"
              onClick={() => setIsLogRunModalOpen(true)}
              disabled={!selectedLot}
            >
              <FiActivity className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'}`} />
              {t('qc.logRun')}
            </Button>
          </div>
        </div>

        {/* 4 Clinical Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Active Lots */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-teal-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('qc.activeLots')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-slate-900 mt-1 tabular-nums mb-0">
                  {lots.length}
                </h3>
              </div>
              <span className="p-3 bg-teal-50 text-teal-600 rounded-2xl border border-teal-100 group-hover:scale-105 transition-transform">
                <FiShield className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('qc.activeLotsSubtitle')}
            </p>
          </div>

          {/* Card 2: Analyte Precision CV% */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-sky-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('qc.analyteCv')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-sky-600 mt-1 tabular-nums mb-0">
                  {stats.cv}%
                </h3>
              </div>
              <span className="p-3 bg-sky-50 text-sky-600 rounded-2xl border border-sky-100 group-hover:scale-105 transition-transform">
                <FiTrendingUp className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('qc.cvTargetInfo').replace('{mean}', String(stats.mean)).replace('{sd}', String(stats.sd))}
            </p>
          </div>

          {/* Card 3: Westgard Warnings */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-amber-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('qc.westgardWarnings')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-amber-600 mt-1 tabular-nums mb-0">
                  {stats.warnings}
                </h3>
              </div>
              <span className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100 group-hover:scale-105 transition-transform">
                <FiAlertTriangle className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('qc.rule12sReview')}
            </p>
          </div>

          {/* Card 4: Out of Control / Rejections */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-rose-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('qc.outOfControl')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-rose-600 mt-1 tabular-nums mb-0">
                  {stats.rejections}
                </h3>
              </div>
              <span className="p-3 bg-rose-50 text-rose-600 rounded-2xl border border-rose-100 group-hover:scale-105 transition-transform">
                <FiXCircle className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('qc.rejectionsCapa')}
            </p>
          </div>
        </div>

        {/* Selected Lot Ribbon */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              {t('qc.selectedLot')}:
            </label>
            <div className="relative">
              <select
                value={selectedLotId || ''}
                onChange={(e) => setSelectedLotId(Number(e.target.value))}
                className="bg-slate-50 border border-slate-200 text-slate-900 rounded-xl px-3.5 py-2 text-sm font-semibold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none transition-all cursor-pointer shadow-xs"
              >
                {lots.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.analyte_name} ({l.control_level}) - #{l.lot_number}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedLot && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100/90 text-slate-700 rounded-xl font-medium border border-slate-200/60">
                <FiTag className="text-slate-400" />
                <span className="text-slate-500">{t('qc.analyte')}:</span>
                <strong className="text-slate-900">{selectedLot.analyte_name}</strong>
              </span>

              <span className={`inline-flex items-center px-3 py-1.5 rounded-xl font-semibold border ${getLevelBadgeClass(selectedLot.control_level)}`}>
                {selectedLot.control_level}
              </span>

              <span className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100/90 text-slate-700 rounded-xl font-medium border border-slate-200/60 font-mono">
                <span className="text-slate-500">{t('qc.mean')}:</span>
                <strong className="text-slate-900">{selectedLot.target_mean} {selectedLot.unit}</strong>
              </span>

              <span className="inline-flex items-center gap-1 px-3 py-1.5 bg-slate-100/90 text-slate-700 rounded-xl font-medium border border-slate-200/60 font-mono">
                <span className="text-slate-500">{t('qc.sd')}:</span>
                <strong className="text-slate-900">{selectedLot.standard_deviation} {selectedLot.unit}</strong>
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100/90 text-slate-700 rounded-xl font-medium border border-slate-200/60">
                <FiCalendar className="text-slate-400" />
                <span className="text-slate-500">{t('qc.expires')}:</span>
                <strong className="text-slate-900 font-mono">{selectedLot.expiration_date}</strong>
              </span>
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => selectedLot && loadRuns(selectedLot.id)}
            disabled={runsLoading}
            className="text-slate-600 hover:text-teal-700 hover:bg-teal-50"
          >
            <FiRefreshCw className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'} ${runsLoading ? 'animate-spin text-teal-600' : ''}`} />
            {t('qc.refresh')}
          </Button>
        </div>

        {/* Levey-Jennings Chart Card */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-0">
                <FiActivity className="text-teal-600" />
                {t('qc.chartTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {t('qc.chartSubtitle')}
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs font-medium">
              <span className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span> {t('qc.inControl')}
              </span>
              <span className="flex items-center gap-1.5 px-2.5 py-1 bg-amber-50 text-amber-700 rounded-lg border border-amber-200">
                <span className="w-2 h-2 rounded-full bg-amber-500"></span> {t('qc.warning12s')}
              </span>
              <span className="flex items-center gap-1.5 px-2.5 py-1 bg-rose-50 text-rose-700 rounded-lg border border-rose-200">
                <span className="w-2 h-2 rounded-full bg-rose-500"></span> {t('qc.rejection')}
              </span>
            </div>
          </div>

          {/* Interactive Tooltip Card if a point is hovered */}
          {hoveredRun && (
            <div className="mb-4 p-3 bg-slate-900 text-white rounded-xl shadow-lg border border-slate-700 text-xs flex flex-wrap items-center justify-between gap-4 animate-fadeIn">
              <div className="flex items-center gap-3">
                <span className="px-2 py-0.5 bg-teal-500 text-white font-mono font-bold rounded">
                  Run #{hoveredRun.index + 1}
                </span>
                <span className="text-slate-300 font-mono">
                  {hoveredRun.run.run_time}
                </span>
                <span className="text-slate-200">
                  {t('qc.value')}: <strong className="text-white text-sm">{hoveredRun.run.value} {selectedLot?.unit}</strong>
                </span>
                <span className={`px-2 py-0.5 rounded font-mono font-bold ${
                  Math.abs(hoveredRun.run.z_score) > 3
                    ? 'bg-rose-500 text-white'
                    : Math.abs(hoveredRun.run.z_score) > 2
                    ? 'bg-amber-500 text-slate-900'
                    : 'bg-emerald-500 text-white'
                }`}>
                  z = {hoveredRun.run.z_score > 0 ? `+${hoveredRun.run.z_score.toFixed(2)}` : hoveredRun.run.z_score.toFixed(2)}s
                </span>
              </div>

              <div className="flex items-center gap-3">
                {hoveredRun.run.rules_violated.length > 0 && (
                  <span className="text-rose-400 font-semibold">
                    {hoveredRun.run.rules_violated.join(', ')}
                  </span>
                )}
                <span className="text-slate-400">
                  {t('qc.operator')}: <strong className="text-slate-200">{hoveredRun.run.operator_name}</strong>
                </span>
              </div>
            </div>
          )}

          {/* SVG Levey-Jennings Chart */}
          <div className="w-full overflow-x-auto flex justify-center py-2">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full max-w-[850px] bg-slate-50/80 rounded-xl border border-slate-200/90"
            >
              {/* Reference Bands */}
              {/* +3s to +2s Warning Zone */}
              <rect
                x={padding.left}
                y={getY(3)}
                width={plotWidth}
                height={getY(2) - getY(3)}
                fill="rgba(245, 158, 11, 0.08)"
              />
              {/* -2s to -3s Warning Zone */}
              <rect
                x={padding.left}
                y={getY(-2)}
                width={plotWidth}
                height={getY(-3) - getY(-2)}
                fill="rgba(245, 158, 11, 0.08)"
              />
              {/* +2s to -2s Safe Center Zone */}
              <rect
                x={padding.left}
                y={getY(2)}
                width={plotWidth}
                height={getY(-2) - getY(2)}
                fill="rgba(16, 185, 129, 0.03)"
              />
              {/* Outside +3s Rejection Zone */}
              <rect
                x={padding.left}
                y={padding.top}
                width={plotWidth}
                height={getY(3) - padding.top}
                fill="rgba(239, 68, 68, 0.10)"
              />
              {/* Outside -3s Rejection Zone */}
              <rect
                x={padding.left}
                y={getY(-3)}
                width={plotWidth}
                height={padding.top + plotHeight - getY(-3)}
                fill="rgba(239, 68, 68, 0.10)"
              />

              {/* Horizontal Reference Lines */}
              {/* +3 SD */}
              <line
                x1={padding.left}
                y1={getY(3)}
                x2={padding.left + plotWidth}
                y2={getY(3)}
                stroke="#ef4444"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text x={padding.left - 8} y={getY(3) + 4} textAnchor="end" fontSize="10" fill="#ef4444" fontWeight="600">
                +3s ({(selectedLot ? selectedLot.target_mean + 3 * selectedLot.standard_deviation : 0).toFixed(1)})
              </text>

              {/* +2 SD */}
              <line
                x1={padding.left}
                y1={getY(2)}
                x2={padding.left + plotWidth}
                y2={getY(2)}
                stroke="#f59e0b"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text x={padding.left - 8} y={getY(2) + 4} textAnchor="end" fontSize="10" fill="#f59e0b" fontWeight="600">
                +2s ({(selectedLot ? selectedLot.target_mean + 2 * selectedLot.standard_deviation : 0).toFixed(1)})
              </text>

              {/* +1 SD */}
              <line
                x1={padding.left}
                y1={getY(1)}
                x2={padding.left + plotWidth}
                y2={getY(1)}
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <text x={padding.left - 8} y={getY(1) + 4} textAnchor="end" fontSize="9" fill="#94a3b8">
                +1s
              </text>

              {/* Target Mean Center (0s) */}
              <line
                x1={padding.left}
                y1={getY(0)}
                x2={padding.left + plotWidth}
                y2={getY(0)}
                stroke="#0d9488"
                strokeWidth="2"
              />
              <text x={padding.left - 8} y={getY(0) + 4} textAnchor="end" fontSize="11" fill="#0d9488" fontWeight="bold">
                x̄ ({(selectedLot?.target_mean || 0).toFixed(1)})
              </text>

              {/* -1 SD */}
              <line
                x1={padding.left}
                y1={getY(-1)}
                x2={padding.left + plotWidth}
                y2={getY(-1)}
                stroke="#94a3b8"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <text x={padding.left - 8} y={getY(-1) + 4} textAnchor="end" fontSize="9" fill="#94a3b8">
                -1s
              </text>

              {/* -2 SD */}
              <line
                x1={padding.left}
                y1={getY(-2)}
                x2={padding.left + plotWidth}
                y2={getY(-2)}
                stroke="#f59e0b"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text x={padding.left - 8} y={getY(-2) + 4} textAnchor="end" fontSize="10" fill="#f59e0b" fontWeight="600">
                -2s ({(selectedLot ? selectedLot.target_mean - 2 * selectedLot.standard_deviation : 0).toFixed(1)})
              </text>

              {/* -3 SD */}
              <line
                x1={padding.left}
                y1={getY(-3)}
                x2={padding.left + plotWidth}
                y2={getY(-3)}
                stroke="#ef4444"
                strokeWidth="1.5"
                strokeDasharray="4 4"
              />
              <text x={padding.left - 8} y={getY(-3) + 4} textAnchor="end" fontSize="10" fill="#ef4444" fontWeight="600">
                -3s ({(selectedLot ? selectedLot.target_mean - 3 * selectedLot.standard_deviation : 0).toFixed(1)})
              </text>

              {/* Polyline connecting chronological runs */}
              {runs.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#0d9488"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={runs
                    .map((r, i) => `${getX(i, runs.length)},${getY(r.z_score)}`)
                    .join(' ')}
                />
              )}

              {/* Data Points */}
              {runs.map((r, i) => {
                const cx = getX(i, runs.length);
                const cy = getY(r.z_score);
                const isRejected = r.status === 'REJECTED';
                const isWarning = r.status === 'WARNING';
                const color = isRejected ? '#ef4444' : isWarning ? '#f59e0b' : '#10b981';
                const isHovered = hoveredRun?.run.id === r.id;

                return (
                  <g
                    key={r.id}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredRun({ run: r, index: i, x: cx, y: cy })}
                    onMouseLeave={() => setHoveredRun(null)}
                  >
                    {/* Pulsing ring for rejected/warning */}
                    {(isRejected || isWarning || isHovered) && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isHovered ? 12 : isRejected ? 10 : 8}
                        fill={color}
                        opacity={isHovered ? 0.35 : 0.2}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isRejected ? 7 : isWarning ? 6 : 5}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth="2.5"
                      className="transition-transform duration-150"
                    />
                    {/* Index on X axis */}
                    <text
                      x={cx}
                      y={padding.top + plotHeight + 18}
                      fontSize="9"
                      textAnchor="middle"
                      fill="#64748b"
                      fontWeight="600"
                    >
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Westgard Rules Legend Reference Bar */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
              {t('qc.rulesGuide')}
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 text-xs">
              <div className="p-3 bg-amber-50/60 rounded-xl border border-amber-200/80">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-amber-700 font-mono">1-2s</span>
                  <span className="text-[10px] uppercase font-bold text-amber-600 bg-amber-100 px-1.5 py-0.5 rounded">Warning</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-1.5">1 point &gt; ±2s</p>
              </div>

              <div className="p-3 bg-rose-50/60 rounded-xl border border-rose-200/80">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-rose-700 font-mono">1-3s</span>
                  <span className="text-[10px] uppercase font-bold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded">Random</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-1.5">1 point &gt; ±3s</p>
              </div>

              <div className="p-3 bg-rose-50/60 rounded-xl border border-rose-200/80">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-rose-700 font-mono">2-2s</span>
                  <span className="text-[10px] uppercase font-bold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded">Systematic</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-1.5">2 points &gt; 2s (same side)</p>
              </div>

              <div className="p-3 bg-rose-50/60 rounded-xl border border-rose-200/80">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-rose-700 font-mono">R-4s</span>
                  <span className="text-[10px] uppercase font-bold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded">Range</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-1.5">1 pt &gt; +2s &amp; 1 pt &lt; -2s</p>
              </div>

              <div className="p-3 bg-rose-50/60 rounded-xl border border-rose-200/80">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-rose-700 font-mono">4-1s</span>
                  <span className="text-[10px] uppercase font-bold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded">Trend</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-1.5">4 points &gt; 1s (same side)</p>
              </div>

              <div className="p-3 bg-rose-50/60 rounded-xl border border-rose-200/80">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-rose-700 font-mono">10-x̄</span>
                  <span className="text-[10px] uppercase font-bold text-rose-600 bg-rose-100 px-1.5 py-0.5 rounded">Shift</span>
                </div>
                <p className="text-slate-600 text-[11px] mt-1.5">10 consecutive points 1 side</p>
              </div>
            </div>
          </div>
        </div>

        {/* QC Runs History Table */}
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-base mb-0">
                {t('qc.historyTitle')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-medium">
                {t('qc.historySubtitle')}
              </p>
            </div>
            <span className="text-xs font-semibold px-2.5 py-1 bg-slate-100 text-slate-600 rounded-lg border border-slate-200/80">
              {t('qc.showingRuns').replace('{count}', String(runs.length))}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4 font-bold">{t('qc.runTime')}</th>
                  <th className="py-3 px-4 font-bold">{t('qc.value')}</th>
                  <th className="py-3 px-4 font-bold">{t('qc.zScore')}</th>
                  <th className="py-3 px-4 font-bold">{t('qc.status')}</th>
                  <th className="py-3 px-4 font-bold">{t('qc.violations')}</th>
                  <th className="py-3 px-4 font-bold">{t('qc.operator')}</th>
                  <th className="py-3 px-4 font-bold">{t('qc.capaStatus')}</th>
                  <th className="py-3 px-4 font-bold text-right">{t('qc.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {runs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center">
                        <span className="p-3 bg-slate-100 text-slate-400 rounded-2xl mb-2">
                          <FiActivity className="w-8 h-8" />
                        </span>
                        <p className="text-sm font-semibold text-slate-700">{t('qc.noRuns')}</p>
                        <p className="text-xs text-slate-400 mt-1">{t('qc.noRunsDesc')}</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  runs.slice().reverse().map((run) => (
                    <tr key={run.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-xs font-mono text-slate-600">
                        {run.run_time}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 font-mono">
                        {run.value} <span className="text-slate-400 text-xs font-normal">{selectedLot?.unit}</span>
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-mono font-bold ${
                          Math.abs(run.z_score) > 3
                            ? 'bg-rose-100 text-rose-800'
                            : Math.abs(run.z_score) > 2
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {run.z_score > 0 ? `+${run.z_score.toFixed(2)}` : run.z_score.toFixed(2)}s
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {run.status === 'ACCEPTED' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <FiCheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                            {t('qc.passed')}
                          </span>
                        ) : run.status === 'WARNING' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            <FiAlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                            {t('qc.warning')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            <FiXCircle className="w-3.5 h-3.5 text-rose-500" />
                            {t('qc.outOfControl')}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {run.rules_violated && run.rules_violated.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {run.rules_violated.map(r => (
                              <span key={r} className="px-2 py-0.5 bg-rose-50 text-rose-700 rounded-md border border-rose-200 font-mono text-[11px] font-semibold">
                                {r}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {run.operator_name}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {run.corrective_action ? (
                          <div className="max-w-[200px] truncate" title={run.corrective_action}>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded border border-emerald-200 text-[11px] font-semibold">
                              <FiCheckCircle className="w-3 h-3 text-emerald-600" />
                              {t('qc.resolved')}
                            </span>
                            <span className="text-slate-500 ml-1.5 text-xs">{run.corrective_action}</span>
                          </div>
                        ) : run.status !== 'ACCEPTED' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-50 text-rose-700 rounded border border-rose-200 text-[11px] font-bold animate-pulse">
                            {t('qc.pendingCapa')}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {run.status !== 'ACCEPTED' && !run.corrective_action && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs text-rose-600 border-rose-300 hover:bg-rose-50 hover:border-rose-400 font-semibold"
                            onClick={() => {
                              setActiveRunForCapa(run);
                              setIsCapaModalOpen(true);
                            }}
                          >
                            <FiEdit3 className={`w-3.5 h-3.5 ${isRTL ? 'ml-1' : 'mr-1'}`} />
                            {t('qc.logCapa')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MODAL 1: Log Daily Control Run */}
      {isLogRunModalOpen && selectedLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-0">
                <FiActivity className="text-teal-600" />
                {t('qc.modalLogTitle')}
              </h3>
              <button
                onClick={() => setIsLogRunModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 bg-teal-50/80 rounded-xl text-xs space-y-1.5 text-teal-900 border border-teal-100">
              <p><strong>{t('qc.analyte')}:</strong> {selectedLot.analyte_name} ({selectedLot.control_level})</p>
              <p><strong>{t('qc.targetMean')}:</strong> {selectedLot.target_mean} {selectedLot.unit} | <strong>{t('qc.sd')}:</strong> {selectedLot.standard_deviation} {selectedLot.unit}</p>
              <p><strong>{t('qc.lotNumber')}:</strong> {selectedLot.lot_number} ({selectedLot.manufacturer})</p>
            </div>

            <form onSubmit={handleLogRun} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {t('qc.measuredValue')} ({selectedLot.unit}) *
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  autoFocus
                  placeholder={`e.g. ${selectedLot.target_mean}`}
                  value={runValue}
                  onChange={(e) => setRunValue(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2.5 text-slate-900 focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none text-base font-bold shadow-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {t('qc.operatorName')} *
                </label>
                <input
                  type="text"
                  required
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-4 py-2 text-slate-900 text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none shadow-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <Button variant="ghost" onClick={() => setIsLogRunModalOpen(false)}>
                  {t('qc.cancel')}
                </Button>
                <Button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white shadow-sm shadow-teal-600/20">
                  {t('qc.validateRecord')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Control Lot */}
      {isNewLotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-0">
                <FiPlus className="text-teal-600" />
                {t('qc.modalNewLotTitle')}
              </h3>
              <button
                onClick={() => setIsNewLotModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateLot} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.lotNumber')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LOT-ALT-N-2026"
                    value={newLot.lot_number}
                    onChange={(e) => setNewLot({ ...newLot, lot_number: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.analyteName')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ALT / SGPT, Glucose"
                    value={newLot.analyte_name}
                    onChange={(e) => setNewLot({ ...newLot, analyte_name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.controlLevel')}</label>
                  <select
                    value={newLot.control_level}
                    onChange={(e) => setNewLot({ ...newLot, control_level: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none"
                  >
                    <option value="Normal">{t('qc.levelNormal')}</option>
                    <option value="Abnormal">{t('qc.levelAbnormal')}</option>
                    <option value="Pathological High">{t('qc.levelHigh')}</option>
                    <option value="Low">{t('qc.levelLow')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.unit')}</label>
                  <input
                    type="text"
                    required
                    placeholder="mg/dL, U/L, g/dL"
                    value={newLot.unit}
                    onChange={(e) => setNewLot({ ...newLot, unit: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.targetMean')} *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newLot.target_mean}
                    onChange={(e) => setNewLot({ ...newLot, target_mean: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.standardDeviation')} *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newLot.standard_deviation}
                    onChange={(e) => setNewLot({ ...newLot, standard_deviation: parseFloat(e.target.value) || 0.1 })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-bold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.expirationDate')}</label>
                  <input
                    type="date"
                    required
                    value={newLot.expiration_date}
                    onChange={(e) => setNewLot({ ...newLot, expiration_date: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('qc.manufacturer')}</label>
                  <input
                    type="text"
                    value={newLot.manufacturer}
                    onChange={(e) => setNewLot({ ...newLot, manufacturer: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <Button variant="ghost" onClick={() => setIsNewLotModalOpen(false)}>
                  {t('qc.cancel')}
                </Button>
                <Button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white shadow-sm shadow-teal-600/20">
                  {t('qc.saveLot')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ISO 15189 CAPA Corrective Action */}
      {isCapaModalOpen && activeRunForCapa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-0">
                <FiShield className="text-rose-600" />
                {t('qc.modalCapaTitle')}
              </h3>
              <button
                onClick={() => setIsCapaModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 bg-rose-50/80 rounded-xl text-xs space-y-1 text-rose-900 border border-rose-200">
              <p><strong>{t('qc.violations')}:</strong> {activeRunForCapa.rules_violated.join(', ')}</p>
              <p><strong>{t('qc.value')}:</strong> {activeRunForCapa.value} (z = {activeRunForCapa.z_score.toFixed(2)}s)</p>
              <p><strong>{t('qc.runTime')}:</strong> {activeRunForCapa.run_time} ({activeRunForCapa.operator_name})</p>
            </div>

            <form onSubmit={handleSaveCapa} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {t('qc.capaDesc')} *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder={t('qc.capaPlaceholder')}
                  value={capaText}
                  onChange={(e) => setCapaText(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl p-3 text-slate-900 text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 focus:outline-none shadow-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <Button variant="ghost" onClick={() => setIsCapaModalOpen(false)}>
                  {t('qc.cancel')}
                </Button>
                <Button type="submit" className="bg-rose-600 hover:bg-rose-700 text-white shadow-sm shadow-rose-600/20">
                  {t('qc.commitAudit')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default QualityControl;
