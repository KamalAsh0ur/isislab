import React, { useState, useEffect } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { useToast } from '../hooks/useToast';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from '../i18n';
import { exportToExcel, exportToPdf, ExportColumn } from '../utils/exportUtils';
import {
  getReferralLabs,
  createReferralLab,
  getSampleReferrals,
  createSampleReferral,
  updateSampleReferralStatus,
  deleteSampleReferral,
} from '../services/referrals';
import { getSamples } from '../services/samples';
import type { ReferralLab, SampleReferral, ReferralStatus, TransportCondition } from '../types/referral';
import type { Sample } from '../types/sample';

export const LabToLab: React.FC = () => {
  const { t, isRTL } = useTranslation();
  useDocumentTitle({ module: t('referrals.title') });
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<'queue' | 'labs'>('queue');
  const [loading, setLoading] = useState(true);

  // Data states
  const [referrals, setReferrals] = useState<SampleReferral[]>([]);
  const [labs, setLabs] = useState<ReferralLab[]>([]);
  const [availableSamples, setAvailableSamples] = useState<Sample[]>([]);

  // Filters
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [isSendoutModalOpen, setIsSendoutModalOpen] = useState(false);
  const [isLabModalOpen, setIsLabModalOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [selectedReferral, setSelectedReferral] = useState<SampleReferral | null>(null);

  // New Send-out form state
  const [sendoutForm, setSendoutForm] = useState({
    sample_id: '',
    referral_lab_id: 0,
    test_names: '',
    transport_condition: 'Ambient' as TransportCondition,
    courier_name: '',
    tracking_number: '',
    clinical_notes: '',
  });

  // Status update form state
  const [statusForm, setStatusForm] = useState<{
    status: ReferralStatus;
    external_reference_id: string;
    results_data: string;
    notes: string;
  }>({
    status: 'DISPATCHED',
    external_reference_id: '',
    results_data: '',
    notes: '',
  });

  // New Referral Lab form state
  const [labForm, setLabForm] = useState({
    code: '',
    name: '',
    contact_person: '',
    phone: '',
    email: '',
    address: '',
    accreditation_number: '',
  });

  const fetchData = async () => {
    setLoading(true);
    try {
      const [labsData, referralsData] = await Promise.all([
        getReferralLabs(),
        getSampleReferrals(statusFilter !== 'ALL' ? { status: statusFilter } : undefined),
      ]);
      setLabs(labsData);
      setReferrals(referralsData);
      if (labsData.length > 0 && sendoutForm.referral_lab_id === 0) {
        setSendoutForm((prev) => ({ ...prev, referral_lab_id: labsData[0].id }));
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to load referral data');
    } finally {
      setLoading(false);
    }
  };

  const loadSamplesForPicker = async () => {
    try {
      const resp = await getSamples({ limit: 50 });
      setAvailableSamples(resp.samples);
      if (resp.samples.length > 0 && !sendoutForm.sample_id) {
        setSendoutForm((prev) => ({ ...prev, sample_id: resp.samples[0].sample_id }));
      }
    } catch {
      // Non-critical if offline
    }
  };

  useEffect(() => {
    fetchData();
  }, [statusFilter]);

  useEffect(() => {
    if (isSendoutModalOpen) {
      loadSamplesForPicker();
    }
  }, [isSendoutModalOpen]);

  // Status Badge Helper
  const getStatusBadge = (status: ReferralStatus) => {
    switch (status) {
      case 'PENDING_DISPATCH':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">{t('referrals.statusPending')}</span>
        );
      case 'DISPATCHED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800">{t('referrals.statusDispatched')}</span>
        );
      case 'RECEIVED_BY_LAB':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">{t('referrals.statusReceived')}</span>
        );
      case 'IN_ANALYSIS':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-100 text-purple-800">{t('referrals.statusInAnalysis')}</span>
        );
      case 'RESULTS_RECEIVED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-teal-800">{t('referrals.statusFindingsReceived')}</span>
        );
      case 'VERIFIED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">{t('referrals.statusVerified')}</span>
        );
      case 'CANCELLED':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800">{t('referrals.statusCancelled')}</span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-800">
            {status}
          </span>
        );
    }
  };

  // Temperature Condition Badge Helper
  const getTransportBadge = (cond: TransportCondition) => {
    switch (cond) {
      case 'Frozen':
      case 'Dry Ice':
        return (
          <span className="inline-flex items-center text-xs font-medium text-cyan-600">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 mr-1.5"></span>
            {t('referrals.tempFrozen')}
          </span>
        );
      case 'Refrigerated':
        return (
          <span className="inline-flex items-center text-xs font-medium text-blue-600">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500 mr-1.5"></span>
            {t('referrals.tempRefrigerated')}
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center text-xs font-medium text-slate-600">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 mr-1.5"></span>
            {t('referrals.tempAmbient')}
          </span>
        );
    }
  };

  // Filtered referrals list
  const filteredReferrals = referrals.filter((item) => {
    const q = searchQuery.toLowerCase();
    const matchSearch =
      !q ||
      item.sample_id.toLowerCase().includes(q) ||
      (item.patient_name && item.patient_name.toLowerCase().includes(q)) ||
      (item.referral_lab_name && item.referral_lab_name.toLowerCase().includes(q)) ||
      (item.tracking_number && item.tracking_number.toLowerCase().includes(q)) ||
      item.test_names.toLowerCase().includes(q);
    return matchSearch;
  });

  // Action Handlers
  const handleCreateSendout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sendoutForm.sample_id || !sendoutForm.referral_lab_id || !sendoutForm.test_names) {
      toast.error('Sample ID, Referral Laboratory, and Test Names are required');
      return;
    }
    try {
      await createSampleReferral(sendoutForm);
      toast.success('Sample send-out created successfully');
      setIsSendoutModalOpen(false);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to create send-out dispatch');
    }
  };

  const handleCreateLab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labForm.code || !labForm.name) {
      toast.error('Laboratory Code and Name are required');
      return;
    }
    try {
      await createReferralLab(labForm);
      toast.success('Accredited referral laboratory registered');
      setIsLabModalOpen(false);
      setLabForm({
        code: '',
        name: '',
        contact_person: '',
        phone: '',
        email: '',
        address: '',
        accreditation_number: '',
      });
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to register referral laboratory');
    }
  };

  const openStatusModal = (referral: SampleReferral) => {
    setSelectedReferral(referral);
    setStatusForm({
      status: referral.status,
      external_reference_id: referral.external_reference_id || '',
      results_data: referral.results_data || '',
      notes: referral.clinical_notes || '',
    });
    setIsStatusModalOpen(true);
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReferral) return;
    try {
      await updateSampleReferralStatus(selectedReferral.id, {
        status: statusForm.status,
        external_reference_id: statusForm.external_reference_id,
        results_data: statusForm.results_data,
        notes: statusForm.notes,
      });
      toast.success(`Referral updated to ${statusForm.status}`);
      setIsStatusModalOpen(false);
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update referral status');
    }
  };

  const handleDeleteReferral = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this sample referral record?')) return;
    try {
      await deleteSampleReferral(id);
      toast.success('Referral record deleted');
      fetchData();
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete referral');
    }
  };

  // Export Shipping Manifests
  const manifestColumns: ExportColumn<SampleReferral>[] = [
    { header: 'Sample ID', accessor: (r) => r.sample_id },
    { header: 'Patient Name', accessor: (r) => r.patient_name || 'N/A' },
    { header: 'Referral Lab', accessor: (r) => r.referral_lab_name || 'N/A' },
    { header: 'Lab Accreditation #', accessor: (r) => r.referral_lab_accreditation || 'N/A' },
    { header: 'Requested Tests', accessor: (r) => r.test_names },
    { header: 'Transport Temp', accessor: (r) => r.transport_condition },
    { header: 'Courier', accessor: (r) => r.courier_name || 'Internal' },
    { header: 'Tracking #', accessor: (r) => r.tracking_number || 'N/A' },
    { header: 'Status', accessor: (r) => r.status },
    {
      header: 'Dispatched Date',
      accessor: (r) => (r.dispatched_at ? new Date(r.dispatched_at * 1000).toLocaleString() : 'Pending'),
    },
    { header: 'External Ref #', accessor: (r) => r.external_reference_id || 'N/A' },
  ];

  const handleExportExcel = () => {
    exportToExcel('Referral_Shipping_Manifest', manifestColumns, filteredReferrals);
    toast.success('Courier Shipping Manifest exported to Excel CSV (UTF-8 BOM)');
  };

  const handleExportPdf = () => {
    exportToPdf(
      'Sample Referral Chain-of-Custody Manifest',
      manifestColumns,
      filteredReferrals,
      {
        subtitle: 'ISO 15189 Clause 6.8 Referral Laboratory Transport & Chain-of-Custody Manifest',
        filterInfo: `Status: ${statusFilter} | Total Samples: ${filteredReferrals.length}`,
      }
    );
  };

  // Stats calculation
  const totalSendouts = referrals.length;
  const inTransitCount = referrals.filter((r) => r.status === 'DISPATCHED' || r.status === 'IN_ANALYSIS').length;
  const verifiedCount = referrals.filter((r) => r.status === 'VERIFIED').length;
  const pendingCount = referrals.filter((r) => r.status === 'PENDING_DISPATCH').length;

  return (
    <Layout>
      <div className="space-y-6">
        {/* Header Banner */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-6 rounded-2xl border border-slate-200/90 shadow-xs text-slate-900">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t('referrals.title')}</h1>
              <span className="px-2.5 py-0.5 text-xs font-semibold rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                ISO 15189:2022 §6.8
              </span>
            </div>
            <p className="text-sm text-slate-500">{t('referrals.subtitle')}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-xs transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>{t('referrals.exportManifest')}</button>

            <button
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-xs transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4 text-rose-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>{t('referrals.printManifest')}</button>

            <button
              onClick={() => setIsSendoutModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm shadow-indigo-200 transition-all cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>{t('referrals.newDispatch')}</button>
          </div>
        </div>

        {/* Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-4 border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{t('referrals.totalDispatched')}</p>
                <h3 className="text-2xl font-bold text-slate-900 mt-1">{totalSendouts}</h3>
              </div>
              <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
              </div>
            </div>
          </Card>

          <Card className="p-4 border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{t('referrals.inTransitAnalysis')}</p>
                <h3 className="text-2xl font-bold text-blue-600 mt-1">{inTransitCount}</h3>
              </div>
              <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </Card>

          <Card className="p-4 border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{t('referrals.statusPending')}</p>
                <h3 className="text-2xl font-bold text-amber-600 mt-1">{pendingCount}</h3>
              </div>
              <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </Card>

          <Card className="p-4 border border-slate-200/80 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{t('referrals.isoVerifiedFindings')}</p>
                <h3 className="text-2xl font-bold text-emerald-600 mt-1">{verifiedCount}</h3>
              </div>
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
            </div>
          </Card>
        </div>

        {/* Tab Controls */}
        <div className="flex items-center justify-between border-b border-slate-200">
          <div className="flex space-x-6">
            <button
              onClick={() => setActiveTab('queue')}
              className={`py-3 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'queue'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t('referrals.newDispatch')} ({referrals.length})
            </button>
            <button
              onClick={() => setActiveTab('labs')}
              className={`py-3 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === 'labs'
                  ? 'border-indigo-600 text-indigo-600'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t('referrals.partnerLab')} ({labs.length})
            </button>
          </div>

          {activeTab === 'labs' && (
            <button
              onClick={() => setIsLabModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-all cursor-pointer"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>{t('referrals.registerPartnerLab')}</button>
          )}
        </div>

        {/* TAB 1: Send-out Dispatches Queue */}
        {activeTab === 'queue' && (
          <div className="space-y-4">
            {/* Filter & Search Bar */}
            <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
              <div className="relative w-full sm:w-80">
                <input
                  type="text"
                  placeholder={t('referrals.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full py-2 text-xs rounded-xl border border-slate-200 bg-white text-slate-900 focus:ring-2 focus:ring-indigo-500 outline-none ${isRTL ? "pr-9 pl-4 text-right" : "pl-9 pr-4 text-left"}`}
                />
                <svg
                  className={`w-4 h-4 absolute top-2.5 text-slate-400 ${isRTL ? "right-3" : "left-3"}`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <label className="text-xs font-medium text-slate-500 whitespace-nowrap">{t('common.status')}</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="ALL">{t('referrals.allStatuses')}</option>
                  <option value="PENDING_DISPATCH">{t('referrals.statusPending')}</option>
                  <option value="DISPATCHED">{t('referrals.statusDispatched')}</option>
                  <option value="RECEIVED_BY_LAB">{t('referrals.statusReceived')}</option>
                  <option value="IN_ANALYSIS">{t('referrals.statusInAnalysis')}</option>
                  <option value="RESULTS_RECEIVED">{t('referrals.statusFindingsReceived')}</option>
                  <option value="VERIFIED">{t('referrals.statusVerified')}</option>
                  <option value="CANCELLED">{t('referrals.statusCancelled')}</option>
                </select>
              </div>
            </div>

            {/* Queue Table */}
            <Card className="overflow-hidden border border-slate-200/80">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 uppercase font-semibold text-slate-500 text-[11px] tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4">{t('referrals.samplePatient')}</th>
                      <th className="py-3.5 px-4">{t('referrals.partnerLab')}</th>
                      <th className="py-3.5 px-4">{t('referrals.requestedAnalysis')}</th>
                      <th className="py-3.5 px-4">{t('referrals.transportCourier')}</th>
                      <th className="py-3.5 px-4">{t('common.status')}</th>
                      <th className="py-3.5 px-4 text-right">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {loading ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          {t('referrals.loading')}
                        </td>
                      </tr>
                    ) : filteredReferrals.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400">
                          {t('referrals.noDispatchesFound')}
                        </td>
                      </tr>
                    ) : (
                      filteredReferrals.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/80 transition-colors"
                        >
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span className="font-mono text-indigo-600">
                                {item.sample_id}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {item.patient_name || 'Patient ID: ' + (item.patient_id || 'N/A')}
                            </div>
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="font-medium text-slate-900">
                              {item.referral_lab_name || 'Lab ID: ' + item.referral_lab_id}
                            </div>
                            {item.referral_lab_accreditation && (
                              <div className="text-[10px] text-emerald-600 font-mono">
                                Accred: {item.referral_lab_accreditation}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4">
                            <div className="text-slate-800 line-clamp-1">
                              {item.test_names}
                            </div>
                            {item.external_reference_id && (
                              <div className="text-[10px] text-slate-400">
                                Ext Ref: {item.external_reference_id}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4 space-y-0.5">
                            <div>{getTransportBadge(item.transport_condition)}</div>
                            {item.tracking_number && (
                              <div className="text-[11px] font-mono text-slate-500">
                                {item.courier_name ? `${item.courier_name}: ` : ''}
                                {item.tracking_number}
                              </div>
                            )}
                          </td>

                          <td className="py-3.5 px-4">{getStatusBadge(item.status)}</td>

                          <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                            <button
                              onClick={() => openStatusModal(item)}
                              className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                            >{t('referrals.manageFindings')}</button>
                            <button
                              onClick={() => handleDeleteReferral(item.id)}
                              className="px-2 py-1 text-xs font-semibold rounded-lg text-rose-500 hover:bg-rose-50 transition-colors"
                              title={t('referrals.deleteSendout')}
                            >
                              <svg className="w-4 h-4 inline" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {/* TAB 2: Accredited Partner Laboratories */}
        {activeTab === 'labs' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {labs.map((lab) => (
              <Card
                key={lab.id}
                className="p-5 border border-slate-200/80 space-y-3 relative hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-slate-100 text-slate-700">
                      {lab.code}
                    </span>
                    <h3 className="text-base font-bold text-slate-900 mt-1">
                      {lab.name}
                    </h3>
                  </div>
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      lab.is_active
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {lab.is_active ? t('common.active') : t('common.inactive')}
                  </span>
                </div>

                <div className="space-y-1.5 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <span className="text-slate-400 font-semibold min-w-[70px]">{t('referrals.accreditation')}:</span>
                    <span className="font-mono text-emerald-600 font-semibold">
                      {lab.accreditation_number || 'ISO 15189 Certified'}
                    </span>
                  </div>
                  {lab.contact_person && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 min-w-[70px]">{t('referrals.contactPerson')}:</span>
                      <span>{lab.contact_person}</span>
                    </div>
                  )}
                  {lab.phone && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 min-w-[70px]">{t('referrals.phone')}:</span>
                      <span>{lab.phone}</span>
                    </div>
                  )}
                  {lab.email && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 min-w-[70px]">{t('referrals.email')}:</span>
                      <span>{lab.email}</span>
                    </div>
                  )}
                  {lab.address && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400 min-w-[70px]">{t('referrals.address')}:</span>
                      <span className="truncate">{lab.address}</span>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* MODAL: New Send-Out Dispatch */}
        {isSendoutModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex justify-between items-center border-b border-slate-200 pb-3">
                <h3 className="text-lg font-bold text-slate-900">{t('referrals.createSendOut')}</h3>
                <button
                  onClick={() => setIsSendoutModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateSendout} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.sampleId')}</label>
                  {availableSamples.length > 0 ? (
                    <select
                      value={sendoutForm.sample_id}
                      onChange={(e) => setSendoutForm({ ...sendoutForm, sample_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                    >
                      {availableSamples.map((s) => (
                        <option key={s.sample_id} value={s.sample_id}>
                          {s.sample_id} — {s.patient_name || 'Patient ' + s.patient_id} ({s.status})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      placeholder={t('referrals.sampleIdPlaceholder')}
                      value={sendoutForm.sample_id}
                      onChange={(e) => setSendoutForm({ ...sendoutForm, sample_id: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                    />
                  )}
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.partnerLab')}</label>
                  <select
                    value={sendoutForm.referral_lab_id}
                    onChange={(e) =>
                      setSendoutForm({ ...sendoutForm, referral_lab_id: parseInt(e.target.value, 10) })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  >
                    {labs.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name} ({l.accreditation_number || 'ISO 15189'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.analysisRequested')}</label>
                  <input
                    type="text"
                    placeholder={t('referrals.analysisPlaceholder')}
                    value={sendoutForm.test_names}
                    onChange={(e) => setSendoutForm({ ...sendoutForm, test_names: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('referrals.tempCondition')}</label>
                    <select
                      value={sendoutForm.transport_condition}
                      onChange={(e) =>
                        setSendoutForm({
                          ...sendoutForm,
                          transport_condition: e.target.value as TransportCondition,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                    >
                      <option value="Ambient">{t('referrals.tempAmbient')}</option>
                      <option value="Refrigerated">{t('referrals.tempRefrigerated')}</option>
                      <option value="Frozen">{t('referrals.tempFrozen')}</option>
                      <option value="Dry Ice">{t('referrals.tempFrozen')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('referrals.courierName')}</label>
                    <input
                      type="text"
                      placeholder={t('referrals.courierNamePlaceholder')}
                      value={sendoutForm.courier_name}
                      onChange={(e) => setSendoutForm({ ...sendoutForm, courier_name: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.trackingNumber')}</label>
                  <input
                    type="text"
                    placeholder={t('referrals.trackingPlaceholder')}
                    value={sendoutForm.tracking_number}
                    onChange={(e) => setSendoutForm({ ...sendoutForm, tracking_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.notesInstructions')}</label>
                  <textarea
                    rows={2}
                    placeholder={t('referrals.notesPlaceholder')}
                    value={sendoutForm.clinical_notes}
                    onChange={(e) => setSendoutForm({ ...sendoutForm, clinical_notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsSendoutModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >{t('common.cancel')}</button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow"
                  >{t('referrals.confirmDispatch')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: Update Status & Enter Findings */}
        {isStatusModalOpen && selectedReferral && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex justify-between items-center border-b border-slate-200 pb-3">
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {t('referrals.manageFindings')}: {selectedReferral.sample_id}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {t('referrals.partnerLab')}: {selectedReferral.referral_lab_name}
                  </p>
                </div>
                <button
                  onClick={() => setIsStatusModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              {/* ISO 15189 Disclaimer Preview */}
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-800 flex items-start gap-2">
                <svg className="w-5 h-5 flex-shrink-0 text-amber-500 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <div>
                  <div className="font-bold">{t('referrals.clauseAttribution')}</div>
                  <div>
                    Findings performed by external accredited laboratory{' '}
                    <strong>{selectedReferral.referral_lab_name}</strong> (Accreditation #{' '}
                    <strong>{selectedReferral.referral_lab_accreditation || 'ISO 15189'}</strong>). This disclaimer will be permanently affixed to final clinical reports.
                  </div>
                </div>
              </div>

              <form onSubmit={handleUpdateStatus} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.statusTransition')}</label>
                  <select
                    value={statusForm.status}
                    onChange={(e) =>
                      setStatusForm({ ...statusForm, status: e.target.value as ReferralStatus })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  >
                    <option value="PENDING_DISPATCH">{t('referrals.statusPending')}</option>
                    <option value="DISPATCHED">{t('referrals.statusDispatched')}</option>
                    <option value="RECEIVED_BY_LAB">{t('referrals.statusReceived')}</option>
                    <option value="IN_ANALYSIS">{t('referrals.statusInAnalysis')}</option>
                    <option value="RESULTS_RECEIVED">{t('referrals.statusFindingsReceived')}</option>
                    <option value="VERIFIED">{t('referrals.statusVerified')}</option>
                    <option value="CANCELLED">{t('referrals.statusCancelled')}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.externalReportId')}</label>
                  <input
                    type="text"
                    placeholder={t('referrals.externalReportPlaceholder')}
                    value={statusForm.external_reference_id}
                    onChange={(e) =>
                      setStatusForm({ ...statusForm, external_reference_id: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.externalFindingsData')}</label>
                  <textarea
                    rows={4}
                    placeholder='e.g. {"mutation": "c.68_69delAG", "gene": "BRCA1", "pathogenicity": "Pathogenic"}'
                    value={statusForm.results_data}
                    onChange={(e) => setStatusForm({ ...statusForm, results_data: e.target.value })}
                    className="w-full px-3 py-2 font-mono text-[11px] rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.verificationRemarks')}</label>
                  <textarea
                    rows={2}
                    placeholder={t('referrals.verificationRemarksPlaceholder')}
                    value={statusForm.notes}
                    onChange={(e) => setStatusForm({ ...statusForm, notes: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsStatusModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >{t('common.cancel')}</button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow"
                  >{t('referrals.saveChanges')}</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* MODAL: Register Referral Laboratory */}
        {isLabModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
              <div className="flex justify-between items-center border-b border-slate-200 pb-3">
                <h3 className="text-lg font-bold text-slate-900">{t('referrals.registerLabTitle')}</h3>
                <button
                  onClick={() => setIsLabModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleCreateLab} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Lab Code *
                  </label>
                  <input
                    type="text"
                    placeholder={t('referrals.labCodePlaceholder')}
                    value={labForm.code}
                    onChange={(e) => setLabForm({ ...labForm, code: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Laboratory Name *
                  </label>
                  <input
                    type="text"
                    placeholder={t('referrals.labNamePlaceholder')}
                    value={labForm.name}
                    onChange={(e) => setLabForm({ ...labForm, name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.accreditationNumber')}</label>
                  <input
                    type="text"
                    placeholder={t('referrals.accreditationPlaceholder')}
                    value={labForm.accreditation_number}
                    onChange={(e) => setLabForm({ ...labForm, accreditation_number: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('referrals.contactPerson')}</label>
                    <input
                      type="text"
                      placeholder={t('referrals.contactPersonPlaceholder')}
                      value={labForm.contact_person}
                      onChange={(e) => setLabForm({ ...labForm, contact_person: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">{t('referrals.phone')}</label>
                    <input
                      type="text"
                      placeholder={t('referrals.phonePlaceholder')}
                      value={labForm.phone}
                      onChange={(e) => setLabForm({ ...labForm, phone: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.email')}</label>
                  <input
                    type="email"
                    placeholder={t('referrals.emailPlaceholder')}
                    value={labForm.email}
                    onChange={(e) => setLabForm({ ...labForm, email: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">{t('referrals.address')}</label>
                  <input
                    type="text"
                    placeholder={t('referrals.addressPlaceholder')}
                    value={labForm.address}
                    onChange={(e) => setLabForm({ ...labForm, address: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-900 outline-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsLabModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold"
                  >{t('common.cancel')}</button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow"
                  >{t('referrals.registerLab')}</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
};

export default LabToLab;
