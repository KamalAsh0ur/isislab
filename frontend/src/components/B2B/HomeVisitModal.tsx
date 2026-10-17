import React, { useState, useEffect } from 'react';
import { useTranslation } from '../../i18n';
import { X, Home, Calendar, Clock, MapPin, Phone, User, Stethoscope, DollarSign, FileText } from 'lucide-react';
import type { HomeVisitBooking, HomeVisitStatus } from '../../types/b2b';

interface HomeVisitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (visit: Partial<HomeVisitBooking>) => Promise<void>;
  visit?: HomeVisitBooking | null;
}

export const HomeVisitModal: React.FC<HomeVisitModalProps> = ({
  isOpen,
  onClose,
  onSave,
  visit,
}) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState<Partial<HomeVisitBooking>>({
    visit_code: '',
    patient_name: '',
    patient_phone: '',
    patient_address: '',
    landmark: '',
    scheduled_date: new Date().toISOString().split('T')[0],
    scheduled_time_slot: '09:00 - 12:00',
    requested_tests: '',
    assigned_phlebotomist: '',
    visit_fee: 100,
    status: 'PENDING',
    notes: '',
  });

  useEffect(() => {
    if (visit) {
      setFormData(visit);
    } else {
      setFormData({
        visit_code: 'HV-' + Math.floor(1000 + Math.random() * 9000),
        patient_name: '',
        patient_phone: '',
        patient_address: '',
        landmark: '',
        scheduled_date: new Date().toISOString().split('T')[0],
        scheduled_time_slot: '09:00 - 12:00',
        requested_tests: '',
        assigned_phlebotomist: '',
        visit_fee: 100,
        status: 'PENDING',
        notes: '',
      });
    }
  }, [visit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await onSave(formData);
      onClose();
    } catch (err) {
      console.error('Failed to save home visit:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <Home className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                {visit ? 'Edit Home Visit Booking' : t('b2b.bookVisit')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mobile Phlebotomy & Home Specimen Collection Scheduling
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><User className="w-3.5 h-3.5 text-slate-400" /> Patient Full Name *</span>
              </label>
              <input
                type="text"
                required
                value={formData.patient_name || ''}
                onChange={(e) => setFormData({ ...formData, patient_name: e.target.value })}
                placeholder="Patient Name"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><Phone className="w-3.5 h-3.5 text-slate-400" /> Phone Number *</span>
              </label>
              <input
                type="text"
                required
                value={formData.patient_phone || ''}
                onChange={(e) => setFormData({ ...formData, patient_phone: e.target.value })}
                placeholder="010XXXXXXXX"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><MapPin className="w-3.5 h-3.5 text-slate-400" /> Address *</span>
              </label>
              <input
                type="text"
                required
                value={formData.patient_address || ''}
                onChange={(e) => setFormData({ ...formData, patient_address: e.target.value })}
                placeholder="Building, Street, Floor, Apt, Area"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Landmark / Notes
              </label>
              <input
                type="text"
                value={formData.landmark || ''}
                onChange={(e) => setFormData({ ...formData, landmark: e.target.value })}
                placeholder="Near Mosque, Metro, etc."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><Calendar className="w-3.5 h-3.5 text-teal-500" /> {t('b2b.scheduledDate')} *</span>
              </label>
              <input
                type="date"
                required
                value={formData.scheduled_date || ''}
                onChange={(e) => setFormData({ ...formData, scheduled_date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-teal-500" /> {t('b2b.timeSlot')}</span>
              </label>
              <select
                value={formData.scheduled_time_slot || '09:00 - 12:00'}
                onChange={(e) => setFormData({ ...formData, scheduled_time_slot: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              >
                <option value="08:00 - 10:00">08:00 AM - 10:00 AM</option>
                <option value="10:00 - 12:00">10:00 AM - 12:00 PM</option>
                <option value="12:00 - 14:00">12:00 PM - 02:00 PM</option>
                <option value="14:00 - 16:00">02:00 PM - 04:00 PM</option>
                <option value="16:00 - 18:00">04:00 PM - 06:00 PM</option>
                <option value="18:00 - 20:00">06:00 PM - 08:00 PM</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><DollarSign className="w-3.5 h-3.5 text-emerald-500" /> {t('b2b.visitFee')} (EGP)</span>
              </label>
              <input
                type="number"
                min="0"
                step="10"
                value={formData.visit_fee ?? 100}
                onChange={(e) => setFormData({ ...formData, visit_fee: parseFloat(e.target.value) || 0 })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm font-bold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <span className="flex items-center gap-1.5"><Stethoscope className="w-3.5 h-3.5 text-teal-500" /> {t('b2b.phlebotomist')}</span>
              </label>
              <input
                type="text"
                value={formData.assigned_phlebotomist || ''}
                onChange={(e) => setFormData({ ...formData, assigned_phlebotomist: e.target.value })}
                placeholder="Nurse / Specialist Name"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {t('b2b.status')}
              </label>
              <select
                value={formData.status || 'PENDING'}
                onChange={(e) => setFormData({ ...formData, status: e.target.value as HomeVisitStatus })}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
              >
                <option value="PENDING">Pending Scheduling</option>
                <option value="DISPATCHED">Dispatched to Patient</option>
                <option value="COLLECTED">Sample Collected & Delivered</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Requested Tests / Analyses *
            </label>
            <textarea
              rows={2}
              required
              value={formData.requested_tests || ''}
              onChange={(e) => setFormData({ ...formData, requested_tests: e.target.value })}
              placeholder="e.g. CBC, Fasting Blood Sugar, Lipid Profile, Liver Function Tests"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {t('b2b.notes')}
            </label>
            <input
              type="text"
              value={formData.notes || ''}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Fasting instructions, elderly patient special care, etc."
              className="w-full px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs outline-none transition"
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium transition"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-medium text-sm shadow-sm shadow-teal-600/20 transition disabled:opacity-50"
            >
              {loading ? t('common.loading') : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default HomeVisitModal;
