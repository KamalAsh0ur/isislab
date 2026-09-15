import React, { useState, useRef } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { useAuth } from '../context/AuthContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useToast } from '../components/common/Toast';
import { downloadBackup, restoreBackup } from '../services/system';

export const Settings = () => {
  useDocumentTitle({ module: 'System Settings' });
  const { user } = useAuth();
  const { showToast } = useToast();
  
  const [isDownloading, setIsDownloading] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Only admins can access settings
  if (user?.role !== 'ADMIN') {
    return (
      <Layout>
        <div className="p-8 text-center text-red-500">Access Denied</div>
      </Layout>
    );
  }

  const handleDownload = async () => {
    try {
      setIsDownloading(true);
      await downloadBackup();
      showToast('Backup downloaded successfully', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to download backup', 'error');
    } finally {
      setIsDownloading(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input so the same file can be selected again if needed
    if (fileInputRef.current) fileInputRef.current.value = '';

    if (!window.confirm(`WARNING: Restoring a backup will OVERWRITE the current live database.\n\nFile: ${file.name}\nSize: ${(file.size / 1024 / 1024).toFixed(2)} MB\n\nAre you absolutely sure you want to proceed?`)) {
      return;
    }

    try {
      setIsRestoring(true);
      await restoreBackup(file);
      showToast('Database restored successfully. The system will now reload.', 'success');
      setTimeout(() => {
        window.location.reload();
      }, 2000);
    } catch (err: any) {
      showToast(err.message || 'Failed to restore backup', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <Layout>
      <div className="space-y-6">
        <h2 className="text-3xl font-bold text-gray-900">System Settings</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Backup Card */}
          <Card>
            <div className="p-6">
              <h3 className="text-xl font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Backup Database
              </h3>
              <p className="text-gray-600 mb-6 text-sm">
                Download a complete snapshot of the OpenSylab database. 
                This backup includes all test definitions, patient records, visits, orders, test results, invoices, and system audit logs. 
                Keep this file secure as it contains sensitive PHI (Protected Health Information).
              </p>
              <Button 
                onClick={handleDownload} 
                disabled={isDownloading || isRestoring}
                className="w-full justify-center"
              >
                {isDownloading ? 'Generating Backup...' : 'Download Full Backup (.sqlite)'}
              </Button>
            </div>
          </Card>

          {/* Restore Card */}
          <Card>
            <div className="p-6">
              <h3 className="text-xl font-semibold text-red-700 mb-4 flex items-center gap-2">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                </svg>
                Restore Database
              </h3>
              
              <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-6">
                <div className="flex">
                  <div className="flex-shrink-0">
                    <svg className="h-5 w-5 text-red-500" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                    </svg>
                  </div>
                  <div className="ml-3">
                    <h3 className="text-sm font-medium text-red-800">DANGER ZONE</h3>
                    <div className="mt-2 text-sm text-red-700">
                      <p>
                        Restoring a backup will <strong>permanently overwrite</strong> the current active database. All data added since the backup was taken will be irrevocably lost.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <input 
                type="file" 
                accept=".sqlite,.db" 
                ref={fileInputRef}
                onChange={handleFileSelect}
                className="hidden"
              />
              
              <Button 
                variant="danger"
                onClick={() => fileInputRef.current?.click()} 
                disabled={isDownloading || isRestoring}
                className="w-full justify-center"
              >
                {isRestoring ? 'Restoring Database...' : 'Select Backup File & Restore'}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </Layout>
  );
};

export default Settings;
