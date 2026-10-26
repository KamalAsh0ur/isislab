import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { LocaleProvider } from './context/LocaleContext';
import { ToastProvider } from './components/common/Toast';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ProtectedRoute } from './components/Auth/ProtectedRoute';
import { ActivationGate } from './components/Auth/ActivationGate';
import { DemoBanner } from './components/Layout/DemoBanner';
import { NavigationProvider } from './context/NavigationContext';

// Lazy-loaded route components for high performance, instant page navigation, and code splitting
const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Samples = lazy(() => import('./pages/Samples'));
const Orders = lazy(() => import('./pages/Orders'));
const Results = lazy(() => import('./pages/Results'));
const Patients = lazy(() => import('./pages/Patients'));
const PatientProfile = lazy(() => import('./pages/PatientProfile'));
const PatientHistory = lazy(() => import('./pages/PatientHistory'));
const Users = lazy(() => import('./pages/Users'));
const AuditLog = lazy(() => import('./pages/AuditLog'));
const Profile = lazy(() => import('./pages/Profile'));
const Import = lazy(() => import('./pages/Import'));
const CatalogTests = lazy(() => import('./pages/CatalogTests'));
const CatalogProfiles = lazy(() => import('./pages/CatalogProfiles'));
const Billing = lazy(() => import('./pages/Billing'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Inventory = lazy(() => import('./pages/Inventory'));
const LabToLab = lazy(() => import('./pages/LabToLab'));
const QualityControl = lazy(() => import('./pages/QualityControl'));
const Analyzers = lazy(() => import('./pages/Analyzers'));
const B2bManagement = lazy(() => import('./pages/B2bManagement'));
const VisitReport = lazy(() => import('./components/Reports/VisitReport').then((m) => ({ default: m.VisitReport })));
const OrderReportPage = lazy(() => import('./pages/VisitReport'));

const PageFallback = () => (
  <div className="flex items-center justify-center min-h-[50vh] p-8">
    <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin"></div>
  </div>
);

function App() {
  return (
    <ErrorBoundary>
      <LocaleProvider>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <ActivationGate>
                <NavigationProvider>
                  <BrowserRouter>
                    <DemoBanner />
                    <Suspense fallback={<PageFallback />}>
                      <Routes>
                        <Route path="/login" element={<Login />} />
                        <Route
                          path="/"
                          element={
                            <ProtectedRoute>
                              <Dashboard />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/samples"
                          element={
                            <ProtectedRoute>
                              <Samples />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/orders"
                          element={
                            <ProtectedRoute>
                              <Orders />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/results"
                          element={
                            <ProtectedRoute>
                              <Results />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/patients"
                          element={
                            <ProtectedRoute>
                              <Patients />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/patients/new"
                          element={
                            <ProtectedRoute>
                              <Navigate to="/patients?create=true" replace />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/patients/:id"
                          element={
                            <ProtectedRoute>
                              <PatientProfile />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/patients/:id/history"
                          element={
                            <ProtectedRoute>
                              <PatientHistory />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/billing"
                          element={
                            <ProtectedRoute>
                              <Billing />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/reports"
                          element={
                            <ProtectedRoute>
                              <Reports />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/lab-to-lab"
                          element={
                            <ProtectedRoute>
                              <LabToLab />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/qc"
                          element={
                            <ProtectedRoute>
                              <QualityControl />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/analyzers"
                          element={
                            <ProtectedRoute>
                              <Analyzers />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/b2b"
                          element={
                            <ProtectedRoute>
                              <B2bManagement />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/print/visit/:id"
                          element={
                            <ProtectedRoute>
                              <VisitReport />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/reports/order/:id"
                          element={
                            <ProtectedRoute>
                              <OrderReportPage />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/print/order/:id"
                          element={
                            <ProtectedRoute>
                              <OrderReportPage />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/catalog/tests"
                          element={
                            <ProtectedRoute requiredRole="ADMIN">
                              <CatalogTests />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/catalog/profiles"
                          element={
                            <ProtectedRoute requiredRole="ADMIN">
                              <CatalogProfiles />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/users"
                          element={
                            <ProtectedRoute requiredRole="ADMIN">
                              <Users />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/audit-log"
                          element={
                            <ProtectedRoute requiredRole="ADMIN">
                              <AuditLog />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/profile"
                          element={
                            <ProtectedRoute>
                              <Profile />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/inventory"
                          element={
                            <ProtectedRoute requiredRole="STAFF">
                              <Inventory />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/import"
                          element={
                            <ProtectedRoute requiredRole="OPERATOR">
                              <Import />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/settings"
                          element={
                            <ProtectedRoute requiredRole="ADMIN">
                              <Settings />
                            </ProtectedRoute>
                          }
                        />
                        <Route path="*" element={<Navigate to="/" replace />} />
                      </Routes>
                    </Suspense>
                  </BrowserRouter>
                </NavigationProvider>
              </ActivationGate>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </LocaleProvider>
    </ErrorBoundary>
  );
}

export default App;
