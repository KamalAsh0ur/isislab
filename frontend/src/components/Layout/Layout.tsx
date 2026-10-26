import { useState } from 'react';
import type { ReactNode } from 'react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { DemoBanner } from './DemoBanner';
import { useLocale } from '../../context/LocaleContext';
import { useTranslation } from '../../i18n';
import { useNavigation } from '../../context/NavigationContext';

interface LayoutProps {
  children: ReactNode;
}

export const Layout = ({ children }: LayoutProps) => {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { isRTL } = useLocale();
  const { t } = useTranslation();
  const { sidebarMode } = useNavigation();

  const isAlwaysExpanded = sidebarMode === 'expanded';

  // Margin for main content: Mode B is 256px (w-64); Mode A is 70px collapsed
  const contentMarginClass = isAlwaysExpanded
    ? (isRTL ? 'md:mr-64' : 'md:ml-64')
    : (isRTL ? 'md:mr-[70px]' : 'md:ml-[70px]');

  return (
    <div className="min-h-screen bg-slate-50/50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-2 focus:inset-inline-start-2 focus:bg-white focus:text-blue-600 focus:px-4 focus:py-2 focus:rounded focus:shadow-md focus:ring-2 focus:ring-blue-500"
      >
        {t('common.skipToContent')}
      </a>

      <Sidebar 
        isOpen={mobileSidebarOpen} 
        onClose={() => setMobileSidebarOpen(false)} 
      />

      {/* Mobile drawer backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden animate-fade-in"
          aria-hidden="true"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <div className={`${contentMarginClass} flex flex-col min-h-screen transition-all duration-300`}>
        <DemoBanner />
        <Header onMenuClick={() => setMobileSidebarOpen(true)} />
        <main id="main-content" tabIndex={-1} className="flex-1 p-6 lg:p-8 page-transition">
          {children}
        </main>
      </div>
    </div>
  );
};

export default Layout;
