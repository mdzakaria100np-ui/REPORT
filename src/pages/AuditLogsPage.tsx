import { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileSpreadsheet,
  LogIn,
  LogOut,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { AuditActionType, AuditLog } from '../types/hospital';
import { exportToExcel } from '../utils/exportUtils';
import { formatDisplayDate, formatDisplayTime12h, getDhakaDateString } from '../utils/timezone';
import { DateInput } from '../components/DateInput';

const ACTION_TYPES: ('ALL' | AuditActionType)[] = [
  'ALL',
  'Login',
  'Logout',
  'Create',
  'Edit',
  'Archive',
  'Approve',
  'Finalize',
  'Reopen',
  'Export',
];

interface StaffSessionRow {
  sessionId: string;
  username: string;
  roleLabel: string;
  loginDate: string;
  loginTime: string;
  logoutDate: string;
  logoutTime: string;
  durationMinutes: number | null;
  status: 'Active' | 'Closed';
}

interface StaffSummaryRow {
  key: string;
  username: string;
  roleLabel: string;
  loginCount: number;
  logoutCount: number;
  totalActions: number;
  lastLogin: string;
  lastLogout: string;
  lastActivity: string;
  lastAuthEvent: 'Login' | 'Logout' | 'None';
}

function parseJsonSafe(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function AuditLogsPage() {
  const { lang, demoMode, userAccount, sessionInfo } = useAuth();
  const { auditLogs, loading, refreshAll } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [activeTab, setActiveTab] = useState<'sessions' | 'all'>('sessions');
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState<'ALL' | AuditActionType>('ALL');
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [inspectLog, setInspectLog] = useState<AuditLog | null>(null);

  const pageSize = 25;

  const moduleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const l of auditLogs) {
      if (l.moduleName) set.add(l.moduleName);
    }
    return Array.from(set).sort();
  }, [auditLogs]);

  const dateAndSearchLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (startDate && l.date < startDate) return false;
      if (endDate && l.date > endDate) return false;
      if (!q) return true;
      return (
        l.username.toLowerCase().includes(q) ||
        l.moduleName.toLowerCase().includes(q) ||
        l.recordId.toLowerCase().includes(q) ||
        l.previousValue.toLowerCase().includes(q) ||
        l.newValue.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, startDate, endDate, searchTerm]);

  const filteredLogs = useMemo(() => {
    return dateAndSearchLogs.filter((l) => {
      if (actionFilter !== 'ALL' && l.actionType !== actionFilter) return false;
      if (moduleFilter !== 'ALL' && l.moduleName !== moduleFilter) return false;
      return true;
    });
  }, [dateAndSearchLogs, actionFilter, moduleFilter]);

  // Build per-staff usage summary from filtered date/search range
  const staffSummary = useMemo<StaffSummaryRow[]>(() => {
    const sorted = [...dateAndSearchLogs].sort((a, b) => {
      const ka = `${a.date} ${a.time}`;
      const kb = `${b.date} ${b.time}`;
      return kb.localeCompare(ka);
    });

    const map = new Map<string, StaffSummaryRow>();
    for (const log of sorted) {
      const key = log.actorUid || log.username;
      const meta = parseJsonSafe(log.newValue);
      const roleLabel = typeof meta?.roleLabel === 'string' ? meta.roleLabel : '';
      const stamp = `${log.date} ${log.time}`;
      let row = map.get(key);
      if (!row) {
        row = {
          key,
          username: log.username || 'Unknown',
          roleLabel,
          loginCount: 0,
          logoutCount: 0,
          totalActions: 0,
          lastLogin: '',
          lastLogout: '',
          lastActivity: stamp,
          lastAuthEvent: 'None',
        };
        map.set(key, row);
      }
      if (!row.roleLabel && roleLabel) row.roleLabel = roleLabel;

      if (log.actionType === 'Login') {
        row.loginCount += 1;
        if (!row.lastLogin) row.lastLogin = stamp;
        if (row.lastAuthEvent === 'None') row.lastAuthEvent = 'Login';
      } else if (log.actionType === 'Logout') {
        row.logoutCount += 1;
        if (!row.lastLogout) row.lastLogout = stamp;
        if (row.lastAuthEvent === 'None') row.lastAuthEvent = 'Logout';
      } else {
        row.totalActions += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.lastActivity.localeCompare(a.lastActivity));
  }, [dateAndSearchLogs]);

  // Build Login / Logout session history rows
  const sessionRows = useMemo<StaffSessionRow[]>(() => {
    const authLogs = dateAndSearchLogs
      .filter((l) => l.actionType === 'Login' || l.actionType === 'Logout')
      .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

    const bySession = new Map<string, StaffSessionRow>();
    for (const log of authLogs) {
      const meta = parseJsonSafe(log.newValue);
      const prevMeta = parseJsonSafe(log.previousValue);
      const sid = log.recordId || log.logId;
      let row = bySession.get(sid);
      if (!row) {
        row = {
          sessionId: sid,
          username: log.username,
          roleLabel: typeof meta?.roleLabel === 'string' ? meta.roleLabel : '',
          loginDate: '',
          loginTime: '',
          logoutDate: '',
          logoutTime: '',
          durationMinutes: null,
          status: 'Active',
        };
        bySession.set(sid, row);
      }
      if (!row.roleLabel && typeof meta?.roleLabel === 'string') {
        row.roleLabel = meta.roleLabel;
      }
      if (log.actionType === 'Login') {
        row.loginDate = log.date;
        row.loginTime = log.time;
      } else if (log.actionType === 'Logout') {
        row.logoutDate = log.date;
        row.logoutTime = log.time;
        row.status = 'Closed';
        if (typeof meta?.durationMinutes === 'number') {
          row.durationMinutes = meta.durationMinutes;
        }
        if (!row.loginDate && typeof prevMeta?.loginDate === 'string') {
          row.loginDate = prevMeta.loginDate;
        }
        if (!row.loginTime && typeof prevMeta?.loginTime === 'string') {
          row.loginTime = prevMeta.loginTime;
        }
      }
    }

    return Array.from(bySession.values()).sort((a, b) => {
      const ka = `${a.loginDate || a.logoutDate} ${a.loginTime || a.logoutTime}`;
      const kb = `${b.loginDate || b.logoutDate} ${b.loginTime || b.logoutTime}`;
      return kb.localeCompare(ka);
    });
  }, [dateAndSearchLogs]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const actionLabel = (action: AuditActionType | 'ALL'): string => {
    if (lang !== 'bn') return action === 'ALL' ? 'All Actions' : action;
    switch (action) {
      case 'ALL':
        return 'সকল কার্যক্রম';
      case 'Login':
        return 'লগইন (Login)';
      case 'Logout':
        return 'লগআউট (Logout)';
      case 'Create':
        return 'নতুন তৈরি';
      case 'Edit':
        return 'সম্পাদনা';
      case 'Archive':
        return 'আর্কাইভ';
      case 'Approve':
        return 'অনুমোদন';
      case 'Finalize':
        return 'চূড়ান্ত লক';
      case 'Reopen':
        return 'পুনরায় খোলা';
      case 'Export':
        return 'এক্সপোর্ট';
      default:
        return action;
    }
  };

  const formatJsonPreview = (raw: string): string => {
    if (!raw) return '—';
    try {
      return JSON.stringify(JSON.parse(raw), null, 2);
    } catch {
      return raw;
    }
  };

  const handleExport = () => {
    if (activeTab === 'sessions') {
      exportToExcel(
        `LB-Hospital-Staff-Sessions-${getDhakaDateString()}.xlsx`,
        'Staff Usage Sessions',
        sessionRows,
        [
          { header: 'Session ID', value: (r) => r.sessionId },
          { header: 'Staff Name', value: (r) => r.username },
          { header: 'Role', value: (r) => r.roleLabel || '—' },
          { header: 'Login Date', value: (r) => (r.loginDate ? formatDisplayDate(r.loginDate) : '—') },
          { header: 'Login Time', value: (r) => (r.loginTime ? formatDisplayTime12h(r.loginTime) : '—') },
          { header: 'Logout Date', value: (r) => (r.logoutDate ? formatDisplayDate(r.logoutDate) : '—') },
          { header: 'Logout Time', value: (r) => (r.logoutTime ? formatDisplayTime12h(r.logoutTime) : '—') },
          { header: 'Duration (Min)', value: (r) => (r.durationMinutes !== null ? r.durationMinutes : 'Active') },
          { header: 'Status', value: (r) => r.status },
        ]
      );
      return;
    }

    exportToExcel(
      `LB-Hospital-Audit-Logs-${getDhakaDateString()}.xlsx`,
      'Audit Logs',
      filteredLogs,
      [
        { header: 'Log ID', value: (r) => r.logId },
        { header: 'Date (Dhaka)', value: (r) => formatDisplayDate(r.date) },
        { header: 'Time (Dhaka)', value: (r) => formatDisplayTime12h(r.time) },
        { header: 'User', value: (r) => r.username },
        { header: 'Action', value: (r) => r.actionType },
        { header: 'Module', value: (r) => r.moduleName },
        { header: 'Record ID', value: (r) => r.recordId },
        { header: 'Previous Value', value: (r) => r.previousValue },
        { header: 'New Value', value: (r) => r.newValue },
      ]
    );
  };

  return (
    <div className="space-y-5">
      {/* Current Live Operator Strip */}
      {userAccount && (
        <div className="bg-gradient-to-r from-[#FFF0E6] via-[#FFFAF4] to-[#FFF3EC] border border-[#F26722]/35 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shrink-0 shadow-xs">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11.5px] font-bold text-[#F26722]">
                {lang === 'bn' ? 'বর্তমানে সফটওয়্যার চালাচ্ছেন' : 'Currently Operating Software'}
              </p>
              <p className="text-sm font-extrabold text-[#5C1F05] truncate">
                {userAccount.fullName} · <span className="font-semibold text-[#F26722]">{userAccount.roleLabel}</span>
              </p>
            </div>
          </div>
          {sessionInfo && (
            <div className="text-xs font-semibold text-[#7A2B06] tabular-nums shrink-0">
              {lang === 'bn' ? 'লগইন সময়:' : 'Session Started:'}{' '}
              <strong className="text-[#5C1F05]">
                {formatDisplayDate(sessionInfo.loginDate)} · {formatDisplayTime12h(sessionInfo.loginDisplayTime)}
              </strong>
            </div>
          )}
        </div>
      )}

      {/* Filter Controls & View Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn' ? 'স্টাফ ব্যবহারের হিসাব ও অডিট লগ' : 'Staff Usage Tracker & Immutable Audit Log'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'কে কখন লগইন ও লগআউট করেছে এবং কোন রেকর্ড তৈরি বা পরিবর্তন করেছে তার অপরিবর্তনীয় হিসাব এখানে সংরক্ষিত থাকে।'
                : 'Immutable log tracking who signed in/out, how long they operated, and every record change with Bangladesh timestamps.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!demoMode && (
              <button
                type="button"
                onClick={() => refreshAll()}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                {lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
              </button>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#9E4E04] hover:bg-[#D97B0C] text-xs font-medium text-white"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-orange-50/80 border border-orange-200/80 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('sessions')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'sessions'
                ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white shadow-xs'
                : 'text-[#F26722] hover:bg-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'স্টাফ লগইন/ব্যবহারের হিসাব' : 'Staff Usage & Sessions'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap ${
              activeTab === 'all'
                ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white shadow-xs'
                : 'text-[#F26722] hover:bg-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'সম্পূর্ণ অডিট লগ' : 'Full Audit Log'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setPage(1);
              }}
              placeholder={
                lang === 'bn'
                  ? 'স্টাফের নাম, রেকর্ড আইডি বা মান খুঁজুন...'
                  : 'Search staff name, record ID, or values...'
              }
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]"
            />
          </div>

          {activeTab === 'all' ? (
            <>
              <select
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value as 'ALL' | AuditActionType);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {ACTION_TYPES.map((a) => (
                  <option key={a} value={a}>
                    {actionLabel(a)}
                  </option>
                ))}
              </select>

              <select
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">{lang === 'bn' ? 'সকল মডিউল' : 'All Modules'}</option>
                {moduleOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <div className="lg:col-span-2 flex items-center text-xs text-slate-500 px-2">
              {lang === 'bn'
                ? 'তারিখ নির্বাচন করে যেকোনো দিনের স্টাফদের লগইন, লগআউট ও কাজের হিসাব দেখুন।'
                : 'Filter by date range to review staff logins, logouts, and action counts.'}
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <DateInput
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg"
              aria-label={t.common.startDate}
            />
            <DateInput
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg"
              aria-label={t.common.endDate}
            />
          </div>
        </div>
      </div>

      {activeTab === 'sessions' ? (
        <div className="space-y-5">
          {/* Per-Staff Summary Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="font-bold text-slate-800">
                {lang === 'bn' ? 'স্টাফ অনুযায়ী কাজের সারসংক্ষেপ' : 'Per-Staff Activity Summary'}
              </span>
              <span className="tabular-nums">
                {lang === 'bn' ? `মোট স্টাফ: ${staffSummary.length}` : `Staff: ${staffSummary.length}`}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                    <th className="py-3 px-4">{lang === 'bn' ? 'স্টাফের নাম' : 'Staff Name'}</th>
                    <th className="py-3 px-4 text-center">{lang === 'bn' ? 'লগইন সংখ্যা' : 'Logins'}</th>
                    <th className="py-3 px-4 text-center">{lang === 'bn' ? 'সম্পন্ন কাজ' : 'Actions'}</th>
                    <th className="py-3 px-4">{lang === 'bn' ? 'সর্বশেষ লগইন' : 'Last Login'}</th>
                    <th className="py-3 px-4">{lang === 'bn' ? 'সর্বশেষ লগআউট' : 'Last Logout'}</th>
                    <th className="py-3 px-4">{lang === 'bn' ? 'সর্বশেষ কার্যক্রম' : 'Last Activity'}</th>
                    <th className="py-3 px-4 text-center">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {staffSummary.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        {loading ? t.common.loading : t.common.noRecords}
                      </td>
                    </tr>
                  ) : (
                    staffSummary.map((row) => (
                      <tr key={row.key} className="hover:bg-orange-50/40">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900">{row.username}</p>
                          {row.roleLabel && <p className="text-[11.5px] text-slate-500">{row.roleLabel}</p>}
                        </td>
                        <td className="py-3 px-4 text-center font-semibold tabular-nums text-[#F26722]">
                          {row.loginCount}
                        </td>
                        <td className="py-3 px-4 text-center font-semibold tabular-nums text-slate-800">
                          {row.totalActions}
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700">{row.lastLogin || '—'}</td>
                        <td className="py-3 px-4 tabular-nums text-slate-700">{row.lastLogout || '—'}</td>
                        <td className="py-3 px-4 tabular-nums text-slate-600">{row.lastActivity || '—'}</td>
                        <td className="py-3 px-4 text-center font-semibold">
                          {row.lastAuthEvent === 'Login' ? (
                            <span className="text-emerald-700">
                              {lang === 'bn' ? 'সক্রিয় / লগইন' : 'Active'}
                            </span>
                          ) : row.lastAuthEvent === 'Logout' ? (
                            <span className="text-slate-500">
                              {lang === 'bn' ? 'লগআউট' : 'Signed Out'}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Login / Logout Session Timeline */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
              <span className="font-bold text-slate-800">
                {lang === 'bn' ? 'লগইন ও লগআউট সেশন তালিকা' : 'Login & Logout Session History'}
              </span>
              <span className="tabular-nums">
                {lang === 'bn' ? `মোট সেশন: ${sessionRows.length}` : `Sessions: ${sessionRows.length}`}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                    <th className="py-3 px-4">{lang === 'bn' ? 'স্টাফের নাম' : 'Staff Name'}</th>
                    <th className="py-3 px-4">{lang === 'bn' ? 'প্রবেশের সময় (Login)' : 'Login Time'}</th>
                    <th className="py-3 px-4">{lang === 'bn' ? 'বের হওয়ার সময় (Logout)' : 'Logout Time'}</th>
                    <th className="py-3 px-4 text-center">{lang === 'bn' ? 'মোট সময়' : 'Duration'}</th>
                    <th className="py-3 px-4 text-center">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {sessionRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        {lang === 'bn'
                          ? 'এখনও কোনো লগইন/লগআউট সেশন রেকর্ড হয়নি।'
                          : 'No login/logout session records found for this filter.'}
                      </td>
                    </tr>
                  ) : (
                    sessionRows.map((s) => (
                      <tr key={s.sessionId} className="hover:bg-orange-50/40">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-900">{s.username}</p>
                          <p className="text-[11.5px] text-slate-500 font-mono">
                            {s.roleLabel ? `${s.roleLabel} · ` : ''}
                            {s.sessionId}
                          </p>
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          {s.loginDate ? (
                            <span className="inline-flex items-center gap-1.5 text-emerald-800 font-medium">
                              <LogIn className="w-3.5 h-3.5 shrink-0" />
                              {formatDisplayDate(s.loginDate)} · {formatDisplayTime12h(s.loginTime)}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 tabular-nums">
                          {s.logoutDate ? (
                            <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
                              <LogOut className="w-3.5 h-3.5 shrink-0 text-[#F26722]" />
                              {formatDisplayDate(s.logoutDate)} · {formatDisplayTime12h(s.logoutTime)}
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              {lang === 'bn' ? 'লগআউট হয়নি / চালু আছে' : 'Not logged out yet'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center tabular-nums font-semibold text-slate-800">
                          {s.durationMinutes !== null
                            ? lang === 'bn'
                              ? `${s.durationMinutes} মিনিট`
                              : `${s.durationMinutes} min`
                            : '—'}
                        </td>
                        <td className="py-3 px-4 text-center font-semibold">
                          {s.status === 'Closed' ? (
                            <span className="text-slate-600">{lang === 'bn' ? 'সম্পন্ন' : 'Closed'}</span>
                          ) : (
                            <span className="text-emerald-700">{lang === 'bn' ? 'চলমান' : 'Open'}</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* Full Immutable Audit Log Table */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              {lang === 'bn' ? 'মোট অডিট লগ:' : 'Total Matching Logs:'}{' '}
              <strong className="text-slate-900 tabular-nums">{filteredLogs.length}</strong>
            </span>
            <span className="tabular-nums">
              {lang === 'bn' ? `পৃষ্ঠা ${currentPage} / ${totalPages}` : `Page ${currentPage} of ${totalPages}`}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                  <th className="py-3 px-4">{t.common.date} / {t.common.time}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'ব্যবহারকারী' : 'Actor'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'কার্যক্রম' : 'Action'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'মডিউল' : 'Module'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'রেকর্ড আইডি' : 'Record ID'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'পরিবর্তনের সারসংক্ষেপ' : 'Change Summary'}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'বিস্তারিত' : 'Details'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {pageLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      {loading ? t.common.loading : t.common.noRecords}
                    </td>
                  </tr>
                ) : (
                  pageLogs.map((log) => (
                    <tr key={log.logId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                        <p className="font-medium text-slate-900">{formatDisplayDate(log.date)}</p>
                        <p className="text-[11.5px] text-slate-500">{formatDisplayTime12h(log.time)}</p>
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800">{log.username}</td>
                      <td className="py-3 px-4 font-semibold text-[#F26722]">
                        {actionLabel(log.actionType)}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11.5px] text-slate-700">{log.moduleName}</td>
                      <td className="py-3 px-4 font-mono text-[11.5px] text-slate-700">{log.recordId}</td>
                      <td className="py-3 px-4 max-w-xs truncate text-slate-600">
                        {log.newValue || log.previousValue || '—'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 hover:bg-slate-100 text-xs font-medium text-slate-700"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {lang === 'bn' ? 'দেখুন' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs text-slate-600 tabular-nums">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Inspect Log Modal */}
      {inspectLog && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {actionLabel(inspectLog.actionType)} — {inspectLog.moduleName}
                </h3>
                <p className="text-xs text-slate-500">
                  {formatDisplayDate(inspectLog.date)} · {formatDisplayTime12h(inspectLog.time)} · {inspectLog.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectLog(null)}
                className="p-1 rounded text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <p className="text-xs font-bold text-slate-700 mb-1.5">
                  {lang === 'bn' ? 'পূর্ববর্তী মান (Previous Value)' : 'Previous Value'}
                </p>
                <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11.5px] font-mono text-slate-700 overflow-x-auto max-h-72">
                  {formatJsonPreview(inspectLog.previousValue)}
                </pre>
              </div>
              <div>
                <p className="text-xs font-bold text-slate-700 mb-1.5">
                  {lang === 'bn' ? 'নতুন মান (New Value)' : 'New Value'}
                </p>
                <pre className="p-3 rounded-lg bg-[#FFF0E6]/70 border border-[#F26722]/30 text-[11.5px] font-mono text-slate-800 overflow-x-auto max-h-72">
                  {formatJsonPreview(inspectLog.newValue)}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
