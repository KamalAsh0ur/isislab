import React, { useState, useEffect, useMemo } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n';
import analyzerService, {
  AnalyzerDevice,
  AnalyzerInboxRecord,
  CreateAnalyzerDeviceInput
} from '../services/analyzers';
import toast from 'react-hot-toast';
import {
  FiCpu,
  FiPlus,
  FiRadio,
  FiCheckCircle,
  FiXCircle,
  FiRefreshCw,
  FiCheck,
  FiTrash2,
  FiPlay,
  FiTerminal,
  FiServer,
  FiWifi,
  FiClock,
  FiTag,
  FiFilter
} from 'react-icons/fi';

export const Analyzers: React.FC = () => {
  const { t, isRTL } = useTranslation();
  const [devices, setDevices] = useState<AnalyzerDevice[]>([]);
  const [inbox, setInbox] = useState<AnalyzerInboxRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'MATCHED' | 'DISMISSED'>('ALL');

  // Modals & Simulator
  const [isAddDeviceModalOpen, setIsAddDeviceModalOpen] = useState(false);
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [simDevice, setSimDevice] = useState<number | ''>('');
  const [simBarcode, setSimBarcode] = useState('SMP-9901');
  const [simPacket, setSimPacket] = useState('');

  // New device form
  const [newDevice, setNewDevice] = useState<CreateAnalyzerDeviceInput>({
    name: '',
    model: '',
    protocol: 'ASTM_1394',
    connection_type: 'TCP_IP',
    ip_address: '192.168.1.160',
    port: 5100,
    serial_port: 'COM1',
    baud_rate: 9600,
    auto_match: true
  });

  const loadDevices = async () => {
    try {
      setLoading(true);
      const data = await analyzerService.getDevices();
      setDevices(data);
      if (data.length > 0 && !simDevice) {
        setSimDevice(data[0].id);
      }
    } catch {
      toast.error('Failed to load analyzer devices');
    } finally {
      setLoading(false);
    }
  };

  const loadInbox = async () => {
    try {
      setInboxLoading(true);
      const data = await analyzerService.getInbox(100);
      setInbox(data);
    } catch {
      toast.error('Failed to load analyzer inbox');
    } finally {
      setInboxLoading(false);
    }
  };

  useEffect(() => {
    loadDevices();
    loadInbox();
  }, []);

  // Match result
  const handleMatch = async (record: AnalyzerInboxRecord) => {
    try {
      await analyzerService.matchResult(record.id);
      toast.success(
        t('analyzers.matchedSuccess')
          ? t('analyzers.matchedSuccess').replace('{analyte}', `${record.analyte_name} (${record.raw_value} ${record.unit})`)
          : `Matched ${record.analyte_name} to order`
      );
      loadInbox();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to match result');
    }
  };

  // Dismiss result
  const handleDismiss = async (record: AnalyzerInboxRecord) => {
    try {
      await analyzerService.dismissResult(record.id);
      toast.success(
        t('analyzers.dismissedSuccess')
          ? t('analyzers.dismissedSuccess').replace('{id}', String(record.id))
          : `Dismissed record #${record.id}`
      );
      loadInbox();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to dismiss record');
    }
  };

  // Add Device
  const handleCreateDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDevice.name || !newDevice.model) {
      toast.error('Device name and model are required');
      return;
    }

    try {
      await analyzerService.createDevice(newDevice);
      toast.success(t('analyzers.deviceRegistered') || 'Analyzer device registered');
      setIsAddDeviceModalOpen(false);
      loadDevices();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create device');
    }
  };

  // Preset generator for simulator
  const loadPreset = (type: 'mindray' | 'sysmex' | 'dirui') => {
    const code = simBarcode.trim() || 'SMP-8830';
    if (type === 'mindray') {
      setSimPacket(
        `H|\\^&|||Mindray^BC-5000||||||||E1394-97\r` +
        `P|1||||Doe^John||19850612|M\r` +
        `O|1|${code}||^^^CBC|||||||||||WholeBlood\r` +
        `R|1|^^^WBC|7.45|10^3/uL|4.0-10.0|N||F\r` +
        `R|2|^^^RBC|4.82|10^6/uL|4.3-5.9|N||F\r` +
        `R|3|^^^HGB|14.6|g/dL|13.5-17.5|N||F\r` +
        `R|4|^^^PLT|245|10^3/uL|150-450|N||F\r` +
        `L|1|N`
      );
    } else if (type === 'sysmex') {
      setSimPacket(
        `H|\\^&|||Sysmex^XP-300||||||||ASTM1394\r` +
        `P|1\r` +
        `O|1|${code}\r` +
        `R|1|^^^WBC|12.8|10^3/uL|4.0-10.0|H||F\r` +
        `R|2|^^^HGB|9.8|g/dL|12.0-16.0|L||F\r` +
        `L|1|N`
      );
    } else {
      setSimPacket(
        `H|\\^&|||Dirui^CS-T240||||||||E1394\r` +
        `P|1\r` +
        `O|1|${code}\r` +
        `R|1|^^^GLU|114.0|mg/dL|70-105|H||F\r` +
        `R|2|^^^ALT|32.5|U/L|0-45|N||F\r` +
        `R|3|^^^CREA|0.95|mg/dL|0.6-1.2|N||F\r` +
        `L|1|N`
      );
    }
  };

  // Run Simulator
  const handleSimulate = async () => {
    if (!simDevice) {
      toast.error('Select a device first');
      return;
    }
    if (!simPacket.trim()) {
      toast.error('Packet frame is empty');
      return;
    }

    try {
      const res = await analyzerService.simulatePacket(Number(simDevice), simPacket);
      toast.success(
        t('analyzers.simulationSuccess')
          ? t('analyzers.simulationSuccess').replace('{count}', String(res.staged_records))
          : `Success: Staged ${res.staged_records} analyte records!`
      );
      setIsSimulatorOpen(false);
      loadInbox();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Simulation failed');
    }
  };

  // Filtered inbox
  const filteredInbox = useMemo(() => {
    if (statusFilter === 'ALL') return inbox;
    return inbox.filter(r => r.status === statusFilter);
  }, [inbox, statusFilter]);

  // KPIs
  const pendingCount = useMemo(() => inbox.filter(r => r.status === 'PENDING').length, [inbox]);
  const matchedCount = useMemo(() => inbox.filter(r => r.status === 'MATCHED').length, [inbox]);
  const autoMatchDevicesCount = useMemo(() => devices.filter(d => d.auto_match).length, [devices]);

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Modern Clinical Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="p-2 bg-blue-50 text-blue-600 rounded-xl border border-blue-100 flex items-center justify-center">
                <FiCpu className="w-6 h-6" />
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight mb-0">
                {t('analyzers.title')}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200/80">
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse"></span>
                {t('analyzers.lisBadge')}
              </span>
            </div>
            <p className="text-slate-500 text-sm mt-1.5 font-medium">
              {t('analyzers.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs text-sm"
              onClick={() => {
                loadPreset('mindray');
                setIsSimulatorOpen(true);
              }}
            >
              <FiTerminal className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'} text-blue-600`} />
              {t('analyzers.simulateStream')}
            </Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/20 text-sm"
              onClick={() => setIsAddDeviceModalOpen(true)}
            >
              <FiPlus className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'}`} />
              {t('analyzers.addAnalyzer')}
            </Button>
          </div>
        </div>

        {/* 4 Clinical KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Connected Devices */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-blue-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('analyzers.connectedDevices')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-slate-900 mt-1 tabular-nums mb-0">
                  {devices.length}
                </h3>
              </div>
              <span className="p-3 bg-blue-50 text-blue-600 rounded-2xl border border-blue-100 group-hover:scale-105 transition-transform">
                <FiCpu className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {devices.filter(d => d.status === 'CONNECTED').length > 0
                ? `${devices.filter(d => d.status === 'CONNECTED').length} ${t('analyzers.connected')}`
                : t('analyzers.connectedSubtitle')}
            </p>
          </div>

          {/* Card 2: Total Staged Records */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-teal-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('analyzers.totalRecords')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-teal-600 mt-1 tabular-nums mb-0">
                  {inbox.length}
                </h3>
              </div>
              <span className="p-3 bg-teal-50 text-teal-600 rounded-2xl border border-teal-100 group-hover:scale-105 transition-transform">
                <FiRadio className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('analyzers.recordsSubtitle')}
            </p>
          </div>

          {/* Card 3: Pending Review */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-amber-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('analyzers.pendingMatch')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-amber-600 mt-1 tabular-nums mb-0">
                  {pendingCount}
                </h3>
              </div>
              <span className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100 group-hover:scale-105 transition-transform">
                <FiClock className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('analyzers.pendingSubtitle')}
            </p>
          </div>

          {/* Card 4: Auto-Match Engine */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-emerald-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('analyzers.autoMatchRate')}
                </span>
                <h3 className="text-3xl font-mono font-bold text-emerald-600 mt-1 tabular-nums mb-0">
                  {autoMatchDevicesCount} / {devices.length}
                </h3>
              </div>
              <span className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100 group-hover:scale-105 transition-transform">
                <FiCheckCircle className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('analyzers.autoMatchActive')}
            </p>
          </div>
        </div>

        {/* Configured Analyzer Hardware Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {devices.map((d) => (
            <div
              key={d.id}
              className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:shadow-md hover:border-blue-500/40 transition-all space-y-3.5 relative overflow-hidden"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 text-base mb-0">{d.name}</h3>
                  <p className="text-xs text-slate-500 font-medium mt-0.5">{d.model}</p>
                </div>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                  d.status === 'CONNECTED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${d.status === 'CONNECTED' ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`}></span>
                  {d.status === 'CONNECTED' ? (t('analyzers.connected') || 'Connected') : (t('analyzers.ready') || 'Ready')}
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600 pt-3 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <FiServer className="w-3.5 h-3.5 text-slate-400" /> {t('analyzers.protocol')}:
                  </span>
                  <span className="font-mono font-bold text-slate-800 bg-slate-100/90 px-2 py-0.5 rounded-md border border-slate-200/60">
                    {d.protocol}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <FiWifi className="w-3.5 h-3.5 text-slate-400" /> {t('analyzers.link')}:
                  </span>
                  <span className="font-mono text-slate-700">
                    {d.connection_type === 'TCP_IP'
                      ? `${d.ip_address}:${d.port}`
                      : `${d.serial_port} (${d.baud_rate || 9600} baud)`}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{t('analyzers.autoMatching')}:</span>
                  <span className={`font-bold inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${
                    d.auto_match ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {d.auto_match ? (
                      <>
                        <FiCheck className="w-3 h-3 text-emerald-600" />
                        {t('analyzers.enabled')}
                      </>
                    ) : (
                      t('analyzers.manualApproval')
                    )}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Live Staging Queue Table */}
        <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-base flex items-center gap-2 mb-0">
                <FiRadio className="text-blue-600" />
                {t('analyzers.inboxTitle')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 font-medium">
                {t('analyzers.inboxSubtitle')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Filter Tabs */}
              <div className="flex items-center p-1 bg-slate-100 rounded-xl border border-slate-200/80 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  className={`px-3 py-1 rounded-lg transition-all ${
                    statusFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All ({inbox.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('PENDING')}
                  className={`px-3 py-1 rounded-lg transition-all ${
                    statusFilter === 'PENDING'
                      ? 'bg-white text-amber-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Pending ({pendingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('MATCHED')}
                  className={`px-3 py-1 rounded-lg transition-all ${
                    statusFilter === 'MATCHED'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Matched ({matchedCount})
                </button>
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={loadInbox}
                disabled={inboxLoading}
                className="text-slate-600 hover:text-blue-700 hover:bg-blue-50 text-xs"
              >
                <FiRefreshCw className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'} ${inboxLoading ? 'animate-spin text-blue-600' : ''}`} />
                {t('analyzers.refreshInbox')}
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                  <th className="py-3 px-4 font-bold">{t('analyzers.received')}</th>
                  <th className="py-3 px-4 font-bold">{t('analyzers.sampleBarcode')}</th>
                  <th className="py-3 px-4 font-bold">{t('analyzers.analyte')}</th>
                  <th className="py-3 px-4 font-bold">{t('analyzers.rawValue')}</th>
                  <th className="py-3 px-4 font-bold">{t('analyzers.flags')}</th>
                  <th className="py-3 px-4 font-bold">{t('analyzers.status')}</th>
                  <th className="py-3 px-4 font-bold text-right">{t('analyzers.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInbox.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center">
                      <div className="flex flex-col items-center justify-center">
                        <span className="p-3 bg-slate-100 text-slate-400 rounded-2xl mb-2">
                          <FiRadio className="w-8 h-8" />
                        </span>
                        <p className="text-sm font-semibold text-slate-700">{t('analyzers.noRecords')}</p>
                        <p className="text-xs text-slate-400 mt-1">{t('analyzers.noRecordsDesc')}</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredInbox.map((r) => {
                    const isHigh = r.flags === 'H' || r.flags === 'HIGH';
                    const isLow = r.flags === 'L' || r.flags === 'LOW';

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 text-xs font-mono text-slate-500">
                          {r.received_at}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-teal-700">
                          {r.sample_barcode}
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-900">
                          {r.analyte_name}
                          {r.test_code && r.test_code !== r.analyte_name && (
                            <span className="ml-1 text-xs text-slate-400 font-mono">({r.test_code})</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900 font-mono">
                          {r.raw_value} <span className="text-xs font-normal text-slate-500">{r.unit}</span>
                        </td>
                        <td className="py-3 px-4">
                          {isHigh ? (
                            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                              {t('analyzers.flagHigh')}
                            </span>
                          ) : isLow ? (
                            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
                              {t('analyzers.flagLow')}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 font-medium">{t('analyzers.flagNormal')}</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {r.status === 'MATCHED' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <FiCheckCircle className="w-3.5 h-3.5 text-emerald-500" />
                              {t('analyzers.statusMatched')}
                            </span>
                          ) : r.status === 'DISMISSED' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-500">
                              <FiXCircle className="w-3.5 h-3.5 text-slate-400" />
                              {t('analyzers.statusDismissed')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 animate-pulse">
                              <FiRadio className="w-3.5 h-3.5 text-blue-500" />
                              {t('analyzers.statusPending')}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {r.status === 'PENDING' && (
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs py-1 px-3 shadow-xs font-semibold"
                                onClick={() => handleMatch(r)}
                              >
                                <FiCheck className={`w-3.5 h-3.5 ${isRTL ? 'ml-1' : 'mr-1'}`} />
                                {t('analyzers.commit')}
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-slate-400 hover:text-rose-600 hover:border-rose-300 text-xs py-1 px-2 border-slate-200"
                                onClick={() => handleDismiss(r)}
                                title={t('analyzers.dismiss')}
                              >
                                <FiTrash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* MODAL 1: Instrument Packet Simulator */}
      {isSimulatorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-0">
                <FiTerminal className="text-blue-600" />
                {t('analyzers.modalSimTitle')}
              </h3>
              <button
                onClick={() => setIsSimulatorOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500">
              {t('analyzers.modalSimDesc')}
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('analyzers.targetDevice')}
                </label>
                <select
                  value={simDevice}
                  onChange={(e) => setSimDevice(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                >
                  {devices.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.model})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {t('analyzers.sampleBarcode')}
                </label>
                <input
                  type="text"
                  value={simBarcode}
                  onChange={(e) => setSimBarcode(e.target.value)}
                  placeholder="e.g. SMP-9901"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono font-bold focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Presets */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {t('analyzers.presets')}:
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => loadPreset('mindray')}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-700 transition-colors"
                >
                  Mindray BC-5000 (CBC)
                </button>
                <button
                  type="button"
                  onClick={() => loadPreset('sysmex')}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-700 transition-colors"
                >
                  Sysmex XP-300 (WBC/HGB)
                </button>
                <button
                  type="button"
                  onClick={() => loadPreset('dirui')}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 border border-slate-200/80 rounded-xl text-xs font-semibold text-slate-700 transition-colors"
                >
                  Dirui CS-T240 (Glucose/ALT)
                </button>
              </div>
            </div>

            {/* Raw Packet Text */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                {t('analyzers.rawFrame')}:
              </label>
              <textarea
                rows={7}
                value={simPacket}
                onChange={(e) => setSimPacket(e.target.value)}
                className="w-full bg-slate-900 text-emerald-400 font-mono text-xs p-3 rounded-xl border border-slate-700 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
              <Button variant="ghost" onClick={() => setIsSimulatorOpen(false)}>
                {t('analyzers.close')}
              </Button>
              <Button
                className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/20"
                onClick={handleSimulate}
              >
                <FiPlay className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'}`} />
                {t('analyzers.transmit')}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Add Device */}
      {isAddDeviceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 animate-scaleIn">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 mb-0">
                <FiPlus className="text-blue-600" />
                {t('analyzers.modalAddTitle')}
              </h3>
              <button
                onClick={() => setIsAddDeviceModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateDevice} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.deviceName')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mindray BC-5000"
                    value={newDevice.name}
                    onChange={(e) => setNewDevice({ ...newDevice, name: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.model')} *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 5-Part Auto Hematology"
                    value={newDevice.model}
                    onChange={(e) => setNewDevice({ ...newDevice, model: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.protocol')}</label>
                  <select
                    value={newDevice.protocol}
                    onChange={(e) => setNewDevice({ ...newDevice, protocol: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="ASTM_1394">ASTM 1394-97 (Standard)</option>
                    <option value="HL7_V2">HL7 v2.x (Standard)</option>
                    <option value="DIRUI_ASCII">Dirui Custom ASCII</option>
                    <option value="RAW_SERIAL">Generic Serial ASCII</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.linkType')}</label>
                  <select
                    value={newDevice.connection_type}
                    onChange={(e) => setNewDevice({ ...newDevice, connection_type: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                  >
                    <option value="TCP_IP">{t('analyzers.tcpIpSocket')}</option>
                    <option value="SERIAL_COM">{t('analyzers.serialCom')}</option>
                  </select>
                </div>
              </div>

              {newDevice.connection_type === 'TCP_IP' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.ipAddress')}</label>
                    <input
                      type="text"
                      value={newDevice.ip_address}
                      onChange={(e) => setNewDevice({ ...newDevice, ip_address: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.port')}</label>
                    <input
                      type="number"
                      value={newDevice.port}
                      onChange={(e) => setNewDevice({ ...newDevice, port: parseInt(e.target.value) || 5100 })}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.comPort')}</label>
                    <input
                      type="text"
                      placeholder="COM1, COM2..."
                      value={newDevice.serial_port}
                      onChange={(e) => setNewDevice({ ...newDevice, serial_port: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">{t('analyzers.baudRate')}</label>
                    <input
                      type="number"
                      value={newDevice.baud_rate}
                      onChange={(e) => setNewDevice({ ...newDevice, baud_rate: parseInt(e.target.value) || 9600 })}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={newDevice.auto_match}
                    onChange={(e) => setNewDevice({ ...newDevice, auto_match: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>{t('analyzers.autoMatchCheckbox')}</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
                <Button variant="ghost" onClick={() => setIsAddDeviceModalOpen(false)}>
                  {t('analyzers.cancel')}
                </Button>
                <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/20">
                  {t('analyzers.saveDevice')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default Analyzers;
