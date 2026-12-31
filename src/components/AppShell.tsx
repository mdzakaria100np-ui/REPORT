import { ReactNode, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  HeartPulse,
  History,
  Hotel,
  Languages,
  LayoutDashboard,
  Link2,
  LogOut,
  Megaphone,
  Menu,
  PhoneCall,
  RefreshCw,
  Scissors,
  Settings,
  Share2,
  ShieldCheck,
  Stethoscope,
  UserCog,
  Users,
  UserSquare2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { PageKey } from '../types/hospital';
import { HospitalLogo } from './HospitalLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { formatDisplayTime12h, getDhakaDisplayDateTime } from '../utils/timezone';

interface AppShellProps {
  activePage: PageKey;
  onNavigate: (page: PageKey) => void;
  children: ReactNode;
}

interface NavItem {
  key: PageKey;
  icon: typeof LayoutDashboard;
  iconTone: string;
  headerIconBg: string;
}

interface NavGroup {
  labelKey: keyof typeof TRANSLATIONS.en.navGroups;
  headingTone: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'overview',
    headingTone: 'text-[#FDE68A]',
    items: [
      {
        key: 'dashboard',
        icon: LayoutDashboard,
        iconTone: 'text-[#F7941D]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'serial_summary',
        icon: BarChart3,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
    ],
  },
  {
    labelKey: 'operations',
    headingTone: 'text-amber-200/90',
    items: [
      {
        key: 'appointments',
        icon: CalendarClock,
        iconTone: 'text-amber-300',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'report_entry',
        icon: BookOpen,
        iconTone: 'text-amber-300',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'report_delivery',
        icon: FileCheck2,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'rp_register',
        icon: ClipboardCheck,
        iconTone: 'text-[#F7941D]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'referrals',
        icon: Share2,
        iconTone: 'text-amber-300',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'phone_calls',
        icon: PhoneCall,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
    ],
  },
  {
    labelKey: 'diagnostics',
    headingTone: 'text-amber-200/90',
    items: [
      {
        key: 'patients',
        icon: UserSquare2,
        iconTone: 'text-[#F7941D]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'doctors',
        icon: Stethoscope,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#C9480B] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'staff',
        icon: Users,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'marketing',
        icon: Megaphone,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'test_prices',
        icon: FlaskConical,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'ot_management',
        icon: Scissors,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#9A3406] to-[#F26722] border-b-2 border-[#5A1803] shadow-md',
      },
    ],
  },
  {
    labelKey: 'accounting',
    headingTone: 'text-amber-200/90',
    items: [
      {
        key: 'ultrasound_accounts',
        icon: Activity,
        iconTone: 'text-amber-300',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'ecg_accounts',
        icon: HeartPulse,
        iconTone: 'text-[#F7941D]',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'reports_center',
        icon: BarChart3,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'important_links',
        icon: Link2,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'fm_hotel',
        icon: Hotel,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#9A3406] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'fm_restaurant',
        icon: UtensilsCrossed,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#7A2B06] to-[#F26722] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'fm_convention',
        icon: Building2,
        iconTone: 'text-[#FFE484]',
        headerIconBg: 'bg-gradient-to-br from-[#5C1F05] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
    ],
  },
  {
    labelKey: 'administration',
    headingTone: 'text-amber-200/90',
    items: [
      {
        key: 'users',
        icon: UserCog,
        iconTone: 'text-amber-300',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'permissions',
        icon: ShieldCheck,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'audit_logs',
        icon: History,
        iconTone: 'text-[#FDE68A]',
        headerIconBg: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
      {
        key: 'settings',
        icon: Settings,
        iconTone: 'text-[#F7941D]',
        headerIconBg: 'bg-gradient-to-br from-[#9A3406] to-[#F7941D] border-b-2 border-[#5A1803] shadow-md',
      },
    ],
  },
];

export function AppShell({ activePage, onNavigate, children }: AppShellProps) {
  const { lang, setLang, userAccount, sessionInfo, signOut, hasPermission, demoMode, exitDemoMode, settings } = useAuth();
  const { refreshAll, loading } = useHospitalData();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [clockLabel, setClockLabel] = useState(() => getDhakaDisplayDateTime());

  // Ensure light mode is restored cleanly if dark mode was previously saved
  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      window.localStorage.removeItem('lb_hospital_theme');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setClockLabel(getDhakaDisplayDateTime());
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  const operatorInitials = (userAccount?.fullName || userAccount?.username || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('');

  const t = TRANSLATIONS[lang];
  const hospitalTitle =
    lang === 'bn'
      ? settings?.hospitalNameBn || t.hospitalName
      : settings?.hospitalNameEn || t.hospitalName;

  const activeMeta =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.key === activePage) || NAV_GROUPS[0].items[0];
  const ActivePageIcon = activeMeta.icon;

  const handleSelectPage = (key: PageKey) => {
    onNavigate(key);
    setMobileOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full menu-3d-shell text-white">
      <div className="h-1.5 w-full spectrum-bar shrink-0" />

      {/* Hospital Brand Header */}
      <div className="px-4 py-4 border-b border-amber-300/20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <HospitalLogo size="sm" />
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-white truncate leading-snug">
              {hospitalTitle}
            </p>
            <p className="text-[11.5px] text-[#FDE68A]/95 truncate mt-0.5 tabular-nums">
              {clockLabel}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-orange-50 hover:bg-white/10 shrink-0 cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Grouped 3D Navigation */}
      <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-3 space-y-3">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            item.key === 'important_links' ||
            item.key === 'serial_summary' ||
            item.key === 'fm_hotel' ||
            item.key === 'fm_restaurant' ||
            item.key === 'fm_convention'
              ? true
              : hasPermission(item.key)
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.labelKey} className="menu-3d-group rounded-2xl p-2 space-y-1">
              <p className={`px-2.5 pt-1 pb-1 text-[11.5px] font-bold tracking-wider ${group.headingTone}`}>
                {t.navGroups[group.labelKey]}
              </p>
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectPage(item.key)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-[13.5px] leading-[1.4] font-medium whitespace-nowrap cursor-pointer ${
                      active
                        ? 'menu-3d-btn-active text-white font-semibold'
                        : 'menu-3d-btn-idle text-orange-50/95 hover:text-white'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : item.iconTone}`} />
                    <span className="truncate">{t.nav[item.key]}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* User Profile & Sign Out Footer */}
      <div className="p-3 border-t border-amber-300/20 space-y-2.5 bg-black/25">
        <div className="px-3 py-2 rounded-xl bg-white/5 border border-amber-300/20">
          <p className="text-xs font-semibold text-white truncate">{userAccount?.fullName}</p>
          <p className="text-[11.5px] text-[#FDE68A]/85 truncate mt-0.5">
            {userAccount?.roleLabel} · {userAccount?.email}
          </p>
        </div>
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={signOut}
          className="btn-3d-brand w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5 shrink-0" />
          <span>{t.common.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen cinematic-canvas flex">
      {/* Desktop Permanent 3D Sidebar */}
      <aside className="no-print hidden lg:block w-[272px] shrink-0 sticky top-0 h-screen z-20">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full z-10 soft-enter">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="no-print bg-white/90 backdrop-blur-md border-b border-orange-200/80 sticky top-0 z-30 shadow-xs">
          <div className="h-1 w-full spectrum-bar" />
          <div className="px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl bg-gradient-to-b from-orange-50 to-amber-50 border border-slate-200 text-[#9A3406] hover:bg-orange-100 shrink-0 shadow-xs cursor-pointer"
                aria-label="Open navigation menu"
              >
                <Menu className="w-5 h-5" />
              </button>
              <div className={`hidden sm:flex w-10 h-10 rounded-xl ${activeMeta.headerIconBg} text-white items-center justify-center shrink-0`}>
                <ActivePageIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[12.5px] text-[#C9480B] font-semibold truncate leading-snug">{hospitalTitle}</p>
                <h2 className="text-[17px] sm:text-[19px] font-bold text-slate-900 truncate leading-snug">
                  {t.nav[activePage]}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
              {/* Prominent Active Operator Indicator */}
              {userAccount && (
                <button
                  type="button"
                  onClick={() => {
                    if (hasPermission('audit_logs')) onNavigate('audit_logs');
                  }}
                  title={
                    lang === 'bn'
                      ? `বর্তমান অপারেটর: ${userAccount.fullName} (${userAccount.roleLabel})${sessionInfo ? ` · লগইন: ${formatDisplayTime12h(sessionInfo.loginDisplayTime)}` : ''}`
                      : `Active Operator: ${userAccount.fullName} (${userAccount.roleLabel})${sessionInfo ? ` · Logged in: ${formatDisplayTime12h(sessionInfo.loginDisplayTime)}` : ''}`
                  }
                  className={`flex items-center gap-2 px-2.5 sm:px-3 py-1 rounded-xl border border-[#F26722]/40 bg-gradient-to-r from-[#FFF0E6] via-[#FFFAF4] to-[#FFF3EC] shadow-2xs max-w-[190px] sm:max-w-[260px] text-left transition-colors ${
                    hasPermission('audit_logs') ? 'hover:border-[#F26722] cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white text-[11.5px] font-extrabold flex items-center justify-center shrink-0 shadow-xs">
                    {operatorInitials || 'ST'}
                  </div>
                  <div className="min-w-0 leading-snug">
                    <p className="text-[12px] sm:text-[12.5px] font-bold text-[#7A2B06] truncate">
                      {userAccount.fullName}
                    </p>
                    <p className="hidden md:block text-[11px] font-semibold text-[#C9480B] truncate tabular-nums">
                      {userAccount.roleLabel}
                      {sessionInfo ? ` · ${lang === 'bn' ? 'চালু' : 'In'} ${formatDisplayTime12h(sessionInfo.loginDisplayTime)}` : ''}
                    </p>
                  </div>
                </button>
              )}

              {!demoMode && (
                <button
                  type="button"
                  onClick={() => refreshAll()}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-gradient-to-b from-white to-amber-50/75 hover:from-orange-50 hover:to-amber-100/70 border-b-2 border-b-orange-300 text-xs font-semibold text-slate-800 transition-all whitespace-nowrap shrink-0 shadow-2xs cursor-pointer"
                  title="Refresh database records"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#F26722] ${loading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">{lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}</span>
                </button>
              )}

              <PWAInstallButton variant="header" />

              <button
                type="button"
                onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
                className="btn-3d-brand inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Languages className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'English' : 'বাংলা'}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Isolated Demo Banner */}
        {demoMode && (
          <div className="no-print bg-gradient-to-r from-[#FFF0E6] via-[#FFF3EC] to-[#FFF8EB] border-b border-orange-200 px-4 sm:px-6 py-2 flex items-center justify-between gap-4 text-xs text-[#5A1803]">
            <div className="flex items-center gap-2 font-semibold">
              <FileSpreadsheet className="w-4 h-4 shrink-0 text-[#F26722]" />
              <span>{t.common.demoBanner}</span>
            </div>
            <button
              type="button"
              onClick={exitDemoMode}
              className="btn-3d-brand px-3 py-1 rounded-lg text-white font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.common.exitDemo}
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          <div key={activePage} className="page-enter">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
