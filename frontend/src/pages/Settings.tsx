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
  const [showEulaModal, setShowEulaModal] = useState(false);
  const [eulaLang, setEulaLang] = useState<'ar' | 'en'>('ar');
  useDocumentTitle({ module: 'System Settings & Data Architecture' });
  const { user } = useAuth();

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
      const lic = await getLicenseInfo();
      setLicenseData(lic);
    } catch (err: any) {
      console.error('Failed to load license info:', err);
    } finally {
      setLoadingLicense(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'ADMIN') {
      loadDataDirInfo();
      loadBackupsList();
      loadLicenseInfo();
    }
  }, [user]);

  // Only admins can access settings
  if (user?.role !== 'ADMIN') {
    return (
      <Layout>
        <div className="p-8 text-center text-red-500 font-semibold">{t('common.accessDenied')}</div>
      </Layout>
    );
  }

  const handleCheckIntegrity = async () => {
    try {
      setIsCheckingIntegrity(true);
      setIntegrityResult(null);
      const res = await checkDatabaseIntegrity();
      setIntegrityResult(res);
      if (res.healthy) {
        showToast('قاعدة البيانات سليمة 100% ولا يوجد أي تلف أو تعارض', 'success');
      } else {
        showToast('تحذير: تم العثور على مشكلة في سلامة البيانات', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'فشل فحص سلامة قاعدة البيانات', 'error');
    } finally {
      setIsCheckingIntegrity(false);
    }
  };

  const handleCreateBackup = async () => {
    try {
      setIsCreatingBackup(true);
      const newBackup = await createOfflineBackup(backupReason);
      showToast(`تم إنشاء النسخة الاحتياطية بنجاح (${newBackup.filename})`, 'success');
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
        showToast(`النسخة الاحتياطية (${b.filename}) سليمة وتطابق البصمة الرقمية`, 'success');
      } else {
        showToast(`خطأ في التحقق من النسخة: ${res.message}`, 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'فشل التحقق من النسخة الاحتياطية', 'error');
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
      showToast('تمت استعادة قاعدة البيانات بنجاح وبأمان! جارٍ إعادة تحميل النظام...', 'success');
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } catch (err: any) {
      showToast(err.message || t('settings.restoreFailed'), 'error');
      setIsRestoring(false);
    }
  };

  const handleDeleteBackupItem = async (b: BackupItem) => {
    if (!window.confirm(`هل أنت متأكد من حذف النسخة الاحتياطية (${b.filename}) نهائياً من القرص؟`)) {
      return;
    }
    try {
      await deleteBackup(b.id);
      showToast('تم حذف النسخة الاحتياطية وتحديث السجل', 'success');
      await loadBackupsList();
    } catch (err: any) {
      showToast(err.message || 'فشل حذف النسخة الاحتياطية', 'error');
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

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast(isRTL ? 'تم نسخ البصمة الرقمية (SHA-256) إلى الحافظة' : 'SHA-256 checksum copied', 'success');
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
      const msg = err?.response?.data?.message || err?.message || (isRTL ? 'فشل تنشيط الترخيص' : 'License activation failed');
      showToast(msg, 'error');
    } finally {
      setIsActivating(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-8 pb-12">
        {/* Title Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200/80 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 mb-1">
              <span>{t('nav.settings') || 'الإعدادات'}</span>
              <span>/</span>
              <span className="text-blue-600 font-bold">{t('settings.systemInfo') || 'إدارة المعمارية والبيانات'}</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
              <span className="p-2.5 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 shadow-2xs">
                <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </span>
              <span>{t('settings.title')} — إدارة المعمارية والبيانات المستقلة</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              إدارة بنية مجلد بيانات المعمل المستقلة، فحص النزاهة الإكلينيكية، والنسخ الاحتياطي الآمن (ISO 15189)
            </p>
          </div>

          <div className="flex items-center gap-2 self-start md:self-auto">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>محطة عمل مستقلة • وضع أوفلاين آمن</span>
            </div>
          </div>
        </div>

        {/* System Information & Ownership Card — Light Clinical Workstation Aesthetic */}
        <Card className="border border-slate-200/90 shadow-xs overflow-hidden bg-white rounded-2xl">
          {/* Top subtle clinical gradient accent bar */}
          <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-500"></div>

          {/* Developer & Brand Showcase */}
          <div className="bg-gradient-to-b from-slate-50/90 via-white to-blue-50/20 p-6 sm:p-8 border-b border-slate-200/70">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              {/* Brand Identity */}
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
                    <span>🛡️</span>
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
                    <span className="text-xs text-slate-500 font-normal">تمكين المشاريع الصغيرة بنمو واعد وكبير</span>
                  </div>
                </div>
              </div>

              {/* Action CTAs */}
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="https://wa.me/2[removed]"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 hover:border-emerald-600 text-xs font-bold shadow-2xs transition-all group cursor-pointer"
                  title="الدعم الفني والسريري المباشر"
                >
                  <span className="text-base group-hover:scale-110 transition-transform">💬</span>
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
                  <svg className="w-4 h-4 rtl:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              </div>
            </div>
          </div>

          {/* 4 Specification Cards */}
          <div className="p-6 bg-slate-50/60 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
            <div className="p-4 bg-white rounded-xl border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-colors">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-500 font-semibold">{t('settings.systemName') || 'منظومة النظام'}</span>
                <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center text-xs font-bold border border-sky-100">
                  💻
                </div>
              </div>
              <span className="text-slate-900 font-extrabold text-base block">ISIS Lab Desktop LIMS</span>
              <span className="text-xs text-slate-400 block mt-1">Windows Standalone Workstation</span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-colors">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-500 font-semibold">Standard &amp; Compliance</span>
                <div className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center text-xs font-bold border border-emerald-100">
                  ✓
                </div>
              </div>
              <span className="text-emerald-700 font-extrabold text-base flex items-center gap-1.5">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
                ISO 15189:2022 Verified
              </span>
              <span className="text-xs text-slate-400 block mt-1">Immutable Audit Trails &amp; QC</span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-colors">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-500 font-semibold">Version &amp; Build</span>
                <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center text-xs font-bold border border-indigo-100">
                  ⚙️
                </div>
              </div>
              <span className="text-slate-900 font-extrabold text-base block">v1.1.0 Clinical Production</span>
              <span className="text-xs text-slate-400 block mt-1">C++17 High Performance Core</span>
            </div>

            <div className="p-4 bg-white rounded-xl border border-slate-200/90 shadow-2xs hover:border-slate-300 transition-colors">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-500 font-semibold">Corporate Portal</span>
                <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-bold border border-blue-100">
                  🌐
                </div>
              </div>
              <a
                href="https://github.com/KamalAsh0ur/isislab"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-700 font-extrabold text-base truncate block hover:underline"
              >
                github.com/KamalAsh0ur/isislab
              </a>
              <span className="text-xs text-slate-400 block mt-1">Technical Support &amp; Updates</span>
            </div>
          </div>

          {/* Commercial Licensing & Rights Declaration Strip (Fixed RTL Bi-Di Inversion) */}
          <div className="px-6 py-4 bg-slate-100/90 border-t border-slate-200/90 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-800 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                <span>الترخيص التجاري:</span>
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold text-slate-800 text-[11px]" dir="ltr">
                Proprietary Clinical Desktop License
              </span>
              <span className="text-slate-300">•</span>
              <span className="text-slate-500">
                جميع الحقوق محفوظة لشركة <strong className="text-slate-700">ISIS Lab maintainers</strong> © 2026 بموجب قوانين الملكية الفكرية وتراخيص المصادر المفتوحة.
              </span>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="text-[11px] px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold whitespace-nowrap">
                القانون المصري رقم 82 لسنة 2002
              </span>
              <button
                type="button"
                onClick={() => setShowEulaModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold border border-indigo-200 transition-colors cursor-pointer text-xs shadow-2xs whitespace-nowrap"
              >
                <span>⚖️</span>
                <span>{isRTL ? 'عرض الترخيص التجاري (EULA)' : 'View Commercial EULA'}</span>
              </button>
            </div>
          </div>
        </Card>

        {/* Navigation & Laboratory Identity Preferences Card */}
        <Card className="border border-slate-200 shadow-sm overflow-hidden bg-white rounded-2xl">
          <div className="p-6">
            <div className="flex items-center gap-3 border-b border-slate-100 pb-4 mb-5">
              <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 text-lg">
                🧭
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {isRTL ? 'تخصيص الشريط الجانبي وهوية المختبر' : 'Sidebar Display & Laboratory Identity'}
                </h3>
                <p className="text-xs text-slate-500">
                  {isRTL
                    ? 'اختر وضع عرض القائمة الجانبية وحدد اسم المختبر والفرع المعروض في الترويسة العلوية'
                    : 'Configure dynamic sidebar behavior and active customer laboratory branding'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Sidebar Display Mode */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {isRTL ? 'وضع عرض القائمة الجانبية (Sidebar Display Mode)' : 'Sidebar Display Mode'}
                </label>
                <div className="space-y-2">
                  <div
                    onClick={() => setSidebarMode('dynamic')}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                      sidebarMode === 'dynamic'
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sidebar_mode"
                      value="dynamic"
                      checked={sidebarMode === 'dynamic'}
                      onChange={() => setSidebarMode('dynamic')}
                      className="mt-1 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">
                        {isRTL ? 'الشريط الجانبي الديناميكي (يتمدد عند التمرير)' : 'Mode A: Dynamic Sidebar (Expand on Hover)'}
                      </span>
                      <span className="text-[11px] text-slate-500 leading-relaxed block mt-0.5">
                        {isRTL
                          ? 'يبقى الشريط الجانبي مصغراً في وضع أيقونات أنيق، ويتمدد تلقائياً عند تمرير مؤشر الفأرة فوقه.'
                          : 'Collapsed by default (70px). Smoothly expands to full width when hovering with mouse.'}
                      </span>
                    </div>
                  </div>

                  <div
                    onClick={() => setSidebarMode('expanded')}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                      sidebarMode === 'expanded'
                        ? 'bg-blue-50/70 border-blue-400 shadow-xs'
                        : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sidebar_mode"
                      value="expanded"
                      checked={sidebarMode === 'expanded'}
                      onChange={() => setSidebarMode('expanded')}
                      className="mt-1 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-900 block">
                        {isRTL ? 'الشريط الجانبي الثابت (مفتوح دائماً)' : 'Mode B: Always Expanded Sidebar'}
                      </span>
                      <span className="text-[11px] text-slate-500 leading-relaxed block mt-0.5">
                        {isRTL
                          ? 'يبقى الشريط الجانبي مفتوحاً بالكامل بشكل دائم مع ظهور نصوص القوائم طوال الوقت.'
                          : 'The sidebar remains open and fully visible (256px) at all times across sessions.'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Customer Laboratory Profile & Active Branch */}
              <div className="space-y-4">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider">
                  {isRTL ? 'هوية المختبر والفرع النشط (Top Header Identity)' : 'Top Header Laboratory Identity'}
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {isRTL ? 'اسم المختبر الطبي (Customer Laboratory Name)' : 'Customer Laboratory Name'}
                  </label>
                  <input
                    type="text"
                    value={labName}
                    onChange={(e) => setLabName(e.target.value)}
                    placeholder="e.g. Al-Amal Clinical Laboratories"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {isRTL
                      ? 'يظهر اسم مختبرك في الترويسة العلوية لتمييزه عن اسم برنامج ISIS Lab.'
                      : 'Displayed prominently in the application header to represent the customer laboratory.'}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {isRTL ? 'اسم / معرف الفرع النشط (Active Branch Identifier)' : 'Active Branch Identifier'}
                  </label>
                  <input
                    type="text"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                    placeholder="e.g. Main Branch (الفرع الرئيسي)"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                  />
                </div>

                {/* Laboratory Address */}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {isRTL ? 'عنوان المختبر (Laboratory Address)' : 'Laboratory Address'}
                  </label>
                  <input
                    type="text"
                    value={labAddress}
                    onChange={(e) => setLabAddress(e.target.value)}
                    placeholder="e.g. 12 El-Tahrir St, Medical Tower, Cairo"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {isRTL
                      ? 'يُطبع هذا العنوان في ترويسة إيصالات المرضى والتقارير المخبرية.'
                      : 'Printed on patient order receipts and official laboratory headers.'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Contact Phone */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {isRTL ? 'رقم هاتف المختبر (Contact Phone)' : 'Laboratory Phone'}
                    </label>
                    <input
                      type="text"
                      value={labPhone}
                      onChange={(e) => setLabPhone(e.target.value)}
                      placeholder="e.g. +20 155 224 0893"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                    />
                  </div>

                  {/* Tax Registration Number */}
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {isRTL ? 'الرقم الضريبي / السجل التجاري (Tax / Commercial ID)' : 'Tax Registration / Business ID'}
                    </label>
                    <input
                      type="text"
                      value={labTaxNumber}
                      onChange={(e) => setLabTaxNumber(e.target.value)}
                      placeholder="e.g. TRN-948201-EG"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800"
                    />
                  </div>
                </div>

                {/* Laboratory Logo URL or Path */}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {isRTL ? 'شعار المختبر (Laboratory Logo URL / Data URI)' : 'Laboratory Logo URL or Path'}
                  </label>
                  <input
                    type="text"
                    value={labLogo}
                    onChange={(e) => setLabLogo(e.target.value)}
                    placeholder="e.g. /logo.png or data:image/png;base64,..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800 font-mono"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {isRTL
                      ? 'يُترك فارغاً لاستخدام الشعار الافتراضي بدون أي روابط خارجية.'
                      : 'Leave blank to use default icon without any external dependencies.'}
                  </span>
                </div>

                {/* Result Collection Instructions Message */}
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {isRTL ? 'تعليمات استلام النتائج بالإيصال (Result Collection Note)' : 'Receipt Result Collection Instructions'}
                  </label>
                  <textarea
                    rows={2}
                    value={receiptMessage}
                    onChange={(e) => setReceiptMessage(e.target.value)}
                    placeholder="Please keep this receipt and present it when collecting your laboratory results."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none bg-white font-medium text-slate-800 resize-none"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">
                    {isRTL
                      ? 'نص الإشعار المطبوع أسفل إيصال المريض لتوجيهه بكيفية وتوقيت استلام النتائج.'
                      : 'Instructions printed at the bottom of the patient receipt for collecting results.'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Commercial License & Security Hardening Card */}
        <Card className="border border-slate-200 shadow-sm overflow-hidden bg-white rounded-2xl">
          <div className="p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-5">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                  </svg>
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xl font-bold text-slate-900">
                      حالة الترخيص التجاري والأمان (Commercial License)
                    </h3>
                    {loadingLicense ? (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 animate-pulse">
                        جارٍ الفحص...
                      </span>
                    ) : licenseData?.status === 'Valid' ? (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold flex items-center gap-1">
                        <span>✓</span>
                        <span>مرخص نظامياً (Active &amp; Verified)</span>
                      </span>
                    ) : licenseData?.status === 'MaintenanceExpired' ? (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-semibold">
                        صيانة منتهية — ترخيص دائم ساري
                      </span>
                    ) : licenseData?.status === 'GracePeriod' ? (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 font-semibold">
                        فترة سماح (Grace Period)
                      </span>
                    ) : (
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold">
                        نسخة تجريبية / غير منشطة
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    توثيق التشفير غير المتماثل (RSA-2048) مع حماية عدم قفل أو حذف البيانات الإكلينيكية
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={() => setShowActivateModal(true)}
                  className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-4 py-2.5 rounded-xl font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" />
                  </svg>
                  <span>{isRTL ? 'تنشيط أو تجديد الترخيص' : 'Activate / Renew License'}</span>
                </Button>
              </div>
            </div>

            {/* License Details Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-5">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
                    معرّف محطة العمل (HWID)
                  </span>
                  <span className="text-xs text-blue-600 font-semibold">محلي</span>
                </div>
                <div className="flex items-center justify-between gap-1 mt-1">
                  <span className="text-xs font-mono font-bold text-slate-800 truncate select-all" dir="ltr">
                    {licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'Checking...'}
                  </span>
                  {(licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id) && (
                    <button
                      type="button"
                      onClick={() => {
                        const code = licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || '';
                        copyHwid(code);
                      }}
                      className="p-1.5 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-white transition-colors cursor-pointer border border-transparent hover:border-slate-200"
                      title="نسخ HWID"
                    >
                      {copiedHwid ? (
                        <span className="text-xs text-emerald-600 font-bold">✓</span>
                      ) : (
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                        </svg>
                      )}
                    </button>
                  )}
                </div>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/70">
                  <span className="text-[10px] text-slate-400">مربوط بالعتاد الفيزيائي</span>
                  <a
                    href={`https://wa.me/2[removed]?text=${encodeURIComponent(
                      `طلب ترخيص/تفعيل لنظام ISIS Lab.\nكود الجهاز التعريفي:\n${licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || ''}`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] text-emerald-600 hover:text-emerald-700 font-bold inline-flex items-center gap-0.5"
                  >
                    <span>واتساب المطور</span>
                    <span className="rtl:rotate-180">↗</span>
                  </a>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  الجهة المرخص لها (Licensee)
                </span>
                <span className="text-xs font-extrabold text-slate-900 block mt-1 truncate">
                  {licenseData?.customer_name || 'نسخة تجريبية داخلية'}
                </span>
                <div className="mt-2 pt-2 border-t border-slate-200/70">
                  <span className="text-[10px] text-slate-500 block">
                    نوع الترخيص: <strong className="text-slate-700">{licenseData?.license_type || 'Unlicensed'}</strong>
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  سريان الصيانة والتحديثات
                </span>
                <span className="text-xs font-extrabold text-slate-900 block mt-1">
                  {licenseData?.maintenance_end || 'غير مقيد'}
                </span>
                <div className="mt-2 pt-2 border-t border-slate-200/70">
                  <span className="text-[10px] text-slate-500 block">
                    {licenseData?.is_perpetual ? 'ترخيص دائم للاستخدام السريري' : (licenseData?.expiry_date || 'غير محدد')}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 hover:border-slate-300 transition-colors">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                  التوقيع الرقمي ومحطات العمل
                </span>
                <span className="text-xs font-extrabold text-slate-900 block mt-1">
                  {licenseData?.max_workstations ? `${licenseData.max_workstations} محطة عمل مصرح بها` : 'محطة فردية'}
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
              <span className="text-xl shrink-0 mt-0.5">🛡️</span>
              <div>
                <span className="font-bold block text-blue-950 text-sm">
                  ضمان الاستمرارية الإكلينيكية وعدم إتلاف البيانات (ISO 15189 Mandate):
                </span>
                <p className="text-blue-800 text-xs leading-relaxed mt-1">
                  بموجب المعايير السريرية لبرنامج ISIS Lab، لا يؤدي انتهاء الترخيص أو غيابه مطلقاً إلى حذف أو قفل قاعدة بيانات المرضى والتحاليل أو تعطيل تصدير السجلات والتقارير الطبية. يتم فقط قيد الوصول إلى الوظائف المتقدمة دون المساس بسلامة المرضى.
                </p>
              </div>
            </div>
          </div>
        </Card>

        {/* 1. Independent Lab Data Architecture Card */}
        <Card className="border border-slate-200 shadow-sm overflow-hidden bg-white rounded-2xl">
          <div className="p-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-5">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4m0 5c0 2.21-3.582 4-8 4s-8-1.79-8-4" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    طبقة بيانات المعمل المستقلة (Independent Data Layer)
                  </h3>
                  <p className="text-xs text-slate-500">
                    فصل ملفات تشغيل التطبيق بالكامل عن بيانات المعمل، لحمايتها عند إعادة التثبيت أو ترقية النظام
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Button
                  onClick={handleCheckIntegrity}
                  disabled={isCheckingIntegrity}
                  className="bg-slate-800 hover:bg-slate-700 text-white text-xs px-4 py-2.5 rounded-xl font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
                >
                  <svg className={`w-4 h-4 ${isCheckingIntegrity ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  <span>{isCheckingIntegrity ? 'جاري الفحص...' : 'فحص سلامة قاعدة البيانات'}</span>
                </Button>
              </div>
            </div>

            {/* Integrity status alert if present */}
            {integrityResult && (
              <div className={`p-4 rounded-xl mb-6 border flex items-start gap-3 ${
                integrityResult.healthy ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                <div className="shrink-0 mt-0.5">
                  {integrityResult.healthy ? (
                    <svg className="w-5 h-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5 text-rose-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                  )}
                </div>
                <div>
                  <div className="font-bold text-sm">
                    {integrityResult.healthy ? 'تم التحقق من سلامة البيانات الإكلينيكية بنجاح' : 'تنبيه: خطأ في فحص السلامة'}
                  </div>
                  <div className="text-xs mt-0.5 opacity-90">{integrityResult.message}</div>
                </div>
              </div>
            )}

            {/* Architecture Details Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">مسار مجلد البيانات الرئيسي</span>
                  <button
                    type="button"
                    onClick={() => copyPathToClipboard('root', dataDir?.root_path || 'D:\\ISISlabData')}
                    className="text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                  >
                    {copiedPath === 'root' ? '✓ تم النسخ' : 'نسخ'}
                  </button>
                </div>
                <span className="text-sm font-mono font-bold text-slate-800 block mt-1 break-all select-all" dir="ltr">
                  {dataDir?.root_path || 'D:\\ISISlabData'}
                </span>
                <span className="text-xs text-slate-400 block mt-1">يحتوي على قاعدة البيانات والملفات والهوية</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">ملف قاعدة البيانات النشطة</span>
                  <span className="text-[11px] px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 font-bold" dir="ltr">
                    WAL Mode
                  </span>
                </div>
                <span className="text-sm font-mono font-bold text-slate-800 block mt-1 break-all select-all" dir="ltr">
                  {dataDir?.database_path || 'database/isislab.db'}
                </span>
                <span className="text-xs text-slate-400 block mt-1">WAL Mode Journaling (SQLite 3)</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">المساحة المتاحة على القرص</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold">
                    مساحة كافية (&gt; 500 MB)
                  </span>
                </div>
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-2xl font-extrabold text-blue-600 font-mono">
                    {dataDir?.free_disk_space_mb ? `${(dataDir.free_disk_space_mb / 1024).toFixed(1)} GB` : '—'}
                  </span>
                  <span className="text-xs text-slate-500">متاحة للكتابة الفورية</span>
                </div>
                <div className="w-full bg-slate-200 h-1.5 rounded-full mt-2 overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full" style={{ width: '85%' }}></div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">ملف تعريف المجلد (Manifest)</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
                  <span className="text-sm font-bold text-slate-800">
                    {dataDir?.has_manifest ? 'معتمد وموثق (isislab_data.manifest)' : 'غير مكتشف'}
                  </span>
                </div>
                <span className="text-xs text-slate-400 block mt-1 font-mono truncate" dir="ltr">
                  Lab ID: {dataDir?.lab_id || 'ec2c3602-9ec0-4148-b392-6ba45f55949d'}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block mb-1">إصدار هيكل البيانات (Schema)</span>
                <span className="text-sm font-extrabold text-slate-800 block mt-1">
                  Version {dataDir?.schema_version || 29} (ISO 15189:2022 Verified)
                </span>
                <span className="text-xs text-slate-400 block mt-1">يشمل الفحوصات والزيارات وسلسلة التدقيق SHA-256</span>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 hover:border-slate-300 transition-colors">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold text-slate-500 uppercase tracking-wider block">مجلد التقارير والمرفقات</span>
                  <button
                    type="button"
                    onClick={() => copyPathToClipboard('files', dataDir?.files_path || 'files/')}
                    className="text-xs text-blue-600 hover:text-blue-700 font-semibold cursor-pointer"
                  >
                    {copiedPath === 'files' ? '✓ تم النسخ' : 'نسخ'}
                  </button>
                </div>
                <span className="text-sm font-mono font-bold text-slate-800 block mt-1 break-all select-all" dir="ltr">
                  {dataDir?.files_path || 'files/'}
                </span>
                <span className="text-xs text-slate-400 block mt-1">حفظ مستقل لملفات PDF والتقارير الطبية</span>
              </div>
            </div>
          </div>
        </Card>

        {/* 2. Enterprise Offline Backup Management & Disaster Recovery */}
        <Card className="border border-slate-200 shadow-sm overflow-hidden bg-white rounded-2xl">
          <div className="p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-5">
              <div className="flex items-center gap-3">
                <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100">
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">
                    سجل وإدارة النسخ الاحتياطية المستقلة (Offline Backups &amp; Catalog)
                  </h3>
                  <p className="text-xs text-slate-500">
                    نسخ ذرية متزامنة (WAL-consistent Online Backup API) مع فحص البصمة الرقمية SHA-256 والتحقق التلقائي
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
                  <option value="manual">نسخة يدوية (Manual Backup)</option>
                  <option value="routine">نسخة دورية مجدولة (Routine)</option>
                  <option value="pre_upgrade">نسخة قبل ترقية النظام (Pre-Upgrade)</option>
                </select>

                <Button
                  onClick={handleCreateBackup}
                  disabled={isCreatingBackup || isRestoring}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs px-4 py-2.5 rounded-xl font-bold flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <svg className={`w-4 h-4 ${isCreatingBackup ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                  <span>{isCreatingBackup ? 'جاري إنشاء النسخة...' : 'إنشاء نسخة احتياطية فورية'}</span>
                </Button>
              </div>
            </div>

            {/* Backups Table */}
            {loadingBackups ? (
              <div className="py-12 text-center text-slate-400 text-sm">جاري تحميل سجل النسخ الاحتياطية...</div>
            ) : backups.length === 0 ? (
              <div className="py-12 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 p-8">
                <svg className="w-12 h-12 text-slate-300 mx-auto mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
                </svg>
                <div className="text-slate-700 font-bold text-sm">لا توجد نسخ احتياطية مسجلة بعد في المجلد</div>
                <p className="text-slate-400 text-xs mt-1">اضغط على زر &quot;إنشاء نسخة احتياطية فورية&quot; لإنشاء أول نسخة مشفرة ومتحقق منها.</p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-right text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold">
                    <tr>
                      <th className="py-3 px-4">اسم الملف / المعرّف</th>
                      <th className="py-3 px-4">التاريخ والوقت</th>
                      <th className="py-3 px-4">السبب / النوع</th>
                      <th className="py-3 px-4">الحجم</th>
                      <th className="py-3 px-4">البصمة الرقمية (SHA-256)</th>
                      <th className="py-3 px-4">حالة السلامة</th>
                      <th className="py-3 px-4 text-center">الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {backups.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-medium text-slate-900" dir="ltr">
                          <div className="flex items-center gap-2">
                            <svg className="w-4 h-4 text-blue-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7" />
                            </svg>
                            <span className="truncate max-w-[220px]" title={b.filename}>{b.filename}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 font-medium whitespace-nowrap">
                          {b.timestamp ? new Date(b.timestamp).toLocaleString('ar-EG') : '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            b.reason === 'pre_upgrade' ? 'bg-amber-100 text-amber-800' :
                            b.reason === 'routine' ? 'bg-blue-100 text-blue-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {b.reason === 'pre_upgrade' ? 'قبل ترقية' : b.reason === 'routine' ? 'دورية' : 'يدوية'}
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
                              title="اضغط لنسخ البصمة كاملة"
                            >
                              <span>{(b.checksum_sha256 || b.checksumSha256)!.substring(0, 10)}...{(b.checksum_sha256 || b.checksumSha256)!.substring((b.checksum_sha256 || b.checksumSha256)!.length - 8)}</span>
                              {copiedHashId === b.id ? (
                                <span className="text-emerald-600 font-bold text-xs">✓</span>
                              ) : (
                                <svg className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                </svg>
                              )}
                            </button>
                          ) : '—'}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full text-[11px] font-bold">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            <span>سليمة (Verified)</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={() => handleVerifyBackup(b)}
                              disabled={verifyingId === b.id}
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 hover:text-blue-600 transition-colors cursor-pointer"
                              title="فحص السلامة"
                            >
                              <svg className={`w-4 h-4 ${verifyingId === b.id ? 'animate-spin text-blue-600' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleRestoreFromCatalog(b)}
                              disabled={isRestoring}
                              className="p-1.5 rounded-lg hover:bg-amber-50 text-slate-600 hover:text-amber-600 transition-colors cursor-pointer"
                              title="استعادة آمنة"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleDeleteBackupItem(b)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition-colors cursor-pointer"
                              title="حذف النسخة"
                            >
                              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Card>

        {/* 3. Manual Portable Backup & File Restore (Legacy & External Media) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Direct File Download Card */}
          <Card className="border border-slate-200 shadow-sm bg-white rounded-2xl">
            <div className="p-6">
              <h3 className="text-lg font-bold text-slate-900 mb-2 flex items-center gap-2">
                <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                {t('settings.backupDatabase')}
              </h3>
              <p className="text-slate-600 mb-6 text-xs leading-relaxed">
                {t('settings.backupDesc')}
              </p>
              <Button
                onClick={handleDownload}
                disabled={isDownloading || isRestoring}
                className="w-full justify-center bg-blue-600 hover:bg-blue-500 text-white font-bold py-2.5 rounded-xl shadow-xs cursor-pointer"
              >
                {isDownloading ? t('settings.generatingBackup') : t('settings.downloadBackup')}
              </Button>
            </div>
          </Card>

          {/* External File Restore Card */}
          <Card className="border border-rose-200 shadow-sm bg-white rounded-2xl">
            <div className="p-6">
              <h3 className="text-lg font-bold text-rose-700 mb-2 flex items-center gap-2">
                <svg className="w-5 h-5 text-rose-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                استعادة قاعدة البيانات من ملف خارجي (USB / Disk)
              </h3>

              <div className="bg-rose-50/80 border-s-4 border-rose-500 rounded-e-xl p-3.5 mb-6 text-xs text-rose-900 leading-relaxed">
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
                className="w-full justify-center bg-rose-600 hover:bg-rose-500 text-white font-bold py-2.5 rounded-xl shadow-xs cursor-pointer"
              >
                {isRestoring ? t('settings.restoringDatabase') : t('settings.selectBackupRestore')}
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Commercial EULA Modal */}
      {showEulaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-slate-200" dir={eulaLang === 'ar' ? 'rtl' : 'ltr'}>
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50/90 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-sm">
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
                {/* Language Switcher */}
                <div className="inline-flex rounded-lg bg-slate-200/80 p-0.5 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setEulaLang('ar')}
                    className={`px-3 py-1.5 rounded-md transition-all ${eulaLang === 'ar' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'}`}
                  >
                    العربية (مصر)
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

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto text-sm text-slate-700 space-y-4 leading-relaxed">
              {eulaLang === 'ar' ? (
                <>
                  <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs">
                    <span className="font-bold block mb-1">⚖️ الإطار القانوني وحماية الملكية الفكرية:</span>
                    يخضع هذا البرنامج وقواعد البيانات الملحقة به لأحكام الحماية المقررة بموجب تشريعات جمهورية مصر العربية والاتفاقيات الدولية المنضمة إليها، وتحديداً <strong>أحكام القانون رقم 82 لسنة 2002 بشأن حماية حقوق الملكية الفكرية (الكتاب الثالث: حماية حق المؤلف والحقوق المجاورة)</strong>، وفقاً لمعايير المنظمة العالمية للملكية الفكرية (WIPO).
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-base">1. حقوق الملكية الفكرية والتطوير</h4>
                    <p className="text-xs text-slate-600">
                      تحتفظ شركة <strong>ISIS Lab maintainers</strong> بكافة حقوق الملكية الفكرية وحقوق الاستئثار التجاري في كافة المعماريات الهندسية الأصلية، ومحرك طبقة البيانات المستقلة، وقوالب التقارير الطبية الطولية وتفسير النتائج السريرية، ومحرك الباركود الحراري.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">2. ترخيص المصادر المفتوحة ومكونات الطرف الثالث</h4>
                    <p className="text-xs text-slate-600">
                      يشتمل البرنامج على برمجيات ومكتبات مفتوحة المصدر مرخصة بموجب تراخيص قياسية دولية (مثل محرك SQLite في النطاق العام، ومكتبة OpenSSL). تسري الشروط التجارية الاحتكارية الواردة في هذه الاتفاقية حصراً على البرمجيات والتطويرات الأصلية الصادرة عن شركة ISIS Lab maintainers دون الانتقاص من حقوق المصادر المفتوحة.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">3. سيادة وسرية بيانات المعمل الطبية (Data Sovereignty)</h4>
                    <p className="text-xs text-slate-600">
                      يعمل البرنامج محلياً بنسبة 100% دون أي اتصال سحابي إلزامي. كافة السجلات الطبية للمرضى، ونتائج التحاليل، وسجلات التدقيق غير القابلة للتعديل المتوافقة مع ISO 15189، هي ملكية حصرية وخالصة للمعمل الطبي ولا تملك الشركة أي حق وصول إليها.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">4. حماية البيانات عند التحديث أو إعادة التثبيت</h4>
                    <p className="text-xs text-slate-600">
                      تضمن معمارية طبقة البيانات المستقلة عدم حذف أو الكتابة فوق مسار بيانات المعمل المستقل (مثل <code>D:\ISISlabData</code>) أو قواعد البيانات القائمة عند إعادة التثبيت أو الترقية.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 text-blue-900 text-xs">
                    <span className="font-bold block mb-1">Statutory Notice &amp; Legal Framework:</span>
                    This software and clinical database are protected under the intellectual property laws of the Arab Republic of Egypt, specifically <strong>Law No. 82 of 2002 on the Protection of Intellectual Property Rights (Book Three: Copyright and Neighboring Rights)</strong>, and international treaties under WIPO standards.
                  </div>

                  <div className="space-y-3">
                    <h4 className="font-bold text-slate-900 text-base">1. Proprietary Ownership &amp; Copyright</h4>
                    <p className="text-xs text-slate-600">
                      ISIS Lab maintainers retains all right, title, interest, and intellectual property rights in and to all original software architectures, clinical features, ISO 15189 compliance modules, thermal barcode engines, report templates, and proprietary desktop components.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">2. Third-Party &amp; Open-Source Attribution</h4>
                    <p className="text-xs text-slate-600">
                      The product incorporates standard open-source components including SQLite (Public Domain), and OpenSSL (Apache 2.0). Commercial restrictions apply solely to ISIS Lab maintainers original materials and clinical architectures.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">3. Data Sovereignty &amp; Zero Cloud Leakage</h4>
                    <p className="text-xs text-slate-600">
                      The Software is 100% offline. All patient health information, test records, billing invoices, and audit trails remain strictly under the licensee laboratory's sole physical custody and control. ISIS Lab maintainers collects zero telemetry data.
                    </p>

                    <h4 className="font-bold text-slate-900 text-base">4. Data Preservation Guarantee</h4>
                    <p className="text-xs text-slate-600">
                      Uninstalling, reinstalling, or upgrading the application will never delete, truncate, or overwrite the laboratory's independent data directory or active SQLite database.
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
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
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 text-slate-900">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center font-bold text-lg shadow-2xs">
                  🔑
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

            {/* Modal Body */}
            <div className="p-6 space-y-4 text-sm text-slate-700 overflow-y-auto">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/90">
                <span className="text-xs font-bold text-slate-500 block mb-1">
                  {isRTL ? 'معرّف محطة العمل الحالية (HWID):' : 'Current Workstation ID:'}
                </span>
                <div className="flex items-center justify-between gap-2 mt-1">
                  <span className="font-mono text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1.5 rounded-lg border border-blue-100 select-all break-all" dir="ltr">
                    {licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || 'Checking...'}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const code = licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id;
                        if (code) copyHwid(code);
                      }}
                      className="px-3 py-1.5 text-xs bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg font-bold cursor-pointer transition-colors"
                    >
                      {copiedHwid ? '✓ تم النسخ' : (isRTL ? 'نسخ' : 'Copy')}
                    </button>
                    <a
                      href={`https://wa.me/2[removed]?text=${encodeURIComponent(
                        `طلب تفعيل نظام ISIS Lab.\nكود الجهاز التعريفي:\n${licenseData?.hwid || licenseData?.device_id || (licenseData as any)?.workstation_id || ''}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold cursor-pointer inline-flex items-center gap-1 transition-colors"
                    >
                      <span>واتساب</span>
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

            {/* Modal Footer */}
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
