import React, { useState, useEffect } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n/useTranslation';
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
  FiArrowRight
} from 'react-icons/fi';

export const Analyzers: React.FC = () => {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<AnalyzerDevice[]>([]);
  const [inbox, setInbox] = useState<AnalyzerInboxRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [inboxLoading, setInboxLoading] = useState(false);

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
      toast.success(`Matched ${record.analyte_name} (${record.raw_value} ${record.unit}) to order`);
      loadInbox();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to match result');
    }
  };

  // Dismiss result
  const handleDismiss = async (record: AnalyzerInboxRecord) => {
    try {
      await analyzerService.dismissResult(record.id);
      toast.success(`Dismissed record #${record.id}`);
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
      toast.success('Analyzer device registered');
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
      toast.success(`Success: Staged ${res.staged_records} analyte records!`);
      loadInbox();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Simulation failed');
    }
  };

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Banner */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-gradient-to-r from-blue-950 via-slate-900 to-indigo-950 p-6 rounded-2xl shadow-xl border border-blue-800/40 text-white">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="p-2 bg-blue-500/20 text-blue-400 rounded-lg">
                <FiCpu className="w-6 h-6" />
              </span>
              <h1 className="text-2xl font-bold tracking-tight">Clinical Analyzer Interfacing (LIS)</h1>
            </div>
            <p className="text-sm text-blue-200/80">
              Direct ASTM 1394-97, HL7 v2, and RS-232 / TCP-IP Real-Time Instrument Capture & Auto-Matching Queue
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              className="bg-white/10 hover:bg-white/20 text-white border-white/20"
              onClick={() => {
                loadPreset('mindray');
                setIsSimulatorOpen(true);
              }}
            >
              <FiTerminal className="w-4 h-4 mr-2" />
              Simulate Instrument Stream
            </Button>
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/30"
              onClick={() => setIsAddDeviceModalOpen(true)}
            >
              <FiPlus className="w-4 h-4 mr-2" />
              Add Analyzer
            </Button>
          </div>
        </div>

        {/* Configured Devices Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {devices.map((d) => (
            <div
              key={d.id}
              className="bg-white dark:bg-slate-800 rounded-xl p-5 shadow-sm border border-slate-200 dark:border-slate-700 space-y-3 relative overflow-hidden"
            >
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-bold text-slate-900 dark:text-white text-base">{d.name}</h3>
                  <p className="text-xs text-slate-500">{d.model}</p>
                </div>
                <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${
                  d.status === 'CONNECTED'
                    ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800'
                    : 'bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800'
                }`}>
                  <span className={`w-2 h-2 rounded-full ${d.status === 'CONNECTED' ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`}></span>
                  {d.status}
                </span>
              </div>

              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-700/60">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1">
                    <FiServer className="w-3.5 h-3.5" /> Protocol:
                  </span>
                  <span className="font-mono font-medium">{d.protocol}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 flex items-center gap-1">
                    <FiWifi className="w-3.5 h-3.5" /> Link:
                  </span>
                  <span className="font-mono">
                    {d.connection_type === 'TCP_IP'
                      ? `${d.ip_address}:${d.port}`
                      : `${d.serial_port} (${d.baud_rate || 9600} baud)`}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Auto-Matching:</span>
                  <span className={`font-semibold ${d.auto_match ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {d.auto_match ? 'Enabled' : 'Manual Approval'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Live Staging Queue */}
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiRadio className="text-blue-600" />
                Live Instrument Staging Inbox
              </h3>
              <p className="text-xs text-slate-500">
                Parsed ASTM/HL7 incoming results. Unmatched results remain staged until approved or linked.
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={loadInbox}
                disabled={inboxLoading}
              >
                <FiRefreshCw className={`w-4 h-4 mr-1 ${inboxLoading ? 'animate-spin' : ''}`} />
                Refresh Inbox
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-900/50 text-slate-500 text-xs uppercase tracking-wider border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-4 font-semibold">Received</th>
                  <th className="py-3 px-4 font-semibold">Sample Barcode</th>
                  <th className="py-3 px-4 font-semibold">Analyte</th>
                  <th className="py-3 px-4 font-semibold">Raw Value</th>
                  <th className="py-3 px-4 font-semibold">Flags</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-700/60">
                {inbox.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center space-y-2">
                        <FiRadio className="w-8 h-8 text-slate-300" />
                        <p>No instrument results currently in staging queue.</p>
                        <p className="text-xs text-slate-500">
                          Click "Simulate Instrument Stream" above to test receiving ASTM frames.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  inbox.map((r) => {
                    const isHigh = r.flags === 'H' || r.flags === 'HIGH';
                    const isLow = r.flags === 'L' || r.flags === 'LOW';

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-750 transition-colors">
                        <td className="py-3 px-4 text-xs font-mono text-slate-500">
                          {r.received_at}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-teal-700 dark:text-teal-400">
                          {r.sample_barcode}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800 dark:text-white">
                          {r.analyte_name}
                          {r.test_code && r.test_code !== r.analyte_name && (
                            <span className="ml-1 text-xs text-slate-400">({r.test_code})</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-900 dark:text-white">
                          {r.raw_value} <span className="text-xs font-normal text-slate-500">{r.unit}</span>
                        </td>
                        <td className="py-3 px-4">
                          {isHigh ? (
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300">
                              HIGH (H)
                            </span>
                          ) : isLow ? (
                            <span className="px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                              LOW (L)
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">NORMAL</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {r.status === 'MATCHED' ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-semibold">
                              <FiCheckCircle /> Matched
                            </span>
                          ) : r.status === 'DISMISSED' ? (
                            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                              <FiXCircle /> Dismissed
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-blue-600 font-semibold animate-pulse">
                              <FiRadio /> Pending Match
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {r.status === 'PENDING' && (
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                size="sm"
                                className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs py-1"
                                onClick={() => handleMatch(r)}
                              >
                                <FiCheck className="w-3.5 h-3.5 mr-1" />
                                Commit
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="text-slate-500 hover:text-rose-600 hover:border-rose-300 text-xs py-1"
                                onClick={() => handleDismiss(r)}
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiTerminal className="text-blue-600" />
                ASTM 1394-97 & HL7 Analyzer Packet Simulator
              </h3>
              <button
                onClick={() => setIsSimulatorOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Simulate direct byte-stream data from clinical instruments directly into the ISIS Lab C++ parsing engine.
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Target Device
                </label>
                <select
                  value={simDevice}
                  onChange={(e) => setSimDevice(Number(e.target.value))}
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  {devices.map(d => (
                    <option key={d.id} value={d.id}>{d.name} ({d.model})</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sample Barcode
                </label>
                <input
                  type="text"
                  value={simBarcode}
                  onChange={(e) => setSimBarcode(e.target.value)}
                  placeholder="e.g. SMP-9901"
                  className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            {/* Presets */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Load Standard Instrument Presets:
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => loadPreset('mindray')}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-700 dark:hover:bg-slate-600 rounded text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  Mindray BC-5000 (CBC)
                </button>
                <button
                  type="button"
                  onClick={() => loadPreset('sysmex')}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-700 dark:hover:bg-slate-600 rounded text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  Sysmex XP-300 (WBC/HGB)
                </button>
                <button
                  type="button"
                  onClick={() => loadPreset('dirui')}
                  className="px-2.5 py-1 bg-slate-100 hover:bg-blue-50 hover:text-blue-700 dark:bg-slate-700 dark:hover:bg-slate-600 rounded text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  Dirui CS-T240 (Glucose/ALT)
                </button>
              </div>
            </div>

            {/* Raw Packet Text */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Raw ASTM 1394-97 Frame (\r separated):
              </label>
              <textarea
                rows={7}
                value={simPacket}
                onChange={(e) => setSimPacket(e.target.value)}
                className="w-full bg-slate-950 text-emerald-400 font-mono text-xs p-3 rounded-lg border border-slate-700 focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
              <Button variant="ghost" onClick={() => setIsSimulatorOpen(false)}>
                Close
              </Button>
              <Button
                className="bg-blue-600 hover:bg-blue-700 text-white"
                onClick={handleSimulate}
              >
                <FiPlay className="w-4 h-4 mr-2" />
                Transmit to Parser Engine
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Add Device */}
      {isAddDeviceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white dark:bg-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-700 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FiPlus className="text-blue-600" />
                Register Clinical Analyzer Device
              </h3>
              <button
                onClick={() => setIsAddDeviceModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateDevice} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mindray BC-5000"
                    value={newDevice.name}
                    onChange={(e) => setNewDevice({ ...newDevice, name: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Model *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 5-Part Auto Hematology"
                    value={newDevice.model}
                    onChange={(e) => setNewDevice({ ...newDevice, model: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Protocol</label>
                  <select
                    value={newDevice.protocol}
                    onChange={(e) => setNewDevice({ ...newDevice, protocol: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  >
                    <option value="ASTM_1394">ASTM 1394-97 (Standard)</option>
                    <option value="HL7_V2">HL7 v2.x (Standard)</option>
                    <option value="DIRUI_ASCII">Dirui Custom ASCII</option>
                    <option value="RAW_SERIAL">Generic Serial ASCII</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Link Type</label>
                  <select
                    value={newDevice.connection_type}
                    onChange={(e) => setNewDevice({ ...newDevice, connection_type: e.target.value })}
                    className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm"
                  >
                    <option value="TCP_IP">TCP/IP Network Socket</option>
                    <option value="SERIAL_COM">Serial RS-232 COM Port</option>
                  </select>
                </div>
              </div>

              {newDevice.connection_type === 'TCP_IP' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">IP Address</label>
                    <input
                      type="text"
                      value={newDevice.ip_address}
                      onChange={(e) => setNewDevice({ ...newDevice, ip_address: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Port</label>
                    <input
                      type="number"
                      value={newDevice.port}
                      onChange={(e) => setNewDevice({ ...newDevice, port: parseInt(e.target.value) || 5100 })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">COM Port</label>
                    <input
                      type="text"
                      placeholder="COM1, COM2..."
                      value={newDevice.serial_port}
                      onChange={(e) => setNewDevice({ ...newDevice, serial_port: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Baud Rate</label>
                    <input
                      type="number"
                      value={newDevice.baud_rate}
                      onChange={(e) => setNewDevice({ ...newDevice, baud_rate: parseInt(e.target.value) || 9600 })}
                      className="w-full bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={newDevice.auto_match}
                    onChange={(e) => setNewDevice({ ...newDevice, auto_match: e.target.checked })}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span>Automatically match incoming results to pending orders by sample barcode</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-700">
                <Button variant="ghost" onClick={() => setIsAddDeviceModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white">
                  Save Analyzer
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
