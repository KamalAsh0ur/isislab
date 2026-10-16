import React, { useState, useEffect } from'react';
import { Layout } from'../components/Layout/Layout';
import { useTranslation } from'../i18n/useTranslation';
import { ProfileDefinitionModal } from '../components/Catalog/ProfileDefinitionModal';
import { CatalogService } from'../services/api/catalog';
import { TestProfile } from'../types/catalog';
import toast from'react-hot-toast';
import {
 FiPlus,
 FiSearch,
 FiEdit2,
 FiActivity,
 FiCheckCircle,
 FiXCircle,
 FiLayers
} from'react-icons/fi';

const CatalogProfiles: React.FC = () => {
 const { t } = useTranslation();
 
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
 toast.error(t('catalog.errorLoadingProfiles'));
 } finally {
 setLoading(false);
 }
 };

 const filteredProfiles = profiles.filter(profile => 
 profile.profile_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
 profile.name_ar.toLowerCase().includes(searchTerm.toLowerCase()) ||
 profile.name_en.toLowerCase().includes(searchTerm.toLowerCase())
 );


 const handleSaveProfile = async (profileData: Partial<TestProfile>) => {
 try {
 if (editingProfile?.id) {
 await CatalogService.updateTestProfile(editingProfile.id, profileData);
 toast.success(t('catalog.profileUpdated'));
 } else {
 await CatalogService.createTestProfile(profileData);
 toast.success(t('catalog.profileCreated'));
 }
 fetchProfiles();
 } catch (error: any) {
 toast.error(error.response?.data?.error || t('common.error'));
 throw error;
 }
 };

 const handleEdit = (profile: TestProfile) => {
 setEditingProfile(profile);
 setIsModalOpen(true);
 };

 return (
 <Layout>
 <div className="flex justify-between items-center mb-6">
 <div>
 <h1 className="text-2xl font-bold text-slate-900">
 {t('catalog.testProfiles')}
 </h1>
 <p className="text-sm text-slate-500 mt-1">
 {t('catalog.testProfilesDesc')}
 </p>
 </div>
 <button
 onClick={() => {
 setEditingProfile(null);
 setIsModalOpen(true);
 }}
 className="flex items-center px-4 py-2 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors shadow-sm"
 >
 <FiPlus className="w-5 h-5 me-2"/>
 {t('catalog.newProfile')}
 </button>
 </div>

 <div className="bg-white rounded-2xl shadow-sm border border-slate-200/90 overflow-hidden">
 <div className="p-4 border-b border-slate-200 bg-slate-50/70">
 <div className="relative max-w-md">
 <FiSearch className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-400"/>
 <input
 type="text"
 placeholder={t('catalog.searchProfiles')}
 value={searchTerm}
 onChange={(e) => setSearchTerm(e.target.value)}
 className="w-full ps-10 pe-4 py-2 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent"
 />
 </div>
 </div>

 <div className="overflow-x-auto">
 <table className="w-full">
 <thead className="bg-slate-50/80 border-b border-slate-200">
 <tr>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.code')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.name')}
 </th>
 <th className="px-6 py-3 text-start text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.status')}
 </th>
 <th className="px-6 py-3 text-end text-xs font-medium text-slate-500 uppercase tracking-wider">
 {t('common.actions')}
 </th>
 </tr>
 </thead>
 <tbody className="divide-y divide-slate-200/80">
 {loading ? (
 <tr>
 <td colSpan={4} className="px-6 py-12 text-center text-slate-500">
 <FiActivity className="w-8 h-8 animate-spin mx-auto mb-4 text-blue-500"/>
 {t('catalog.loadingProfiles')}
 </td>
 </tr>
 ) : filteredProfiles.length === 0 ? (
 <tr>
 <td colSpan={4} className="px-6 py-12 text-center text-slate-500">
 {t('catalog.noProfilesFound')}
 </td>
 </tr>
 ) : (
 filteredProfiles.map((profile) => (
 <tr key={profile.id} className="hover:bg-slate-50/70 transition-colors">
 <td className="px-6 py-4 whitespace-nowrap">
 <div className="flex items-center">
 <div className="p-2 bg-blue-100 text-blue-600 rounded-lg margin-inline-end-3">
 <FiLayers className="w-4 h-4"/>
 </div>
 <span className="font-mono text-sm font-medium text-slate-900">
 {profile.profile_code}
 </span>
 </div>
 </td>
 <td className="px-6 py-4">
 <div className="flex flex-col">
 <span className="font-medium text-slate-900">{profile.name_ar}</span>
 <span className="text-sm text-slate-500">{profile.name_en}</span>
 </div>
 </td>
 <td className="px-6 py-4 whitespace-nowrap">
 {profile.is_active ? (
 <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
 <FiCheckCircle className="w-3 h-3 me-1"/>
 {t('common.active')}
 </span>
 ) : (
 <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800">
 <FiXCircle className="w-3 h-3 me-1"/>
 {t('common.inactive')}
 </span>
 )}
 </td>
 <td className="px-6 py-4 whitespace-nowrap text-end text-sm font-medium">
 <button
 onClick={() => handleEdit(profile)}
 className="text-blue-600 hover:text-blue-900 transition-colors"
 >
 <FiEdit2 className="w-5 h-5"/>
 </button>
 </td>
 </tr>
 ))
 )}
 </tbody>
 </table>
 </div>
 </div>
 
 
 <ProfileDefinitionModal 
 isOpen={isModalOpen}
 onClose={() => setIsModalOpen(false)}
 onSave={handleSaveProfile}
 initialData={editingProfile}
 />

 </Layout>
 );
};

export default CatalogProfiles;
