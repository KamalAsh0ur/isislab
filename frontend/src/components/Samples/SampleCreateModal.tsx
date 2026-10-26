import { useTranslation } from '../../i18n';
import { useState, useCallback, useEffect, useMemo } from 'react';
import type { FormEvent } from 'react';
import { Input } from '../common/Input';
import { Button } from '../common/Button';
import { createSample, generateBarcode } from '../../services/samples';
import { createOrder } from '../../services/orders';
import { generateClientBarcode } from '../../utils/barcodeUtils';
import { BarcodePrinter } from './BarcodePrinter';
import { TestPicker } from '../Catalog/TestPicker';
import type { TestDefinition } from '../../types/catalog';
import type { Sample } from '../../types/sample';
import { SAMPLE_STATUSES } from '../../utils/constants';
import { useBarcode } from '../../hooks/useBarcode';
import { TubeColorPicker, STANDARD_TUBES, formatTubeInDescription, type TubeOption } from './TubeColorPicker';
import { getMandatoryTubeForTest } from '../../utils/isoTubeStandards';
import { FiAlertCircle, FiLayers } from 'react-icons/fi';

interface SampleCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (sample: Sample) => void;
}

export const SampleCreateModal = ({ isOpen, onClose, onSuccess }: SampleCreateModalProps) => {
  const { t } = useTranslation();

  const [formData, setFormData] = useState({
    sample_id: '',
    patient_id: '',
    patient_name: '',
    description: '',
    status: 'REGISTERED' as Sample['status'],
  });

  const [selectedTestIds, setSelectedTestIds] = useState<number[]>([]);
  const [selectedTests, setSelectedTests] = useState<TestDefinition[]>([]);
  const [selectedTube, setSelectedTube] = useState<TubeOption | null>(STANDARD_TUBES[0]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [showBarcodeScanner, setShowBarcodeScanner] = useState(false);
  const [createdSampleId, setCreatedSampleId] = useState<string | null>(null);

  // Analyze container requirements from selected tests
  const containerAnalysis = useMemo(() => {
    if (selectedTests.length === 0) {
      return { tubes: [], hasMultipleContainers: false, recommendedTube: STANDARD_TUBES[0] };
    }

    const tubeMap = new Map<string, TubeOption>();

    selectedTests.forEach(test => {
      const testName = test.name_en || test.test_code;
      const rule = getMandatoryTubeForTest(testName);
      if (rule.tube) {
        tubeMap.set(rule.tube.id, rule.tube);
      } else if (test.container) {
        // Find matching standard tube by name/container substring
        const cLow = test.container.toLowerCase();
        const found = STANDARD_TUBES.find(t => 
          cLow.includes(t.name.toLowerCase()) || 
          cLow.includes(t.color.toLowerCase())
        );
        if (found) {
          tubeMap.set(found.id, found);
        }
      }
    });

    const tubes = Array.from(tubeMap.values());
    const hasMultiple = tubes.length > 1;
    const recommended = tubes.length > 0 ? tubes[0] : STANDARD_TUBES[0];

    return {
      tubes,
      hasMultipleContainers: hasMultiple,
      recommendedTube: recommended
    };
  }, [selectedTests]);

  // Align tube color when tests are selected
  useEffect(() => {
    if (containerAnalysis.tubes.length === 1) {
      setSelectedTube(containerAnalysis.recommendedTube);
    }
  }, [containerAnalysis]);

  const handleChange = useCallback((field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handleGenerateBarcode = async () => {
    try {
      const code = await generateBarcode();
      handleChange('sample_id', code);
    } catch (err) {
      console.warn('Backend barcode generation failed, using client fallback', err);
      handleChange('sample_id', generateClientBarcode());
    }
  };

  const handleBarcodeDetected = useCallback((code: string) => {
    handleChange('sample_id', code);
    setShowBarcodeScanner(false);
  }, [handleChange]);

  const { isSupported: barcodeSupported, isScanning, error: barcodeError, videoRef, startScan, stopScan } = useBarcode({
    onDetected: handleBarcodeDetected,
  });

  useEffect(() => {
    if (!isOpen) {
      setFormData({ sample_id: '', patient_id: '', patient_name: '', description: '', status: 'REGISTERED' });
      setSelectedTestIds([]);
      setSelectedTests([]);
      setSelectedTube(STANDARD_TUBES[0]);
      setError('');
      setShowBarcodeScanner(false);
      setCreatedSampleId(null);
      stopScan();
    }
  }, [isOpen, stopScan]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Build detailed description including selected tests summary
      let finalDescription = formData.description;
      if (selectedTests.length > 0) {
        const testSummary = selectedTests.map(t => `${t.test_code} (${t.name_en || t.name_ar})`).join(', ');
        finalDescription = finalDescription 
          ? `${finalDescription} | Tests: ${testSummary}`
          : `Tests: ${testSummary}`;
      }

      const newSample = await createSample({
        ...formData,
        description: formatTubeInDescription(finalDescription, selectedTube),
      });

      // Automatically create clinical orders for each assigned test with price snapshots
      if (selectedTests.length > 0) {
        for (const test of selectedTests) {
          try {
            await createOrder({
              order_id: generateClientBarcode(),
              sample_id: newSample.sample_id,
              test_type: test.name_en || test.test_code,
              test_definition_id: test.id,
              price: test.price !== undefined ? test.price : 0,
              priority: 'NORMAL',
              status: 'REQUESTED'
            });
          } catch (orderErr) {
            console.warn('[SampleCreate] Error creating individual order for test', test.test_code, orderErr);
          }
        }
      }

      // Store created ID to show printer
      setCreatedSampleId(newSample.sample_id);

      // Call success callback
      if (onSuccess) {
        onSuccess(newSample);
      }
    } catch (err: unknown) {
      console.error('[SampleCreate] Error creating sample:', err);
      let errorMessage = 'Failed to create sample. Please try again.';

      if (err && typeof err === 'object' && 'response' in err) {
        const r = err as { response?: { data?: { error?: { message?: string } } } };
        errorMessage = r.response?.data?.error?.message ?? errorMessage;
      } else if (err instanceof Error) {
        errorMessage = err.message;
      }

      setError(errorMessage);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50 animate-backdrop">
      <div className="bg-white rounded-xl shadow-xl max-w-3xl w-full max-h-[92vh] overflow-y-auto animate-snap-in">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-900">{t('samples.createNew')}</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors"
              aria-label={t('orders.closeModal')}
            >
              <svg
                className="w-6 h-6"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>
          </div>

          {createdSampleId ? (
            <BarcodePrinter 
              sampleId={createdSampleId} 
              patientName={formData.patient_name} 
              patientId={formData.patient_id}
              tubeType={selectedTube?.name}
              tubeColor={selectedTube?.color}
              department={selectedTube?.department}
              onClose={() => {
                setCreatedSampleId(null);
                setFormData({
                  sample_id: '',
                  patient_id: '',
                  patient_name: '',
                  description: '',
                  status: 'REGISTERED',
                });
                setSelectedTestIds([]);
                setSelectedTests([]);
                onClose();
              }} 
            />
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {error && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-4">
                  <p className="text-red-800 text-sm">{error}</p>
                </div>
              )}

              {/* Sample & Patient Demographics */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Sample ID *</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={t('samples.egSample')}
                      value={formData.sample_id}
                      onChange={(e) => handleChange('sample_id', e.target.value)}
                      required
                      autoFocus
                      className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                    />
                    {barcodeSupported && (
                      <button
                        type="button"
                        title={t('samples.scanBarcodeTooltip')}
                        onClick={() => { setShowBarcodeScanner(true); startScan(); }}
                        className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-gray-600"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z" />
                        </svg>
                      </button>
                    )}
                    <button
                      type="button"
                      title={t('samples.generateBarcodeTooltip')}
                      onClick={handleGenerateBarcode}
                      className="px-3 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors text-gray-600 font-mono text-sm"
                    >
                      Gen
                    </button>
                  </div>
                </div>

                <Input
                  type="text"
                  label={t('samples.patientId')}
                  placeholder={t('samples.egP12345')}
                  value={formData.patient_id}
                  onChange={(e) => handleChange('patient_id', e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  type="text"
                  label={t('samples.patientName')}
                  placeholder={t('samples.enterPatientName')}
                  value={formData.patient_name}
                  onChange={(e) => handleChange('patient_name', e.target.value)}
                  required
                />

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Status *
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => handleChange('status', e.target.value as Sample['status'])}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  >
                    <option value="REGISTERED">{SAMPLE_STATUSES.REGISTERED}</option>
                  </select>
                </div>
              </div>

              {/* Multi-Test Assignment Section with TestPicker */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-sm font-semibold text-gray-800 flex items-center gap-1.5">
                    <FiLayers className="text-blue-600" />
                    <span>Select Laboratory Tests from Catalog</span>
                  </label>
                  <span className="text-xs text-gray-500">
                    {selectedTestIds.length > 0 ? `${selectedTestIds.length} tests chosen` : 'Optional / Multi-test selection'}
                  </span>
                </div>

                <TestPicker
                  selectedTestIds={selectedTestIds}
                  onSelectionChange={setSelectedTestIds}
                  onSelectedTestsChange={setSelectedTests}
                />
              </div>

              {/* Specimen Container Compatibility Notice */}
              {containerAnalysis.hasMultipleContainers && (
                <div className="flex items-start gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs">
                  <FiAlertCircle className="w-5 h-5 flex-shrink-0 text-amber-600 mt-0.5" />
                  <div>
                    <span className="font-semibold block mb-0.5">Multi-Container Specimen Notice:</span>
                    The selected tests require multiple different collection containers:
                    <span className="font-medium text-amber-950 block mt-1">
                      {containerAnalysis.tubes.map(t => `${t.name} (${t.color})`).join(' + ')}
                    </span>
                    Ensure appropriate tubes are drawn for each analytical discipline.
                  </div>
                </div>
              )}

              {/* Tube Color & Specimen Container Specification */}
              <TubeColorPicker
                selectedColor={selectedTube?.color}
                onSelectTube={(tube) => setSelectedTube(tube)}
                testName={selectedTests.length > 0 ? selectedTests.map(t => t.name_en || t.test_code).join(', ') : 'General Specimen'}
              />

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {t('common.description')}
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => handleChange('description', e.target.value)}
                  placeholder={t('samples.enterSampleDesc')}
                  rows={3}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none text-sm"
                />
              </div>

              {showBarcodeScanner && (
                <div className="fixed inset-0 bg-black/75 z-60 flex flex-col items-center justify-center p-4">
                  <div className="bg-black rounded-lg overflow-hidden w-full max-w-sm">
                    <div className="p-4 flex justify-between items-center bg-gray-900">
                      <span className="text-white text-sm font-medium">{t('samples.barcodeScan')}</span>
                      <button
                        type="button"
                        onClick={() => { stopScan(); setShowBarcodeScanner(false); }}
                        className="text-gray-400 hover:text-white"
                      >
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                    <video ref={videoRef} className="w-full" playsInline muted />
                    {barcodeError && <p className="p-3 text-red-400 text-xs">{barcodeError}</p>}
                    {isScanning && <p className="p-3 text-green-400 text-xs text-center">{t('samples.scanning')}</p>}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                <Button type="button" variant="secondary" onClick={onClose} disabled={loading}>
                  {t('common.cancel')}
                </Button>
                <Button 
                  type="submit" 
                  variant="primary" 
                  disabled={!formData.sample_id || !formData.patient_id || !formData.patient_name || loading}
                >
                  {loading ? 'Creating...' : t('samples.createSample')}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default SampleCreateModal;
