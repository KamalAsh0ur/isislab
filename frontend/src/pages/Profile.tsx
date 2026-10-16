import { useCallback, useEffect, useRef, useState } from'react';
import { useSearchParams } from'react-router-dom';
import { Layout } from'../components/Layout/Layout';
import { Card } from'../components/common/Card';
import { StatusBadge } from'../components/common/StatusBadge';
import { Input } from'../components/common/Input';
import { Button } from'../components/common/Button';
import { Avatar } from'../components/common/Avatar';
import { getCurrentUser, changePassword, updateOwnAvatar } from'../services/users';
import type { User, ChangePasswordPayload } from'../types/user';
import { USER_ROLES, ROLE_COLORS } from'../types/user';
import { useAuth } from'../context/AuthContext';
import { useToast } from'../hooks/useToast';
import { useTranslation } from'../i18n/useTranslation';
import { useDocumentTitle } from'../hooks/useDocumentTitle';

export const Profile = () => {
 const { t } = useTranslation();
 useDocumentTitle({ action: t('profilePage.title') });
 const { clearMustChangePassword, updateUser: updateAuthUser } = useAuth();
 const toast = useToast();
 const [searchParams] = useSearchParams();
 const mountedRef = useRef(true);
 const [user, setUser] = useState<User | null>(null);
 const [loading, setLoading] = useState(true);
 const [error, setError] = useState('');
 const [isChangingPassword, setIsChangingPassword] = useState(false);
 const [avatarUploading, setAvatarUploading] = useState(false);
 const isForceChange = searchParams.get('force_change') ==='1';

 const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
  const file = e.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
   toast.error(t('profilePage.invalidImage'));
   return;
  }

  if (file.size > 2 * 1024 * 1024) {
   toast.error(t('profilePage.photoTooLarge'));
   return;
  }

  const reader = new FileReader();
  reader.onload = async () => {
   const dataUrl = reader.result as string;
   setAvatarUploading(true);
   try {
    const updated = await updateOwnAvatar(dataUrl);
    if (mountedRef.current) setUser(updated);
    updateAuthUser({ avatar: updated.avatar });
    toast.success(t('profilePage.photoUpdated'));
   } catch (err: unknown) {
    const msg = (err && typeof err ==='object'&&'response'in err ? (err as {response?: {data?: {error?: {message?: string}}}}).response?.data?.error?.message : undefined) ||'Failed to update avatar';
    toast.error(msg);
   } finally {
    if (mountedRef.current) setAvatarUploading(false);
    e.target.value ='';
   }
  };
  reader.readAsDataURL(file);
 };

 const handleRemoveAvatar = async () => {
  setAvatarUploading(true);
  try {
   const updated = await updateOwnAvatar('');
   if (mountedRef.current) setUser(updated);
   updateAuthUser({ avatar:''});
   toast.success(t('profilePage.photoRemoved'));
  } catch (err: unknown) {
   const msg = (err && typeof err ==='object'&&'response'in err ? (err as {response?: {data?: {error?: {message?: string}}}}).response?.data?.error?.message : undefined) ||'Failed to remove avatar';
   toast.error(msg);
  } finally {
   if (mountedRef.current) setAvatarUploading(false);
  }
 };

 useEffect(() => {
 mountedRef.current = true;
 return () => { mountedRef.current = false; };
 }, []);

 const fetchProfile = useCallback(async () => {
 try {
 setLoading(true);
 const data = await getCurrentUser();
 if (mountedRef.current) setUser(data);
 if (mountedRef.current && data.must_change_password) setIsChangingPassword(true);
 } catch (err: unknown) {
 if (mountedRef.current) setError((err && typeof err ==='object'&&'response'in err ? (err as {response?: {data?: {error?: {message?: string}}}}).response?.data?.error?.message : undefined) || t('profilePage.failedToLoad'));
 console.error(err);
 } finally {
 if (mountedRef.current) setLoading(false);
 }
 }, []);

 useEffect(() => {
 if (isForceChange) {
 setIsChangingPassword(true);
 }
 fetchProfile();
 }, [isForceChange, fetchProfile]);

 if (loading) {
 return (
 <Layout>
 <div className="flex items-center justify-center h-64">
 <div className="text-center">
 <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto"></div>
 <p className="mt-4 text-gray-600">{t('profilePage.loading')}</p>
 </div>
 </div>
 </Layout>
 );
 }

 if (error || !user) {
 return (
 <Layout>
 <div className="bg-red-50 border border-red-200 rounded p-4">
 <p className="text-red-800">{error || t('profilePage.failedToLoad')}</p>
 </div>
 </Layout>
 );
 }

 return (
 <Layout>
 <div className="space-y-6">
 <div>
 <h2 className="text-3xl font-bold text-gray-900">{t('profilePage.title')}</h2>
 <p className="text-gray-600 mt-1">{t('profilePage.subtitle')}</p>
 </div>

 {isForceChange && (
 <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
 <p className="text-yellow-800 font-medium">
 {t('profilePage.defaultPasswordWarning')}
 </p>
 </div>
 )}

 {/* Profile Photo / Avatar Hero Card */}
 <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6 md:p-8">
  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
   <div className="relative group">
    <Avatar
     src={user.avatar}
     name={user.full_name || user.username}
     size="2xl"
     className="shadow-md ring-4 ring-blue-500/10"
    />
    <label
     htmlFor="avatar-file-input"
     className="absolute inset-0 rounded-full bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center cursor-pointer text-white text-xs font-medium"
     title={t('profilePage.uploadPhoto')}
    >
     <svg className="h-6 w-6 mb-1" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
     </svg>
     <span>{t('profilePage.changePhoto')}</span>
    </label>
    <input
     id="avatar-file-input"
     type="file"
     accept="image/png,image/jpeg,image/webp,image/gif"
     className="hidden"
     onChange={handleAvatarFileSelect}
     disabled={avatarUploading}
    />
   </div>

   <div className="flex-1 text-center sm:text-start space-y-2 min-w-0">
    <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
     <h3 className="text-2xl font-bold text-slate-900 truncate">
      {user.full_name || user.username}
     </h3>
     <StatusBadge colorClass={ROLE_COLORS[user.role]}>
      {t(`users.${user.role.toLowerCase()}`) || USER_ROLES[user.role]}
     </StatusBadge>
     <StatusBadge colorClass={user.active ?'bg-green-100 text-green-800 border-green-200':'bg-gray-100 text-gray-800 border-gray-300'}>
      {user.active ? t('profilePage.active') : t('profilePage.inactive')}
     </StatusBadge>
    </div>

    <p className="text-sm font-mono text-slate-500">
     @{user.username} {user.clinical_title ? `• ${user.clinical_title}` : ''}
    </p>
    <p className="text-xs text-slate-500">
     {t('profilePage.photoHelp')}
    </p>

    <div className="pt-2 flex flex-wrap items-center justify-center sm:justify-start gap-3">
     <Button
      variant="secondary"
      size="sm"
      onClick={() => document.getElementById('avatar-file-input')?.click()}
      disabled={avatarUploading}
     >
      {avatarUploading ? (
       <span className="flex items-center gap-2">
        <span className="animate-spin h-3.5 w-3.5 border-2 border-slate-600 border-t-transparent rounded-full" />
        Uploading...
       </span>
      ) : (
       <span className="flex items-center gap-1.5">
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
         <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
        </svg>
        {user.avatar ? t('profilePage.changePhoto') : t('profilePage.uploadPhoto')}
       </span>
      )}
     </Button>

     {user.avatar && (
      <Button
       variant="danger"
       size="sm"
       onClick={handleRemoveAvatar}
       disabled={avatarUploading}
      >
       {t('profilePage.removePhoto')}
      </Button>
     )}
    </div>
   </div>
  </div>
 </div>

 {/* Profile Information */}
 <Card title={t('profilePage.profileInfo')}>
 <div className="space-y-4">
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.username')}
 </label>
 <p className="text-slate-900 font-mono bg-slate-50/80 border border-slate-200/60 px-3 py-2 rounded-lg text-sm">
 {user.username}
 </p>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.role')}
 </label>
 <div>
 <StatusBadge colorClass={ROLE_COLORS[user.role]}>
 {t(`users.${user.role.toLowerCase()}`) || USER_ROLES[user.role]}
 </StatusBadge>
 </div>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.fullName')}
 </label>
 <p className="text-slate-900 bg-slate-50/80 border border-slate-200/60 px-3 py-2 rounded-lg text-sm">
 {user.full_name ||'-'}
 </p>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.email')}
 </label>
 <p className="text-slate-900 bg-slate-50/80 border border-slate-200/60 px-3 py-2 rounded-lg text-sm">
 {user.email ||'-'}
 </p>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.accountStatus')}
 </label>
 <div>
 <StatusBadge colorClass={user.active ?'bg-green-100 text-green-800 border-green-200':'bg-gray-100 text-gray-800 border-gray-300'}>
 {user.active ? t('profilePage.active') : t('profilePage.inactive')}
 </StatusBadge>
 </div>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.lastLogin')}
 </label>
 <p className="text-slate-900 bg-slate-50/80 border border-slate-200/60 px-3 py-2 rounded-lg text-sm">
 {user.last_login ? new Date(user.last_login * 1000).toLocaleString() : t('profilePage.never')}
 </p>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.accountCreated')}
 </label>
 <p className="text-slate-900 bg-slate-50/80 border border-slate-200/60 px-3 py-2 rounded-lg text-sm">
 {new Date(user.created_at * 1000).toLocaleDateString()}
 </p>
 </div>

 <div>
 <label className="block text-sm font-medium text-slate-700 mb-1">
 {t('profilePage.userId')}
 </label>
 <p className="text-slate-900 font-mono bg-slate-50/80 border border-slate-200/60 px-3 py-2 rounded-lg text-sm">
 #{user.id}
 </p>
 </div>
 </div>
 </div>
 </Card>


 {/* Change Password */}
 <Card title={t('profilePage.security')}>
 <div className="space-y-4">
 <p className="text-sm text-gray-600">
 {t('profilePage.securityDesc')}
 </p>

 {!isChangingPassword ? (
 <Button onClick={() => setIsChangingPassword(true)}>
 {t('profilePage.changePassword')}
 </Button>
 ) : (
 <ChangePasswordForm
 onSuccess={() => {
 setIsChangingPassword(false);
 clearMustChangePassword();
 fetchProfile();
 }}
 onCancel={() => setIsChangingPassword(false)}
 forceChange={isForceChange}
 />
 )}
 </div>
 </Card>
 </div>
 </Layout>
 );
};

