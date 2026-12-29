import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HospitalDataProvider } from './context/HospitalDataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './components/LoginPage';
import { AppShell } from './components/AppShell';
import { ToastContainer, ToastMessage } from './components/Toast';
import { ModalityMonthlyAccount } from './components/ModalityMonthlyAccount';
import { DashboardPage } from './pages/DashboardPage';
import { DoctorsPage } from './pages/DoctorsPage';
import { StaffPage } from './pages/StaffPage';
import { MarketingPage } from './pages/MarketingPage';
import { PatientsPage } from './pages/PatientsPage';
import { AppointmentsPage } from './pages/AppointmentsPage';
import { ReportEntryPage } from './pages/ReportEntryPage';
import { ReportDeliveryPage } from './pages/ReportDeliveryPage';
import { PhoneCallsPage } from './pages/PhoneCallsPage';
import { ReferralsPage } from './pages/ReferralsPage';
import { RpRegisterPage } from './pages/RpRegisterPage';
import { TestPricesPage } from './pages/TestPricesPage';
import { OtManagementPage } from './pages/OtManagementPage';
import { ReportsCenterPage } from './pages/ReportsCenterPage';
import { UsersPage } from './pages/UsersPage';
import { PermissionsPage } from './pages/PermissionsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import { ImportantLinksPage } from './pages/ImportantLinksPage';
import { PageKey } from './types/hospital';
import { TRANSLATIONS } from './i18n/translations';

function AppContent() {
  const { authReady, userAccount, hasPermission, lang } = useAuth();
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const t = TRANSLATIONS[lang];

  const pushToast = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    if (userAccount && activePage !== 'important_links' && !hasPermission(activePage)) {
      setActivePage('dashboard');
    }
  }, [userAccount, activePage, hasPermission]);

  if (!authReady) {
    return (
      <div className="min-h-screen cinematic-canvas flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-[#F26722] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-[#7A2B06]">{t.common.loading}</p>
        </div>
      </div>
    );
  }

  if (!userAccount) {
    return (
      <>
        <LoginPage />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const renderPage = () => {
    if (activePage !== 'important_links' && !hasPermission(activePage)) {
      return (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
          <ShieldAlert className="w-8 h-8 text-[#F26722] mx-auto mb-2" />
          <h3 className="text-base font-semibold text-stone-900">
            {lang === 'bn' ? 'প্রবেশাধিকার নেই' : 'Access Restricted'}
          </h3>
          <p className="text-sm text-slate-500 mt-1">
            {lang === 'bn'
              ? 'এই মডিউলে প্রবেশের অনুমতি আপনার অ্যাকাউন্টে সক্রিয় নেই।'
              : 'Your account does not have permission to open this module.'}
          </p>
        </div>
      );
    }

    switch (activePage) {
      case 'dashboard':
        return <DashboardPage onNavigate={setActivePage} onToast={pushToast} />;
      case 'doctors':
        return <DoctorsPage onToast={pushToast} />;
      case 'staff':
        return <StaffPage onToast={pushToast} />;
      case 'marketing':
        return <MarketingPage onToast={pushToast} />;
      case 'patients':
        return <PatientsPage onToast={pushToast} onNavigate={setActivePage} />;
      case 'appointments':
        return <AppointmentsPage onToast={pushToast} />;
      case 'report_entry':
        return <ReportEntryPage onToast={pushToast} onNavigate={setActivePage} />;
      case 'report_delivery':
        return <ReportDeliveryPage onToast={pushToast} />;
      case 'phone_calls':
        return <PhoneCallsPage onToast={pushToast} />;
      case 'referrals':
        return <ReferralsPage onToast={pushToast} />;
      case 'rp_register':
        return <RpRegisterPage onToast={pushToast} />;
      case 'test_prices':
        return <TestPricesPage onToast={pushToast} />;
      case 'ot_management':
        return <OtManagementPage onToast={pushToast} />;
      case 'ultrasound_accounts':
        return <ModalityMonthlyAccount accountType="ultrasound" onToast={pushToast} />;
      case 'ecg_accounts':
        return <ModalityMonthlyAccount accountType="ecg" onToast={pushToast} />;
      case 'reports_center':
        return <ReportsCenterPage />;
      case 'users':
        return <UsersPage onToast={pushToast} />;
      case 'permissions':
        return <PermissionsPage onToast={pushToast} />;
      case 'audit_logs':
        return <AuditLogsPage />;
      case 'settings':
        return <SettingsPage onToast={pushToast} />;
      case 'important_links':
        return <ImportantLinksPage onToast={pushToast} />;
      default:
        return <DashboardPage onNavigate={setActivePage} onToast={pushToast} />;
    }
  };

  return (
    <>
      <AppShell activePage={activePage} onNavigate={setActivePage}>
        {renderPage()}
      </AppShell>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HospitalDataProvider>
          <AppContent />
        </HospitalDataProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
