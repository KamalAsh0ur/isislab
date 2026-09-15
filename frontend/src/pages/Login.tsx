import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

import { Input } from '../components/common/Input';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from '../i18n';

export const Login = () => {
  const { t } = useTranslation();
  useDocumentTitle({ action: t('auth.signIn') });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await login(username, password, mfaRequired ? mfaCode : undefined);
      if (result.success) {
        navigate(result.mustChangePassword ? '/profile?force_change=1' : '/');
      } else if (result.mfaRequired) {
        setMfaRequired(true);
        setError('');
      } else {
        setError(result.error || t('auth.invalidCredentials'));
      }
    } catch (err) {
      setError(t('auth.errorOccurred'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-light-bg flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full">
        <div className="flex flex-col items-center justify-center mb-8">
          <img src="/assets/logo.png" alt="ISIS lab" className="h-16 w-auto mb-4" />
          <h2 className="text-xl font-medium text-dark-text tracking-tight text-center">
            Laboratory Information System
          </h2>
          <p className="mt-2 text-sm text-gray-500 text-center">
            Simplifying Labs. Empowering Care.
          </p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <h2 className="text-2xl font-semibold text-gray-900 mb-6">{t('auth.signIn')}</h2>

              <div className="space-y-4">
                <Input
                  type="text"
                  label={t('auth.username')}
                  placeholder={t('auth.enterUsername')}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoFocus
                  autoComplete="username"
                  aria-label={t('auth.username')}
                />

                <Input
                  type="password"
                  label={t('auth.password')}
                  placeholder={t('auth.enterPassword')}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  aria-label={t('auth.password')}
                />
              </div>
            </div>

            {mfaRequired && (
              <div>
                <p className="text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded p-3 mb-3">
                  {t('auth.mfaPrompt')}
                </p>
                <Input
                  type="text"
                  label={t('auth.mfaCode')}
                  placeholder={t('auth.mfaPlaceholder')}
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, ''))}
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  autoFocus
                  autoComplete="one-time-code"
                  aria-label={t('auth.mfaCode')}
                />
              </div>
            )}

            {error && (
              <p role="alert" className="text-red-600 text-sm">{error}</p>
            )}

            <Button
              type="submit"
              className="w-full"
              disabled={loading || !username || !password || (mfaRequired && !mfaCode)}
            >
              {loading ? t('auth.signingIn') : mfaRequired ? t('auth.verifyMfa') : t('auth.signIn')}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-gray-200">
            <p className="text-sm text-gray-500 text-center">
              {t('auth.accessPrompt')}
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default Login;