interface ChangePasswordFormProps {
 onSuccess: () => void;
 onCancel: () => void;
 forceChange?: boolean;
}

const ChangePasswordForm = ({ onSuccess, onCancel, forceChange }: ChangePasswordFormProps) => {
 const { t } = useTranslation();
 const [formData, setFormData] = useState<ChangePasswordPayload>({
 current_password:'',
 new_password:'',
 });
 const [confirmPassword, setConfirmPassword] = useState('');
 const [loading, setLoading] = useState(false);
 const [error, setError] = useState('');
 const [success, setSuccess] = useState(false);
 const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
 useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

 const handleSubmit = async (e: React.FormEvent) => {
 e.preventDefault();
 setError('');
 setSuccess(false);
 setLoading(true);

 if (formData.new_password !== confirmPassword) {
 setError(t('profilePage.newPasswordMismatch'));
 setLoading(false);
 return;
 }

 if (formData.new_password.length < 8) {
 setError(t('profilePage.passwordTooShort'));
 setLoading(false);
 return;
 }

 try {
 await changePassword(formData);
 setSuccess(true);
 timerRef.current = setTimeout(() => onSuccess(), 1500);
 } catch (err: unknown) {
 setError((err && typeof err ==='object'&&'response'in err ? (err as {response?: {data?: {error?: {message?: string}}}}).response?.data?.error?.message : undefined) || t('profilePage.failedToChange'));
 } finally {
 setLoading(false);
 }
 };

 return (
 <form onSubmit={handleSubmit} className="space-y-4 bg-gray-50 p-4 rounded">
 {error && (
 <div className="bg-red-50 border border-red-200 rounded p-4">
 <p className="text-red-800 text-sm">{error}</p>
 </div>
 )}

 {success && (
 <div className="bg-green-50 border border-green-200 rounded p-4">
 <p className="text-green-800 text-sm">{t('profilePage.passwordChanged')}</p>
 </div>
 )}

 <Input
 type="password"
 label={t('profilePage.currentPassword')}
 value={formData.current_password}
 onChange={(e) => setFormData({ ...formData, current_password: e.target.value })}
 required
 disabled={loading || success}
 />

 <Input
 type="password"
 label={t('profilePage.newPassword')}
 value={formData.new_password}
 onChange={(e) => setFormData({ ...formData, new_password: e.target.value })}
 required
 disabled={loading || success}
 placeholder={t('profilePage.minChars')}
 />
 {formData.new_password && (() => {
 const pw = formData.new_password;
 const score = [pw.length >= 8, /[A-Z]/.test(pw), /[a-z]/.test(pw), /[0-9]/.test(pw), /[^A-Za-z0-9]/.test(pw)].filter(Boolean).length;
 const colors = ['bg-red-500','bg-orange-400','bg-yellow-400','bg-blue-500','bg-green-500'];
 const labels = [
 t('profilePage.passwordStrength.veryWeak'),
 t('profilePage.passwordStrength.weak'),
 t('profilePage.passwordStrength.medium'),
 t('profilePage.passwordStrength.good'),
 t('profilePage.passwordStrength.strong')
 ];
 return (
 <div className="-mt-1 mb-1">
 <div className="flex gap-1 mb-0.5">
 {[0,1,2,3,4].map(i => <div key={i} className={`h-1 flex-1 rounded-full ${i < score ? colors[score-1] :'bg-gray-200'}`} />)}
 </div>
 <p className="text-xs text-gray-500">{labels[score-1] || labels[0]}</p>
 </div>
 );
 })()}

 <Input
 type="password"
 label={t('profilePage.confirmNewPassword')}
 value={confirmPassword}
 onChange={(e) => setConfirmPassword(e.target.value)}
 required
 disabled={loading || success}
 />

 <div className="flex justify-end gap-3">
 {!forceChange && (
 <Button
 type="button"
 variant="secondary"
 onClick={onCancel}
 disabled={loading || success}
 >
 {t('profilePage.cancel')}
 </Button>
 )}
 <Button
 type="submit"
 variant="primary"
 disabled={loading || success}
 >
 {loading ? t('profilePage.changing') : t('profilePage.changePassword')}
 </Button>
 </div>
 </form>
 );
};

export default Profile;
