import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLocale } from '../../context/LocaleContext';
import { useTranslation } from '../../i18n';
import type { Locale } from '../../i18n';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export const Sidebar = ({ isOpen, onClose }: SidebarProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { isRTL, locale } = useLocale();
  const { t, switchLocale } = useTranslation();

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
      name: t('nav.reports') || 'Reports',
      path: '/reports',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
    },
    {
      name: t('nav.billing') || 'Billing',
      path: '/billing',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ),
    },
    {
      name: t('nav.inventory') || 'Inventory',
      path: '/inventory',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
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
      name: t('nav.catalogTests') || 'Test Definitions',
      path: '/catalog/tests',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
        </svg>
      ),
    },
    {
      name: t('nav.catalogProfiles') || 'Test Profiles',
      path: '/catalog/profiles',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
        </svg>
      ),
    },
    {
      name: t('nav.auditLog'),
      path: '/audit-log',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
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
      name: t('nav.settings') || 'System Settings',
      path: '/settings',
      icon: (
        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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

  const getUserInitials = () => {
    if (!user?.username) return 'U';
    return user.username.substring(0, 2).toUpperCase();
  };

  const getRoleDisplay = () => {
    if (!user?.role) return 'User';
    const roleKey = user.role.toLowerCase() as 'admin' | 'operator' | 'viewer' | 'custom';
    return t(`users.${roleKey}`);
  };

  // RTL: sidebar on right side; LTR: sidebar on left side
  const sidebarPosition = isRTL
    ? `fixed inset-y-0 right-0 w-64 transform transition-transform duration-300 md:translate-x-0 ${isOpen ? 'translate-x-0' : 'translate-x-full'}`
    : `fixed inset-y-0 left-0 w-64 transform transition-transform duration-300 md:translate-x-0 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`;

  // RTL: active border on right; LTR: active border on left
  const borderSide = isRTL ? 'border-r-4' : 'border-l-4';
  const borderActive = isRTL ? 'border-[#0055FF]' : 'border-[#0055FF]';

  const closeButtonPosition = isRTL
    ? 'md:hidden absolute top-3 left-3'
    : 'md:hidden absolute top-3 right-3';

  const iconMargin = isRTL ? 'ml-3' : 'mr-3';
  const userInfoMargin = isRTL ? 'mr-3' : 'ml-3';
  const logoutButtonMargin = isRTL ? 'mr-auto' : 'ml-auto';

  const handleLanguageSwitch = () => {
    const newLocale: Locale = locale === 'ar' ? 'en' : 'ar';
    switchLocale(newLocale);
  };

  const renderNavLink = (item: { name: string; path: string; icon: React.ReactNode }) => (
    <Link
      key={item.path}
      to={item.path}
      onClick={onClose}
      title={item.name}
      aria-current={isActive(item.path) ? 'page' : undefined}
      className={`group flex items-center px-5 py-3 text-sm font-medium transition-colors ${borderSide} ${
        isActive(item.path)
          ? `text-white bg-gray-800 ${borderActive}`
          : 'text-gray-400 hover:text-white hover:bg-gray-800 border-transparent'
      }`}
    >
      <span
        className={`${iconMargin} ${
          isActive(item.path)
            ? 'text-[#0055FF]'
            : 'text-gray-500 group-hover:text-white transition-colors'
        }`}
      >
        {item.icon}
      </span>
      {item.name}
    </Link>
  );

  return (
    <aside
      className={`${sidebarPosition} bg-[#1A1C20] border-gray-800 flex flex-col z-50 ${isRTL ? 'border-l' : 'border-r'}`}
      aria-label={t('common.openNavigation')}
    >
      {/* Mobile close button */}
      <button
        onClick={onClose}
        aria-label={t('common.closeNavigation')}
        className={`${closeButtonPosition} text-gray-400 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0055FF] rounded`}
      >
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>

      {/* Header */}
      <div className="flex flex-col items-center py-5 px-4 border-b border-gray-800 bg-[#15171a]">
        {/* Logo */}
        <img
          src="/assets/brand-helix-core.png"
          alt={t('app.name')}
          className="h-12 w-auto object-contain animate-reactor mb-2"
        />
        {/* Name */}
        <span className="font-['Inter'] font-bold text-lg tracking-tight text-white leading-tight">
          {t('app.name')}
        </span>
        {/* Version */}
        <span className="mt-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-[#0055FF]/20 text-[#3B82F6] border border-[#0055FF]/30 uppercase tracking-wide">
          v{import.meta.env.VITE_APP_VERSION}
        </span>
      </div>

      {/* Main Navigation */}
      <nav className="flex-1 overflow-y-auto py-6 space-y-1">
        {[...navItems, ...importItem].map(renderNavLink)}

        {/* System Section */}
        {systemItems.length > 0 && (
          <div className="pt-4 pb-2">
            <div className="px-5 text-xs font-semibold text-gray-600 uppercase tracking-wider">
              {t('nav.system')}
            </div>
          </div>
        )}

        {[...systemItems, ...profileItem].map(renderNavLink)}
      </nav>

      {/* Language Switch */}
      <div className="px-4 py-2 border-t border-gray-800">
        <button
          onClick={handleLanguageSwitch}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-gray-400 hover:text-white hover:bg-gray-800 rounded transition-colors"
          title={t('settings.language')}
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5h12M9 3v2m1.048 9.5A18.022 18.022 0 016.412 9m6.088 9h7M11 21l5-10 5 10M12.751 5C11.783 10.77 8.07 15.61 3 18.129" />
          </svg>
          {locale === 'ar' ? 'English' : 'العربية'}
        </button>
      </div>

      {/* User Footer */}
      <div className="border-t border-gray-800 p-4 bg-[#15171a]">
        <div className="flex items-center">
          <div className="flex-shrink-0">
            <div className="h-8 w-8 rounded bg-gray-700 flex items-center justify-center text-white font-bold text-xs">
              {getUserInitials()}
            </div>
          </div>
          <div className={userInfoMargin}>
            <p className="text-sm font-medium text-white">{user?.username || 'User'}</p>
            <p className="text-xs text-gray-500">{getRoleDisplay()}</p>
          </div>
          <button
            onClick={handleLogout}
            className={`${logoutButtonMargin} text-gray-500 hover:text-white transition-colors`}
            title={t('auth.logout')}
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
              />
            </svg>
          </button>
        </div>
      </div>
    </aside>
  );
};
