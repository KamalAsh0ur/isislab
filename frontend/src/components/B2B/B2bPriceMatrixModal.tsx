import React, { useState, useEffect } from 'react';
import { useTranslation } from '../../i18n';
import { X, Table, Plus, Trash2, Tag, Percent, DollarSign, Search, CheckCircle2 } from 'lucide-react';
import type { B2bClient, B2bPriceRule } from '../../types/b2b';
import { b2bService } from '../../services/b2b';
import { CatalogService } from '../../services/api/catalog';
import type { TestDefinition, TestProfile } from '../../types/catalog';

interface B2bPriceMatrixModalProps {
  isOpen: boolean;
  onClose: () => void;
  client: B2bClient;
}

export const B2bPriceMatrixModal: React.FC<B2bPriceMatrixModalProps> = ({
  isOpen,
  onClose,
  client,
}) => {
  const { t } = useTranslation();
  const [rules, setRules] = useState<B2bPriceRule[]>([]);
  const [tests, setTests] = useState<TestDefinition[]>([]);
  const [profiles, setProfiles] = useState<TestProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Add rule state
  const [itemType, setItemType] = useState<'TEST' | 'PROFILE'>('TEST');
  const [selectedItemId, setSelectedItemId] = useState<number>(0);
  const [customPrice, setCustomPrice] = useState<number>(0);
  const [commissionAmount, setCommissionAmount] = useState<number>(0);
  const [commissionPct, setCommissionPct] = useState<number>(client.default_commission_pct || 0);

  useEffect(() => {
    if (isOpen && client.id) {
      loadData();
    }
  }, [isOpen, client.id]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [rulesData, testsData, profilesData] = await Promise.all([
        b2bService.getPriceRules(client.id),
        CatalogService.listTestDefinitions().then(r => r.data || []),
        CatalogService.listTestProfiles().then(r => r.data || []),
      ]);
      setRules(rulesData);
      setTests(testsData);
      setProfiles(profilesData);
      if (testsData.length > 0) {
        setSelectedItemId(testsData[0].id);
        setCustomPrice(testsData[0].price || 0);
      }
    } catch (err) {
      console.error('Failed to load price rules or catalog:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleItemTypeChange = (type: 'TEST' | 'PROFILE') => {
    setItemType(type);
    if (type === 'TEST' && tests.length > 0) {
      setSelectedItemId(tests[0].id);
      setCustomPrice(tests[0].price || 0);
    } else if (type === 'PROFILE' && profiles.length > 0) {
      setSelectedItemId(profiles[0].id);
      setCustomPrice(profiles[0].price || 0);
    }
  };

  const handleItemSelect = (id: number) => {
    setSelectedItemId(id);
    if (itemType === 'TEST') {
      const found = tests.find(t => t.id === id);
      if (found) setCustomPrice(found.price || 0);
    } else {
      const found = profiles.find(p => p.id === id);
      if (found) setCustomPrice(found.price || 0);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemId || customPrice <= 0) return;

    try {
      await b2bService.setPriceRule(client.id, {
        b2b_client_id: client.id,
        item_type: itemType,
        item_id: selectedItemId,
        custom_price: customPrice,
        commission_amount: commissionAmount,
        commission_pct: commissionPct,
        is_active: true,
      });
      setSuccessMsg('Price rule saved successfully');
      setTimeout(() => setSuccessMsg(''), 3000);
      const updated = await b2bService.getPriceRules(client.id);
      setRules(updated);
    } catch (err) {
      console.error('Failed to save price rule:', err);
    }
  };

  const handleDeleteRule = async (ruleId?: number) => {
    if (!ruleId) return;
    try {
      await b2bService.deletePriceRule(client.id, ruleId);
      setRules(rules.filter(r => r.id !== ruleId));
    } catch (err) {
      console.error('Failed to delete price rule:', err);
    }
  };

  const getItemName = (type: string, id: number) => {
    if (type === 'TEST') {
      const found = tests.find(t => t.id === id);
      return found ? `${found.code} - ${found.name}` : `Test #${id}`;
    } else {
      const found = profiles.find(p => p.id === id);
      return found ? `${found.code} - ${found.name}` : `Profile #${id}`;
    }
  };

  const getCatalogPrice = (type: string, id: number) => {
    if (type === 'TEST') {
      const found = tests.find(t => t.id === id);
      return found?.price ?? 0;
    } else {
      const found = profiles.find(p => p.id === id);
      return found?.price ?? 0;
    }
  };

  if (!isOpen) return null;

  const filteredRules = rules.filter(r => {
    const name = getItemName(r.item_type, r.item_id).toLowerCase();
    return name.includes(searchTerm.toLowerCase());
  });

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <Table className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>{t('b2b.priceMatrix')}</span>
                <span className="text-sm font-semibold px-2.5 py-0.5 rounded-full bg-teal-100 dark:bg-teal-900/40 text-teal-800 dark:text-teal-300">
                  {client.client_code} · {client.name_ar}
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('b2b.discountPct')}: {client.default_discount_pct}% · {t('b2b.commissionPct')}: {client.default_commission_pct}%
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

        {/* Content Body */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1">
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              {successMsg}
            </div>
          )}

          {/* Add Price Rule Form */}
          <form onSubmit={handleAddRule} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-teal-600 dark:text-teal-400 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" /> {t('b2b.addRule')}
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t('b2b.type')}
                </label>
                <select
                  value={itemType}
                  onChange={(e) => handleItemTypeChange(e.target.value as 'TEST' | 'PROFILE')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-medium focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                >
                  <option value="TEST">Single Test</option>
                  <option value="PROFILE">Test Profile / Package</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {t('b2b.testName')}
                </label>
                <select
                  value={selectedItemId}
                  onChange={(e) => handleItemSelect(parseInt(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                >
                  {itemType === 'TEST' ? (
                    tests.map(test => (
                      <option key={test.id} value={test.id}>
                        {test.code} - {test.name} ({test.price ?? 0} EGP)
                      </option>
                    ))
                  ) : (
                    profiles.map(prof => (
                      <option key={prof.id} value={prof.id}>
                        {prof.code} - {prof.name} ({prof.price ?? 0} EGP)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  <span className="flex items-center gap-1"><Tag className="w-3 h-3 text-teal-500" /> {t('b2b.contractPrice')} (EGP)</span>
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={customPrice}
                  onChange={(e) => setCustomPrice(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                />
              </div>

              <div>
                <button
                  type="submit"
                  className="w-full px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs shadow-sm shadow-teal-600/20 transition flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {t('common.save')}
                </button>
              </div>
            </div>
          </form>

          {/* Rules Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="relative flex-1 max-w-xs">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={t('common.search')}
                  className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 outline-none"
                />
              </div>
              <span className="text-xs text-slate-500 font-medium">
                {rules.length} custom rules defined
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="px-4 py-3">{t('b2b.type')}</th>
                    <th className="px-4 py-3">{t('b2b.testName')}</th>
                    <th className="px-4 py-3">{t('b2b.catalogPrice')}</th>
                    <th className="px-4 py-3">{t('b2b.contractPrice')}</th>
                    <th className="px-4 py-3">{t('b2b.commission')}</th>
                    <th className="px-4 py-3 text-right">{t('b2b.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredRules.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        No custom price rules configured for this partner yet. Default discount of {client.default_discount_pct}% will apply.
                      </td>
                    </tr>
                  ) : (
                    filteredRules.map(rule => {
                      const stdPrice = getCatalogPrice(rule.item_type, rule.item_id);
                      const discountVal = stdPrice - rule.custom_price;
                      return (
                        <tr key={rule.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition">
                          <td className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                              rule.item_type === 'TEST' 
                                ? 'bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300' 
                                : 'bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300'
                            }`}>
                              {rule.item_type}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-900 dark:text-white">
                            {getItemName(rule.item_type, rule.item_id)}
                          </td>
                          <td className="px-4 py-3 text-slate-500 line-through">
                            {stdPrice.toFixed(2)} EGP
                          </td>
                          <td className="px-4 py-3 font-bold text-teal-600 dark:text-teal-400">
                            {rule.custom_price.toFixed(2)} EGP
                            {discountVal > 0 && (
                              <span className="ml-1.5 text-[10px] font-normal text-emerald-600 dark:text-emerald-400">
                                (-{discountVal.toFixed(0)} EGP)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-400">
                            {rule.commission_amount > 0 ? `${rule.commission_amount} EGP` : ''}
                            {rule.commission_pct > 0 ? ` (${rule.commission_pct}%)` : ''}
                            {rule.commission_amount === 0 && rule.commission_pct === 0 ? '-' : ''}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              onClick={() => handleDeleteRule(rule.id)}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                              title="Delete rule"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-6 py-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition"
          >
            {t('common.close') || 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default B2bPriceMatrixModal;
