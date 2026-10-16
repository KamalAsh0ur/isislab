import React, { useState, useEffect } from 'react';
import { X, Sparkles, User, Calendar, Phone, MapPin, Stethoscope, FileText } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { patientsService } from '../../services/patients';
import { useToast } from '../../hooks/useToast';
import { Button } from '../common/Button';

export interface PatientCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (createdPatientId: string) => void;
}

export const generatePatientId = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  const random4 = Math.floor(1000 + Math.random() * 9000);
  return `PID-${year}${month}${day}-${random4}`;
};

export const PatientCreateModal: React.FC<PatientCreateModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { t, isRTL } = useTranslation();
  const toast = useToast();

  const [patientId, setPatientId] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [sex, setSex] = useState<'MALE' | 'FEMALE' | 'UNKNOWN'>('MALE');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [referringPhysician, setReferringPhysician] = useState('');
  const [notes, setNotes] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Auto-generate ID on modal open
  useEffect(() => {
    if (isOpen) {
      setPatientId(generatePatientId());
      setNameAr('');
      setNameEn('');
      setSex('MALE');
      setDateOfBirth('');
      setPhone('');
      setAddress('');
      setReferringPhysician('');
      setNotes('');
      setError(null);
    }
  }, [isOpen]);

  const handleGenerateId = (e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    const newId = generatePatientId();
    setPatientId(newId);
    toast.success(isRTL ? `تم توليد رقم المريض: ${newId}` : `Generated Patient ID: ${newId}`);
  };

  // Calculate real-time age preview from DOB
  const calculateAgePreview = (dob: string): string | null => {
    if (!dob) return null;
    try {
      const birth = new Date(dob);
      if (isNaN(birth.getTime())) return null;
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      if (age < 0) return null;
      if (age === 0) {
        const diffDays = Math.ceil(Math.abs(today.getTime() - birth.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays < 30) return `${diffDays} ${isRTL ? 'يوم' : 'Days'}`;
        const diffMonths = Math.floor(diffDays / 30.4);
        return `${diffMonths} ${isRTL ? 'شهر' : 'Months'}`;
      }
      return `${age} ${isRTL ? 'سنة' : 'Years'}`;
    } catch {
      return null;
    }
  };

  const agePreview = calculateAgePreview(dateOfBirth);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = patientId.trim();
    if (!cleanId) {
      setError(isRTL ? 'رقم المريض مطلوب' : 'Patient ID is required');
      return;
    }
    if (!nameAr.trim() && !nameEn.trim()) {
      setError(isRTL ? 'يرجى إدخال اسم المريض (عربي أو إنجليزي)' : 'Please provide patient name (Arabic or English)');
      return;
    }

    try {
      setLoading(true);
      setError(null);

      await patientsService.createPatient({
        patient_id: cleanId,
        name_ar: nameAr.trim() || undefined,
        name_en: nameEn.trim() || undefined,
        sex: (sex === 'MALE' ? 'M' : sex === 'FEMALE' ? 'F' : 'U') as any,
        date_of_birth: dateOfBirth.trim() || undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        referring_physician: referringPhysician.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      toast.success(isRTL ? 'تم إنشاء ملف المريض بنجاح' : 'Patient profile created successfully');
      if (onSuccess) {
        onSuccess(cleanId);
      }
      onClose();
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || (isRTL ? 'فشل إنشاء ملف المريض' : 'Failed to create patient');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 ${
          isRTL ? 'rtl' : 'ltr'
        }`}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-gradient-to-r from-slate-50 via-white to-indigo-50/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-700">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {isRTL ? 'تسجيل مريض جديد' : 'New Patient Registration'}
              </h3>
              <p className="text-xs text-slate-500 font-medium">
                {isRTL ? 'إنشاء ملف مريض معتمد في المعمل' : 'Create ISO 15189 verified master patient index'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-2 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl">
              {error}
            </div>
          )}

          {/* Patient ID Generation Strip */}
          <div className="bg-indigo-50/50 p-4 rounded-xl border border-indigo-100">
            <label className="block text-xs font-bold text-indigo-950 uppercase tracking-wider mb-1.5">
              {isRTL ? 'رقم المريض / الهوية المخبرية (Patient ID / MRN) *' : 'Patient ID / MRN *'}
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  required
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  placeholder="e.g. PID-20261016-1234 or 4928914-0"
                  className="w-full px-3.5 py-2 font-mono font-bold text-slate-900 bg-white border border-indigo-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm shadow-2xs"
                />
              </div>
              <button
                type="button"
                onClick={handleGenerateId}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-medium text-xs rounded-lg transition-all shadow-xs cursor-pointer shrink-0"
                title={isRTL ? 'توليد رقم تعريفي جديد تلقائياً' : 'Auto-generate unique Patient ID'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isRTL ? 'توليد تلقائي' : 'Generate ID'}</span>
              </button>
            </div>
            <p className="text-[11px] text-indigo-700/80 mt-1.5">
              {isRTL
                ? 'يمكنك الضغط على زر التوليد التلقائي لإنشاء كود فريد، أو كتابة رقم ملف المريض الخاص بالمستشفى.'
                : 'Click "Generate ID" for an auto-assigned MRN, or enter hospital medical record number.'}
            </p>
          </div>

          {/* Names (Bilingual Support) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isRTL ? 'الاسم باللغة العربية' : 'Arabic Name (الاسم بالعربي)'}
              </label>
              <input
                type="text"
                dir="rtl"
                value={nameAr}
                onChange={(e) => setNameAr(e.target.value)}
                placeholder="مثال: ندي محمد حسين"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isRTL ? 'الاسم باللغة الإنجليزية' : 'English Full Name'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={nameEn}
                onChange={(e) => setNameEn(e.target.value)}
                placeholder="e.g. John Doe"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
              />
            </div>
          </div>

          {/* Demographics: Sex & DOB */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isRTL ? 'الجنس *' : 'Sex / Gender *'}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSex('MALE')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                    sex === 'MALE'
                      ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {isRTL ? 'ذكر (Male)' : 'Male'}
                </button>
                <button
                  type="button"
                  onClick={() => setSex('FEMALE')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold border transition-colors ${
                    sex === 'FEMALE'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {isRTL ? 'أنثى (Female)' : 'Female'}
                </button>
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {isRTL ? 'تاريخ الميلاد' : 'Date of Birth'}
                </label>
                {agePreview && (
                  <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                    {agePreview}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
                />
              </div>
            </div>
          </div>

          {/* Contact Details */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isRTL ? 'رقم الهاتف' : 'Phone Number'}
              </label>
              <div className="relative">
                <input
                  type="tel"
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+20 100 000 0000"
                  className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isRTL ? 'الطبيب المعالج / المحول' : 'Referring Physician / Clinic'}
              </label>
              <input
                type="text"
                value={referringPhysician}
                onChange={(e) => setReferringPhysician(e.target.value)}
                placeholder="مثال: اتقان ناهيا أو د. أحمد حسن"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
              />
            </div>
          </div>

          {/* Address & Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {isRTL ? 'العنوان' : 'Address'}
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={isRTL ? 'المدينة، المنطقة، الشارع' : 'City, District, Street'}
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {isRTL ? 'ملاحظات سريرية أو تشخيصية' : 'Clinical Notes'}
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isRTL ? 'أي ملاحظات طبية خاصة بالمريض...' : 'Any medical history or specific patient instructions...'}
              className="w-full px-3.5 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 text-sm bg-white"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg transition-colors cursor-pointer"
            >
              {isRTL ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-semibold rounded-lg shadow-sm shadow-indigo-200 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  <span>{isRTL ? 'جاري الحفظ...' : 'Saving...'}</span>
                </>
              ) : (
                <span>{isRTL ? 'حفظ وتأكيد المريض' : 'Create Patient'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
export default PatientCreateModal;
