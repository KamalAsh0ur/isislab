import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { StatusBadge } from '../components/common/StatusBadge';
import { DetailModal } from '../components/common/DetailModal';
import { DeleteConfirmDialog } from '../components/common/DeleteConfirmDialog';
import { ResultCreateModal } from '../components/Results/ResultCreateModal';
import { ResultEditModal } from '../components/Results/ResultEditModal';
import { ResultEntryGrid } from '../components/Results/ResultEntryGrid';
import { getResults, deleteResult, updateResult, reviewResult, validateResult, releaseResult, correctResult } from '../services/results';
import type { TestResult } from '../types/result';
import { RESULT_STATUSES, RESULT_FLAGS } from '../utils/constants';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useAuth } from '../context/AuthContext';
import { useEntityList } from '../hooks/useEntityList';
import { useToast } from '../hooks/useToast';
import { useListParams } from '../hooks/useListParams';

export const Results = () => {
  useDocumentTitle({ module: 'Test Results' });
  const { user } = useAuth();
  const toast = useToast();
  const canWrite = user?.role === 'ADMIN' || user?.role === 'OPERATOR';
  const { get, page: currentPage, setParam, setPage } = useListParams();
  const searchQuery = get('q');
  const selectedStatus = get('status');
  const selectedFlag = get('flag');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedResult, setSelectedResult] = useState<TestResult | null>(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [resultToDelete, setResultToDelete] = useState<TestResult | null>(null);
  const [detailResult, setDetailResult] = useState<TestResult | null>(null);
  const [isEntryMode, setIsEntryMode] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [correctionTarget, setCorrectionTarget] = useState<TestResult | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionValue, setCorrectionValue] = useState('');
  const [transitioning, setTransitioning] = useState<string | null>(null);
  const itemsPerPage = 20;

  const { data: results, total: totalResults, loading, error, refetch } = useEntityList(
    () =>
      getResults({
        status: selectedStatus || undefined,
        flag: selectedFlag || undefined,
        limit: itemsPerPage,
        offset: (currentPage - 1) * itemsPerPage,
      }).then((r) => ({ data: r.results, total: r.total })),
    [selectedStatus, selectedFlag, currentPage]
  );

  const displayedResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return results;
    return results.filter(
      (r) =>
        r.result_id.toLowerCase().includes(q) ||
        r.order_id.toLowerCase().includes(q) ||
        (r.test_parameter || '').toLowerCase().includes(q)
    );
  }, [results, searchQuery]);

  const totalPages = Math.ceil(totalResults / itemsPerPage);

  const handlePageChange = (page: number) => {
    setPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleCreateSuccess = (newResult: TestResult) => {
    toast.success(`Result ${newResult.result_id} created`);
    refetch();
  };

  const handleEditClick = (result: TestResult) => {
    setSelectedResult(result);
    setIsEditModalOpen(true);
  };

  const handleEditSuccess = (updatedResult: TestResult) => {
    toast.success(`Result ${updatedResult.result_id} updated`);
    refetch();
  };

  const handleDeleteClick = (result: TestResult) => {
    setResultToDelete(result);
    setIsDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!resultToDelete) return;
    await deleteResult(resultToDelete.result_id);
    toast.success(`Result ${resultToDelete.result_id} rejected`);
    refetch();
  };

  // ---------------------------------------------------------------------------
  // Lifecycle transition handlers
  // ---------------------------------------------------------------------------
  const handleReview = async (result: TestResult) => {
    setTransitioning(result.result_id);
    try {
      await reviewResult(result.result_id);
      toast.success(`Result ${result.result_id} reviewed ✓`);
      refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Review failed';
      toast.error(msg);
    } finally {
      setTransitioning(null);
    }
  };

  const handleValidate = async (result: TestResult) => {
    setTransitioning(result.result_id);
    try {
      await validateResult(result.result_id);
      toast.success(`Result ${result.result_id} validated ✓`);
      refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Validation failed';
      toast.error(msg);
    } finally {
      setTransitioning(null);
    }
  };

  const handleRelease = async (result: TestResult) => {
    setTransitioning(result.result_id);
    try {
      await releaseResult(result.result_id);
      toast.success(`Result ${result.result_id} released ✓`);
      refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Release failed';
      toast.error(msg);
    } finally {
      setTransitioning(null);
    }
  };

  const openCorrection = (result: TestResult) => {
    setCorrectionTarget(result);
    setCorrectionReason('');
    setCorrectionValue(result.value);
    setIsCorrectionOpen(true);
  };

  const handleCorrectionSubmit = async () => {
    if (!correctionTarget || !correctionReason.trim()) {
      toast.error('A reason is required for correction');
      return;
    }
    setTransitioning(correctionTarget.result_id);
    try {
      await correctResult(correctionTarget.result_id, {
        value: correctionValue,
        reason: correctionReason,
      });
      toast.success(`Correction applied to ${correctionTarget.result_id}`);
      setIsCorrectionOpen(false);
      refetch();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Correction failed';
      toast.error(msg);
    } finally {
      setTransitioning(null);
    }
  };

  /** Which lifecycle action button to show for a result */
  const getLifecycleAction = (result: TestResult) => {
    if (result.status === 'ENTERED') return 'review';
    if (result.status === 'REVIEWED') return 'validate';
    if (result.status === 'VALIDATED') return 'release';
    if (result.status === 'RELEASED') return 'correct';
    return null;
  };

  const statusBadgeColor = (status: string) => {
    switch (status) {
      case 'PENDING': return 'bg-yellow-50 text-yellow-800 border-yellow-200';
      case 'ENTERED': return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'REVIEWED': return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'VALIDATED': return 'bg-green-50 text-green-700 border-green-200';
      case 'RELEASED': return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'REJECTED': return 'bg-red-50 text-red-700 border-red-200';
      default: return 'bg-gray-100 text-gray-600 border-gray-300';
    }
  };

  const formatDate = (ts: number) => {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleString();
  };

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <h2 className="text-3xl font-bold text-gray-900">Test Results</h2>
          <div className="flex gap-2">
            {canWrite && (
              <Button onClick={() => setIsEntryMode(!isEntryMode)} variant="secondary">
                <span className="flex items-center gap-2">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                  </svg>
                  {isEntryMode ? 'List View' : 'Grid Entry Mode'}
                </span>
              </Button>
            )}
            {canWrite && (
              <Button onClick={() => setIsCreateModalOpen(true)}>
                <span className="flex items-center gap-2">
                  <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M12 4v16m8-8H4"></path>
                  </svg>
                  Create Result
                </span>
              </Button>
            )}
          </div>
        </div>

        <Card>
          <div className="p-6">
            <div className="flex gap-4 mb-6">
              <div className="flex-1">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Filter by Status
                </label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setParam('status', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0055FF] focus:border-transparent"
                >
                  <option value="">All Statuses</option>
                  {Object.entries(RESULT_STATUSES).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex-1">
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Filter by Flag
                </label>
                <select
                  value={selectedFlag}
                  onChange={(e) => setParam('flag', e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-[#0055FF] focus:border-transparent"
                >
                  <option value="">All Flags</option>
                  {Object.entries(RESULT_FLAGS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <ErrorBanner message={error || null} onRetry={error ? refetch : undefined} />

            {loading ? (
              <div role="status" aria-live="polite" className="flex items-center justify-center py-12">
                <div className="text-center">
                  <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
                  <p className="mt-4 text-gray-600">Loading results...</p>
                </div>
              </div>
            ) : displayedResults.length === 0 ? (
              <div className="text-center py-12">
                <p className="text-gray-500 text-lg">No results found</p>
              </div>
            ) : isEntryMode ? (
              <ResultEntryGrid
                results={displayedResults}
                isLoading={loading}
                onSave={async (resultId, value, comment) => {
                  await updateResult(resultId, { value, comment });
                  refetch();
                }}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full">
                  <thead className="bg-[#F4F5F7]">
                    <tr>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Result ID</th>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Order ID</th>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Test</th>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Value</th>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Reference</th>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Flag</th>
                      <th className="px-6 py-3 text-left text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Status</th>
                      <th className="px-6 py-3 text-right text-[10px] font-bold text-[#5E6C84] uppercase tracking-wider border-b border-[#E2E8F0]">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {displayedResults.map((result, idx) => {
                      const action = getLifecycleAction(result);
                      const isTransitioning = transitioning === result.result_id;
                      return (
                      <tr key={result.id} className={`hover:bg-[#F4F5F7] transition-colors duration-100 ${idx % 2 === 1 ? 'bg-[#FAFBFC]' : ''}`}>
                        <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono font-bold text-[#1A1C20] border-b border-[#E2E8F0]">
                          {result.result_id}
                        </td>
                        <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono border-b border-[#E2E8F0]">
                          <Link
                            to={`/orders?q=${encodeURIComponent(result.order_id)}`}
                            className="text-[#0055FF] hover:underline"
                            title={`View order ${result.order_id}`}
                          >
                            {result.order_id}
                          </Link>
                        </td>
                        <td className="px-6 py-2.5 whitespace-nowrap text-sm font-medium text-[#1A1C20] border-b border-[#E2E8F0]">
                          {result.test_parameter || result.test_definition_id}
                        </td>
                        <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono text-[#1A1C20] border-b border-[#E2E8F0]">
                          {result.value} {result.unit}
                        </td>
                        <td className="px-6 py-2.5 whitespace-nowrap text-sm font-mono text-[#5E6C84] border-b border-[#E2E8F0]">
                          {result.reference_range || `${result.reference_low} - ${result.reference_high}`}
                        </td>
                        <td className="px-6 py-2.5 whitespace-nowrap border-b border-[#E2E8F0]">
                          <StatusBadge colorClass={
                            result.flag === 'CRITICAL' ? 'bg-red-50 text-red-700 border-red-200' :
                            result.flag === 'HIGH' ? 'bg-orange-50 text-orange-700 border-orange-200' :
                            result.flag === 'LOW' ? 'bg-yellow-50 text-yellow-800 border-yellow-200' :
                            result.flag === 'UNDEFINED' ? 'bg-gray-100 text-gray-600 border-gray-300' :
                            'bg-green-50 text-green-700 border-green-200'
                          }>
                            {RESULT_FLAGS[result.flag]}
                          </StatusBadge>
                        </td>
                        <td className="px-6 py-2.5 whitespace-nowrap border-b border-[#E2E8F0]">
                          <StatusBadge colorClass={statusBadgeColor(result.status)}>
                            {RESULT_STATUSES[result.status] || result.status}
                          </StatusBadge>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium border-b border-[#E2E8F0]">
                          <div className="flex items-center justify-end gap-1">
                            {/* View */}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDetailResult(result)}
                              title="View result details"
                            >
                              <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                            </Button>

                            {/* Lifecycle action button */}
                            {canWrite && action === 'review' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleReview(result)}
                                disabled={isTransitioning}
                                title="Review this result"
                                className="!bg-indigo-50 !text-indigo-700 !border-indigo-200 hover:!bg-indigo-100"
                              >
                                {isTransitioning ? '…' : '✓ Review'}
                              </Button>
                            )}
                            {canWrite && action === 'validate' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleValidate(result)}
                                disabled={isTransitioning}
                                title="Validate this result"
                                className="!bg-green-50 !text-green-700 !border-green-200 hover:!bg-green-100"
                              >
                                {isTransitioning ? '…' : '✓ Validate'}
                              </Button>
                            )}
                            {canWrite && action === 'release' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleRelease(result)}
                                disabled={isTransitioning}
                                title="Release this result"
                                className="!bg-emerald-50 !text-emerald-800 !border-emerald-200 hover:!bg-emerald-100"
                              >
                                {isTransitioning ? '…' : '↗ Release'}
                              </Button>
                            )}
                            {canWrite && action === 'correct' && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => openCorrection(result)}
                                title="Post-release correction (ISO 15189 5.9.3)"
                                className="!bg-amber-50 !text-amber-800 !border-amber-200 hover:!bg-amber-100"
                              >
                                ✎ Correct
                              </Button>
                            )}

                            {/* Edit (only pre-release) */}
                            {canWrite && !['VALIDATED', 'RELEASED', 'REJECTED'].includes(result.status) && (
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleEditClick(result)}
                              >
                                <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                  <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path>
                                </svg>
                              </Button>
                            )}

                            {/* Delete (only pre-validation) */}
                            {canWrite && !['VALIDATED', 'RELEASED', 'REJECTED'].includes(result.status) && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteClick(result)}
                                title="Delete result"
                              >
                                <svg className="w-4 h-4 text-red-500" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                  <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                                </svg>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-gray-200 bg-white px-4 py-3 sm:px-6 mt-6">
                <div>
                  <p className="text-sm text-gray-700">
                    Showing <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to{' '}
                    <span className="font-medium">{Math.min(currentPage * itemsPerPage, totalResults)}</span> of{' '}
                    <span className="font-medium">{totalResults}</span> results
                  </p>
                </div>
                <div>
                  <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm">
                    <button
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      className="relative inline-flex items-center rounded-l-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Previous
                    </button>
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let pageNum;
                      if (totalPages <= 5) { pageNum = i + 1; }
                      else if (currentPage <= 3) { pageNum = i + 1; }
                      else if (currentPage >= totalPages - 2) { pageNum = totalPages - 4 + i; }
                      else { pageNum = currentPage - 2 + i; }
                      return (
                        <button key={pageNum} onClick={() => handlePageChange(pageNum)}
                          className={`relative inline-flex items-center px-4 py-2 text-sm font-semibold ${
                            currentPage === pageNum ? 'z-10 bg-blue-600 text-white' : 'text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50'
                          }`}
                        >{pageNum}</button>
                      );
                    })}
                    <button
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      className="relative inline-flex items-center rounded-r-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Next
                    </button>
                  </nav>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>

      <ResultCreateModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onSuccess={handleCreateSuccess}
      />

      <ResultEditModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedResult(null);
        }}
        result={selectedResult}
        onSuccess={handleEditSuccess}
      />

      <DeleteConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => {
          setIsDeleteDialogOpen(false);
          setResultToDelete(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Reject Test Result"
        message="Reject this test result?"
        itemName={resultToDelete?.result_id}
        confirmText="Reject"
        outcomeNote="The result is marked REJECTED (soft-delete). Its audit history is retained."
      />

      {/* Correction Dialog */}
      {isCorrectionOpen && correctionTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-lg mx-4 p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-2">
              Post-Release Correction
            </h3>
            <p className="text-sm text-gray-600 mb-4">
              Correcting result <span className="font-mono font-bold">{correctionTarget.result_id}</span>.
              The result will be reset to <strong>ENTERED</strong> and must go through the full
              Review → Validate → Release cycle again.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  New Value
                </label>
                <input
                  type="text"
                  value={correctionValue}
                  onChange={(e) => setCorrectionValue(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Reason for Correction <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  rows={3}
                  placeholder="ISO 15189 5.9.3 requires a documented reason..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <Button
                variant="secondary"
                onClick={() => setIsCorrectionOpen(false)}
              >
                Cancel
              </Button>
              <Button
                onClick={handleCorrectionSubmit}
                disabled={!correctionReason.trim() || transitioning === correctionTarget.result_id}
                className="!bg-amber-600 hover:!bg-amber-700 !text-white"
              >
                {transitioning === correctionTarget.result_id ? 'Applying...' : 'Apply Correction'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <DetailModal
        isOpen={detailResult !== null}
        onClose={() => setDetailResult(null)}
        title={`Result ${detailResult?.result_id ?? ''}`}
        fields={detailResult ? [
          { label: 'Result ID', value: detailResult.result_id, mono: true },
          { label: 'Order ID', value: detailResult.order_id, mono: true },
          { label: 'Test', value: detailResult.test_parameter || String(detailResult.test_definition_id) },
          { label: 'Value', value: `${detailResult.value}${detailResult.unit ? ' ' + detailResult.unit : ''}`, mono: true },
          { label: 'Reference Range', value: detailResult.reference_range || `${detailResult.reference_low} – ${detailResult.reference_high}`, mono: true },
          { label: 'Flag', value: detailResult.flag },
          { label: 'Status', value: detailResult.status },
          { label: 'Measured By', value: detailResult.measured_by },
          { label: 'Measured Date', value: formatDate(detailResult.measured_date) },
          { label: 'Reviewed By', value: detailResult.reviewed_by || '—' },
          { label: 'Reviewed Date', value: formatDate(detailResult.reviewed_date) },
          { label: 'Validated By', value: detailResult.validated_by || '—' },
          { label: 'Validated Date', value: formatDate(detailResult.validated_date) },
          { label: 'Released By', value: detailResult.released_by || '—' },
          { label: 'Released Date', value: formatDate(detailResult.released_date) },
          { label: 'Comment', value: detailResult.comment },
        ] : []}
      />
    </Layout>
  );
};

export default Results;
