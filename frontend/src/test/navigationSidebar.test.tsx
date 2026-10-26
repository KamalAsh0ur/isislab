import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { NavigationProvider, useNavigation } from '../context/NavigationContext';
import { Header } from '../components/Layout/Header';
import { AuthProvider } from '../context/AuthContext';
import { LocaleProvider } from '../context/LocaleContext';

const TestComponent = () => {
  const { sidebarMode, setSidebarMode, labName, setLabName, branchName, setBranchName } = useNavigation();

  return (
    <div>
      <Header />
      <div data-testid="sidebar-mode">{sidebarMode}</div>
      <button onClick={() => setSidebarMode('expanded')}>Set Expanded</button>
      <button onClick={() => setSidebarMode('dynamic')}>Set Dynamic</button>
      <button onClick={() => setLabName('Cairo Specialized Labs')}>Change Lab Name</button>
      <button onClick={() => setBranchName('Giza Branch')}>Change Branch</button>
    </div>
  );
};

describe('Navigation, Configurable Sidebar, and Top Header Branding', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('renders customer lab name and active branch badge in header', () => {
    render(
      <LocaleProvider>
        <AuthProvider>
          <NavigationProvider>
            <BrowserRouter>
              <TestComponent />
            </BrowserRouter>
          </NavigationProvider>
        </AuthProvider>
      </LocaleProvider>
    );

    // Initial default laboratory branding
    expect(screen.getByText('Al-Amal Diagnostic Laboratories')).toBeInTheDocument();
    expect(screen.getByText(/Main Branch/i)).toBeInTheDocument();
    expect(screen.getByTestId('sidebar-mode').textContent).toBe('dynamic');
  });

  it('updates sidebar mode and persists to localStorage', () => {
    render(
      <LocaleProvider>
        <AuthProvider>
          <NavigationProvider>
            <BrowserRouter>
              <TestComponent />
            </BrowserRouter>
          </NavigationProvider>
        </AuthProvider>
      </LocaleProvider>
    );

    const expandBtn = screen.getByText('Set Expanded');
    fireEvent.click(expandBtn);

    expect(screen.getByTestId('sidebar-mode').textContent).toBe('expanded');
    expect(localStorage.getItem('isislab_sidebar_mode')).toBe('expanded');

    const dynamicBtn = screen.getByText('Set Dynamic');
    fireEvent.click(dynamicBtn);

    expect(screen.getByTestId('sidebar-mode').textContent).toBe('dynamic');
    expect(localStorage.getItem('isislab_sidebar_mode')).toBe('dynamic');
  });

  it('updates laboratory branding and active branch dynamically', () => {
    render(
      <LocaleProvider>
        <AuthProvider>
          <NavigationProvider>
            <BrowserRouter>
              <TestComponent />
            </BrowserRouter>
          </NavigationProvider>
        </AuthProvider>
      </LocaleProvider>
    );

    fireEvent.click(screen.getByText('Change Lab Name'));
    expect(screen.getByText('Cairo Specialized Labs')).toBeInTheDocument();
    expect(localStorage.getItem('isislab_lab_name')).toBe('Cairo Specialized Labs');

    fireEvent.click(screen.getByText('Change Branch'));
    expect(screen.getByText('Giza Branch')).toBeInTheDocument();
    expect(localStorage.getItem('isislab_branch_name')).toBe('Giza Branch');
  });
});
