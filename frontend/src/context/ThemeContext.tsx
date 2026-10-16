import { createContext, useContext, useEffect } from 'react';
import type { ReactNode } from 'react';

interface ThemeContextType {
  isDarkMode: boolean;
  toggleDarkMode: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  isDarkMode: false,
  toggleDarkMode: () => {},
});

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  useEffect(() => {
    // Pure White Lighted System: ensure .dark class and legacy storage keys are purged
    document.documentElement.classList.remove('dark');
    try {
      localStorage.removeItem('isislab-dark-mode');
      localStorage.removeItem('opensylab-dark-mode');
      localStorage.removeItem('theme');
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, []);

  return (
    <ThemeContext.Provider value={{ isDarkMode: false, toggleDarkMode: () => {} }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
