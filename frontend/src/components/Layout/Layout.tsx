import { useState } from 'react';
import type { ReactNode } from 'react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { useLocale } from '../../context/LocaleContext';
import { useTranslation } from '../../i18n';

interface LayoutProps {
  children: ReactNode;
}

export const Layout = ({ children }: LayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isRTL } = useLocale();
  const { t } = useTranslation();

  return (
    <div className="min-h-screen bg-[#F4F5F7]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-2 focus:inset-inline-start-2 focus:bg-white focus:text-[#0055FF] focus:px-4 focus:py-2 focus:rounded focus:shadow-md focus:ring-2 focus:ring-[#0055FF]"
      >
        {t('common.skipToContent')}
      </a>

      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Mobile drawer backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          aria-hidden="true"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <div className={`${isRTL ? 'md:mr-64' : 'md:ml-64'} flex flex-col min-h-screen`}>
        <Header onMenuClick={() => setSidebarOpen(true)} />
        <main id="main-content" tabIndex={-1} className="flex-1 p-6 lg:p-8 page-transition">
          {children}
        </main>
      </div>
    </div>
  );
};
