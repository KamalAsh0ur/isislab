import React, { useState, useEffect, useMemo } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n/useTranslation';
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
  FiInfo,
  FiEdit3
} from 'react-icons/fi';

export const QualityControl: React.FC = () => {
  const { t } = useTranslation();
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
        toast.success(`QC Run Logged: In Control (z=${res.z_score.toFixed(2)})`);
      } else if (res.status === 'WARNING') {
        toast((tObj) => (
          <div className="flex items-center gap-2 text-amber-700">
            <FiAlertTriangle className="w-5 h-5" />
            <span>QC Warning: {res.rules_violated.join(', ')}</span>
          </div>
        ), { duration: 4000 });
      } else {
        toast.error(`QC OUT OF CONTROL: ${res.rules_violated.join(', ')} (z=${res.z_score.toFixed(2)})`);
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
      toast.success('Control Lot created successfully');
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
      toast.success('ISO 15189 CAPA Corrective Action recorded');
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
    if (!selectedLot) return { cv: 0, mean: 0, sd: 0, total: 0, warnings: 0, rejections: 0 };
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
  const padding = { top: 25, right: 30, bottom: 40, left: 60 };
  const plotWidth = chartWidth - padding.left - padding.right;
  const plotHeight = chartHeight - padding.top - padding.bottom;

  // Y-axis spans -3.5 SD to +3.5 SD
  const getY = (zScore: number) => {
    const clampedZ = Math.max(-3.5, Math.min(3.5, zScore));
    // z = +3.5 -> top (padding.top), z = -3.5 -> bottom (padding.top + plotHeight)
    return padding.top + ((3.5 - clampedZ) / 7.0) * plotHeight;
  };

  const getX = (index: number, count: number) => {
    if (count <= 1) return padding.left + plotWidth / 2;
    return padding.left + (index / (count - 1)) * plotWidth;
  };

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header Banner */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-gradient-to-r from-teal-900 via-slate-900 to-indigo-950 p-6 rounded-2xl shadow-xl border border-teal-800/40 text-white">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-2 bg-teal-500/20 text-teal-400 rounded-lg">
                <FiActivity className="w-6 h-6" />
              </span>
              <h1 className="text-2xl font-bold tracking-tight">ISO 15189 Quality Control & Westgard Engine</h1>
            </div>
            <p className="text-sm text-teal-200/80">
              Automated Levey-Jennings Charts, Multi-Rule Shift & Trend Detection, and CAPA Corrective Action Audit Trail
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              className="bg-white/10 hover:bg-white/20 text-white border-white/20"
              onClick={() => setIsNewLotModalOpen(true)}
            >
              <FiPlus className="w-4 h-4 mr-2" />
              New Control Lot
            </Button>
            <Button
              className="bg-teal-500 hover:bg-teal-600 text-white shadow-lg shadow-teal-500/30"
              onClick={() => setIsLogRunModalOpen(true)}
              disabled={!selectedLot}
            >
              <FiPlus className="w-4 h-4 mr-2" />
              Log QC Run
            </Button>
          </div>
        </div>

        {/* Top Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 shadow-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active Lots</p>
                <h3 className="text-2xl font-bold text-slate-800 dark:text-white mt-1">{lots.length}</h3>
              </div>
              <span className="p-3 bg-teal-50 dark:bg-teal-950 text-teal-600 rounded-xl">
                <FiShield className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3">ISO 15189 multi-level controls</p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 shadow-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Analyte CV%</p>
                <h3 className="text-2xl font-bold text-slate-800 dark:text-white mt-1">{stats.cv}%</h3>
              </div>
              <span className="p-3 bg-blue-50 dark:bg-blue-950 text-blue-600 rounded-xl">
                <FiTrendingUp className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3">Target Mean: {stats.mean} | SD: {stats.sd}</p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 shadow-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Westgard Warnings</p>
                <h3 className="text-2xl font-bold text-amber-600 mt-1">{stats.warnings}</h3>
              </div>
              <span className="p-3 bg-amber-50 dark:bg-amber-950 text-amber-600 rounded-xl">
                <FiAlertTriangle className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3">Rule 1-2s (Review run)</p>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-xl p-5 shadow-sm border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Out of Control</p>
                <h3 className="text-2xl font-bold text-rose-600 mt-1">{stats.rejections}</h3>
              </div>
              <span className="p-3 bg-rose-50 dark:bg-rose-950 text-rose-600 rounded-xl">
                <FiXCircle className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3">Rejections requiring CAPA</p>
          </div>
        </div>

        {/* Lot Selector & Control Ribbon */}
        <div className="bg-white dark:bg-slate-800 rounded-xl p-5 shadow-sm border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Selected Control Lot:</label>
            <select
              value={selectedLotId || ''}
              onChange={(e) => setSelectedLotId(Number(e.target.value))}
              className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-teal-500 focus:outline-none"
            >
              {lots.map(l => (
                <option key={l.id} value={l.id}>
                  {l.analyte_name} ({l.control_level}) - Lot #{l.lot_number}
                </option>
              ))}
            </select>
          </div>

          {selectedLot && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-700 rounded-md font-mono">
                Analyte: <strong className="text-slate-800 dark:text-slate-200">{selectedLot.analyte_name}</strong>
              </span>
              <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-700 rounded-md">
                Level: <strong className="text-teal-600 dark:text-teal-400">{selectedLot.control_level}</strong>
              </span>
              <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-700 rounded-md">
                Mean: <strong className="text-slate-800 dark:text-slate-200">{selectedLot.target_mean} {selectedLot.unit}</strong>
              </span>
              <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-700 rounded-md">
                1 SD: <strong className="text-slate-800 dark:text-slate-200">{selectedLot.standard_deviation} {selectedLot.unit}</strong>
              </span>
              <span className="px-2.5 py-1 bg-slate-100 dark:bg-slate-700 rounded-md">
                Expires: <strong className="text-slate-800 dark:text-slate-200">{selectedLot.expiration_date}</strong>
              </span>
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => selectedLot && loadRuns(selectedLot.id)}
            disabled={runsLoading}
          >
            <FiRefreshCw className={`w-4 h-4 mr-1 ${runsLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>

        {/* Levey-Jennings Chart Card */}
        <div className="bg-white dark:bg-slate-800 rounded-xl p-6 shadow-sm border border-slate-200 dark:border-slate-700">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiActivity className="text-teal-600" />
                Levey-Jennings Control Chart
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Plotting chronological control runs against $\pm 1\sigma, \pm 2\sigma, \pm 3\sigma$ control limits
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span> In Control
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span> 1-2s Warning
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500"></span> Rejection
              </span>
            </div>
          </div>

          {/* SVG Chart */}
          <div className="w-full overflow-x-auto flex justify-center py-2">
            <svg
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              className="w-full max-w-[850px] bg-slate-50/50 dark:bg-slate-900/60 rounded-xl border border-slate-200 dark:border-slate-700/80"
            >
              {/* Grid Bands */}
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
              {/* Outside +3s Rejection Zone */}
              <rect
                x={padding.left}
                y={padding.top}
                width={plotWidth}
                height={getY(3) - padding.top}
                fill="rgba(239, 68, 68, 0.12)"
              />
              {/* Outside -3s Rejection Zone */}
              <rect
                x={padding.left}
                y={getY(-3)}
                width={plotWidth}
                height={padding.top + plotHeight - getY(-3)}
                fill="rgba(239, 68, 68, 0.12)"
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

              {/* Mean (Center) */}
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

              {/* Connecting Lines between chronological runs */}
              {runs.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#0f766e"
                  strokeWidth="2"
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

                return (
                  <g key={r.id} className="cursor-pointer group">
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isRejected ? 7 : isWarning ? 6 : 5}
                      fill={color}
                      stroke="#ffffff"
                      strokeWidth="2"
                      className="transition-transform hover:scale-125"
                    >
                      <title>{`Run #${i + 1} | Val: ${r.value} ${selectedLot?.unit} | z: ${r.z_score.toFixed(2)} | Status: ${r.status}${r.rules_violated.length ? ' (' + r.rules_violated.join(', ') + ')' : ''} | ${r.operator_name}`}</title>
                    </circle>
                    {/* Run sequence index on X axis */}
                    <text
                      x={cx}
                      y={padding.top + plotHeight + 18}
                      fontSize="9"
                      textAnchor="middle"
                      fill="#64748b"
                    >
                      {i + 1}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Westgard Rules Legend Bar */}
          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-700/60 grid grid-cols-2 md:grid-cols-6 gap-2 text-xs">
            <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-bold text-slate-800 dark:text-slate-200">1-2s</span>
              <p className="text-slate-500 text-[10px]">Warning: 1 pt &gt; 2s</p>
            </div>
            <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-bold text-rose-600">1-3s</span>
              <p className="text-slate-500 text-[10px]">Random Err: 1 pt &gt; 3s</p>
            </div>
            <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-bold text-rose-600">2-2s</span>
              <p className="text-slate-500 text-[10px]">Systematic: 2 pts &gt; 2s</p>
            </div>
            <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-bold text-rose-600">R-4s</span>
              <p className="text-slate-500 text-[10px]">Range: 1 pt &gt;+2s, 1 &lt;-2s</p>
            </div>
            <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-bold text-rose-600">4-1s</span>
              <p className="text-slate-500 text-[10px]">Trend: 4 pts &gt; 1s</p>
            </div>
            <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800">
              <span className="font-bold text-rose-600">10-x</span>
              <p className="text-slate-500 text-[10px]">Shift: 10 pts on 1 side</p>
            </div>
          </div>
        </div>

        {/* QC Runs History Table */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-800 dark:text-white">Recent Control Runs Log</h3>
              <p className="text-xs text-slate-500">ISO 15189 Immutable Run Trail with CAPA Records</p>
            </div>
            <span className="text-xs text-slate-500">Showing {runs.length} runs</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-4 font-semibold">Run Time</th>
                  <th className="py-3 px-4 font-semibold">Value</th>
                  <th className="py-3 px-4 font-semibold">Z-Score</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Violations</th>
                  <th className="py-3 px-4 font-semibold">Operator</th>
                  <th className="py-3 px-4 font-semibold">CAPA Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {runs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No QC runs recorded for this control lot yet.
                    </td>
                  </tr>
                ) : (
                  runs.slice().reverse().map((run) => (
                    <tr key={run.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-750 transition-colors">
                      <td className="py-3 px-4 text-xs font-mono text-slate-600 dark:text-slate-300">
                        {run.run_time}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800 dark:text-white">
                        {run.value} {selectedLot?.unit}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-mono font-medium ${
                          Math.abs(run.z_score) > 3
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                            : Math.abs(run.z_score) > 2
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                        }`}>
                          {run.z_score > 0 ? `+${run.z_score.toFixed(2)}` : run.z_score.toFixed(2)}s
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {run.status === 'ACCEPTED' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 text-xs font-semibold">
                            <FiCheckCircle /> Passed
                          </span>
                        ) : run.status === 'WARNING' ? (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 text-xs font-semibold">
                            <FiAlertTriangle /> Warning
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 text-xs font-semibold">
                            <FiXCircle /> Out of Control
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {run.rules_violated && run.rules_violated.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {run.rules_violated.map(r => (
                              <span key={r} className="px-1.5 py-0.5 bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 rounded border border-rose-200 dark:border-rose-800 font-mono text-[11px]">
                                {r}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {run.operator_name}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {run.corrective_action ? (
                          <div className="max-w-[200px] truncate" title={run.corrective_action}>
                            <span className="text-emerald-600 font-medium">Resolved: </span>
                            <span className="text-slate-600 dark:text-slate-400">{run.corrective_action}</span>
                          </div>
                        ) : run.status !== 'ACCEPTED' ? (
                          <span className="text-rose-600 font-medium animate-pulse">Pending CAPA</span>
                        ) : (
                          <span className="text-slate-400">N/A</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {run.status !== 'ACCEPTED' && !run.corrective_action && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                            onClick={() => {
                              setActiveRunForCapa(run);
                              setIsCapaModalOpen(true);
                            }}
                          >
                            <FiEdit3 className="w-3.5 h-3.5 mr-1" />
                            Log CAPA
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

      {/* MODAL 1: Log Control Run */}
      {isLogRunModalOpen && selectedLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiActivity className="text-teal-600" />
                Log Daily Control Run
              </h3>
              <button
                onClick={() => setIsLogRunModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-teal-50 dark:bg-teal-950/40 rounded-xl text-xs space-y-1 text-teal-800 dark:text-teal-300">
              <p><strong>Analyte:</strong> {selectedLot.analyte_name} ({selectedLot.control_level})</p>
              <p><strong>Target Mean:</strong> {selectedLot.target_mean} {selectedLot.unit} | <strong>1 SD:</strong> {selectedLot.standard_deviation} {selectedLot.unit}</p>
              <p><strong>Lot #:</strong> {selectedLot.lot_number} ({selectedLot.manufacturer})</p>
            </div>

            <form onSubmit={handleLogRun} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Measured Value ({selectedLot.unit}) *
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  autoFocus
                  placeholder={`e.g. ${selectedLot.target_mean}`}
                  value={runValue}
                  onChange={(e) => setRunValue(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white focus:ring-2 focus:ring-teal-500 focus:outline-none text-base font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Operator Name *
                </label>
                <input
                  type="text"
                  required
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
                <Button variant="ghost" onClick={() => setIsLogRunModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white">
                  Validate & Record Run
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Control Lot */}
      {isNewLotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiPlus className="text-teal-600" />
                Define New Control Lot (ISO 15189)
              </h3>
              <button
                onClick={() => setIsNewLotModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateLot} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Lot Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LOT-GLU-2026A"
                    value={newLot.lot_number}
                    onChange={(e) => setNewLot({ ...newLot, lot_number: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Analyte Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Glucose, ALT, HbA1c"
                    value={newLot.analyte_name}
                    onChange={(e) => setNewLot({ ...newLot, analyte_name: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Control Level</label>
                  <select
                    value={newLot.control_level}
                    onChange={(e) => setNewLot({ ...newLot, control_level: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  >
                    <option value="Normal">Normal (Level 1)</option>
                    <option value="Abnormal">Abnormal (Level 2)</option>
                    <option value="Pathological High">Pathological High (Level 3)</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    placeholder="mg/dL, U/L, g/dL"
                    value={newLot.unit}
                    onChange={(e) => setNewLot({ ...newLot, unit: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Target Mean (x̄) *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newLot.target_mean}
                    onChange={(e) => setNewLot({ ...newLot, target_mean: parseFloat(e.target.value) || 0 })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Standard Dev (1σ) *</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newLot.standard_deviation}
                    onChange={(e) => setNewLot({ ...newLot, standard_deviation: parseFloat(e.target.value) || 0.1 })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Expiration Date</label>
                  <input
                    type="date"
                    required
                    value={newLot.expiration_date}
                    onChange={(e) => setNewLot({ ...newLot, expiration_date: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Manufacturer</label>
                  <input
                    type="text"
                    value={newLot.manufacturer}
                    onChange={(e) => setNewLot({ ...newLot, manufacturer: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                <Button variant="ghost" onClick={() => setIsNewLotModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-teal-600 hover:bg-teal-700 text-white">
                  Save Control Lot
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ISO 15189 CAPA Corrective Action */}
      {isCapaModalOpen && activeRunForCapa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiShield className="text-rose-600" />
                ISO 15189 CAPA Corrective Action
              </h3>
              <button
                onClick={() => setIsCapaModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 rounded-xl text-xs space-y-1 text-rose-800 dark:text-rose-300">
              <p><strong>Violations:</strong> {activeRunForCapa.rules_violated.join(', ')}</p>
              <p><strong>Measured Value:</strong> {activeRunForCapa.value} (z = {activeRunForCapa.z_score.toFixed(2)})</p>
              <p><strong>Run Timestamp:</strong> {activeRunForCapa.run_time} by {activeRunForCapa.operator_name}</p>
            </div>

            <form onSubmit={handleSaveCapa} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Corrective & Preventive Action (CAPA) Description *
                </label>
                <textarea
                  required
                  rows={4}
                  placeholder="Detail the technical investigation and corrective actions taken (e.g. Reagent lot reconstituted, optical flow cell flushed, recalibrated with calibrator lot #...)"
                  value={capaText}
                  onChange={(e) => setCapaText(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-3 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
                <Button variant="ghost" onClick={() => setIsCapaModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-rose-600 hover:bg-rose-700 text-white">
                  Commit to Audit Trail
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
