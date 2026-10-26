import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLocale } from '../../context/LocaleContext';
import { useTranslation } from '../../i18n';
import type { Locale } from '../../i18n';
import { Avatar } from '../common/Avatar';
import { useNavigation } from '../../context/NavigationContext';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isRTL, locale } = useLocale();
  const { t, switchLocale } = useTranslation();
  const { sidebarMode, isHovered, setIsHovered, effectiveExpanded } = useNavigation();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const isActive = (path: string) => location.pathname === path;

  const canImport = user?.role === 'ADMIN' || user?.role === 'OPERATOR';

  const navItems = [
    {
      name: t('nav.dashboard'),
      path: '/',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
    },
    {
      name: t('nav.patients'),
      path: '/patients',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      name: t('nav.samples'),
      path: '/samples',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
        </svg>
      ),
    },
    {
      name: t('nav.orders'),
      path: '/orders',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
        </svg>
      ),
    },
    {
      name: t('nav.results'),
      path: '/results',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      name: t('nav.reports'),
      path: '/reports',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      name: t('nav.billing'),
      path: '/billing',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    {
      name: t('nav.inventory'),
      path: '/inventory',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
        </svg>
      ),
    },
    {
      name: t('nav.labToLab'),
      path: '/lab-to-lab',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
        </svg>
      ),
    },
    {
      name: t('nav.qualityControl') || 'Quality Control (QC)',
      path: '/qc',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
        </svg>
      ),
    },
    {
      name: t('nav.analyzers') || 'Analyzers (LIS)',
      path: '/analyzers',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
        </svg>
      ),
    },
    {
      name: t('nav.b2b') || 'B2B & Partners',
      path: '/b2b',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
        </svg>
      ),
    },
  ];

  const importItem = canImport ? [{
    name: t('nav.import'),
    path: '/import',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
      </svg>
    ),
  }] : [];

  const isAdmin = user?.role === 'ADMIN';

  const systemItems = isAdmin ? [
    {
      name: t('nav.catalogTests'),
      path: '/catalog/tests',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
        </svg>
      ),
    },
    {
      name: t('nav.catalogProfiles'),
      path: '/catalog/profiles',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 10h16M4 14h16M4 18h16" />
        </svg>
      ),
    },
    {
      name: t('nav.users'),
      path: '/users',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
        </svg>
      ),
    },
    {
      name: t('nav.auditLog'),
      path: '/audit-log',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      name: t('nav.settings'),
      path: '/settings',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
  ] : [];

  const profileItem = [{
    name: t('nav.profile'),
    path: '/profile',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
  }];

  const getRoleDisplay = () => {
    if (!user?.role) return 'User';
    const roleKey = user.role.toLowerCase() as 'admin' | 'operator' | 'viewer' | 'custom';
    return t(`users.${roleKey}`);
  };

  const handleLanguageSwitch = () => {
    const newLocale: Locale = locale === 'ar' ? 'en' : 'ar';
    switchLocale(newLocale);
  };

  // Determine width based on sidebarMode and hover
  const isDynamicMode = sidebarMode === 'dynamic';
  const widthClass = effectiveExpanded ? 'w-64' : 'w-[70px]';

  // Position: fixed with transition
  const sidebarPosition = isRTL
    ? `fixed inset-y-0 right-0 ${widthClass} transform transition-all duration-300 md:translate-x-0 ${
        isOpen ? 'translate-x-0' : 'translate-x-full'
      }`
    : `fixed inset-y-0 left-0 ${widthClass} transform transition-all duration-300 md:translate-x-0 ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`;

  const borderSide = isRTL ? 'border-r-4' : 'border-l-4';
  const borderActive = 'border-blue-600';

  const renderNavLink = (item: { name: string; path: string; icon: React.ReactNode }) => {
    const active = isActive(item.path);
    return (
      <Link
        key={item.path}
        to={item.path}
        onClick={onClose}
        title={!effectiveExpanded ? item.name : undefined}
        aria-current={active ? 'page' : undefined}
        className={`group flex items-center ${effectiveExpanded ? 'px-4 py-2.5' : 'justify-center py-2.5 px-0'} text-sm font-medium transition-all duration-200 ${borderSide} ${
          active
            ? `text-blue-700 bg-blue-50/70 ${borderActive}`
            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70 border-transparent'
        }`}
      >
        <span
          className={`shrink-0 ${
            active ? 'text-blue-600' : 'text-slate-400 group-hover:text-slate-600'
          } ${effectiveExpanded ? (isRTL ? 'ml-3' : 'mr-3') : ''}`}
        >
          {item.icon}
        </span>
        {effectiveExpanded && (
          <span className="truncate whitespace-nowrap animate-fade-in font-medium">
            {item.name}
          </span>
        )}
      </Link>
    );
  };

  return (
    <aside
      onMouseEnter={() => {
        if (isDynamicMode) setIsHovered(true);
      }}
      onMouseLeave={() => {
        if (isDynamicMode) setIsHovered(false);
      }}
      className={`${sidebarPosition} glass-sidebar flex flex-col z-50 bg-white shadow-lg border-r border-slate-200 select-none overflow-hidden`}
      aria-label={t('common.openNavigation')}
    >
      {/* Mobile close button */}
      <button
        onClick={onClose}
        aria-label={t('common.closeNavigation')}
        className={`md:hidden absolute top-3 ${
          isRTL ? 'left-3' : 'right-3'
        } text-slate-500 hover:text-slate-900 p-1 rounded-lg`}
      >
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      {/* Header — ISIS Lab Product Branding */}
      <div className="flex flex-col items-center py-4 px-2 border-b border-slate-100 shrink-0">
        <Link
          to="/"
          className="flex flex-col items-center group focus:outline-none p-1"
          title="ISIS Lab — Clinical Laboratory Management"
        >
          {effectiveExpanded ? (
            <div className="flex flex-col items-center animate-fade-in">
              <img
                src="/assets/logo.png"
                alt="ISIS Lab"
                className="h-12 w-auto max-w-[180px] object-contain transition-transform duration-200 group-hover:scale-105"
              />
              <span className="mt-1 px-2 py-0.2 rounded-full text-[9px] font-bold bg-blue-50 text-blue-700 border border-blue-200 uppercase tracking-wider">
                v{import.meta.env.VITE_APP_VERSION || '1.1.0'}
              </span>
            </div>
          ) : (
            <div className="w-10 h-10 flex items-center justify-center animate-fade-in">
              <img
                src="/assets/favicon.png"
                alt="ISIS Lab"
                className="w-10 h-10 object-contain rounded-xl shadow-xs transition-transform duration-200 group-hover:scale-105"
                onError={(e) => {
                  (e.currentTarget as HTMLImageElement).src = '/favicon.ico';
                }}
              />
            </div>
          )}
        </Link>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 space-y-0.5 scrollbar-thin">
        {[...navItems, ...importItem].map(renderNavLink)}

        {/* System Section */}
        {systemItems.length > 0 && (
          <div className="pt-3 pb-1">
            {effectiveExpanded ? (
              <div className="px-4 text-[11px] font-bold text-slate-400 uppercase tracking-wider animate-fade-in">
                {t('nav.system')}
              </div>
            ) : (
              <div className="h-px bg-slate-200 mx-3 my-1" />
            )}
          </div>
        )}

        {[...systemItems, ...profileItem].map(renderNavLink)}
      </nav>

      {/* Language Switch */}
      <div className="p-2 border-t border-slate-100 shrink-0">
        <button
          onClick={handleLanguageSwitch}
          className={`w-full flex items-center ${
            effectiveExpanded ? 'justify-start px-3 py-1.5' : 'justify-center py-1.5'
          } text-xs font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors`}
          title={t('settings.language')}
        >
          <svg className="h-4 w-4 shrink-0 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
          </svg>
          {effectiveExpanded && (
            <span className={`truncate ${isRTL ? 'mr-2.5' : 'ml-2.5'} animate-fade-in`}>
              {locale === 'ar' ? 'English' : 'العربية'}
            </span>
          )}
        </button>
      </div>

      {/* User Footer */}
      <div className="border-t border-slate-100 p-2.5 shrink-0">
        <div className={`flex items-center ${effectiveExpanded ? 'justify-between' : 'justify-center'}`}>
          <Link to="/profile" className="flex items-center min-w-0" title={user?.username || 'User'}>
            <Avatar
              src={user?.avatar}
              name={user?.full_name || user?.username || 'User'}
              size="sm"
            />
            {effectiveExpanded && (
              <div className={`truncate ${isRTL ? 'mr-2.5' : 'ml-2.5'} animate-fade-in`}>
                <p className="text-xs font-semibold text-slate-800 truncate">{user?.username || 'User'}</p>
                <p className="text-[10px] text-slate-400 truncate">{getRoleDisplay()}</p>
              </div>
            )}
          </Link>

          {effectiveExpanded && (
            <button
              onClick={handleLogout}
              className="text-slate-400 hover:text-rose-600 transition-colors p-1 rounded hover:bg-rose-50"
              title={t('auth.logout')}
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* ISIS Lab maintainers Developer Signature */}
      <div className="p-2 border-t border-slate-100 bg-slate-50/70 shrink-0">
        <a
          href="https://github.com/KamalAsh0ur/isislab"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center text-xs text-slate-500 hover:text-blue-600 transition-colors"
          title="ISIS Lab maintainers — Simplifying Labs. Empowering Care."
        >
          <img
            src="/assets/logo.png"
            alt="ISIS Lab maintainers"
            className="h-4 w-4 object-contain shrink-0"
          />
          {effectiveExpanded && (
            <span className={`truncate text-[10px] font-semibold text-slate-600 ${isRTL ? 'mr-1.5' : 'ml-1.5'} animate-fade-in`}>
              ISIS Lab maintainers
            </span>
          )}
        </a>
      </div>
    </aside>
  );
};

export default Sidebar;
