import React, { useState, useEffect } from 'react';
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
  ArrowUpRight
} from 'lucide-react';
import type { B2bClient, B2bClientType, HomeVisitBooking, HomeVisitStatus } from '../types/b2b';
import { b2bService } from '../services/b2b';
import B2bClientModal from '../components/B2B/B2bClientModal';
import B2bPriceMatrixModal from '../components/B2B/B2bPriceMatrixModal';
import B2bStatementModal from '../components/B2B/B2bStatementModal';
import HomeVisitModal from '../components/B2B/HomeVisitModal';
import { useNavigate } from 'react-router-dom';

export const B2bManagement: React.FC = () => {
  const { t } = useTranslation();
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
    if (window.confirm('Are you sure you want to deactivate this partner account?')) {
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

  const handleUpdateVisitStatus = async (id: number, current: HomeVisitBooking, newStatus: HomeVisitStatus) => {
    await b2bService.updateHomeVisit(id, { ...current, status: newStatus });
    await loadData();
  };

  const filteredClients = clients.filter(c => {
    if (activeTab !== 'ALL' && activeTab !== 'HOME_VISIT' && c.client_type !== activeTab) {
      return false;
    }
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      c.client_code.toLowerCase().includes(term) ||
      c.name_ar.toLowerCase().includes(term) ||
      c.name_en.toLowerCase().includes(term) ||
      c.phone.toLowerCase().includes(term) ||
      c.contact_person.toLowerCase().includes(term)
    );
  });

  const filteredVisits = homeVisits.filter(v => {
    if (!searchTerm) return true;
    const term = searchTerm.toLowerCase();
    return (
      v.visit_code.toLowerCase().includes(term) ||
      v.patient_name.toLowerCase().includes(term) ||
      v.patient_phone.toLowerCase().includes(term) ||
      v.patient_address.toLowerCase().includes(term) ||
      v.assigned_phlebotomist?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-600/30">
              <Building2 className="w-6 h-6" />
            </div>
            <span>{t('b2b.title')}</span>
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t('b2b.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              setSelectedVisitForEdit(null);
              setIsHomeVisitModalOpen(true);
            }}
            className="px-4 py-2.5 rounded-xl border border-teal-500/30 bg-teal-50/50 dark:bg-teal-950/30 hover:bg-teal-100/50 dark:hover:bg-teal-900/40 text-teal-700 dark:text-teal-300 font-semibold text-xs transition flex items-center gap-2 shadow-sm"
          >
            <Home className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            {t('b2b.bookVisit')}
          </button>

          <button
            onClick={() => {
              setSelectedClientForEdit(null);
              setIsClientModalOpen(true);
            }}
            className="px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs transition flex items-center gap-2 shadow-md shadow-teal-600/20"
          >
            <Plus className="w-4 h-4" />
            {t('b2b.newPartner')}
          </button>
        </div>
      </div>

      {/* KPI Cards Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('b2b.totalReceivables')}
            </span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {totalReceivables.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-xs font-bold text-slate-400">EGP</span>
          </div>
          <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium mt-1 flex items-center gap-1">
            <Clock className="w-3 h-3" /> Due from hospitals & contracted clinics
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('b2b.doctorCommissions')}
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Percent className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {totalDoctorCommissions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="text-xs font-bold text-slate-400">EGP</span>
          </div>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" /> Accrued referral physician fees
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {t('b2b.pendingVisits')}
            </span>
            <div className="p-2 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <Home className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {pendingVisitsCount}
            </span>
            <span className="text-xs font-bold text-slate-400">Visits</span>
          </div>
          <p className="text-[11px] text-teal-600 dark:text-teal-400 font-medium mt-1 flex items-center gap-1">
            <Truck className="w-3 h-3" /> Scheduled mobile phlebotomy queue
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm relative overflow-hidden group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Institutional Partners
            </span>
            <div className="p-2 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-slate-900 dark:text-white">
              {clients.length}
            </span>
            <span className="text-xs font-bold text-slate-400">Entities</span>
          </div>
          <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-1">
            Zero-cloud Windows desktop repository
          </p>
        </div>
      </div>

      {/* Tabs and Search Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'ALL'
                ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t('b2b.allPartners')} ({clients.length})
          </button>

          <button
            onClick={() => setActiveTab('HOSPITAL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'HOSPITAL'
                ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t('b2b.hospitals')} ({clients.filter(c => c.client_type === 'HOSPITAL').length})
          </button>

          <button
            onClick={() => setActiveTab('CLINIC')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'CLINIC'
                ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t('b2b.clinics')} ({clients.filter(c => c.client_type === 'CLINIC').length})
          </button>

          <button
            onClick={() => setActiveTab('DOCTOR')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'DOCTOR'
                ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t('b2b.doctors')} ({clients.filter(c => c.client_type === 'DOCTOR').length})
          </button>

          <button
            onClick={() => setActiveTab('LAB_PARTNER')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition ${
              activeTab === 'LAB_PARTNER'
                ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t('b2b.labPartners')} ({clients.filter(c => c.client_type === 'LAB_PARTNER').length})
          </button>

          <button
            onClick={() => setActiveTab('HOME_VISIT')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-1.5 ${
              activeTab === 'HOME_VISIT'
                ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            {t('b2b.homeVisits')} ({homeVisits.length})
          </button>
        </div>

        {/* Search */}
        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t('common.search')}
            className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
          />
        </div>
      </div>

      {/* Main Content Area */}
      {activeTab === 'HOME_VISIT' ? (
        /* Home Visits Table */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3">Visit Code</th>
                  <th className="px-4 py-3">Patient Details</th>
                  <th className="px-4 py-3">Address & Landmark</th>
                  <th className="px-4 py-3">Schedule</th>
                  <th className="px-4 py-3">Requested Tests</th>
                  <th className="px-4 py-3">Phlebotomist</th>
                  <th className="px-4 py-3">Fee</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredVisits.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-12 text-center text-slate-400">
                      No home visit bookings scheduled yet.
                    </td>
                  </tr>
                ) : (
                  filteredVisits.map(v => (
                    <tr key={v.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                      <td className="px-4 py-3 font-mono font-bold text-teal-600 dark:text-teal-400">
                        {v.visit_code}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">{v.patient_name}</div>
                        <div className="text-slate-500 flex items-center gap-1 mt-0.5">
                          <Phone className="w-3 h-3 text-slate-400" /> {v.patient_phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-800 dark:text-slate-200 truncate">{v.patient_address}</div>
                        {v.landmark && <div className="text-[11px] text-slate-400 truncate">({v.landmark})</div>}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-teal-500" /> {v.scheduled_date}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                          <Clock className="w-3 h-3" /> {v.scheduled_time_slot}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-slate-700 dark:text-slate-300 font-medium truncate" title={v.requested_tests}>
                          {v.requested_tests}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                        {v.assigned_phlebotomist || <span className="text-slate-400 italic">Unassigned</span>}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">
                        {v.visit_fee.toFixed(2)} EGP
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          v.status === 'COLLECTED'
                            ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                            : v.status === 'DISPATCHED'
                            ? 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300'
                            : v.status === 'CANCELLED'
                            ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                        }`}>
                          {v.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {v.status === 'PENDING' && (
                            <button
                              onClick={() => handleUpdateVisitStatus(v.id!, v, 'DISPATCHED')}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/40 hover:bg-blue-100 text-blue-600 dark:text-blue-400 text-[11px] font-bold transition flex items-center gap-1"
                              title="Dispatch Phlebotomist"
                            >
                              <Truck className="w-3 h-3" /> Dispatch
                            </button>
                          )}
                          {v.status === 'DISPATCHED' && (
                            <button
                              onClick={() => handleUpdateVisitStatus(v.id!, v, 'COLLECTED')}
                              className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold transition flex items-center gap-1"
                              title="Mark as Collected"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Collected
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setSelectedVisitForEdit(v);
                              setIsHomeVisitModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            title="Edit Visit"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => navigate('/orders')}
                            className="p-1.5 rounded-lg text-teal-600 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition"
                            title="Create Order for Patient"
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
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3">{t('b2b.partnerCode')}</th>
                  <th className="px-4 py-3">{t('b2b.type')}</th>
                  <th className="px-4 py-3">Partner Name</th>
                  <th className="px-4 py-3">Contact & Phone</th>
                  <th className="px-4 py-3">Pricing & Terms</th>
                  <th className="px-4 py-3 text-right">{t('b2b.balance')}</th>
                  <th className="px-4 py-3 text-right">{t('b2b.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredClients.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                      No partners found matching the filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredClients.map(c => {
                    const isDoctor = c.client_type === 'DOCTOR';
                    return (
                      <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                        <td className="px-4 py-3 font-mono font-bold text-teal-600 dark:text-teal-400 whitespace-nowrap">
                          {c.client_code}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            c.client_type === 'HOSPITAL'
                              ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300'
                              : c.client_type === 'CLINIC'
                              ? 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
                              : c.client_type === 'DOCTOR'
                              ? 'bg-teal-100 dark:bg-teal-900/40 text-teal-700 dark:text-teal-300'
                              : 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                          }`}>
                            {c.client_type}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900 dark:text-white text-sm">{c.name_ar}</div>
                          <div className="text-slate-500">{c.name_en}</div>
                        </td>
                        <td className="px-4 py-3">
                          {c.contactPerson && <div className="font-medium text-slate-700 dark:text-slate-300">{c.contactPerson}</div>}
                          <div className="text-slate-500 flex items-center gap-2 mt-0.5">
                            {c.phone && <span className="flex items-center gap-1"><Phone className="w-3 h-3 text-slate-400" /> {c.phone}</span>}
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
                          <div className="font-semibold text-slate-700 dark:text-slate-300">
                            {c.default_discount_pct > 0 && <span>Disc: {c.default_discount_pct}% · </span>}
                            {c.default_commission_pct > 0 && <span>Comm: {c.default_commission_pct}% · </span>}
                            <span>{c.payment_terms}</span>
                          </div>
                          {c.credit_limit > 0 && (
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              Limit: {c.credit_limit.toFixed(0)} EGP
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className={`font-black text-sm ${
                            c.current_balance > 0 
                              ? (isDoctor ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400')
                              : 'text-slate-500'
                          }`}>
                            {c.current_balance.toFixed(2)} EGP
                          </div>
                          <div className="text-[10px] uppercase font-bold text-slate-400">
                            {isDoctor 
                              ? (c.current_balance > 0 ? 'Accrued' : 'Settled')
                              : (c.current_balance > 0 ? 'Receivable' : 'Cleared')}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setSelectedClientForPricing(c);
                                setIsPriceMatrixOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px] transition flex items-center gap-1"
                              title="Custom Pricing Matrix"
                            >
                              <TableIcon className="w-3.5 h-3.5 text-teal-500" />
                              {t('b2b.priceMatrix')}
                            </button>

                            <button
                              onClick={() => {
                                setSelectedClientForStatement(c);
                                setIsStatementOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100/50 text-teal-700 dark:text-teal-300 font-semibold text-[11px] transition flex items-center gap-1 border border-teal-500/20"
                              title="Statement of Account"
                            >
                              <Receipt className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                              {t('b2b.statement')}
                            </button>

                            <button
                              onClick={() => {
                                setSelectedClientForEdit(c);
                                setIsClientModalOpen(true);
                              }}
                              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                              title="Edit Partner"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </button>

                            <button
                              onClick={() => handleDeleteClient(c.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                              title="Deactivate Partner"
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
  );
};

export default B2bManagement;
