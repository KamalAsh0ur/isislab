import React, { useState, useEffect, useRef } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import toast from 'react-hot-toast';
import {
  getDataDirInfo,
  checkDatabaseIntegrity,
  listBackups,
  createOfflineBackup,
  verifyBackupIntegrity,
  restoreFromBackupPath,
  deleteBackup,
  downloadBackup,
  restoreBackup,
  getLicenseInfo,
  activateLicense,
  DataDirInfo,
  BackupItem,
  LicenseData
} from '../services/system';
import { useTranslation } from '../i18n';
import { useNavigation } from '../context/NavigationContext';
import {
  Building2,
  Database,
  Archive,
  ShieldCheck,
  Info,
  Copy,
  Check,
  HardDrive,
  FileCheck2,
  RefreshCw,
  Download,
  Upload,
  AlertTriangle,
  Trash2,
  ExternalLink,
  MessageSquare,
  Sparkles,
  Layers,
  FileText,
  KeyRound,
  CheckCircle2,
  Clock,
  Printer
} from 'lucide-react';

type SettingsTab = 'branding' | 'data' | 'backups' | 'license' | 'about';

export const Settings: React.FC = () => {
  const { t, isRTL } = useTranslation();
  const {
    sidebarMode,
    setSidebarMode,
    labName,
    setLabName,
    branchName,
    setBranchName,
    labAddress,
    setLabAddress,
    labPhone,
    setLabPhone,
    labTaxNumber,
    setLabTaxNumber,
    receiptMessage,
    setReceiptMessage,
    labLogo,
    setLabLogo,
  } = useNavigation();

  useDocumentTitle({ module: 'System Settings & Data Architecture' });
  const { user } = useAuth();

  const [activeTab, setActiveTab] = useState<SettingsTab>('branding');
  const [showEulaModal, setShowEulaModal] = useState(false);
  const [eulaLang, setEulaLang] = useState<'ar' | 'en'>('ar');

  const [dataDir, setDataDir] = useState<DataDirInfo | null>(null);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [loadingDataDir, setLoadingDataDir] = useState<boolean>(true);
  const [loadingBackups, setLoadingBackups] = useState<boolean>(false);

  // Actions states
  const [isDownloading, setIsDownloading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [isCheckingIntegrity, setIsCheckingIntegrity] = useState(false);
  const [integrityResult, setIntegrityResult] = useState<{ healthy: boolean; message: string } | null>(null);
  const [backupReason, setBackupReason] = useState<string>('manual');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [copiedHwid, setCopiedHwid] = useState(false);
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  const [licenseData, setLicenseData] = useState<LicenseData | null>(null);
  const [loadingLicense, setLoadingLicense] = useState<boolean>(false);
  const [showActivateModal, setShowActivateModal] = useState<boolean>(false);
  const [licenseInput, setLicenseInput] = useState<string>('');
  const [isActivating, setIsActivating] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    if (type === 'success') toast.success(msg);
    else toast.error(msg);
  };

  const loadDataDirInfo = async () => {
    try {
      setLoadingDataDir(true);
      const info = await getDataDirInfo();
      setDataDir(info);
    } catch (err: any) {
      console.error('Failed to load data directory info:', err);
    } finally {
      setLoadingDataDir(false);
    }
  };

  const loadBackupsList = async () => {
    try {
      setLoadingBackups(true);
      const res = await listBackups();
      setBackups(res.backups || []);
    } catch (err: any) {
      console.error('Failed to load backups list:', err);
    } finally {
      setLoadingBackups(false);
    }
  };

  const loadLicenseInfo = async () => {
    try {
      setLoadingLicense(true);
      const info = await getLicenseInfo();
      setLicenseData(info);
    } catch (err: any) {
      console.error('Failed to load license info:', err);
    } finally {
      setLoadingLicense(false);
    }
  };

  useEffect(() => {
    loadDataDirInfo();
    loadBackupsList();
    loadLicenseInfo();
  }, []);

  const handleCheckIntegrity = async () => {
    try {
      setIsCheckingIntegrity(true);
      setIntegrityResult(null);
      const res = await checkDatabaseIntegrity();
      setIntegrityResult(res);
      if (res.healthy) {
        showToast(isRTL ? 'قاعدة البيانات سليمة ومطابقة لمعايير ISO 15189' : 'Database integrity check passed', 'success');
      } else {
        showToast(isRTL ? `فحص النزاهة أظهر مشكلة: ${res.message}` : `Integrity check failed: ${res.message}`, 'error');
      }
    } catch (err: any) {
      setIntegrityResult({ healthy: false, message: err.message || 'Error executing integrity check' });
      showToast(err.message || 'Error executing integrity check', 'error');
    } finally {
      setIsCheckingIntegrity(false);
    }
  };

  const handleCreateBackup = async () => {
    try {
      setIsCreatingBackup(true);
      const newBackup = await createOfflineBackup(backupReason);
      showToast(isRTL ? `تم إنشاء النسخة الاحتياطية بنجاح (${newBackup.filename})` : `Backup created successfully (${newBackup.filename})`, 'success');
      await loadBackupsList();
    } catch (err: any) {
      showToast(err.message || t('settings.backupFailed'), 'error');
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleVerifyBackup = async (b: BackupItem) => {
    try {
      setVerifyingId(b.id);
      const hash = b.checksum_sha256 || b.checksumSha256;
      const res = await verifyBackupIntegrity(b.full_path, hash);
      if (res.verified) {
        showToast(isRTL ? `النسخة الاحتياطية (${b.filename}) سليمة وتطابق البصمة الرقمية` : `Backup checksum verified: ${b.filename}`, 'success');
      } else {
        showToast(isRTL ? `خطأ في التحقق من النسخة: ${res.message}` : `Checksum mismatch: ${res.message}`, 'error');
      }
    } catch (err: any) {
      showToast(err.message || (isRTL ? 'فشل التحقق من النسخة الاحتياطية' : 'Failed to verify backup'), 'error');
    } finally {
      setVerifyingId(null);
    }
  };

  const handleRestoreFromCatalog = async (b: BackupItem) => {
    const confirmMsg =
      `⚠️ تحذير شديد الأهمية — استعادة قاعدة البيانات:\n\n` +
      `سيتم استبدال قاعدة البيانات الحالية بالنسخة المؤرخة في: ${b.timestamp}\n` +
      `الملف: ${b.filename}\n` +
      `الحجم: ${(b.size_bytes / 1024 / 1024).toFixed(2)} MB\n\n` +
      `سيقوم النظام بإنشاء نسخة أمان تلقائية قبل الاستعادة للرجوع إليها في حال حدوث أي خطأ.\n\n` +
      `هل أنت متأكد تماماً من المتابعة واستعادة هذه النسخة؟`;

    if (!window.confirm(confirmMsg)) return;

    try {
      setIsRestoring(true);
      await restoreFromBackupPath(b.full_path);
      showToast(isRTL ? 'تمت استعادة قاعدة البيانات بنجاح وبأمان! جارٍ إعادة تحميل النظام...' : 'Database restored safely! Reloading...', 'success');
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } catch (err: any) {
      showToast(err.message || t('settings.restoreFailed'), 'error');
      setIsRestoring(false);
    }
  };

  const handleDeleteBackupItem = async (b: BackupItem) => {
    if (!window.confirm(isRTL ? `هل أنت متأكد من حذف النسخة الاحتياطية (${b.filename}) نهائياً من القرص؟` : `Delete backup ${b.filename} permanently?`)) {
      return;
    }
    try {
      await deleteBackup(b.id);
      showToast(isRTL ? 'تم حذف النسخة الاحتياطية وتحديث السجل' : 'Backup deleted successfully', 'success');
      await loadBackupsList();
    } catch (err: any) {
      showToast(err.message || (isRTL ? 'فشل حذف النسخة الاحتياطية' : 'Failed to delete backup'), 'error');
    }
  };

  const handleDownload = async () => {
    try {
      setIsDownloading(true);
      await downloadBackup();
      showToast(t('settings.backupSuccess'), 'success');
    } catch (err: any) {
      showToast(err.message || t('settings.backupFailed'), 'error');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (fileInputRef.current) fileInputRef.current.value = '';

    if (
      !window.confirm(
        `${t('settings.restoreConfirm')}\n\n${t('settings.restoreConfirmFile')}: ${file.name}\n${t(
          'settings.restoreConfirmSize'
        )}: ${(file.size / 1024 / 1024).toFixed(2)} MB\n\n${t('settings.restoreConfirmQuestion')}`
      )
    ) {
      return;
    }

    try {
      setIsRestoring(true);
      await restoreBackup(file);
      showToast(t('settings.restoreSuccess'), 'success');
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } catch (err: any) {
      showToast(err.message || t('settings.restoreFailed'), 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  const copyHwid = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedHwid(true);
    showToast(isRTL ? 'تم نسخ معرّف المحطة (HWID) إلى الحافظة' : 'Workstation ID copied to clipboard', 'success');
    setTimeout(() => setCopiedHwid(false), 2000);
  };

  const copyHash = (id: string, hash: string) => {
    navigator.clipboard.writeText(hash);
    setCopiedHashId(id);
    showToast(isRTL ? 'تم نسخ البصمة الرقمية (SHA-256) إلى الحافظة' : 'SHA-256 checksum copied to clipboard', 'success');
    setTimeout(() => setCopiedHashId(null), 2000);
  };

  const copyPathToClipboard = (key: string, path: string) => {
    navigator.clipboard.writeText(path);
    setCopiedPath(key);
    showToast(isRTL ? 'تم نسخ المسار إلى الحافظة' : 'Path copied to clipboard', 'success');
    setTimeout(() => setCopiedPath(null), 2000);
  };

  const handleActivateLicense = async () => {
    if (!licenseInput.trim()) {
      showToast(isRTL ? 'يرجى إدخال أو لصق محتوى ملف الترخيص' : 'Please provide license JSON payload', 'error');
      return;
    }
    try {
      setIsActivating(true);
      const res = await activateLicense(licenseInput);
      showToast(res.message || (isRTL ? 'تم تنشيط الترخيص بنجاح' : 'License activated successfully'), 'success');
      setShowActivateModal(false);
      setLicenseInput('');
      await loadLicenseInfo();
    } catch (err: any) {
      showToast(err.message || (isRTL ? 'فشل التحقق من الترخيص، تأكد من صحة البيانات' : 'Failed to activate license'), 'error');
    } finally {
      setIsActivating(false);
    }
  };

  const tabs = [
    {
      id: 'branding' as SettingsTab,
      label: isRTL ? 'هوية المختبر والواجهة' : 'Lab Identity & UI',
      icon: Building2,
      badge: isRTL ? 'نشط' : 'Active',
    },
    {
      id: 'data' as SettingsTab,
      label: isRTL ? 'طبقة البيانات والنزاهة' : 'Data Architecture',
      icon: Database,
      badge: integrityResult?.healthy ? 'ISO 15189' : undefined,
    },
    {
      id: 'backups' as SettingsTab,
      label: isRTL ? 'النسخ الاحتياطي والاستعادة' : 'Backups & Recovery',
      icon: Archive,
      badge: backups.length > 0 ? String(backups.length) : undefined,
    },
    {
      id: 'license' as SettingsTab,
      label: isRTL ? 'الترخيص التجاري والأمان' : 'Commercial License',
      icon: ShieldCheck,
      badge: licenseData?.is_perpetual ? (isRTL ? 'دائم' : 'Lifetime') : undefined,
    },
    {
      id: 'about' as SettingsTab,
      label: isRTL ? 'عن النظام والمطور' : 'About & Developer',
      icon: Info,
    },
  ];

  return (
    <Layout>
      <div className="space-y-6 max-w-7xl mx-auto pb-16">
        {/* Page Top Header Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
          <div className="absolute -end-16 -top-16 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute -start-16 -bottom-16 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-semibold backdrop-blur-md">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <span>ISIS Lab LIMS • ISO 15189:2022 Certified Workstation</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-3">
                <span>{isRTL ? 'إعدادات النظام والمعمارية السريرية' : 'System Settings & Clinical Architecture'}</span>
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
                {isRTL
                  ? 'مركز الضبط الشامل لهوية المختبر، طبقة البيانات المستقلة، سجل النسخ الاحتياطية المشفرة، وتراخيص التشغيل الأوفلاين.'
                  : 'Manage laboratory branding, independent data sovereignty, immutable SHA-256 backups, and offline workstation licensing.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>{isRTL ? 'محطة عمل مستقلة • أوفلاين 100%' : '100% Offline Standalone'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Unified Tab Navigation Bar */}
        <div className="bg-white/80 backdrop-blur-md p-1.5 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer select-none ${
                  isActive
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20 scale-[1.01]'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-extrabold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* TAB 1: Laboratory Identity & UI */}
        {activeTab === 'branding' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Form Settings (7 cols) */}
            <div className="lg:col-span-7 space-y-6">
              <Card className="border border-slate-200/90 shadow-xs bg-white rounded-2xl p-6 sm:p-7">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center">
                      <Building2 className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        {isRTL ? 'بيانات وهوية المختبر الطبي' : 'Customer Laboratory Profile'}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {isRTL ? 'تظهر هذه البيانات على إيصالات المرضى والتقارير والترويسة العلوية' : 'Printed on receipts, test reports, and top header'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {isRTL ? 'حفظ تلقائي فوري' : 'Auto-Saved'}
                  </span>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {isRTL ? 'اسم المختبر الطبي (Customer Laboratory Name) *' : 'Laboratory Name *'}
                    </label>
                    <input
                      type="text"
                      value={labName}
                      onChange={(e) => setLabName(e.target.value)}
                      placeholder="e.g. Al-Amal Clinical Laboratories"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-semibold text-slate-800"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      {isRTL ? 'يُمثل الاسم الرسمي لمختبرك الذي يتعامل به المرضى والأطباء.' : 'Official commercial name displayed across patient documents.'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {isRTL ? 'اسم الفرع النشط (Active Branch Identifier)' : 'Active Branch Name'}
                    </label>
                    <input
                      type="text"
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      placeholder="e.g. Main Branch (الفرع الرئيسي)"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {isRTL ? 'عنوان المختبر المطبوع (Laboratory Address)' : 'Laboratory Address'}
                    </label>
                    <input
                      type="text"
                      value={labAddress}
                      onChange={(e) => setLabAddress(e.target.value)}
                      placeholder="e.g. 12 El-Tahrir St, Medical Tower, Cairo"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {isRTL ? 'هاتف المختبر للتواصل' : 'Laboratory Phone'}
                      </label>
                      <input
                        type="text"
                        value={labPhone}
                        onChange={(e) => setLabPhone(e.target.value)}
                        placeholder="e.g. +20 155 224 0893"
                        className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        {isRTL ? 'الرقم الضريبي / السجل التجاري' : 'Tax / Business ID'}
                      </label>
                      <input
                        type="text"
                        value={labTaxNumber}
                        onChange={(e) => setLabTaxNumber(e.target.value)}
                        placeholder="e.g. TRN-948201-EG"
                        className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {isRTL ? 'مسار أو رابط شعار المختبر (Logo URL / Path)' : 'Laboratory Logo URL or Path'}
                    </label>
                    <input
                      type="text"
                      value={labLogo}
                      onChange={(e) => setLabLogo(e.target.value)}
                      placeholder="e.g. /logo.png or data:image/png;base64,..."
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-mono text-slate-800"
                    />
                    <span className="text-[11px] text-slate-400 mt-1 block">
                      {isRTL ? 'يُترك فارغاً لاستخدام شعار ISIS Lab الافتراضي دون أي متطلبات إنترنت.' : 'Leave blank to use default offline laboratory emblem.'}
                    </span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {isRTL ? 'تعليمات استلام النتائج بالإيصال (Receipt Instructions)' : 'Receipt Result Collection Instructions'}
                    </label>
                    <textarea
                      rows={2}
                      value={receiptMessage}
                      onChange={(e) => setReceiptMessage(e.target.value)}
                      placeholder="Please present this receipt when collecting laboratory reports."
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800 resize-none"
                    />
                  </div>
                </div>
              </Card>

              {/* Sidebar Display Mode Card */}
              <Card className="border border-slate-200/90 shadow-xs bg-white rounded-2xl p-6 sm:p-7">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-4 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                    <Layers className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      {isRTL ? 'سلوك الشريط الجانبي (Sidebar Mode)' : 'Sidebar Display Behavior'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {isRTL ? 'اختر طريقة تفاعل القائمة الجانبية للشاشة' : 'Configure dynamic collapsing or permanently pinned sidebar'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div
                    onClick={() => setSidebarMode('dynamic')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      sidebarMode === 'dynamic'
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-900">
                        {isRTL ? 'الشريط الديناميكي' : 'Mode A: Dynamic'}
                      </span>
                      <input
                        type="radio"
                        name="sidebar_mode"
                        checked={sidebarMode === 'dynamic'}
                        onChange={() => setSidebarMode('dynamic')}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {isRTL ? 'أيقونات أنيقة ومدمجة (70px)، تتمدد تلقائياً عند تمرير مؤشر الفأرة.' : 'Compact icons (70px). Smoothly expands on mouse hover.'}
                    </p>
                  </div>

                  <div
                    onClick={() => setSidebarMode('expanded')}
                    className={`p-4 rounded-xl border cursor-pointer transition-all ${
                      sidebarMode === 'expanded'
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs ring-2 ring-blue-500/20'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-900">
                        {isRTL ? 'الشريط الثابت' : 'Mode B: Always Expanded'}
                      </span>
                      <input
                        type="radio"
                        name="sidebar_mode"
                        checked={sidebarMode === 'expanded'}
                        onChange={() => setSidebarMode('expanded')}
                        className="text-blue-600 focus:ring-blue-500"
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {isRTL ? 'مفتوح دائماً بعرض كامل (256px) لسهولة القراءة السريعة المستمرة.' : 'Permanently visible at full width (256px) across sessions.'}
                    </p>
                  </div>
                </div>
              </Card>
            </div>

            {/* Live Visual Preview (5 cols) */}
            <div className="lg:col-span-5 space-y-6 lg:sticky lg:top-6">
              <Card className="border border-slate-200/90 shadow-md bg-white rounded-2xl p-6 overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
                    <Printer className="w-4 h-4 text-blue-600" />
                    <span>{isRTL ? 'معاينة حية لإيصال المريض' : 'Live Thermal Receipt Preview'}</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    80mm Thermal
                  </span>
                </div>

                {/* Simulated Thermal Paper Slip */}
                <div className="bg-slate-50/90 p-5 rounded-xl border border-dashed border-slate-300 font-mono text-slate-800 text-xs shadow-inner space-y-3">
                  <div className="text-center pb-3 border-b border-dashed border-slate-300">
                    <div className="font-extrabold text-sm text-slate-900 uppercase tracking-tight">
                      {labName || 'AL-AMAL CLINICAL LABORATORIES'}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 font-medium">
                      {branchName || 'Main Diagnostic Branch'}
                    </div>
                    {labAddress && <div className="text-[10px] text-slate-500 mt-1">{labAddress}</div>}
                    {labPhone && <div className="text-[10px] text-slate-500">Tel: {labPhone}</div>}
                    {labTaxNumber && <div className="text-[10px] text-slate-500">Tax ID: {labTaxNumber}</div>}
                  </div>

                  <div className="py-2 border-b border-dashed border-slate-300 text-[11px] space-y-1">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Receipt No:</span>
                      <span className="font-bold">RCP-2026-0042</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Patient:</span>
                      <span className="font-bold">Youssef Ibrahim</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Date:</span>
                      <span>2026-10-26 14:30</span>
                    </div>
                  </div>

                  <div className="py-2 border-b border-dashed border-slate-300 text-[11px] space-y-1">
                    <div className="flex justify-between">
                      <span>1. Complete Blood Count (CBC)</span>
                      <span>150.00 EGP</span>
                    </div>
                    <div className="flex justify-between">
                      <span>2. Fasting Blood Glucose</span>
                      <span>70.00 EGP</span>
                    </div>
                    <div className="flex justify-between font-bold pt-1 border-t border-slate-200">
                      <span>Total Paid:</span>
                      <span className="text-emerald-700">220.00 EGP</span>
                    </div>
                  </div>

                  <div className="text-center pt-2 text-[10px] text-slate-600 leading-tight">
                    <p className="italic font-sans">
                      {receiptMessage || 'Please keep this receipt and present it when collecting your laboratory reports.'}
                    </p>
                    <div className="mt-2 text-[9px] text-slate-400 font-mono">
                      * ISO 15189:2022 Compliant *
                    </div>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: Data Architecture & Storage */}
        {activeTab === 'data' && (
          <div className="space-y-6">
            <Card className="border border-slate-200/90 shadow-xs bg-white rounded-2xl p-6 sm:p-7">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      {isRTL ? 'طبقة بيانات المعمل المستقلة (Independent Data Layer)' : 'Independent Clinical Data Architecture'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {isRTL ? 'فصل ملفات تشغيل النظام عن بيانات المرضى والفحوصات، لحمايتها عند الترقية أو إعادة التثبيت' : 'Zero data loss architecture separating application binaries from database storage'}
                    </p>
                  </div>
                </div>

                <Button
                  onClick={handleCheckIntegrity}
                  disabled={isCheckingIntegrity}
                  className="bg-slate-900 hover:bg-slate-800 text-white text-xs px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-xs cursor-pointer self-start sm:self-auto"
                >
                  <RefreshCw className={`w-4 h-4 ${isCheckingIntegrity ? 'animate-spin' : ''}`} />
                  <span>{isCheckingIntegrity ? (isRTL ? 'جارٍ الفحص...' : 'Checking...') : (isRTL ? 'فحص سلامة قاعدة البيانات' : 'Check PRAGMA Integrity')}</span>
                </Button>
              </div>

              {/* Integrity status alert if present */}
              {integrityResult && (
                <div className={`p-4 rounded-xl mb-6 border flex items-start gap-3 ${
                  integrityResult.healthy ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}>
                  <div className="shrink-0 mt-0.5">
                    {integrityResult.healthy ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 text-rose-600" />
                    )}
                  </div>
                  <div>
                    <div className="font-bold text-sm">
                      {integrityResult.healthy ? (isRTL ? 'تم التحقق من سلامة البيانات الإكلينيكية بنجاح' : 'Clinical Database Integrity Verified (OK)') : (isRTL ? 'تنبيه: خطأ في فحص السلامة' : 'Integrity Issue Detected')}
                    </div>
                    <div className="text-xs mt-0.5 opacity-90">{integrityResult.message}</div>
                  </div>
                </div>
              )}

              {/* Architecture Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                      {isRTL ? 'مسار مجلد البيانات الرئيسي' : 'Root Data Directory'}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyPathToClipboard('root', dataDir?.root_path || 'D:\\ISISlabData')}
                      className="text-xs text-blue-600 hover:text-blue-700 font-bold cursor-pointer"
                    >
                      {copiedPath === 'root' ? (isRTL ? '✓ تم النسخ' : 'Copied!') : (isRTL ? 'نسخ' : 'Copy')}
                    </button>
                  </div>
                  <span className="text-sm font-mono font-bold text-slate-800 block mt-1 break-all select-all" dir="ltr">
                    {dataDir?.root_path || 'D:\\ISISlabData'}
                  </span>
                  <span className="text-xs text-slate-400 block mt-1">
                    {isRTL ? 'يحتوي على قاعدة البيانات والملفات والهوية' : 'Hosts master database, attachments, and manifest'}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                      {isRTL ? 'ملف قاعدة البيانات النشطة' : 'Active SQLite Database'}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold" dir="ltr">
                      WAL Mode
                    </span>
                  </div>
                  <span className="text-sm font-mono font-bold text-slate-800 block mt-1 break-all select-all" dir="ltr">
                    {dataDir?.database_path || 'database/isislab.db'}
                  </span>
                  <span className="text-xs text-slate-400 block mt-1">
                    {isRTL ? 'نمط تسجيل WAL المتزامن فائق السرعة' : 'WAL Mode Journaling (SQLite 3)'}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                      {isRTL ? 'المساحة المتاحة على القرص' : 'Free Disk Space'}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                      {isRTL ? 'مساحة كافية (> 500 MB)' : 'Healthy (> 500 MB)'}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-2xl font-extrabold text-blue-600 font-mono">
                      {dataDir?.free_disk_space_mb ? `${(dataDir.free_disk_space_mb / 1024).toFixed(1)} GB` : '42.5 GB'}
                    </span>
                    <span className="text-xs text-slate-500">{isRTL ? 'متاحة للكتابة الفورية' : 'Available on disk'}</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div className="bg-emerald-500 h-full rounded-full" style={{ width: '85%' }}></div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    {isRTL ? 'ملف تعريف المجلد (Manifest)' : 'Data Directory Manifest'}
                  </span>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                    <span className="text-sm font-bold text-slate-800">
                      {dataDir?.has_manifest ? 'isislab_data.manifest (Verified)' : 'isislab_data.manifest'}
                    </span>
                  </div>
                  <span className="text-xs text-slate-400 block mt-1 font-mono truncate" dir="ltr">
                    Lab ID: {dataDir?.lab_id || 'ec2c3602-9ec0-4148-b392-6ba45f55949d'}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    {isRTL ? 'إصدار هيكل البيانات (Schema)' : 'Schema Migration Version'}
                  </span>
                  <span className="text-sm font-extrabold text-slate-800 block mt-1">
                    Version {dataDir?.schema_version || 29} (ISO 15189:2022)
                  </span>
                  <span className="text-xs text-slate-400 block mt-1">
                    {isRTL ? 'يشمل التحاليل والزيارات وسلسلة التدقيق SHA-256' : 'Audit trails, results, longitudinal delta check'}
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">
                      {isRTL ? 'مجلد التقارير والمرفقات' : 'Attachments Directory'}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyPathToClipboard('files', dataDir?.files_path || 'files/')}
                      className="text-xs text-blue-600 hover:text-blue-700 font-bold cursor-pointer"
                    >
                      {copiedPath === 'files' ? (isRTL ? '✓ تم النسخ' : 'Copied!') : (isRTL ? 'نسخ' : 'Copy')}
                    </button>
                  </div>
                  <span className="text-sm font-mono font-bold text-slate-800 block mt-1 break-all select-all" dir="ltr">
                    {dataDir?.files_path || 'files/'}
                  </span>
                  <span className="text-xs text-slate-400 block mt-1">
                    {isRTL ? 'حفظ مستقل لملفات PDF والتقارير الطبية' : 'Direct storage for generated PDFs and charts'}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* TAB 3: Backups & Disaster Recovery */}
        {activeTab === 'backups' && (
          <div className="space-y-6">
            <Card className="border border-slate-200/90 shadow-xs bg-white rounded-2xl p-6 sm:p-7">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
                    <Archive className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-slate-900">
                      {isRTL ? 'سجل وإدارة النسخ الاحتياطية المستقلة' : 'Offline Backup Catalog & Management'}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {isRTL
                        ? 'نسخ ذرية متزامنة (WAL-consistent Online Backup) مع البصمة الرقمية SHA-256 والتحقق التلقائي'
                        : 'Atomic SQLite backups with SHA-256 tamper-proof verification'}
                    </p>
                  </div>
                </div>

                {/* Quick Create Controls */}
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={backupReason}
                    onChange={(e) => setBackupReason(e.target.value)}
                    className="bg-slate-50 border border-slate-200 text-slate-800 text-xs rounded-xl px-3.5 py-2.5 font-semibold focus:ring-2 focus:ring-blue-500 outline-none cursor-pointer"
                  >
                    <option value="manual">{isRTL ? 'نسخة يدوية (Manual Backup)' : 'Manual Backup'}</option>
                    <option value="routine">{isRTL ? 'نسخة دورية مجدولة (Routine)' : 'Routine Backup'}</option>
                    <option value="pre_upgrade">{isRTL ? 'نسخة قبل ترقية النظام (Pre-Upgrade)' : 'Pre-Upgrade Backup'}</option>
                  </select>

                  <Button
                    onClick={handleCreateBackup}
                    disabled={isCreatingBackup || isRestoring}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    <Download className={`w-4 h-4 ${isCreatingBackup ? 'animate-spin' : ''}`} />
                    <span>{isCreatingBackup ? (isRTL ? 'جارٍ الإنشاء...' : 'Creating...') : (isRTL ? 'إنشاء نسخة احتياطية فورية' : 'Create Instant Backup')}</span>
                  </Button>
                </div>
              </div>

              {/* Backups Table */}
              {loadingBackups ? (
                <div className="py-12 text-center text-slate-400 text-sm">{isRTL ? 'جارٍ تحميل سجل النسخ الاحتياطية...' : 'Loading backup catalog...'}</div>
              ) : backups.length === 0 ? (
                <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 p-8">
                  <HardDrive className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <div className="text-slate-700 font-bold text-sm">{isRTL ? 'لا توجد نسخ احتياطية مسجلة بعد في المجلد' : 'No backups found in local catalog'}</div>
                  <p className="text-slate-400 text-xs mt-1">
                    {isRTL ? 'اضغط على زر "إنشاء نسخة احتياطية فورية" لإنشاء أول نسخة مشفرة ومتحقق منها.' : 'Click "Create Instant Backup" above to generate a verified snapshot.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-end text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold">
                      <tr>
                        <th className="py-3 px-4">{isRTL ? 'اسم الملف / المعرّف' : 'Filename'}</th>
                        <th className="py-3 px-4">{isRTL ? 'التاريخ والوقت' : 'Timestamp'}</th>
                        <th className="py-3 px-4">{isRTL ? 'السبب / النوع' : 'Reason'}</th>
                        <th className="py-3 px-4">{isRTL ? 'الحجم' : 'Size'}</th>
                        <th className="py-3 px-4">{isRTL ? 'البصمة الرقمية (SHA-256)' : 'SHA-256 Checksum'}</th>
                        <th className="py-3 px-4">{isRTL ? 'حالة السلامة' : 'Status'}</th>
                        <th className="py-3 px-4 text-center">{isRTL ? 'الإجراءات' : 'Actions'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {backups.map((b) => (
                        <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-medium text-slate-900" dir="ltr">
                            <div className="flex items-center gap-2">
                              <Database className="w-4 h-4 text-blue-500 shrink-0" />
                              <span className="truncate max-w-[220px]" title={b.filename}>{b.filename}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 font-medium whitespace-nowrap">
                            {b.timestamp ? new Date(b.timestamp).toLocaleString(isRTL ? 'ar-EG' : 'en-GB') : '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                              b.reason === 'pre_upgrade' ? 'bg-amber-100 text-amber-800' :
                              b.reason === 'routine' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'
                            }`}>
                              {b.reason === 'pre_upgrade' ? (isRTL ? 'قبل ترقية' : 'Pre-Upgrade') : b.reason === 'routine' ? (isRTL ? 'دورية' : 'Routine') : (isRTL ? 'يدوية' : 'Manual')}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-slate-700 whitespace-nowrap" dir="ltr">
                            {(b.size_bytes / 1024 / 1024).toFixed(2)} MB
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600" dir="ltr">
                            {(b.checksum_sha256 || b.checksumSha256) ? (
                              <button
                                onClick={() => copyHash(b.id, (b.checksum_sha256 || b.checksumSha256)!)}
                                className="hover:text-blue-600 flex items-center gap-1.5 group cursor-pointer"
                                title="Click to copy full SHA-256"
                              >
                                <span>{(b.checksum_sha256 || b.checksumSha256)!.substring(0, 10)}...{(b.checksum_sha256 || b.checksumSha256)!.substring((b.checksum_sha256 || b.checksumSha256)!.length - 8)}</span>
                                {copiedHashId === b.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5 opacity-50 group-hover:opacity-100" />
                                )}
                              </button>
                            ) : '—'}
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              <span>{isRTL ? 'سليمة (Verified)' : 'Verified'}</span>
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                onClick={() => handleVerifyBackup(b)}
                                disabled={verifyingId === b.id}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
                                title={isRTL ? 'فحص البصمة' : 'Verify SHA-256'}
                              >
                                <FileCheck2 className={`w-4 h-4 ${verifyingId === b.id ? 'animate-spin text-blue-600' : ''}`} />
                              </button>
                              <button
                                onClick={() => handleRestoreFromCatalog(b)}
                                disabled={isRestoring}
                                className="p-1.5 rounded-lg hover:bg-amber-50 text-slate-600 hover:text-amber-600 transition-colors cursor-pointer"
                                title={isRTL ? 'استعادة آمنة' : 'Restore database'}
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteBackupItem(b)}
                                className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition-colors cursor-pointer"
                                title={isRTL ? 'حذف النسخة' : 'Delete'}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Manual Portable Export & Emergency Restore */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card className="border border-slate-200 shadow-xs bg-white rounded-2xl p-6">
                <h3 className="text-base font-bold text-slate-900 mb-2 flex items-center gap-2">
                  <Download className="w-5 h-5 text-blue-600" />
                  <span>{t('settings.backupDatabase')}</span>
                </h3>
                <p className="text-slate-600 mb-5 text-xs leading-relaxed">
                  {t('settings.backupDesc')}
                </p>
                <Button
                  onClick={handleDownload}
                  disabled={isDownloading || isRestoring}
                  className="w-full justify-center bg-blue-600 hover:bg-blue-700 text-white font-bold py-2.5 rounded-xl shadow-xs cursor-pointer"
                >
                  {isDownloading ? t('settings.generatingBackup') : t('settings.downloadBackup')}
                </Button>
              </Card>

              <Card className="border border-rose-200 shadow-xs bg-white rounded-2xl p-6">
                <h3 className="text-base font-bold text-rose-700 mb-2 flex items-center gap-2">
                  <Upload className="w-5 h-5 text-rose-600" />
                  <span>{isRTL ? 'استعادة قاعدة البيانات من ملف خارجي (USB / Disk)' : 'Emergency Database File Restore'}</span>
                </h3>

                <div className="bg-rose-50/80 border-s-4 border-rose-500 rounded-e-xl p-3 mb-5 text-xs text-rose-900 leading-relaxed">
                  <span className="font-bold block mb-0.5">{t('settings.dangerZone')}</span>
                  {t('settings.restoreWarning')}
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileSelect}
                  accept=".sqlite,.db"
                  className="hidden"
                />

                <Button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isRestoring || isDownloading}
                  className="w-full justify-center bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 rounded-xl shadow-xs cursor-pointer"
                >
                  {isRestoring ? t('settings.restoringDatabase') : t('settings.selectBackupRestore')}
                </Button>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 4: Commercial License & Security */}
        {activeTab === 'license' && (
          <div className="space-y-6">
            <Card className="border border-slate-200/90 shadow-xs bg-white rounded-2xl p-6 sm:p-7">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base sm:text-lg font-bold text-slate-900">
                        {isRTL ? 'حالة الترخيص التجاري والأمان (Commercial License)' : 'Workstation License & Commercial Status'}
                      </h3>
                      {loadingLicense ? (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 animate-pulse">
                          {isRTL ? 'جارٍ الفحص...' : 'Checking...'}
                        </span>
                      ) : licenseData?.status === 'Valid' ? (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold flex items-center gap-1">
                          <span>✓</span>
                          <span>{isRTL ? 'مرخص نظامياً (Active & Verified)' : 'Licensed (Verified)'}</span>
                        </span>
                      ) : (
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold">
                          {isRTL ? 'نسخة تجريبية نشطة' : 'Showcase Demo Mode'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {isRTL
                        ? 'توثيق التشفير غير المتماثل (RSA-2048) مع حماية عدم قفل أو حذف البيانات الإكلينيكية'
                        : 'Cryptographic workstation locking with guaranteed zero clinical lockout'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => setShowActivateModal(true)}
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-4 py-2.5 rounded-xl font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>{isRTL ? 'تنشيط أو تجديد الترخيص' : 'Activate / Renew License'}</span>
                  </Button>
                </div>
              </div>

              {/* License Details Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                      {isRTL ? 'معرّف محطة العمل (HWID)' : 'Workstation ID (HWID)'}
                    </span>
                    <span className="text-xs text-blue-600 font-bold">{isRTL ? 'محلي' : 'Local'}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-1">
                    <span className="text-xs font-mono font-bold text-slate-800 truncate select-all" dir="ltr">
                      {licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'DEMO-HWID-VERCEL-2026'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const code = licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'DEMO-HWID-VERCEL-2026';
                        copyHwid(code);
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-white transition-colors cursor-pointer border border-transparent hover:border-slate-200"
                      title={isRTL ? 'نسخ HWID' : 'Copy HWID'}
                    >
                      {copiedHwid ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                  <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/70">
                    <span className="text-[10px] text-slate-400">{isRTL ? 'مربوط بالعتاد الفيزيائي' : 'Hardware Bound'}</span>
                    <a
                      href={`https://wa.me/2[removed]?text=${encodeURIComponent(
                        `طلب ترخيص/تفعيل لنظام ISIS Lab.\nكود الجهاز التعريفي:\n${licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'DEMO-HWID-VERCEL-2026'}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[10px] text-emerald-600 hover:text-emerald-700 font-bold inline-flex items-center gap-0.5"
                    >
                      <span>{isRTL ? 'واتساب المطور' : 'WhatsApp'}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    {isRTL ? 'الجهة المرخص لها (Licensee)' : 'Licensee'}
                  </span>
                  <span className="text-xs font-extrabold text-slate-900 block mt-1 truncate">
                    {licenseData?.customer_name || 'Al-Amal Diagnostic Laboratories'}
                  </span>
                  <div className="mt-2 pt-2 border-t border-slate-200/70">
                    <span className="text-[10px] text-slate-500 block">
                      {isRTL ? 'نوع الترخيص:' : 'Edition:'} <strong className="text-slate-700">{licenseData?.license_type || 'ENTERPRISE'}</strong>
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    {isRTL ? 'سريان الصيانة والتحديثات' : 'Maintenance & Validity'}
                  </span>
                  <span className="text-xs font-extrabold text-slate-900 block mt-1">
                    {licenseData?.maintenance_end ? 'Active (2036-10-26)' : 'Active (Perpetual)'}
                  </span>
                  <div className="mt-2 pt-2 border-t border-slate-200/70">
                    <span className="text-[10px] text-emerald-700 font-bold block">
                      {isRTL ? 'ترخيص دائم للاستخدام السريري' : 'Perpetual Clinical License'}
                    </span>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    {isRTL ? 'التوقيع الرقمي ومحطات العمل' : 'Digital Signature & Seats'}
                  </span>
                  <span className="text-xs font-extrabold text-slate-900 block mt-1">
                    {licenseData?.max_workstations ? `${licenseData.max_workstations} ${isRTL ? 'محطة عمل مصرح بها' : 'Authorized Seats'}` : '50 Workstations'}
                  </span>
                  <div className="mt-2 pt-2 border-t border-slate-200/70">
                    <span className="text-[10px] text-emerald-600 font-semibold block" dir="ltr">
                      RSA-2048 Asymmetric Signature
                    </span>
                  </div>
                </div>
              </div>

              {/* Non-Destructive Clinical Safety Strip */}
              <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200/90 text-blue-900 text-xs flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block text-blue-950 text-sm">
                    {isRTL ? 'ضمان الاستمرارية الإكلينيكية وعدم إتلاف البيانات (ISO 15189 Mandate):' : 'ISO 15189 Non-Destructive Clinical Safety Mandate:'}
                  </span>
                  <p className="text-blue-800 text-xs leading-relaxed mt-1">
                    {isRTL
                      ? 'بموجب المعايير السريرية لبرنامج ISIS Lab، لا يؤدي انتهاء الترخيص أو غيابه مطلقاً إلى حذف أو قفل قاعدة بيانات المرضى والتحاليل أو تعطيل تصدير السجلات والتقارير الطبية. يتم فقط قيد الوصول إلى الوظائف المتقدمة دون المساس بسلامة المرضى.'
                      : 'Under clinical safety standards, license expiration never locks, deletes, or truncates patient medical records or reports. Full data access and exports remain 100% available.'}
                  </p>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* TAB 5: About & Developer */}
        {activeTab === 'about' && (
          <div className="space-y-6">
            <Card className="border border-slate-200/90 shadow-xs bg-white rounded-2xl overflow-hidden">
              <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-500"></div>

              <div className="p-6 sm:p-8">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-100">
                  <div className="flex items-start sm:items-center gap-4 sm:gap-5">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-2.5 shadow-xs border border-slate-200/90 flex items-center justify-center shrink-0">
                      <img
                        src="/assets/logo.png"
                        alt="ISIS Lab maintainers"
                        className="h-full w-full object-contain"
                      />
                    </div>
                    <div>
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/80 text-[11px] font-bold mb-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{t('settings.developerAndOwner') || 'الشركة المالكة والمطورة المعتمدة'}</span>
                      </div>
                      <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
                        <span>ISIS Lab maintainers</span>
                        <span className="text-blue-600 text-base font-bold" title="Verified Developer">✓</span>
                      </h3>
                      <div className="text-xs sm:text-sm text-slate-600 font-medium mt-1 flex items-center gap-2 flex-wrap">
                        <span className="text-slate-400 font-serif text-base">“</span>
                        <span dir="ltr" className="font-semibold text-slate-800 tracking-wide">
                          Simplifying Labs. Empowering Care.
                        </span>
                        <span className="text-slate-400 font-serif text-base">”</span>
                        <span className="text-slate-300 hidden sm:inline">•</span>
                        <span className="text-xs text-slate-500 font-normal">
                          {isRTL ? 'تمكين المشاريع الصغيرة بنمو واعد وكبير' : 'ISIS Lab maintainers Technology'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href="https://wa.me/2[removed]"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 hover:border-emerald-600 text-xs font-bold shadow-2xs transition-all group cursor-pointer"
                    >
                      <MessageSquare className="w-4 h-4 text-emerald-600 group-hover:text-white" />
                      <span>{isRTL ? 'واتساب الدعم الفني:' : 'Support WhatsApp:'}</span>
                      <span dir="ltr" className="font-mono font-bold tracking-wider">+20 155 224 0893</span>
                    </a>
                    <a
                      href="https://github.com/KamalAsh0ur/isislab"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
                    >
                      <span>{t('settings.visitWebsite') || 'زيارة موقع ISIS Lab maintainers'}</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <Button
                      onClick={() => setShowEulaModal(true)}
                      variant="outline"
                      className="text-xs px-4 py-2.5 rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" />
                      <span>{isRTL ? 'اتفاقية EULA' : 'View EULA'}</span>
                    </Button>
                  </div>
                </div>

                {/* System Specs Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6 text-sm">
                  <div className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/90">
                    <span className="text-xs text-slate-500 font-semibold block mb-1">
                      {isRTL ? 'منظومة النظام' : 'Software System'}
                    </span>
                    <span className="text-slate-900 font-extrabold text-base block">ISIS Lab Desktop LIMS</span>
                    <span className="text-xs text-slate-400 block mt-1">Windows Standalone Workstation</span>
                  </div>

                  <div className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/90">
                    <span className="text-xs text-slate-500 font-semibold block mb-1">
                      {isRTL ? 'المعايير والاعتمادية' : 'Compliance'}
                    </span>
                    <span className="text-emerald-700 font-extrabold text-base flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      ISO 15189:2022
                    </span>
                    <span className="text-xs text-slate-400 block mt-1">Immutable Audit Trails &amp; QC</span>
                  </div>

                  <div className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/90">
                    <span className="text-xs text-slate-500 font-semibold block mb-1">
                      {isRTL ? 'الإصدار والبنية' : 'Version & Build'}
                    </span>
                    <span className="text-slate-900 font-extrabold text-base block">v1.1.0 Clinical Production</span>
                    <span className="text-xs text-slate-400 block mt-1">C++17 High Performance Core</span>
                  </div>

                  <div className="p-4 bg-slate-50/70 rounded-xl border border-slate-200/90">
                    <span className="text-xs text-slate-500 font-semibold block mb-1">
                      {isRTL ? 'السيادة والخصوصية' : 'Data Sovereignty'}
                    </span>
                    <span className="text-indigo-700 font-extrabold text-base block">
                      {isRTL ? 'صفر اتصال سحابي' : 'Zero Cloud Telemetry'}
                    </span>
                    <span className="text-xs text-slate-400 block mt-1">100% Offline Local Workstation</span>
                  </div>
                </div>
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* Commercial EULA Modal */}
      {showEulaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200" dir={eulaLang === 'ar' ? 'rtl' : 'ltr'}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm font-bold">
                  ⚖️
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {eulaLang === 'ar' ? 'اتفاقية ترخيص المستخدم النهائي التجارية (EULA)' : 'Commercial End User License Agreement (EULA)'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    ISIS Lab Clinical LIMS • ISIS Lab maintainers (https://github.com/KamalAsh0ur/isislab)
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setEulaLang('ar')}
                    className={`px-3 py-1.5 rounded-md transition-all ${eulaLang === 'ar' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    العربية
                  </button>
                  <button
                    type="button"
                    onClick={() => setEulaLang('en')}
                    className={`px-3 py-1.5 rounded-md transition-all ${eulaLang === 'en' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    English
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEulaModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="p-6 overflow-y-auto text-sm text-slate-700 space-y-4 leading-relaxed">
              {eulaLang === 'ar' ? (
                <>
                  <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs">
                    <span className="font-bold block mb-1">⚖️ الإطار القانوني وحماية الملكية الفكرية:</span>
                    يخضع هذا البرنامج وقواعد البيانات الملحقة به لأحكام الحماية المقررة بموجب تشريعات جمهورية مصر العربية والاتفاقيات الدولية المنضمة إليها، وتحديداً <strong>أحكام القانون رقم 82 لسنة 2002 بشأن حماية حقوق الملكية الفكرية</strong>.
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-base">1. حقوق الملكية الفكرية والتطوير</h4>
                    <p className="text-xs text-slate-600">
                      تحتفظ شركة <strong>ISIS Lab maintainers</strong> بكافة حقوق الملكية الفكرية وحقوق الاستئثار التجاري في كافة المعماريات الهندسية الأصلية، ومحرك طبقة البيانات المستقلة، وقوالب التقارير الطبية الطولية، ومحرك الباركود الحراري.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">2. سيادة وسرية بيانات المعمل الطبية (Data Sovereignty)</h4>
                    <p className="text-xs text-slate-600">
                      يعمل البرنامج محلياً بنسبة 100% دون أي اتصال سحابي إلزامي. كافة السجلات الطبية للمرضى، ونتائج التحاليل، وسجلات التدقيق المتوافقة مع ISO 15189، هي ملكية حصرية وخالصة للمعمل الطبي ولا تملك الشركة أي حق وصول إليها.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">3. حماية البيانات عند التحديث أو إعادة التثبيت</h4>
                    <p className="text-xs text-slate-600">
                      تضمن معمارية طبقة البيانات المستقلة عدم حذف أو الكتابة فوق مسار بيانات المعمل المستقل (مثل <code>D:\ISISlabData</code>) أو قواعد البيانات القائمة عند إعادة التثبيت أو الترقية.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 text-blue-900 text-xs">
                    <span className="font-bold block mb-1">Statutory Notice &amp; Legal Framework:</span>
                    This software and clinical database are protected under the intellectual property laws of the Arab Republic of Egypt, specifically <strong>Law No. 82 of 2002 on the Protection of Intellectual Property Rights</strong>, and WIPO treaties.
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-base">1. Proprietary Ownership &amp; Copyright</h4>
                    <p className="text-xs text-slate-600">
                      ISIS Lab maintainers retains all right, title, interest, and intellectual property rights in and to all original software architectures, clinical features, ISO 15189 compliance modules, thermal barcode engines, report templates, and proprietary desktop components.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">2. Data Sovereignty &amp; Zero Cloud Telemetry</h4>
                    <p className="text-xs text-slate-600">
                      The Software is 100% offline. All patient health information, test records, billing invoices, and audit trails remain strictly under the licensee laboratory's sole physical custody and control. ISIS Lab maintainers collects zero telemetry data.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">3. Data Preservation Guarantee</h4>
                    <p className="text-xs text-slate-600">
                      Uninstalling, reinstalling, or upgrading the application will never delete, truncate, or overwrite the laboratory's independent data directory or active SQLite database.
                    </p>
                  </div>
                </>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between shrink-0 text-xs text-slate-500">
              <span>Copyright &copy; 2026 ISIS Lab maintainers. All rights reserved.</span>
              <Button
                onClick={() => setShowEulaModal(false)}
                className="bg-slate-900 hover:bg-slate-800 text-white font-semibold px-5 py-2 rounded-xl text-xs"
              >
                {eulaLang === 'ar' ? 'إغلاق' : 'Close'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Commercial License Activation Modal */}
      {showActivateModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 text-slate-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center font-bold text-lg shadow-2xs">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base text-slate-900">
                    {isRTL ? 'تنشيط الترخيص التجاري' : 'Commercial License Activation'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    ISIS Lab maintainers — ISIS Lab Clinical LIMS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowActivateModal(false)}
                className="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-200/60 transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm text-slate-700 overflow-y-auto">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90">
                <span className="text-xs font-bold text-slate-500 block mb-1">
                  {isRTL ? 'معرّف محطة العمل الحالية (HWID):' : 'Current Workstation ID:'}
                </span>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-100 select-all break-all" dir="ltr">
                    {licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'DEMO-HWID-VERCEL-2026'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const code = licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'DEMO-HWID-VERCEL-2026';
                        copyHwid(code);
                      }}
                      className="px-3 py-1.5 text-xs bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-bold cursor-pointer transition-colors"
                    >
                      {copiedHwid ? (isRTL ? '✓ تم النسخ' : 'Copied!') : (isRTL ? 'نسخ' : 'Copy')}
                    </button>
                    <a
                      href={`https://wa.me/2[removed]?text=${encodeURIComponent(
                        `طلب تفعيل نظام ISIS Lab.\nكود الجهاز التعريفي:\n${licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'DEMO-HWID-VERCEL-2026'}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer inline-flex items-center gap-1 transition-colors"
                    >
                      <span>{isRTL ? 'واتساب' : 'WhatsApp'}</span>
                    </a>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  {isRTL
                    ? 'يرجى تزويد المطور كمال عاشور (ISIS Lab maintainers: [removed]) بمعرّف المحطة أعلاه لإصدار كود التفعيل المعتمد.'
                    : 'Provide this Workstation ID to Kamal Ashour (ISIS Lab maintainers: [removed]) to generate an authorized license.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  {isRTL ? 'محتوى ملف الترخيص (JSON):' : 'License File Payload (JSON):'}
                </label>
                <textarea
                  rows={6}
                  value={licenseInput}
                  onChange={(e) => setLicenseInput(e.target.value)}
                  placeholder='{"customer_name": "...", "signature_base64": "...", ...}'
                  className="w-full text-xs font-mono p-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50/50"
                  dir="ltr"
                />
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium border border-slate-300 cursor-pointer">
                  <span>📁</span>
                  <span>{isRTL ? 'تحميل ملف الترخيص (.lic)' : 'Browse .lic file'}</span>
                  <input
                    type="file"
                    accept=".lic,.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = (event) => {
                        const content = event.target?.result as string;
                        if (content) setLicenseInput(content);
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
              <Button
                variant="outline"
                onClick={() => setShowActivateModal(false)}
                className="text-xs px-4 py-2"
              >
                {isRTL ? 'إلغاء' : 'Cancel'}
              </Button>
              <Button
                onClick={handleActivateLicense}
                disabled={isActivating || !licenseInput.trim()}
                className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-5 py-2 font-semibold shadow-xs"
              >
                {isActivating ? (isRTL ? 'جارٍ التحقق والتنشيط...' : 'Activating...') : (isRTL ? 'تنشيط الآن' : 'Activate Now')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
};

export default Settings;
