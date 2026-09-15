export type InventoryItemStatus = 'ACTIVE' | 'INACTIVE' | 'DELETED' | 'UNKNOWN';

export interface InventoryItem {
  id: number;
  name: string;
  batch_number: string;
  quantity: number;
  reorder_level: number;
  unit: string;
  expiration_date: number;
  location: string;
  status: InventoryItemStatus;
}

export interface CreateInventoryItemRequest {
  name: string;
  batch_number: string;
  quantity: number;
  reorder_level: number;
  unit: string;
  expiration_date: number;
  location: string;
}

export type UpdateInventoryItemRequest = Partial<CreateInventoryItemRequest> & { status?: InventoryItemStatus };
