import { useState } from 'react';
import { Button } from './Button';
import { ErrorBanner } from './ErrorBanner';
import { visitsService } from '../../services/visits';
import type { Visit } from '../../types/visit';
import { useTranslation } from '../../i18n';
import { generateId } from '../../utils/generators';

interface VisitCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (visit: Visit) => void;
  patientId: number;
}

export const VisitCreateModal = ({ isOpen, onClose, onSuccess, patientId }: VisitCreateModalProps) => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState({
    physician: '',
    notes: ''
  });

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      // Typically a LIS visit ID might be auto-generated or use a specific format
      // For now we use a generator like VST-YYYYMMDD-XXXX
      const visit_id = generateId('VST');
      
      const newVisit: Omit<Visit, 'id' | 'created_at' | 'updated_at'> = {
        visit_id,
        patient_id: patientId,
        visit_date: Math.floor(Date.now() / 1000), // Now
        physician: formData.physician,
        notes: formData.notes
      };

      await visitsService.createVisit(newVisit);
      // We don't get the newly created object back in this simplistic API,
      // but we can mock it for the UI to append or we just refetch
      onSuccess(newVisit as Visit);
    } catch (err: any) {
      setError(err.message || 'Failed to create visit');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
      <div className="flex items-center justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:p-0">
        <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" aria-hidden="true" onClick={onClose}></div>

        <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>

        <div className="inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full">
          <form onSubmit={handleSubmit}>
            <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
              <div className="sm:flex sm:items-start">
                <div className="mt-3 text-center sm:mt-0 sm:text-start w-full">
                  <h3 className="text-lg leading-6 font-medium text-gray-900" id="modal-title">
                    New Visit
                  </h3>
                  
                  {error && <ErrorBanner message={error} className="mt-4" />}
                  
                  <div className="mt-4 space-y-4">
                    <div>
                      <label htmlFor="physician" className="block text-sm font-medium text-gray-700">
                        Physician
                      </label>
                      <input
                        type="text"
                        name="physician"
                        id="physician"
                        value={formData.physician}
                        onChange={handleChange}
                        className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                        placeholder="Referring physician name"
                      />
                    </div>

                    <div>
                      <label htmlFor="notes" className="block text-sm font-medium text-gray-700">
                        Clinical Notes
                      </label>
                      <textarea
                        name="notes"
                        id="notes"
                        rows={3}
                        value={formData.notes}
                        onChange={handleChange}
                        className="mt-1 block w-full border border-gray-300 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                        placeholder="Reason for visit, clinical presentation, etc."
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-gray-50 px-4 py-3 sm:px-6 flex justify-end gap-3 flex-row-reverse sm:flex-row">
              <Button type="submit" variant="primary" disabled={loading}>
                {loading ? 'Saving...' : 'Create Visit'}
              </Button>
              <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
                Cancel
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
