import React, { useState, useEffect } from'react';
import { Layout } from'../components/Layout/Layout';
import { Card } from'../components/common/Card';
import { Button } from'../components/common/Button';
import { useAuth } from'../context/AuthContext';
import { useDocumentTitle } from'../hooks/useDocumentTitle';
import toast from'react-hot-toast';
import { inventoryService } from'../services/inventory';
import { InventoryItem, CreateInventoryItemRequest } from'../types/inventory';
import { useTranslation } from'../i18n';

export const Inventory = () => {
 const { t } = useTranslation();
 useDocumentTitle({ module:'Inventory'});
 const { user } = useAuth();
 
 const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
   if (type === 'success') toast.success(msg);
   else toast.error(msg);
 };
 
 const [items, setItems] = useState<InventoryItem[]>([]);
 const [loading, setLoading] = useState(true);
 const [isModalOpen, setIsModalOpen] = useState(false);
 const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

 // Form state
 const [formData, setFormData] = useState<CreateInventoryItemRequest>({
 name:'',
 batch_number:'',
 quantity: 0,
 reorder_level: 0,
 unit:'',
 expiration_date: Math.floor(Date.now() / 1000),
 location:''
 });

 const loadItems = async () => {
 try {
 const data = await inventoryService.list();
 setItems(data);
 } catch (err: any) {
 showToast(t('inventory.failedToLoad'),'error');
 } finally {
 setLoading(false);
 }
 };

 useEffect(() => {
 loadItems();
 }, []);

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 try {
 if (editingItem) {
 await inventoryService.update(editingItem.id, formData);
 showToast(t('inventory.itemUpdated'),'success');
 } else {
 await inventoryService.create(formData);
 showToast(t('inventory.itemCreated'),'success');
 }
 setIsModalOpen(false);
 loadItems();
 } catch (err: any) {
 showToast(err.message || t('inventory.failedToSave'),'error');
 }
 };

 const handleEdit = (item: InventoryItem) => {
 setEditingItem(item);
 setFormData({
 name: item.name,
 batch_number: item.batch_number,
 quantity: item.quantity,
 reorder_level: item.reorder_level,
 unit: item.unit,
 expiration_date: item.expiration_date,
 location: item.location
 });
 setIsModalOpen(true);
 };

 const handleDelete = async (id: number) => {
 if (!window.confirm(t('common.deleteConfirm'))) return;
 try {
 await inventoryService.delete(id);
 showToast(t('inventory.itemDeleted'),'success');
 loadItems();
 } catch (err: any) {
 showToast(t('inventory.failedToDelete'),'error');
 }
 };

 const openNewModal = () => {
 setEditingItem(null);
 setFormData({
 name:'',
 batch_number:'',
 quantity: 0,
 reorder_level: 0,
 unit:'',
 expiration_date: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60), // +30 days default
 location:''
 });
 setIsModalOpen(true);
 };

 if (loading) return <Layout><div className="p-8 text-center">{t('common.loading')}</div></Layout>;

 const now = Math.floor(Date.now() / 1000);

 return (
 <Layout>
 <div className="flex justify-between items-center mb-6">
 <h2 className="text-3xl font-bold text-gray-900">{t('inventory.title')}</h2>
 {(user?.role ==='ADMIN'|| user?.role ==='STAFF') && (
 <Button onClick={openNewModal}>{t('inventory.addNew')}</Button>
 )}
 </div>

 <Card noPadding>
 <div className="overflow-x-auto">
 <table className="min-w-full divide-y divide-gray-200">
 <thead className="bg-slate-50/80 border-b border-slate-200">
 <tr>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('inventory.itemName')}</th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('inventory.batchNumber')}</th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('inventory.location')}</th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('inventory.quantity')}</th>
 <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('common.status')}</th>
 <th className="px-6 py-3.5 text-end text-[11px] font-bold text-slate-500 uppercase tracking-wider">{t('common.actions')}</th>
 </tr>
 </thead>
 <tbody className="bg-white divide-y divide-slate-100">
 {items.map((item) => {
 const isLowStock = item.quantity <= item.reorder_level;
 const isExpired = item.expiration_date < now;
 const expiresSoon = !isExpired && (item.expiration_date - now < 14 * 24 * 60 * 60);

 return (
 <tr key={item.id} className={isLowStock || isExpired ?'bg-red-50': expiresSoon ?'bg-yellow-50':''}>
 <td className="px-6 py-4 whitespace-nowrap">
 <div className="text-sm font-medium text-gray-900">{item.name}</div>
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.batch_number}</td>
 <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.location}</td>
 <td className="px-6 py-4 whitespace-nowrap">
 <div className="text-sm font-bold text-gray-900">{item.quantity} {item.unit}</div>
 <div className="text-xs text-gray-500">{t('inventory.reorderAt')} {item.reorder_level}</div>
 </td>
 <td className="px-6 py-4 whitespace-nowrap">
 {isExpired ? (
 <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">{t('inventory.expired')}</span>
 ) : isLowStock ? (
 <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-orange-100 text-orange-800">{t('inventory.lowStock')}</span>
 ) : expiresSoon ? (
 <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">{t('inventory.expiresSoon')}</span>
 ) : (
 <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">{t('inventory.healthy')}</span>
 )}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
 {(user?.role ==='ADMIN'|| user?.role ==='STAFF') && (
 <div className="flex items-center gap-3">
 <button onClick={() => handleEdit(item)} className="text-indigo-600 hover:text-indigo-900">{t('common.edit')}</button>
 <button onClick={() => handleDelete(item.id)} className="text-red-600 hover:text-red-900">{t('common.delete')}</button>
 </div>
 )}
 </td>
 </tr>
 );
 })}
 {items.length === 0 && (
 <tr>
 <td colSpan={6} className="px-6 py-8 text-center text-gray-500">{t('inventory.noItems')}</td>
 </tr>
 )}
 </tbody>
 </table>
 </div>
 </Card>

 {/* Add/Edit Modal */}
 {isModalOpen && (
 <div className="fixed z-10 inset-0 overflow-y-auto"aria-labelledby="modal-title"role="dialog"aria-modal="true">
 <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
 <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"aria-hidden="true"onClick={() => setIsModalOpen(false)}></div>
 <span className="hidden sm:inline-block sm:align-middle sm:h-screen"aria-hidden="true">&#8203;</span>
 <div className="relative z-10 inline-block align-bottom bg-white rounded-lg text-start overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full">
 <form onSubmit={handleSubmit}>
 <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
 <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4"id="modal-title">
 {editingItem ? t('inventory.editItem') : t('inventory.addItem')}
 </h3>
 
 <div className="space-y-4">
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('inventory.itemName')}</label>
 <input type="text"required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"/>
 </div>
 <div className="grid grid-cols-2 gap-4">
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('inventory.batchNumber')}</label>
 <input type="text"required value={formData.batch_number} onChange={e => setFormData({...formData, batch_number: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"/>
 </div>
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('inventory.location')}</label>
 <input type="text"value={formData.location} onChange={e => setFormData({...formData, location: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"/>
 </div>
 </div>
 <div className="grid grid-cols-3 gap-4">
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('inventory.quantity')}</label>
 <input type="number"required min="0"value={formData.quantity} onChange={e => setFormData({...formData, quantity: parseInt(e.target.value) || 0})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"/>
 </div>
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('results.unit')}</label>
 <input type="text"required value={formData.unit} placeholder={t('inventory.egMlBoxes')} onChange={e => setFormData({...formData, unit: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"/>
 </div>
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('inventory.reorderLevel')}</label>
 <input type="number"required min="0"value={formData.reorder_level} onChange={e => setFormData({...formData, reorder_level: parseInt(e.target.value) || 0})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"/>
 </div>
 </div>
 <div>
 <label className="block text-sm font-medium text-gray-700">{t('inventory.expirationDate')}</label>
 <input 
 type="date"
 required 
 value={new Date(formData.expiration_date * 1000).toISOString().split('T')[0]} 
 onChange={e => setFormData({...formData, expiration_date: Math.floor(new Date(e.target.value).getTime() / 1000)})} 
 className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
 />
 </div>
 </div>
 </div>
 <div className="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse sm:gap-3">
 <Button type="submit"className="w-full inline-flex justify-center sm:w-auto">
 {t('common.save')}
 </Button>
 <Button type="button"variant="secondary"onClick={() => setIsModalOpen(false)} className="mt-3 w-full inline-flex justify-center sm:mt-0 sm:w-auto">
 {t('common.cancel')}
 </Button>
 </div>
 </form>
 </div>
 </div>
 </div>
 )}
 </Layout>
 );
};

export default Inventory;
