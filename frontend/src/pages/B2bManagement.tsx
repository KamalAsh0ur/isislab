import React, { useState, useEffect, useMemo } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n';
import { 
  Building2, 
  Stethoscope, 
  Home, 
  Plus, 
  Search, 
  Filter, 
  DollarSign, 
  Percent, 
  FileText, 
  Receipt, 
  Table as TableIcon, 
  CheckCircle2, 
  Clock, 
  Phone, 
  MessageSquare, 
  ExternalLink,
  Edit,
  Trash2,
  Calendar,
  Truck,
  ArrowUpRight,
  ShieldCheck,
  Briefcase
} from 'lucide-react';
import type { B2bClient, B2bClientType, HomeVisitBooking, HomeVisitStatus } from '../types/b2b';
import { b2bService } from '../services/b2b';
import B2bClientModal from '../components/B2B/B2bClientModal';
import B2bPriceMatrixModal from '../components/B2B/B2bPriceMatrixModal';
import B2bStatementModal from '../components/B2B/B2bStatementModal';
import HomeVisitModal from '../components/B2B/HomeVisitModal';
import { useNavigate } from 'react-router-dom';

export const B2bManagement: React.FC = () => {
  const { t, isRTL } = useTranslation();
  const navigate = useNavigate();

  // Tab & Filter states
  const [activeTab, setActiveTab] = useState<'ALL' | 'HOSPITAL' | 'CLINIC' | 'DOCTOR' | 'LAB_PARTNER' | 'HOME_VISIT'>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  // Data states
  const [clients, setClients] = useState<B2bClient[]>([]);
  const [homeVisits, setHomeVisits] = useState<HomeVisitBooking[]>([]);

  // Modals state
  const [isClientModalOpen, setIsClientModalOpen] = useState(false);
  const [selectedClientForEdit, setSelectedClientForEdit] = useState<B2bClient | null>(null);

  const [isPriceMatrixOpen, setIsPriceMatrixOpen] = useState(false);
  const [selectedClientForPricing, setSelectedClientForPricing] = useState<B2bClient | null>(null);

  const [isStatementOpen, setIsStatementOpen] = useState(false);
  const [selectedClientForStatement, setSelectedClientForStatement] = useState<B2bClient | null>(null);

  const [isHomeVisitModalOpen, setIsHomeVisitModalOpen] = useState(false);
  const [selectedVisitForEdit, setSelectedVisitForEdit] = useState<HomeVisitBooking | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [clientsData, visitsData] = await Promise.all([
        b2bService.getClients({ onlyActive: true }),
        b2bService.getHomeVisits(),
      ]);
      setClients(clientsData);
      setHomeVisits(visitsData);
    } catch (err) {
      console.error('Failed to load B2B data:', err);
    } finally {
      setLoading(false);
    }
  };

  // KPIs
  const totalReceivables = clients
    .filter(c => c.client_type !== 'DOCTOR' && c.current_balance > 0)
    .reduce((sum, c) => sum + c.current_balance, 0);

  const totalDoctorCommissions = clients
    .filter(c => c.client_type === 'DOCTOR' && c.current_balance > 0)
    .reduce((sum, c) => sum + c.current_balance, 0);

  const pendingVisitsCount = homeVisits.filter(v => v.status === 'PENDING' || v.status === 'DISPATCHED').length;

  // Handlers for Partners
  const handleSaveClient = async (clientData: Partial<B2bClient>) => {
    if (selectedClientForEdit?.id) {
      await b2bService.updateClient(selectedClientForEdit.id, clientData);
    } else {
      await b2bService.createClient(clientData);
    }
    await loadData();
  };

  const handleDeleteClient = async (id: number) => {
    if (window.confirm('Are you sure you want to deactivate this client?')) {
      await b2bService.deleteClient(id);
      await loadData();
    }
  };

  // Handlers for Home Visits
  const handleSaveHomeVisit = async (visitData: Partial<HomeVisitBooking>) => {
    if (selectedVisitForEdit?.id) {
      await b2bService.updateHomeVisit(selectedVisitForEdit.id, visitData);
    } else {
      await b2bService.createHomeVisit(visitData);
    }
    await loadData();
  };

  const handleUpdateVisitStatus = async (id: number, currentVisit: HomeVisitBooking, nextStatus: HomeVisitStatus) => {
    await b2bService.updateHomeVisit(id, { ...currentVisit, status: nextStatus });
    await loadData();
  };

  // Filtered lists
  const filteredClients = useMemo(() => {
    return clients.filter(c => {
      const matchesTab = activeTab === 'ALL' || c.client_type === activeTab;
      const term = searchTerm.toLowerCase().trim();
      const matchesSearch = !term || 
        c.client_code.toLowerCase().includes(term) ||
        c.name_ar.toLowerCase().includes(term) ||
        c.name_en.toLowerCase().includes(term) ||
        (c.phone && c.phone.includes(term)) ||
        (c.contact_person && c.contact_person.toLowerCase().includes(term));
      return matchesTab && matchesSearch;
    });
  }, [clients, activeTab, searchTerm]);

  const filteredVisits = useMemo(() => {
    return homeVisits.filter(v => {
      const term = searchTerm.toLowerCase().trim();
      return !term || 
        v.visit_code.toLowerCase().includes(term) ||
        v.patient_name.toLowerCase().includes(term) ||
        v.patient_phone.includes(term) ||
        v.patient_address.toLowerCase().includes(term);
    });
  }, [homeVisits, searchTerm]);

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto pb-12">
        {/* Top Banner & Header */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="p-2 bg-teal-50 text-teal-600 rounded-xl border border-teal-100 flex items-center justify-center">
                <Building2 className="w-6 h-6" />
              </span>
              <h1 className="text-2xl md:text-3xl font-extrabold text-slate-900 tracking-tight mb-0">
                {t('b2b.title')}
              </h1>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-teal-50 text-teal-700 border border-teal-200/80">
                <span className="w-2 h-2 rounded-full bg-teal-500 animate-pulse"></span>
                {t('b2b.b2bBadge')}
              </span>
            </div>
            <p className="text-slate-500 text-sm mt-1.5 font-medium">
              {t('b2b.subtitle')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedVisitForEdit(null);
                setIsHomeVisitModalOpen(true);
              }}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 shadow-xs text-sm"
            >
              <Home className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'} text-teal-600`} />
              {t('b2b.bookVisit')}
            </Button>

            <Button
              onClick={() => {
                setSelectedClientForEdit(null);
                setIsClientModalOpen(true);
              }}
              className="bg-teal-600 hover:bg-teal-700 text-white shadow-sm shadow-teal-600/20 text-sm"
            >
              <Plus className={`w-4 h-4 ${isRTL ? 'ml-1.5' : 'mr-1.5'}`} />
              {t('b2b.newPartner')}
            </Button>
          </div>
        </div>

        {/* 4 Clinical KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: Total Receivables */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-amber-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('b2b.totalReceivables')}
                </span>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <h3 className="text-3xl font-mono font-bold text-slate-900 tabular-nums mb-0">
                    {totalReceivables.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h3>
                  <span className="text-xs font-bold text-slate-400 font-mono">{t('b2b.currency')}</span>
                </div>
              </div>
              <span className="p-3 bg-amber-50 text-amber-600 rounded-2xl border border-amber-100 group-hover:scale-105 transition-transform">
                <DollarSign className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              {t('b2b.dueHospitals')}
            </p>
          </div>

          {/* Card 2: Doctor Commissions */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-emerald-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('b2b.doctorCommissions')}
                </span>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <h3 className="text-3xl font-mono font-bold text-emerald-600 tabular-nums mb-0">
                    {totalDoctorCommissions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h3>
                  <span className="text-xs font-bold text-slate-400 font-mono">{t('b2b.currency')}</span>
                </div>
              </div>
              <span className="p-3 bg-emerald-50 text-emerald-600 rounded-2xl border border-emerald-100 group-hover:scale-105 transition-transform">
                <Percent className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              {t('b2b.accruedFees')}
            </p>
          </div>

          {/* Card 3: Pending Visits */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-teal-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('b2b.pendingVisits')}
                </span>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <h3 className="text-3xl font-mono font-bold text-teal-600 tabular-nums mb-0">
                    {pendingVisitsCount}
                  </h3>
                  <span className="text-xs font-bold text-slate-400">{t('b2b.visits')}</span>
                </div>
              </div>
              <span className="p-3 bg-teal-50 text-teal-600 rounded-2xl border border-teal-100 group-hover:scale-105 transition-transform">
                <Home className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium flex items-center gap-1">
              <Truck className="w-3.5 h-3.5 text-teal-500" />
              {t('b2b.phlebotomyQueue')}
            </p>
          </div>

          {/* Card 4: Active Partners */}
          <div className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs hover:border-sky-500/40 hover:shadow-md transition-all group">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                  {t('b2b.activePartners')}
                </span>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <h3 className="text-3xl font-mono font-bold text-slate-900 tabular-nums mb-0">
                    {clients.length}
                  </h3>
                  <span className="text-xs font-bold text-slate-400">{t('b2b.entities')}</span>
                </div>
              </div>
              <span className="p-3 bg-sky-50 text-sky-600 rounded-2xl border border-sky-100 group-hover:scale-105 transition-transform">
                <Building2 className="w-6 h-6" />
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-3 font-medium">
              {t('b2b.desktopRepo')}
            </p>
          </div>
        </div>

        {/* Tabs and Search Bar Toolbar */}
        <div className="bg-white border border-slate-200/80 rounded-2xl p-3 shadow-xs flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
            <button
              onClick={() => setActiveTab('ALL')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'ALL'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('b2b.allPartners')} ({clients.length})
            </button>

            <button
              onClick={() => setActiveTab('HOSPITAL')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'HOSPITAL'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('b2b.hospitals')} ({clients.filter(c => c.client_type === 'HOSPITAL').length})
            </button>

            <button
              onClick={() => setActiveTab('CLINIC')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'CLINIC'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('b2b.clinics')} ({clients.filter(c => c.client_type === 'CLINIC').length})
            </button>

            <button
              onClick={() => setActiveTab('DOCTOR')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'DOCTOR'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('b2b.doctors')} ({clients.filter(c => c.client_type === 'DOCTOR').length})
            </button>

            <button
              onClick={() => setActiveTab('LAB_PARTNER')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                activeTab === 'LAB_PARTNER'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t('b2b.labPartners')} ({clients.filter(c => c.client_type === 'LAB_PARTNER').length})
            </button>

            <button
              onClick={() => setActiveTab('HOME_VISIT')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'HOME_VISIT'
                  ? 'bg-teal-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              {t('b2b.homeVisits')} ({homeVisits.length})
            </button>
          </div>

          {/* Search Input */}
          <div className="relative w-full md:w-64">
            <Search className={`w-4 h-4 absolute top-1/2 -translate-y-1/2 text-slate-400 ${isRTL ? 'right-3' : 'left-3'}`} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t('common.search')}
              className={`w-full py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none shadow-xs font-medium ${
                isRTL ? 'pr-9 pl-3' : 'pl-9 pr-3'
              }`}
            />
          </div>
        </div>

        {/* Main Content Area */}
        {activeTab === 'HOME_VISIT' ? (
          /* Home Visits Table */
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                    <th className="px-4 py-3 font-bold">{t('b2b.visitCode')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.patientDetails')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.addressAndLandmark')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.schedule')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.requestedTests')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.phlebotomist')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.fee')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.status')}</th>
                    <th className="px-4 py-3 font-bold text-right">{t('b2b.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredVisits.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center">
                        <div className="flex flex-col items-center justify-center">
                          <span className="p-3 bg-slate-100 text-slate-400 rounded-2xl mb-2">
                            <Home className="w-8 h-8" />
                          </span>
                          <p className="text-sm font-semibold text-slate-700">{t('b2b.noVisitsFound')}</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredVisits.map(v => (
                      <tr key={v.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3 font-mono font-bold text-teal-700">
                          {v.visit_code}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{v.patient_name}</div>
                          <div className="text-slate-500 flex items-center gap-1 mt-0.5 font-mono">
                            <Phone className="w-3 h-3 text-slate-400" /> {v.patient_phone}
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <div className="text-slate-800 font-medium truncate">{v.patient_address}</div>
                          {v.landmark && <div className="text-[11px] text-slate-400 truncate">({v.landmark})</div>}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-800 flex items-center gap-1 font-mono">
                            <Calendar className="w-3 h-3 text-teal-600" /> {v.scheduled_date}
                          </div>
                          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3" /> {v.scheduled_time_slot}
                          </div>
                        </td>
                        <td className="px-4 py-3 max-w-xs">
                          <div className="text-slate-700 font-medium truncate" title={v.requested_tests}>
                            {v.requested_tests}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-600 font-medium">
                          {v.assigned_phlebotomist || <span className="text-slate-400 italic">{t('b2b.unassigned')}</span>}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900 font-mono">
                          {v.visit_fee.toFixed(2)} {t('b2b.currency')}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            v.status === 'COLLECTED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : v.status === 'DISPATCHED'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : v.status === 'CANCELLED'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-amber-50 text-amber-700 border-amber-200'
                          }`}>
                            {v.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {v.status === 'PENDING' && (
                              <button
                                onClick={() => handleUpdateVisitStatus(v.id!, v, 'DISPATCHED')}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[11px] font-bold transition flex items-center gap-1 border border-blue-200 cursor-pointer"
                                title="Dispatch Phlebotomist"
                              >
                                <Truck className="w-3 h-3" /> {t('b2b.dispatch')}
                              </button>
                            )}
                            {v.status === 'DISPATCHED' && (
                              <button
                                onClick={() => handleUpdateVisitStatus(v.id!, v, 'COLLECTED')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold transition flex items-center gap-1 border border-emerald-200 cursor-pointer"
                                title="Mark as Collected"
                              >
                                <CheckCircle2 className="w-3 h-3" /> {t('b2b.collect')}
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setSelectedVisitForEdit(v);
                                setIsHomeVisitModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition cursor-pointer"
                              title={t('b2b.editVisit')}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => navigate('/orders')}
                              className="p-1.5 rounded-lg text-teal-600 hover:bg-teal-50 transition cursor-pointer"
                              title={t('b2b.createOrderForPatient')}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* Partners Table */
          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider border-b border-slate-200">
                    <th className="px-4 py-3 font-bold">{t('b2b.partnerCode')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.type')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.partnerName')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.contactAndPhone')}</th>
                    <th className="px-4 py-3 font-bold">{t('b2b.pricingAndTerms')}</th>
                    <th className="px-4 py-3 font-bold text-right">{t('b2b.balance')}</th>
                    <th className="px-4 py-3 font-bold text-right">{t('b2b.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredClients.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <div className="flex flex-col items-center justify-center">
                          <span className="p-3 bg-slate-100 text-slate-400 rounded-2xl mb-2">
                            <Building2 className="w-8 h-8" />
                          </span>
                          <p className="text-sm font-semibold text-slate-700">{t('b2b.noPartnersFound')}</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredClients.map(c => {
                      const isDoctor = c.client_type === 'DOCTOR';
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-teal-700 whitespace-nowrap">
                            {c.client_code}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                              c.client_type === 'HOSPITAL'
                                ? 'bg-sky-50 text-sky-700 border-sky-200'
                                : c.client_type === 'CLINIC'
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : c.client_type === 'DOCTOR'
                                ? 'bg-teal-50 text-teal-700 border-teal-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}>
                              {c.client_type}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900 text-sm">{c.name_ar}</div>
                            <div className="text-slate-500 font-medium">{c.name_en}</div>
                          </td>
                          <td className="px-4 py-3">
                            {c.contact_person && <div className="font-semibold text-slate-800">{c.contact_person}</div>}
                            <div className="text-slate-500 flex items-center gap-2 mt-0.5">
                              {c.phone && <span className="flex items-center gap-1 font-mono"><Phone className="w-3 h-3 text-slate-400" /> {c.phone}</span>}
                              {c.whatsapp && (
                                <a
                                  href={`https://wa.me/${c.whatsapp.replace(/\D/g, '')}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-emerald-600 hover:text-emerald-700"
                                  title="WhatsApp Chat"
                                >
                                  <MessageSquare className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-800">
                              {c.default_discount_pct > 0 && <span className="text-emerald-700 font-mono">Disc: {c.default_discount_pct}% · </span>}
                              {c.default_commission_pct > 0 && <span className="text-purple-700 font-mono">Comm: {c.default_commission_pct}% · </span>}
                              <span className="font-medium text-slate-600">{c.payment_terms}</span>
                            </div>
                            {c.credit_limit > 0 && (
                              <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                                Limit: {c.credit_limit.toFixed(0)} {t('b2b.currency')}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className={`font-bold font-mono text-sm ${
                              c.current_balance > 0 
                                ? (isDoctor ? 'text-emerald-600' : 'text-amber-600')
                                : 'text-slate-500'
                            }`}>
                              {c.current_balance.toFixed(2)} {t('b2b.currency')}
                            </div>
                            <div className="text-[10px] uppercase font-bold text-slate-400 mt-0.5">
                              {isDoctor 
                                ? (c.current_balance > 0 ? t('b2b.accrued') : t('b2b.settled'))
                                : (c.current_balance > 0 ? t('b2b.receivable') : t('b2b.cleared'))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => {
                                  setSelectedClientForPricing(c);
                                  setIsPriceMatrixOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-[11px] transition flex items-center gap-1 shadow-xs cursor-pointer"
                                title={t('b2b.customPricingMatrix')}
                              >
                                <TableIcon className="w-3.5 h-3.5 text-teal-600" />
                                {t('b2b.priceMatrix')}
                              </button>

                              <button
                                onClick={() => {
                                  setSelectedClientForStatement(c);
                                  setIsStatementOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-700 font-semibold text-[11px] transition flex items-center gap-1 border border-teal-200/80 shadow-xs cursor-pointer"
                                title={t('b2b.statementOfAccount')}
                              >
                                <Receipt className="w-3.5 h-3.5 text-teal-600" />
                                {t('b2b.statement')}
                              </button>

                              <button
                                onClick={() => {
                                  setSelectedClientForEdit(c);
                                  setIsClientModalOpen(true);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 transition cursor-pointer"
                                title={t('b2b.editPartnerTitle')}
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={() => handleDeleteClient(c.id)}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                                title={t('b2b.deactivatePartner')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Modals */}
        <B2bClientModal
          isOpen={isClientModalOpen}
          onClose={() => setIsClientModalOpen(false)}
          onSave={handleSaveClient}
          client={selectedClientForEdit}
        />

        {selectedClientForPricing && (
          <B2bPriceMatrixModal
            isOpen={isPriceMatrixOpen}
            onClose={() => {
              setIsPriceMatrixOpen(false);
              setSelectedClientForPricing(null);
            }}
            client={selectedClientForPricing}
          />
        )}

        {selectedClientForStatement && (
          <B2bStatementModal
            isOpen={isStatementOpen}
            onClose={() => {
              setIsStatementOpen(false);
              setSelectedClientForStatement(null);
            }}
            client={selectedClientForStatement}
            onBalanceUpdated={loadData}
          />
        )}

        <HomeVisitModal
          isOpen={isHomeVisitModalOpen}
          onClose={() => {
            setIsHomeVisitModalOpen(false);
            setSelectedVisitForEdit(null);
          }}
          onSave={handleSaveHomeVisit}
          visit={selectedVisitForEdit}
        />
      </div>
    </Layout>
  );
};

export default B2bManagement;
