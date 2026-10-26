import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLocale } from '../context/LocaleContext';

import { Input } from '../components/common/Input';
import { Button } from '../components/common/Button';
import { DemoBanner } from '../components/Layout/DemoBanner';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useTranslation } from '../i18n';

export const Login = () => {
  const { t } = useTranslation();
  const { locale, switchLocale, isRTL } = useLocale();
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

  const handleLanguageToggle = () => {
    switchLocale(locale === 'ar' ? 'en' : 'ar');
  };

  return (
    <div className={`min-h-screen bg-slate-50 relative flex flex-col justify-between items-center px-4 pb-6 sm:pb-8 overflow-hidden ${isRTL ? 'rtl' : 'ltr'}`}>
      <div className="w-full -mx-4 mb-4">
        <DemoBanner />
      </div>
      {/* Ambient Clinical Gradients for Light Theme */}
      <div className="pointer-events-none absolute -top-32 -right-32 w-96 h-96 bg-blue-100/50 rounded-full blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-32 -left-32 w-96 h-96 bg-teal-100/40 rounded-full blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-sky-50/60 rounded-full blur-3xl" aria-hidden="true" />

      {/* Top Bar: Security Badge & Language Switcher */}
      <header className="w-full max-w-4xl flex items-center justify-between z-10">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/80 border border-slate-200/80 shadow-xs backdrop-blur-xs text-xs font-semibold text-slate-700">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-mono text-[11px] text-slate-500">ISO 15189:2022</span>
          <span className="text-slate-300">|</span>
          <span className="text-emerald-700 font-bold text-[11px]">Validated Secure</span>
        </div>

        <button
          type="button"
          onClick={handleLanguageToggle}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/80 hover:bg-white text-xs font-semibold text-slate-700 hover:text-slate-900 border border-slate-200/80 shadow-xs backdrop-blur-xs transition-all cursor-pointer"
          title={locale === 'ar' ? 'Switch to English' : 'التحويل إلى العربية'}
        >
          <svg className="w-4 h-4 text-blue-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
          </svg>
          <span>{locale === 'ar' ? 'English' : 'العربية'}</span>
        </button>
      </header>

      {/* Main Login Card */}
      <main className="w-full max-w-md my-auto py-6 relative z-10">
        {/* Brand Header */}
        <div className="flex flex-col items-center justify-center mb-6 text-center">
          <div className="p-3 bg-white/90 rounded-2xl shadow-xs border border-slate-200/80 backdrop-blur-xs mb-3 transition-transform duration-300 hover:scale-105">
            <img src="/assets/logo.png" alt="ISIS lab" className="h-14 w-auto object-contain" />
          </div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            {t('login.title')}
          </h1>
          <p className="mt-1 text-xs text-slate-500 max-w-xs">
            {t('login.subtitle')}
          </p>
        </div>

        {/* Elevated Glassmorphic Card */}
        <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-xl shadow-slate-200/50 p-6 sm:p-8">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900">{t('auth.signIn')}</h2>
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 uppercase tracking-wider">
                LIMS Core
              </span>
            </div>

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

            {mfaRequired && (
              <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-xl space-y-2">
                <p className="text-xs text-blue-800 font-medium">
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
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-center gap-2">
                <svg className="w-4 h-4 text-rose-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            <Button
              type="submit"
              className="w-full py-2.5 rounded-xl font-semibold shadow-sm transition-all"
              disabled={loading || !username || !password || (mfaRequired && !mfaCode)}
            >
              {loading ? t('auth.signingIn') : mfaRequired ? t('auth.verifyMfa') : t('auth.signIn')}
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-100">
            <p className="text-xs text-slate-500 text-center">
              {t('auth.accessPrompt')}
            </p>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full max-w-md text-center text-xs text-slate-400 relative z-10 space-y-2">
        <p>ISIS Lab LIMS &bull; ISO 15189:2022 Clinical Assurance</p>
        <p className="text-[11px] text-slate-400/80">&copy; {new Date().getFullYear()} ISIS Lab. All clinical rights reserved.</p>
        <div className="pt-2 border-t border-slate-200/60 flex items-center justify-center gap-1.5 text-[11px]">
          <span className="text-slate-400">{t('auth.developedBy')}</span>
          <a
            href="https://github.com/KamalAsh0ur/isislab"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-slate-600 hover:text-blue-600 transition-colors inline-flex items-center gap-1.5 underline-offset-2 hover:underline"
          >
            <img src="/assets/logo.png" alt="ISIS Lab maintainers" className="h-3.5 w-3.5 object-contain inline-block" />
            <span>ISIS Lab maintainers</span>
            <svg className="w-3 h-3 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        </div>
      </footer>
    </div>
  );
};

export default Login;
