import React, { useState, useEffect } from 'react';
import Layout from '../components/Layout/Layout';
import { useTranslation } from '../i18n/useTranslation';
import { CatalogService } from '../services/api/catalog';
import { TestProfile } from '../types/catalog';
import { useToast } from '../components/common/Toast';
import {
  FiPlus,
  FiSearch,
  FiEdit2,
  FiActivity,
  FiCheckCircle,
  FiXCircle,
  FiLayers
} from 'react-icons/fi';

const CatalogProfiles: React.FC = () => {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const [profiles, setProfiles] = useState<TestProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<TestProfile | null>(null);

  useEffect(() => {
    fetchProfiles();
  }, []);

  const fetchProfiles = async () => {
    try {
      const response = await CatalogService.listTestProfiles();
      setProfiles(response.data);
    } catch (error) {
      addToast(t('Error loading test profiles'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const filteredProfiles = profiles.filter(profile => 
    profile.profile_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
    profile.name_ar.toLowerCase().includes(searchTerm.toLowerCase()) ||
    profile.name_en.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const handleEdit = (profile: TestProfile) => {
    setEditingProfile(profile);
    setIsModalOpen(true);
  };

  return (
    <Layout>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            {t('Test Profiles')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            {t('Manage groups of tests and diagnostic panels')}
          </p>
        </div>
        <button
          onClick={() => {
            setEditingProfile(null);
            setIsModalOpen(true);
          }}
          className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors shadow-sm"
        >
          <FiPlus className="w-5 h-5 margin-inline-end-2" />
          {t('New Profile')}
        </button>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
          <div className="relative max-w-md">
            <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder={t('Search profiles...')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent dark:bg-gray-700 dark:text-white"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50 dark:bg-gray-900/50">
              <tr>
                <th className="px-6 py-3 text-start text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {t('Code')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {t('Name')}
                </th>
                <th className="px-6 py-3 text-start text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {t('Status')}
                </th>
                <th className="px-6 py-3 text-end text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {t('Actions')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    <FiActivity className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-500" />
                    {t('Loading profiles...')}
                  </td>
                </tr>
              ) : filteredProfiles.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-gray-500">
                    {t('No profiles found')}
                  </td>
                </tr>
              ) : (
                filteredProfiles.map((profile) => (
                  <tr key={profile.id} className="hover:bg-gray-50 dark:hover:bg-gray-750 transition-colors">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <div className="p-2 bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-lg margin-inline-end-3">
                          <FiLayers className="w-4 h-4" />
                        </div>
                        <span className="font-mono text-sm font-medium text-gray-900 dark:text-white">
                          {profile.profile_code}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex flex-col">
                        <span className="font-medium text-gray-900 dark:text-white">{profile.name_ar}</span>
                        <span className="text-sm text-gray-500">{profile.name_en}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {profile.is_active ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
                          <FiCheckCircle className="w-3 h-3 margin-inline-end-1" />
                          {t('Active')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400">
                          <FiXCircle className="w-3 h-3 margin-inline-end-1" />
                          {t('Inactive')}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-end text-sm font-medium">
                      <button
                        onClick={() => handleEdit(profile)}
                        className="text-blue-600 hover:text-blue-900 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
                      >
                        <FiEdit2 className="w-5 h-5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      
      {/* TODO: Add Profile Modal for editing/creating profiles */}
    </Layout>
  );
};

export default CatalogProfiles;
