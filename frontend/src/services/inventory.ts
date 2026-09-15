import api from './api';
import { InventoryItem, CreateInventoryItemRequest, UpdateInventoryItemRequest } from '../types/inventory';

export const inventoryService = {
  list: async (): Promise<InventoryItem[]> => {
    const { data } = await api.get<{ data: InventoryItem[] }>('/inventory');
    return data.data;
  },

  create: async (item: CreateInventoryItemRequest): Promise<void> => {
    const payload = {
      ...item,
      quantity: item.quantity.toString(),
      reorder_level: item.reorder_level.toString(),
      expiration_date: item.expiration_date.toString()
    };
    await api.post('/inventory', payload);
  },

  update: async (id: number, item: UpdateInventoryItemRequest): Promise<void> => {
    const payload: Record<string, string> = {};
    if (item.name) payload.name = item.name;
    if (item.batch_number) payload.batch_number = item.batch_number;
    if (item.quantity !== undefined) payload.quantity = item.quantity.toString();
    if (item.reorder_level !== undefined) payload.reorder_level = item.reorder_level.toString();
    if (item.unit) payload.unit = item.unit;
    if (item.expiration_date !== undefined) payload.expiration_date = item.expiration_date.toString();
    if (item.location) payload.location = item.location;
    if (item.status) payload.status = item.status;
    
    await api.put(`/inventory/${id}`, payload);
  },

  delete: async (id: number): Promise<void> => {
    await api.delete(`/inventory/${id}`);
  }
};
