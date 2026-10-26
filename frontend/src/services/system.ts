import api from './api';

export interface DataDirInfo {
  root_path: string;
  database_path: string;
  files_path: string;
  config_path: string;
  audit_path: string;
  backup_path: string;
  free_disk_space_mb: number;
  has_manifest: boolean;
  lab_name: string;
  lab_id: string;
  schema_version: number;
  app_version: string;
}

export interface BackupItem {
  id: string;
  filename: string;
  full_path: string;
  timestamp: string;
  size_bytes: number;
  checksum_sha256: string;
  checksumSha256?: string;
  verified: boolean;
  reason: string;
  lab_name: string;
  schema_version: number;
  app_version: string;
}

export const getDataDirInfo = async (): Promise<DataDirInfo> => {
  const response = await api.get('/system/data-dir');
  return response.data.data;
};

export const checkDatabaseIntegrity = async (): Promise<{ healthy: boolean; message: string; database_path: string }> => {
  const response = await api.get('/system/integrity');
  return response.data.data;
};

export const listBackups = async (path?: string): Promise<{ backups: BackupItem[]; backup_dir: string }> => {
  const url = path ? `/system/backups?path=${encodeURIComponent(path)}` : '/system/backups';
  const response = await api.get(url);
  return response.data.data;
};

export const createOfflineBackup = async (reason = 'manual', targetDir?: string): Promise<BackupItem> => {
  const response = await api.post('/system/backup', { reason, target_dir: targetDir }, {
    timeout: 300000, // 5 minutes
  });
  return response.data.data.backup;
};

export const verifyBackupIntegrity = async (filePath: string, checksumSha256?: string): Promise<{ verified: boolean; message: string }> => {
  const response = await api.post('/system/backup/verify', { file_path: filePath, checksum_sha256: checksumSha256 }, {
    timeout: 120000, // 2 minutes
  });
  return response.data.data;
};

export const restoreFromBackupPath = async (filePath: string): Promise<{ status: string; message: string }> => {
  const response = await api.post('/system/restore', { path: filePath }, {
    timeout: 600000, // 10 minutes
  });
  return response.data.data;
};

export const deleteBackup = async (id: string): Promise<{ status: string }> => {
  const response = await api.delete(`/system/backups/${encodeURIComponent(id)}`);
  return response.data.data;
};

export const downloadBackup = async (): Promise<void> => {
  const response = await api.get('/system/backup', {
    responseType: 'blob'
  });
  
  const blob = new Blob([response.data], { type: 'application/octet-stream' });
  const url = window.URL.createObjectURL(blob);
  
  const link = document.createElement('a');
  link.href = url;
  
  const contentDisposition = response.headers['content-disposition'];
  let filename = `isislab_backup_${new Date().toISOString().slice(0, 10)}.db`;
  if (contentDisposition) {
    const filenameMatch = contentDisposition.match(/filename="?([^";]+)"?/);
    if (filenameMatch && filenameMatch.length === 2) {
      filename = filenameMatch[1];
    }
  }
  
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  
  link.parentNode?.removeChild(link);
  window.URL.revokeObjectURL(url);
};

export const restoreBackup = async (file: File): Promise<{ status: string }> => {
  const response = await api.post('/system/restore', file, {
    headers: {
      'Content-Type': 'application/octet-stream'
    },
    timeout: 600000, // 10 minutes
  });
  return response.data.data;
};

export interface LicenseData {
  product: string;
  license_id: string;
  edition: string;
  customer_id: string;
  customer_name: string;
  issued_at: number;
  maintenance_end: number;
  max_workstations: number;
  device_id: string;
  features: string[];
  status: 'VALID' | 'MAINTENANCE_EXPIRED' | 'INVALID_SIGNATURE' | 'INVALID_PRODUCT' | 'MALFORMED_PAYLOAD' | 'DEVICE_MISMATCH' | 'NO_LICENSE' | 'Valid' | 'MaintenanceExpired' | 'GracePeriod';
  status_message: string;
  is_valid: boolean;
  perpetual: boolean;
  is_perpetual?: boolean;
  license_type?: string;
  expiry_date?: string;
  plan?: 'lifetime' | 'trial' | 'subscription' | string;
  hwid?: string;
  developer?: {
    name: string;
    company: string;
    phone: string;
    whatsapp: string;
    website: string;
  };
}

export const getLicenseInfo = async (): Promise<LicenseData> => {
  const response = await api.get('/system/license');
  return response.data;
};

export const activateLicense = async (licenseKey: string): Promise<{ status: string; message: string; license: LicenseData }> => {
  const response = await api.post('/system/license/activate', { license: licenseKey, key: licenseKey });
  return response.data;
};

