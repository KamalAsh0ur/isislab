import api from './api';

export const downloadBackup = async (): Promise<void> => {
  const response = await api.get('/system/backup', {
    responseType: 'blob'
  });
  
  // Create a blob from the response data
  const blob = new Blob([response.data], { type: 'application/octet-stream' });
  const url = window.URL.createObjectURL(blob);
  
  // Create a temporary link and click it to trigger download
  const link = document.createElement('a');
  link.href = url;
  
  // Try to get filename from Content-Disposition header if available
  const contentDisposition = response.headers['content-disposition'];
  let filename = `opensylab_backup_${new Date().toISOString().slice(0, 10)}.sqlite`;
  if (contentDisposition) {
    const filenameMatch = contentDisposition.match(/filename="?(.+)"?/);
    if (filenameMatch && filenameMatch.length === 2) {
      filename = filenameMatch[1];
    }
  }
  
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  
  // Clean up
  link.parentNode?.removeChild(link);
  window.URL.revokeObjectURL(url);
};

export const restoreBackup = async (file: File): Promise<{ status: string }> => {
  // Use raw binary body for our custom HTTP server instead of multipart
  const response = await api.post('/system/restore', file, {
    headers: {
      'Content-Type': 'application/octet-stream'
    }
  });
  return response.data.data;
};
