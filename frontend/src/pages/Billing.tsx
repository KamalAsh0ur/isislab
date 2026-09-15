import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { useTranslation } from '../i18n/useTranslation';
import { billingService } from '../services/billing';
import { Invoice, Payment, InvoiceStatus, PaymentMethod } from '../types/billing';
import { toast } from 'react-hot-toast';

// Basic Billing Page placeholder
export default function Billing() {
  const { t } = useTranslation();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);

  // In a real scenario we'd fetch all invoices or search by patient/visit.
  // We'll mock a generic fetch if we implement an API for "all invoices", 
  // but currently we only have `getInvoicesByVisit`. We'll just display a placeholder
  // for searching by Visit ID for now.
  const [visitId, setVisitId] = useState<string>('');

  const handleSearch = async () => {
    if (!visitId) return;
    setLoading(true);
    try {
      const data = await billingService.getInvoicesByVisit(parseInt(visitId, 10));
      setInvoices(data);
    } catch (err: any) {
      toast.error(t('billing.search_failed') || 'Failed to fetch invoices');
      setInvoices([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
        {t('billing.title') || 'Billing & Invoices'}
      </h1>

      <Card>
        <div className="p-6 pb-2">
          <h3 className="text-lg font-medium leading-6 text-gray-900">{t('billing.search_by_visit') || 'Search by Visit ID'}</h3>
        </div>
        <div className="p-6 pt-0">
          <div className="flex gap-4">
            <input
              type="text"
              value={visitId}
              onChange={(e) => setVisitId(e.target.value)}
              placeholder="e.g. 1"
              className="px-3 py-2 border rounded-md dark:bg-gray-800 dark:border-gray-700 dark:text-white"
            />
            <Button onClick={handleSearch}>{t('common.search')}</Button>
          </div>
        </div>
      </Card>

      <Card>
        <div className="p-6 pb-2">
          <h3 className="text-lg font-medium leading-6 text-gray-900">{t('billing.invoices') || 'Invoices'}</h3>
        </div>
        <div className="p-6 pt-0">
          {!loading && invoices.length === 0 ? (
            <p className="text-gray-500 dark:text-gray-400">
              {t('billing.no_invoices') || 'No invoices found.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      {t('billing.invoice_number') || 'Invoice #'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      {t('billing.status') || 'Status'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      {t('billing.net_total') || 'Total'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      {t('billing.paid') || 'Paid'}
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      {t('billing.balance') || 'Balance'}
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-200 dark:bg-gray-900 dark:divide-gray-700">
                  {invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {inv.invoice_number}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {inv.status}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {inv.net_total.toFixed(2)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {inv.paid.toFixed(2)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-white">
                        {inv.balance.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
