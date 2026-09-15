import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { useTranslation } from '../../i18n';

interface HeaderProps {
  onMenuClick?: () => void;
}

export const Header = ({ onMenuClick }: HeaderProps) => {
  const { logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const { isRTL } = useLocale();
  const { t } = useTranslation();

  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = searchQuery.trim();
    if (!q) return;
    // Route by the actual ID conventions: orders are "ORD-…", results are
    // "R<digit>…"; everything else searches samples.
    const upper = q.toUpperCase();
    if (upper.startsWith('ORD')) {
      navigate(`/orders?q=${encodeURIComponent(q)}`);
    } else if (/^R\d/.test(upper)) {
      navigate(`/results?q=${encodeURIComponent(q)}`);
    } else {
      navigate(`/samples?q=${encodeURIComponent(q)}`);
    }
    setSearchQuery('');
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  // Generate breadcrumbs from current path using translated route names
  const getBreadcrumbs = () => {
    const path = location.pathname;

    const routeNames: Record<string, string> = {
      '/': t('nav.dashboard'),
      '/samples': t('nav.samples'),
      '/orders': t('nav.orders'),
      '/results': t('nav.results'),
      '/audit-log': t('nav.auditLog'),
      '/users': t('nav.users'),
      '/profile': t('nav.profile'),
      '/import': t('nav.import'),
    };

    return routeNames[path] || t('nav.dashboard');
  };

  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 md:px-8">
      {/* Breadcrumbs - Industrial Wayfinding */}
      <div className="flex items-center text-sm font-medium text-gray-500 font-mono">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label={t('common.openNavigation')}
          className={`md:hidden ${isRTL ? 'ml-3' : 'mr-3'} text-gray-500 hover:text-[#0055FF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0055FF] rounded`}
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <Link to="/" aria-label={t('common.home')} className="hover:text-[#0055FF] transition-colors">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
          </svg>
        </Link>

        <span className="mx-2 text-gray-300">{isRTL ? '\\' : '/'}</span>
        <span className="text-gray-900">{getBreadcrumbs()}</span>
      </div>

      {/* Right Side: Search + Logout */}
      <div className={`flex items-center ${isRTL ? 'space-x-reverse space-x-4' : 'space-x-4'}`}>
        {/* Search Bar */}
        <div className={`flex items-center border border-gray-300 rounded-sm px-3 py-1.5 w-64 gap-2 focus-within:border-[#0055FF] focus-within:ring-1 focus-within:ring-[#0055FF] bg-white`}>
          <svg className="h-4 w-4 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            className="flex-1 text-sm outline-none placeholder-gray-400 bg-transparent min-w-0"
            placeholder={t('common.searchById')}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearch}
            dir="auto"
          />
        </div>

        {/* Logout Button */}
        <button
          onClick={handleLogout}
          className="text-sm font-medium text-gray-500 hover:text-red-600 transition-colors"
        >
          {t('auth.logout')}
        </button>
      </div>
    </header>
  );
};
