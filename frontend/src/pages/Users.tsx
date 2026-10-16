import { useEffect, useState } from 'react';
import { Layout } from '../components/Layout/Layout';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { getUsers, createUser, updateUser, deleteUser } from '../services/users';
import type { User, CreateUserPayload, UpdateUserPayload, UserRole } from '../types/user';
import { USER_ROLES, ROLE_COLORS } from '../types/user';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ErrorBanner } from '../components/common/ErrorBanner';
import { StatusBadge } from '../components/common/StatusBadge';
import { DeleteConfirmDialog } from '../components/common/DeleteConfirmDialog';
import { Avatar } from '../components/common/Avatar';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../hooks/useToast';
import { useTranslation } from '../i18n';

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  ADMIN: 'Full administrative access: user accounts, system configuration, RBAC, and ISO 15189 audit trail.',
  OPERATOR: 'Laboratory personnel access: specimen accession, test requisitions, result entry, and validation.',
  VIEWER: 'Read-only inquiry access: browse samples, patients, orders, and generated reports.',
  CUSTOM: 'Custom access permissions configured according to specific laboratory protocols.',
};

export const Users = () => {
  const { t } = useTranslation();
  useDocumentTitle({ module: t('users.management') });
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const isAdmin = currentUser?.role === 'ADMIN';
  const [users, setUsers] = useState<User[]>([]);
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoading(true);
        const data = await getUsers();
        if (!cancelled) setUsers(data);
      } catch (err: unknown) {
        if (!cancelled) setError((err && typeof err === 'object' && 'response' in err ? (err as {response?: {data?: {error?: {message?: string}}}}).response?.data?.error?.message : undefined) || t('common.failedToLoadItems'));
        console.error(err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await getUsers();
      setUsers(data);
    } catch (err: unknown) {
      setError((err && typeof err === 'object' && 'response' in err ? (err as {response?: {data?: {error?: {message?: string}}}}).response?.data?.error?.message : undefined) || t('common.failedToLoadItems'));
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const extractApiError = (err: unknown, defaultMessage: string): string => {
    if (err && typeof err === 'object' && 'response' in err) {
      const errorData = (err as { response?: { data?: { error?: { message?: string; hint?: string } } } })?.response?.data?.error;
      if (errorData) {
        if (errorData.message && errorData.hint) {
          return `${errorData.message}: ${errorData.hint}`;
        }
        return errorData.message || errorData.hint || defaultMessage;
      }
    }
    return err instanceof Error ? err.message : defaultMessage;
  };

  const handleCreateUser = async (payload: CreateUserPayload | UpdateUserPayload) => {
    try {
      await createUser(payload as CreateUserPayload);
      await fetchUsers();
      setIsCreateModalOpen(false);
      toast.success(t('users.userCreatedSuccess') || 'User account created successfully');
    } catch (err: unknown) {
      throw new Error(extractApiError(err, t('common.failedToSave')));
    }
  };

  const handleUpdateUser = async (userId: number, payload: CreateUserPayload | UpdateUserPayload) => {
    try {
      await updateUser(userId, payload as UpdateUserPayload);
      await fetchUsers();
      setEditingUser(null);
      toast.success(t('users.userUpdatedSuccess') || 'User account updated successfully');
    } catch (err: unknown) {
      throw new Error(extractApiError(err, t('common.failedToSave')));
    }
  };

  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    setDeletingUserId(userToDelete.id);
    try {
      await deleteUser(userToDelete.id);
      toast.success(`User ${userToDelete.username} deleted`);
      setUserToDelete(null);
      await fetchUsers();
    } finally {
      setDeletingUserId(null);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center h-64">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-teal-600 mx-auto"></div>
            <p className="mt-4 text-gray-600">{t('users.loadingUsers')}</p>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap justify-between items-center gap-3">
          <div>
            <h2 className="text-2xl md:text-3xl font-bold text-gray-900">{t('users.management')}</h2>
            <p className="text-gray-600 mt-1">{t('users.manageSubtitle')}</p>
          </div>
          {isAdmin && (
            <Button variant="primary" onClick={() => setIsCreateModalOpen(true)}>
              + {t('users.createUser')}
            </Button>
          )}
        </div>

        <ErrorBanner message={error || null} />

        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50/80 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('users.username')}
                  </th>
                  <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('users.fullName')}
                  </th>
                  <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('users.email')}
                  </th>
                  <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('users.role')}
                  </th>
                  <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('common.status')}
                  </th>
                  <th className="px-6 py-3.5 text-start text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('users.lastLogin')}
                  </th>
                  <th className="px-6 py-3.5 text-end text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    {t('common.actions')}
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-slate-100">
                {users.map((user, idx) => (
                  <tr key={user.id} className={`hover:bg-slate-50/60 transition-colors ${idx % 2 === 1 ? 'bg-slate-50/30' : ''}`}>
                    <td className="px-6 py-3.5 whitespace-nowrap text-sm font-semibold text-slate-900 border-b border-slate-100">
                      <div className="flex items-center gap-3">
                        <Avatar
                          src={user.avatar}
                          name={user.full_name || user.username}
                          size="sm"
                        />
                        <span className="font-mono">{user.username}</span>
                      </div>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-sm font-medium text-slate-800 border-b border-slate-100">
                      {user.full_name || '-'}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-sm text-slate-600 border-b border-slate-100">
                      {user.email || '-'}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap border-b border-slate-100">
                      <StatusBadge colorClass={ROLE_COLORS[user.role] || 'bg-gray-100 text-gray-800'}>
                        {USER_ROLES[user.role] || user.role}
                      </StatusBadge>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap border-b border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <StatusBadge colorClass={user.active ? 'bg-green-100 text-green-800 border-green-200' : 'bg-gray-100 text-gray-800 border-gray-300'}>
                          {user.active ? t('common.active') : t('common.inactive')}
                        </StatusBadge>
                        {user.must_change_password && (
                          <span
                            className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300 shadow-xs"
                            title={t('users.passwordChangeTooltip')}
                          >
                            🔒 {t('users.mustChangePassword')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-sm font-mono text-slate-600 border-b border-slate-100">
                      {user.last_login ? new Date(user.last_login * 1000).toLocaleDateString() : t('common.never')}
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-end text-sm font-medium gap-2 border-b border-slate-100">
                      {isAdmin && (
                        <div className="inline-flex items-center gap-3">
                          <button
                            onClick={() => setEditingUser(user)}
                            className="text-blue-600 hover:text-blue-900 font-semibold transition-colors"
                          >
                            {t('common.edit')}
                          </button>
                          <button
                            onClick={() => setUserToDelete(user)}
                            disabled={deletingUserId === user.id}
                            className="text-red-600 hover:text-red-900 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {deletingUserId === user.id ? t('common.deleting') : t('common.delete')}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {isCreateModalOpen && (
        <UserModal
          onClose={() => setIsCreateModalOpen(false)}
          onSubmit={handleCreateUser}
        />
      )}

      {editingUser && (
        <UserModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSubmit={(payload) => handleUpdateUser(editingUser.id, payload)}
        />
      )}

      <DeleteConfirmDialog
        isOpen={userToDelete !== null}
        onClose={() => setUserToDelete(null)}
        onConfirm={confirmDeleteUser}
        title={t("users.deleteUser")}
        message={t("users.deleteUserConfirm")}
        itemName={userToDelete?.username}
        confirmText={t("users.deleteUser")}
        outcomeNote={t("users.deleteUserOutcome")}
      />
    </Layout>
  );
};

interface UserModalProps {
  user?: User;
  onClose: () => void;
  onSubmit: (payload: CreateUserPayload | UpdateUserPayload) => Promise<void>;
}

const UserModal = ({ user, onClose, onSubmit }: UserModalProps) => {
  const { t } = useTranslation();
  const [formData, setFormData] = useState({
    username: user?.username || '',
    password: '',
    role: (user?.role || 'OPERATOR') as UserRole,
    full_name: user?.full_name || '',
    email: user?.email || '',
    active: user?.active ?? true,
  });
  const [fieldErrors, setFieldErrors] = useState<{
    username?: string;
    password?: string;
    email?: string;
  }>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const validate = (): boolean => {
    const errors: { username?: string; password?: string; email?: string } = {};

    const trimmedUsername = formData.username.trim();
    if (!user) {
      if (!trimmedUsername) {
        errors.username = t('common.required');
      } else if (!/^[a-zA-Z0-9_]{3,64}$/.test(trimmedUsername)) {
        errors.username = t('users.invalidUsername');
      }
    }

    if (!user) {
      if (!formData.password) {
        errors.password = t('users.passwordRequired');
      } else if (formData.password.length < 8) {
        errors.password = t('users.passwordTooShort');
      } else if (!/[a-zA-Z]/.test(formData.password) || !/[0-9]/.test(formData.password)) {
        errors.password = t('users.passwordMustContainLettersAndNumbers');
      }
    } else if (formData.password) {
      if (formData.password.length < 8) {
        errors.password = t('users.passwordTooShort');
      } else if (!/[a-zA-Z]/.test(formData.password) || !/[0-9]/.test(formData.password)) {
        errors.password = t('users.passwordMustContainLettersAndNumbers');
      }
    }

    if (formData.email && formData.email.trim()) {
      const email = formData.email.trim();
      const atPos = email.indexOf('@');
      const dotPos = email.indexOf('.', atPos);
      if (atPos <= 0 || dotPos <= atPos + 1 || dotPos >= email.length - 1) {
        errors.email = t('users.invalidEmail');
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validate()) {
      return;
    }

    setLoading(true);

    try {
      const basePayload: UpdateUserPayload = {
        username: formData.username.trim(),
        role: formData.role as UserRole,
        active: formData.active,
      };

      if (formData.full_name.trim()) {
        basePayload.full_name = formData.full_name.trim();
      }

      if (formData.email.trim()) {
        basePayload.email = formData.email.trim();
      }

      if (formData.password) {
        basePayload.password = formData.password;
      }

      await onSubmit(user ? basePayload : (basePayload as CreateUserPayload));
    } catch (err: unknown) {
      setError((err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-slate-200">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                {user ? t('users.editUser') : t('users.createUser')}
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">{t('users.rbacAccessControl')}</p>
            </div>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 transition-colors p-1"
            >
              <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                <path d="M6 18L18 6M6 6l12 12"></path>
              </svg>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <ErrorBanner message={error || null} />

            <div>
              <Input
                type="text"
                label={t("users.usernameLabel")}
                value={formData.username}
                onChange={(e) => {
                  setFormData({ ...formData, username: e.target.value });
                  if (fieldErrors.username) setFieldErrors((prev) => ({ ...prev, username: undefined }));
                }}
                error={fieldErrors.username}
                required
                disabled={!!user}
              />
              {!user && (
                <p className="text-xs text-slate-500 mt-1">
                  {t('users.usernameHelper')}
                </p>
              )}
            </div>

            <div>
              <Input
                type="password"
                label={user ? t("users.passwordKeepCurrent") : t("users.passwordLabel")}
                value={formData.password}
                onChange={(e) => {
                  setFormData({ ...formData, password: e.target.value });
                  if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }}
                error={fieldErrors.password}
                required={!user}
              />
              <p className="text-xs text-slate-500 mt-1">
                {t('users.passwordHelper')}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {t('users.roleLabel')}
              </label>
              <select
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value as UserRole })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white"
                required
              >
                {Object.entries(USER_ROLES).map(([value, label]) => (
                  <option key={value} value={value}>{label} ({value})</option>
                ))}
              </select>
              {/* Role Permissions Helper Box */}
              <div className="mt-2 p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 text-xs text-blue-900">
                <span className="font-bold">{t('users.roleCapabilities')} </span>
                {ROLE_DESCRIPTIONS[formData.role] || 'Standard role permissions.'}
              </div>
            </div>

            <Input
              type="text"
              label={t("users.fullName")}
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
            />

            <div>
              <Input
                type="email"
                label={t("users.email")}
                value={formData.email}
                onChange={(e) => {
                  setFormData({ ...formData, email: e.target.value });
                  if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }}
                error={fieldErrors.email}
              />
            </div>

            <div className="flex items-center pt-2">
              <input
                type="checkbox"
                id="active"
                checked={formData.active}
                onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-gray-300 rounded"
              />
              <label htmlFor="active" className="ml-2 block text-sm text-gray-900 font-medium">
                {t('common.active')} (Account enabled)
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={loading}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                disabled={loading}
              >
                {loading ? t('common.saving') : user ? t('users.updateUser') : t('users.createUser')}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default Users;
