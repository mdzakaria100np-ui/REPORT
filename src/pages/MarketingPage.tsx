import { FormEvent, useMemo, useState } from 'react';
import { Archive, BarChart2, Edit2, FileSpreadsheet, Plus, Power, Printer, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { MarketingPerson } from '../types/hospital';
import { saveMarketingPerson, softArchiveRecord } from '../services/firestoreService';
import { formatDisplayDate, generateRecordId, getDhakaDateString, isValidBdPhone } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';
import {
  computeMarketingPerformance,
  deduplicateReferrals,
  MarketingPerformanceRow,
  matchesPeriod,
  PeriodMode,
} from '../utils/performanceMetrics';

interface MarketingPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function MarketingPage({ onToast }: MarketingPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();
  const { marketingPersons, referrals, appointments, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const currentMonth = today.slice(0, 7);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTH');
  const [dayFilter, setDayFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(currentMonth);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<MarketingPerson | null>(null);
  const [selectedPerfRow, setSelectedPerfRow] = useState<MarketingPerformanceRow | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    marketingId: '',
    name: '',
    mobile: '',
    address: '',
    joiningDate: today,
    status: 'Active' as 'Active' | 'Inactive',
  });

  const performanceRows = useMemo(
    () =>
      computeMarketingPerformance({
        marketingPersons,
        appointments,
        referrals,
        mode: periodMode,
        dayFilter,
        monthFilter,
      }),
    [marketingPersons, appointments, referrals, periodMode, dayFilter, monthFilter]
  );

  const perfMap = useMemo(() => {
    const map = new Map<string, MarketingPerformanceRow>();
    performanceRows.forEach((r) => map.set(r.person.marketingId, r));
    return map;
  }, [performanceRows]);

  const summaryTotals = useMemo(() => {
    const agg = performanceRows.reduce(
      (acc, r) => {
        acc.appointments += r.bookedAppointments;
        acc.present += r.actualPresentPatients;
        acc.referrals += r.referrals;
        acc.submitted += r.rpSubmitted + r.rpVerified;
        acc.uniquePatients += r.uniquePatients;
        return acc;
      },
      { appointments: 0, present: 0, referrals: 0, submitted: 0, uniquePatients: 0 }
    );
    return {
      ...agg,
      rate: agg.referrals > 0 ? Math.round((agg.submitted / agg.referrals) * 100) : 0,
    };
  }, [performanceRows]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return marketingPersons.filter((m) => {
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.marketingId.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.mobile.includes(q) ||
        m.address.toLowerCase().includes(q)
      );
    });
  }, [marketingPersons, searchTerm, statusFilter]);

  const drilldownRecords = useMemo(() => {
    if (!selectedPerfRow) return { apts: [], refs: [] };
    const mid = selectedPerfRow.person.marketingId;
    const { uniqueReferrals } = deduplicateReferrals(referrals);
    const apts = appointments.filter(
      (a) =>
        !a.isDeleted &&
        a.appointmentStatus !== 'Cancelled' &&
        a.marketingId === mid &&
        matchesPeriod(a.date, periodMode, dayFilter, monthFilter)
    );
    const refs = uniqueReferrals.filter(
      (r) =>
        r.referralSourceType === 'Marketing Personnel' &&
        r.marketingId === mid &&
        matchesPeriod(r.date, periodMode, dayFilter, monthFilter)
    );
    return { apts, refs };
  }, [selectedPerfRow, appointments, referrals, periodMode, dayFilter, monthFilter]);

  const openNew = () => {
    setEditing(null);
    setForm({
      marketingId: generateRecordId('MKT'),
      name: '',
      mobile: '',
      address: '',
      joiningDate: getDhakaDateString(),
      status: 'Active',
    });
    setShowForm(true);
  };

  const openEdit = (item: MarketingPerson) => {
    setEditing(item);
    setForm({
      marketingId: item.marketingId,
      name: item.name,
      mobile: item.mobile,
      address: item.address,
      joiningDate: item.joiningDate,
      status: item.status,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2 || !form.mobile.trim()) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (!isValidBdPhone(form.mobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const rec: MarketingPerson = {
          marketingId: form.marketingId,
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          address: form.address.trim(),
          joiningDate: form.joiningDate,
          status: form.status,
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          marketingPersons: editing
            ? prev.marketingPersons.map((m) => (m.marketingId === rec.marketingId ? rec : m))
            : [rec, ...prev.marketingPersons],
        }));
      } else {
        await saveMarketingPerson(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          form,
          Boolean(editing),
          editing
        );
        await refreshAll();
      }
      onToast('success', editing ? t.common.updatedSuccess : t.common.savedSuccess);
      setShowForm(false);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (item: MarketingPerson) => {
    const nextStatus = item.status === 'Active' ? 'Inactive' : 'Active';
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          marketingPersons: prev.marketingPersons.map((m) =>
            m.marketingId === item.marketingId ? { ...m, status: nextStatus } : m
          ),
        }));
      } else {
        await saveMarketingPerson(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          { ...item, status: nextStatus },
          true,
          item
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  };

  const handleArchive = async (item: MarketingPerson) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'মার্কেটিং কর্মী আর্কাইভের সতর্কতা' : 'Confirm Archive Marketing Person',
      message:
        lang === 'bn'
          ? `আপনি কি মার্কেটিং কর্মী "${item.name}"-এর তথ্য আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive marketing person "${item.name}"?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, আর্কাইভ করুন' : 'Yes, Archive',
      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
      variant: 'danger',
    });
    if (!ok) {
      setConfirmArchiveId(null);
      return;
    }
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          marketingPersons: prev.marketingPersons.filter((m) => m.marketingId !== item.marketingId),
        }));
      } else {
        await softArchiveRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          'marketing_persons',
          item.marketingId,
          'marketing_persons',
          item
        );
        await refreshAll();
      }
      setConfirmArchiveId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  };

  const periodSubtitle =
    periodMode === 'DAY'
      ? `${t.common.date}: ${formatDisplayDate(dayFilter)}`
      : periodMode === 'MONTH'
      ? `${t.common.month}: ${formatMonthLabel(monthFilter, lang)}`
      : t.common.all;

  const handleExportExcel = () => {
    exportToExcel(
      `marketing-performance-${monthFilter}`,
      'Marketing Performance',
      filtered,
      [
        { header: 'Marketing ID', value: (m) => m.marketingId },
        { header: 'Name', value: (m) => m.name },
        { header: 'Mobile', value: (m) => m.mobile },
        { header: 'Address', value: (m) => m.address },
        { header: 'Joined', value: (m) => formatDisplayDate(m.joiningDate) },
        { header: 'Appointments', value: (m) => perfMap.get(m.marketingId)?.bookedAppointments || 0 },
        { header: 'Actual Present', value: (m) => perfMap.get(m.marketingId)?.actualPresentPatients || 0 },
        { header: 'Unique Referrals', value: (m) => perfMap.get(m.marketingId)?.referrals || 0 },
        { header: 'RP Submitted', value: (m) => perfMap.get(m.marketingId)?.rpSubmitted || 0 },
        { header: 'RP Verified', value: (m) => perfMap.get(m.marketingId)?.rpVerified || 0 },
        { header: 'Unique Patients', value: (m) => perfMap.get(m.marketingId)?.uniquePatients || 0 },
        { header: 'RP Rate (%)', value: (m) => perfMap.get(m.marketingId)?.verificationRate || 0 },
        { header: 'Status', value: (m) => m.status },
      ]
    );
  };

  return (
    <div className="space-y-5">
      {/* Monthly Marketing Performance KPI Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'মার্কেটিং টিম' : 'Marketing Team'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
            {marketingPersons.filter((m) => m.status === 'Active').length} / {marketingPersons.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'মোট সিরিয়াল' : 'Appointments'}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{summaryTotals.appointments}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'উপস্থিত রোগী' : 'Actual Present'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summaryTotals.present}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'একক রেফারেল' : 'Unique Referrals'}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{summaryTotals.referrals}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{summaryTotals.uniquePatients}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'RP জমার হার' : 'RP Rate'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summaryTotals.rate}%</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'bn' ? 'মার্কেটিং কর্মীর নাম, আইডি বা মোবাইল...' : 'Marketing ID, name, mobile...'}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11.5px] text-slate-500 mb-1">
              {lang === 'bn' ? 'পারফরম্যান্স সময়কাল' : 'Performance Period'}
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['MONTH', 'DAY', 'ALL'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriodMode(p)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    periodMode === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {p === 'MONTH' ? (lang === 'bn' ? 'মাসিক' : 'Monthly') : p === 'DAY' ? (lang === 'bn' ? 'দৈনিক' : 'Daily') : t.common.all}
                </button>
              ))}
            </div>
          </div>

          {periodMode === 'MONTH' && (
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.month}</label>
              <MonthInput value={monthFilter} onChange={setMonthFilter} />
            </div>
          )}

          {periodMode === 'DAY' && (
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.date}</label>
              <DateInput
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums bg-white"
              />
            </div>
          )}

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Active', 'Inactive'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  statusFilter === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s === 'ALL' ? t.common.all : s === 'Active' ? t.common.active : t.common.inactive}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          <button
            type="button"
            onClick={() => setPrintPreview(!printPreview)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
            {printPreview ? t.common.cancel : t.common.printPdf}
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {lang === 'bn' ? 'নতুন মার্কেটিং কর্মী' : 'Add Marketing Personnel'}
          </button>
        </div>
      </div>

      {/* Add / Edit Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn'
                  ? 'মার্কেটিং কর্মী সম্পাদনা'
                  : 'Edit Marketing Person'
                : lang === 'bn'
                ? 'নতুন মার্কেটিং কর্মী'
                : 'New Marketing Person'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.marketingId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'নাম *' : 'Full Name *'}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
              </label>
              <input
                type="text"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'যোগদানের তারিখ' : 'Joining Date'}
              </label>
              <DateInput
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ঠিকানা / এলাকা' : 'Address / Territory'}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as 'Active' | 'Inactive' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Active">{t.common.active}</option>
                <option value="Inactive">{t.common.inactive}</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] text-white rounded-lg"
            >
              {saving ? t.common.loading : editing ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* Marketing Drilldown Detail */}
      {selectedPerfRow && (
        <div className="no-print bg-white border border-[#F26722]/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'মার্কেটিং পারফরম্যান্স বিস্তারিত' : 'Marketing Performance Detail'} · {periodSubtitle}
              </p>
              <h4 className="text-sm font-bold text-slate-900">
                {selectedPerfRow.person.name} ({selectedPerfRow.person.address || selectedPerfRow.person.mobile})
              </h4>
              <p className="text-xs text-slate-600 mt-1 tabular-nums">
                {lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}: {selectedPerfRow.uniquePatients} ·{' '}
                {lang === 'bn' ? 'সিরিয়াল' : 'Appointments'}: {selectedPerfRow.bookedAppointments} ·{' '}
                {lang === 'bn' ? 'রেফারেল' : 'Referrals'}: {selectedPerfRow.referrals} ({selectedPerfRow.verificationRate}% RP)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPerfRow(null)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700 self-start"
            >
              {t.common.cancel}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-slate-900 mb-2">
                {lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট তালিকা' : 'Appointments'} ({drilldownRecords.apts.length})
              </p>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                {drilldownRecords.apts.map((a) => (
                  <div key={a.appointmentId} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">{formatDisplayDate(a.date)} · {a.patientName} ({a.doctorName})</span>
                    <span className="tabular-nums font-medium text-slate-700 shrink-0">{a.attendanceStatus}</span>
                  </div>
                ))}
                {drilldownRecords.apts.length === 0 && <p className="text-slate-400">{t.common.noRecords}</p>}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-slate-900 mb-2">
                {lang === 'bn' ? 'একক রেফারেল তালিকা' : 'Deduplicated Referrals'} ({drilldownRecords.refs.length})
              </p>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                {drilldownRecords.refs.map((r) => (
                  <div key={r.referralId} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate">{formatDisplayDate(r.date)} · {r.patientName} ({r.diagnosticTests || '-'})</span>
                    <span className="font-medium text-[#F26722] shrink-0">{t.statuses[r.submissionStatus]}</span>
                  </div>
                ))}
                {drilldownRecords.refs.length === 0 && <p className="text-slate-400">{t.common.noRecords}</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* A4 Print Preview OR Table */}
      {printPreview ? (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] text-white text-xs font-medium rounded-lg"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট / PDF সংরক্ষণ' : 'Print / Save A4 PDF'}
            </button>
          </div>
          <PrintReportLayout
            title={lang === 'bn' ? 'মার্কেটিং কর্মী পারফরম্যান্স রিপোর্ট' : 'MARKETING PERSONNEL PERFORMANCE REPORT'}
            subtitle={periodSubtitle}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={today}
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  <th className="py-2 px-2">ID</th>
                  <th className="py-2 px-2">Name</th>
                  <th className="py-2 px-2">Territory</th>
                  <th className="py-2 px-2 text-right">Apts</th>
                  <th className="py-2 px-2 text-right">Referrals</th>
                  <th className="py-2 px-2 text-right">RP Sub/Ver</th>
                  <th className="py-2 px-2 text-right">Unique Pts</th>
                  <th className="py-2 px-2 text-right">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => {
                  const perf = perfMap.get(item.marketingId);
                  return (
                    <tr key={item.marketingId}>
                      <td className="py-2 px-2 font-mono">{item.marketingId}</td>
                      <td className="py-2 px-2 font-medium">{item.name}</td>
                      <td className="py-2 px-2">{item.address || '-'}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.bookedAppointments || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.referrals || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {(perf?.rpSubmitted || 0) + (perf?.rpVerified || 0)}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums font-bold">{perf?.uniquePatients || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.verificationRate || 0}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </PrintReportLayout>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-3 px-4 font-semibold">ID</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'নাম ও এলাকা' : 'Name & Territory'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'মোবাইল' : 'Mobile'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'সিরিয়াল (উপস্থিত)' : 'Apts (Present)'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'রেফারেল' : 'Referrals'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'জমা/যাচাই RP' : 'Sub/Ver RP'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'একক রোগী' : 'Unique Pts'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => {
                  const perf = perfMap.get(item.marketingId);
                  return (
                    <tr key={item.marketingId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600">{item.marketingId}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">{item.address || '-'}</p>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-700 text-xs">{item.mobile}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs">
                        {perf?.bookedAppointments || 0} ({perf?.actualPresentPatients || 0})
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#F26722]">
                        {perf?.referrals || 0}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs font-semibold text-[#047857]">
                        {(perf?.rpSubmitted || 0) + (perf?.rpVerified || 0)}{' '}
                        <span className="text-slate-400 font-normal">({perf?.verificationRate || 0}%)</span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-slate-900">
                        {perf?.uniquePatients || 0}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={item.status === 'Active' ? 'text-[#047857]' : 'text-slate-400'}>
                          {item.status === 'Active' ? t.common.active : t.common.inactive}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmArchiveId === item.marketingId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleArchive(item)}
                              className="px-2 py-1 rounded bg-[#BE123C] text-white text-xs font-medium"
                            >
                              {t.common.yes}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId(null)}
                              className="px-2 py-1 rounded border border-slate-300 text-xs"
                            >
                              {t.common.no}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {perf && (
                              <button
                                type="button"
                                onClick={() => setSelectedPerfRow(perf)}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                title={lang === 'bn' ? 'পারফরম্যান্স বিস্তারিত' : 'Performance Details'}
                              >
                                <BarChart2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(item)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title={t.common.edit}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleStatus(item)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title={item.status === 'Active' ? t.common.deactivate : t.common.activate}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(item.marketingId)}
                                className="p-1.5 rounded-lg border border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
