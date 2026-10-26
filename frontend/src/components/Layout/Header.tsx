import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import { useLocale } from '../../context/LocaleContext';
import { useTranslation } from '../../i18n';
import { Avatar } from '../common/Avatar';
import { useNavigation } from '../../context/NavigationContext';
import { FiSearch, FiLogOut, FiMapPin, FiActivity } from 'react-icons/fi';

interface HeaderProps {
  onMenuClick?: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const { isRTL } = useLocale();
  const { t } = useTranslation();
  const { labName, branchName } = useNavigation();

  const handleSearch = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    const q = searchQuery.trim();
    if (!q) return;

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

  const getBreadcrumbs = () => {
    const path = location.pathname;
    const routeNames: Record<string, string> = {
      '/': t('nav.dashboard'),
      '/patients': t('nav.patients'),
      '/visits': t('nav.visits'),
      '/samples': t('nav.samples'),
      '/orders': t('nav.orders'),
      '/results': t('nav.results'),
      '/billing': t('nav.billing'),
      '/inventory': t('nav.inventory'),
      '/reports': t('nav.reports'),
      '/audit-log': t('nav.auditLog'),
      '/users': t('nav.users'),
      '/profile': t('nav.profile'),
      '/import': t('nav.import'),
      '/settings': t('nav.settings'),
      '/lab-to-lab': t('nav.labToLab'),
      '/catalog/tests': t('nav.catalogTests'),
      '/catalog/profiles': t('nav.catalogProfiles'),
      '/qc': t('nav.qualityControl'),
      '/analyzers': t('nav.analyzers'),
      '/b2b': t('nav.b2b'),
    };
    return routeNames[path] || t('nav.dashboard');
  };

  return (
    <header className="h-16 bg-white/95 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between px-4 md:px-6 sticky top-0 z-30 transition-colors duration-300 shadow-2xs">
      {/* Left Area: Mobile menu trigger + Customer Laboratory Identity & Branch */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onMenuClick}
          aria-label={t('common.openNavigation')}
          className={`md:hidden ${isRTL ? 'ml-2' : 'mr-2'} text-slate-500 hover:text-blue-600 focus:outline-none p-1 rounded-lg`}
        >
          <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>

        {/* Customer Laboratory Identity & Active Branch */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold shrink-0 shadow-2xs">
            <FiActivity className="w-4 h-4 text-blue-600" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs sm:text-sm font-bold text-slate-900 truncate tracking-tight">
              {labName}
            </span>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                <FiMapPin className="w-2.5 h-2.5" />
                <span>{branchName}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Breadcrumb Context Indicator */}
        <div className="hidden lg:flex items-center text-xs font-medium text-slate-400 ms-4 ps-4 border-s border-slate-200">
          <Link to="/" aria-label={t('common.home')} className="hover:text-blue-600 transition-colors">
            {t('nav.dashboard')}
          </Link>
          <span className="mx-2 text-slate-300">{isRTL ? '\\' : '/'}</span>
          <span className="text-slate-700 font-semibold">{getBreadcrumbs()}</span>
        </div>
      </div>

      {/* Right Area: Universal Quick Search + User Profile */}
      <div className={`flex items-center ${isRTL ? 'space-x-reverse space-x-3' : 'space-x-3'}`}>
        {/* Search Bar */}
        <div className="relative hidden sm:block w-48 md:w-64">
          <FiSearch className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
          <input
            type="text"
            placeholder="Search sample, order (ORD...)"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearch}
            className="w-full ps-8 pe-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 text-slate-800 transition-all placeholder:text-slate-400"
          />
        </div>

        {/* User Profile Mini Bar */}
        <div className="flex items-center gap-2 ps-2 border-s border-slate-200">
          <Link to="/profile" className="flex items-center gap-2 hover:opacity-85 transition-opacity" title={user?.username}>
            <Avatar src={user?.avatar} name={user?.full_name || user?.username || 'User'} size="sm" />
            <span className="hidden md:inline text-xs font-semibold text-slate-700 truncate max-w-[100px]">
              {user?.username}
            </span>
          </Link>
          <button
            onClick={handleLogout}
            className="text-slate-400 hover:text-rose-600 transition-colors p-1.5 rounded-lg hover:bg-rose-50"
            title={t('auth.logout')}
            aria-label={t('auth.logout')}
          >
            <FiLogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};

export default Header;
