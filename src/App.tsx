import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HospitalDataProvider } from './context/HospitalDataContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './components/LoginPage';
import { AppShell } from './components/AppShell';
import { ToastContainer, ToastMessage } from './components/Toast';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ConfirmProvider } from './context/ConfirmContext';
import { PageKey } from './types/hospital';
import { TRANSLATIONS } from './i18n/translations';

const ModalityMonthlyAccount = lazy(() =>
  import('./components/ModalityMonthlyAccount').then((m) => ({ default: m.ModalityMonthlyAccount }))
);
const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage }))
);
const DoctorsPage = lazy(() =>
  import('./pages/DoctorsPage').then((m) => ({ default: m.DoctorsPage }))
);
const StaffPage = lazy(() =>
  import('./pages/StaffPage').then((m) => ({ default: m.StaffPage }))
);
const MarketingPage = lazy(() =>
  import('./pages/MarketingPage').then((m) => ({ default: m.MarketingPage }))
);
const PatientsPage = lazy(() =>
  import('./pages/PatientsPage').then((m) => ({ default: m.PatientsPage }))
);
const AppointmentsPage = lazy(() =>
  import('./pages/AppointmentsPage').then((m) => ({ default: m.AppointmentsPage }))
);
const SerialSummaryPage = lazy(() =>
  import('./pages/SerialSummaryPage').then((m) => ({ default: m.SerialSummaryPage }))
);
const ReportEntryPage = lazy(() =>
  import('./pages/ReportEntryPage').then((m) => ({ default: m.ReportEntryPage }))
);
const ReportDeliveryPage = lazy(() =>
  import('./pages/ReportDeliveryPage').then((m) => ({ default: m.ReportDeliveryPage }))
);
const PhoneCallsPage = lazy(() =>
  import('./pages/PhoneCallsPage').then((m) => ({ default: m.PhoneCallsPage }))
);
const ReferralsPage = lazy(() =>
  import('./pages/ReferralsPage').then((m) => ({ default: m.ReferralsPage }))
);
const RpRegisterPage = lazy(() =>
  import('./pages/RpRegisterPage').then((m) => ({ default: m.RpRegisterPage }))
);
const TestPricesPage = lazy(() =>
  import('./pages/TestPricesPage').then((m) => ({ default: m.TestPricesPage }))
);
const OtManagementPage = lazy(() =>
  import('./pages/OtManagementPage').then((m) => ({ default: m.OtManagementPage }))
);
const ReportsCenterPage = lazy(() =>
  import('./pages/ReportsCenterPage').then((m) => ({ default: m.ReportsCenterPage }))
);
const UsersPage = lazy(() =>
  import('./pages/UsersPage').then((m) => ({ default: m.UsersPage }))
);
const PermissionsPage = lazy(() =>
  import('./pages/PermissionsPage').then((m) => ({ default: m.PermissionsPage }))
);
const AuditLogsPage = lazy(() =>
  import('./pages/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const ImportantLinksPage = lazy(() =>
  import('./pages/ImportantLinksPage').then((m) => ({ default: m.ImportantLinksPage }))
);
const FmHotelPage = lazy(() =>
  import('./pages/FmHotelPage').then((m) => ({ default: m.FmHotelPage }))
);
const FmRestaurantPage = lazy(() =>
  import('./pages/FmRestaurantPage').then((m) => ({ default: m.FmRestaurantPage }))
);
const FmConventionPage = lazy(() =>
  import('./pages/FmConventionPage').then((m) => ({ default: m.FmConventionPage }))
);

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
    if (
      userAccount &&
      activePage !== 'important_links' &&
      activePage !== 'serial_summary' &&
      activePage !== 'fm_hotel' &&
      activePage !== 'fm_restaurant' &&
      activePage !== 'fm_convention' &&
      !hasPermission(activePage)
    ) {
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
        <OfflineIndicator />
      </>
    );
  }

  const renderPage = () => {
    if (
      activePage !== 'important_links' &&
      activePage !== 'serial_summary' &&
      activePage !== 'fm_hotel' &&
      activePage !== 'fm_restaurant' &&
      activePage !== 'fm_convention' &&
      !hasPermission(activePage)
    ) {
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
      case 'serial_summary':
        return <SerialSummaryPage />;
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
      case 'fm_hotel':
        return <FmHotelPage onToast={pushToast} />;
      case 'fm_restaurant':
        return <FmRestaurantPage onToast={pushToast} />;
      case 'fm_convention':
        return <FmConventionPage onToast={pushToast} />;
      default:
        return <DashboardPage onNavigate={setActivePage} onToast={pushToast} />;
    }
  };

  return (
    <>
      <AppShell activePage={activePage} onNavigate={setActivePage}>
        <Suspense
          fallback={
            <div className="bg-white border border-orange-100 rounded-2xl p-10 flex items-center justify-center gap-3 text-sm font-semibold text-[#7A2B06]">
              <div className="w-5 h-5 border-2 border-[#F26722] border-t-transparent rounded-full animate-spin" />
              <span>{t.common.loading}</span>
            </div>
          }
        >
          {renderPage()}
        </Suspense>
      </AppShell>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <OfflineIndicator />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ConfirmProvider>
          <HospitalDataProvider>
            <AppContent />
          </HospitalDataProvider>
        </ConfirmProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
