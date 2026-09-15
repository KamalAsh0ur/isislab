import React, { useState, useEffect } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useToast } from '../components/common/Toast';
import { inventoryService } from '../services/inventory';
import { InventoryItem, CreateInventoryItemRequest } from '../types/inventory';

export const Inventory = () => {
  useDocumentTitle({ module: 'Inventory' });
  const { user } = useAuth();
  const { showToast } = useToast();
  
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

  // Form state
  const [formData, setFormData] = useState<CreateInventoryItemRequest>({
    name: '',
    batch_number: '',
    quantity: 0,
    reorder_level: 0,
    unit: '',
    expiration_date: Math.floor(Date.now() / 1000),
    location: ''
  });

  const loadItems = async () => {
    try {
      const data = await inventoryService.list();
      setItems(data);
    } catch (err: any) {
      showToast('Failed to load inventory items', 'error');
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
        showToast('Item updated successfully', 'success');
      } else {
        await inventoryService.create(formData);
        showToast('Item created successfully', 'success');
      }
      setIsModalOpen(false);
      loadItems();
    } catch (err: any) {
      showToast(err.message || 'Failed to save item', 'error');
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
    if (!window.confirm('Are you sure you want to delete this item?')) return;
    try {
      await inventoryService.delete(id);
      showToast('Item deleted successfully', 'success');
      loadItems();
    } catch (err: any) {
      showToast('Failed to delete item', 'error');
    }
  };

  const openNewModal = () => {
    setEditingItem(null);
    setFormData({
      name: '',
      batch_number: '',
      quantity: 0,
      reorder_level: 0,
      unit: '',
      expiration_date: Math.floor(Date.now() / 1000) + (30 * 24 * 60 * 60), // +30 days default
      location: ''
    });
    setIsModalOpen(true);
  };

  if (loading) return <Layout><div className="p-8 text-center">Loading...</div></Layout>;

  const now = Math.floor(Date.now() / 1000);

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-3xl font-bold text-gray-900">Inventory Management</h2>
        {(user?.role === 'ADMIN' || user?.role === 'STAFF') && (
          <Button onClick={openNewModal}>Add New Item</Button>
        )}
      </div>

      <Card>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Item Name</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Batch #</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Location</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Quantity</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {items.map((item) => {
                const isLowStock = item.quantity <= item.reorder_level;
                const isExpired = item.expiration_date < now;
                const expiresSoon = !isExpired && (item.expiration_date - now < 14 * 24 * 60 * 60);

                return (
                  <tr key={item.id} className={isLowStock || isExpired ? 'bg-red-50' : expiresSoon ? 'bg-yellow-50' : ''}>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-medium text-gray-900">{item.name}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.batch_number}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{item.location}</td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="text-sm font-bold text-gray-900">{item.quantity} {item.unit}</div>
                      <div className="text-xs text-gray-500">Reorder at: {item.reorder_level}</div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {isExpired ? (
                        <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-red-100 text-red-800">Expired</span>
                      ) : isLowStock ? (
                        <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-orange-100 text-orange-800">Low Stock</span>
                      ) : expiresSoon ? (
                        <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">Expires Soon</span>
                      ) : (
                        <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-green-100 text-green-800">Healthy</span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      {(user?.role === 'ADMIN' || user?.role === 'STAFF') && (
                        <div className="flex space-x-3">
                          <button onClick={() => handleEdit(item)} className="text-indigo-600 hover:text-indigo-900">Edit</button>
                          <button onClick={() => handleDelete(item.id)} className="text-red-600 hover:text-red-900">Delete</button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-gray-500">No inventory items found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed z-10 inset-0 overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
          <div className="flex items-end justify-center min-h-screen pt-4 px-4 pb-20 text-center sm:block sm:p-0">
            <div className="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity" aria-hidden="true" onClick={() => setIsModalOpen(false)}></div>
            <span className="hidden sm:inline-block sm:align-middle sm:h-screen" aria-hidden="true">&#8203;</span>
            <div className="inline-block align-bottom bg-white rounded-lg text-left overflow-hidden shadow-xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg sm:w-full">
              <form onSubmit={handleSubmit}>
                <div className="bg-white px-4 pt-5 pb-4 sm:p-6 sm:pb-4">
                  <h3 className="text-lg leading-6 font-medium text-gray-900 mb-4" id="modal-title">
                    {editingItem ? 'Edit Inventory Item' : 'Add Inventory Item'}
                  </h3>
                  
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Item Name</label>
                      <input type="text" required value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Batch Number</label>
                        <input type="text" required value={formData.batch_number} onChange={e => setFormData({...formData, batch_number: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Location</label>
                        <input type="text" value={formData.location} onChange={e => setFormData({...formData, location: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500" />
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Quantity</label>
                        <input type="number" required min="0" value={formData.quantity} onChange={e => setFormData({...formData, quantity: parseInt(e.target.value) || 0})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Unit</label>
                        <input type="text" required value={formData.unit} placeholder="e.g. ml, boxes" onChange={e => setFormData({...formData, unit: e.target.value})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700">Reorder Level</label>
                        <input type="number" required min="0" value={formData.reorder_level} onChange={e => setFormData({...formData, reorder_level: parseInt(e.target.value) || 0})} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700">Expiration Date</label>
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
                <div className="bg-gray-50 px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse">
                  <Button type="submit" className="w-full inline-flex justify-center sm:ml-3 sm:w-auto">
                    Save
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setIsModalOpen(false)} className="mt-3 w-full inline-flex justify-center sm:mt-0 sm:ml-3 sm:w-auto">
                    Cancel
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
