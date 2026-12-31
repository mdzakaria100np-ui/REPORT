import { FormEvent, useMemo, useState } from 'react';
import { Archive, BarChart2, Edit2, FileSpreadsheet, Plus, Power, Printer, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { StaffMember } from '../types/hospital';
import { saveStaffMember, softArchiveRecord } from '../services/firestoreService';
import { formatBDT, formatDisplayDate, getDhakaDateString, isValidBdPhone } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';
import {
  computeStaffPerformance,
  deduplicateReferrals,
  matchesPeriod,
  PeriodMode,
  StaffPerformanceRow,
} from '../utils/performanceMetrics';

interface StaffPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function StaffPage({ onToast }: StaffPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();
  const { staff, appointments, referrals, reportEntries, reportDeliveries, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const currentMonth = today.slice(0, 7);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTH');
  const [dayFilter, setDayFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(currentMonth);
  const [showForm, setShowForm] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [selectedPerfRow, setSelectedPerfRow] = useState<StaffPerformanceRow | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const nextStaffNumber = useMemo(() => {
    const maxNum = staff.reduce((max, s) => (s.staffNumber > max ? s.staffNumber : max), 0);
    return maxNum + 1;
  }, [staff]);

  const [form, setForm] = useState({
    staffId: '',
    staffNumber: '1',
    name: '',
    mobile: '',
    address: '',
    designation: '',
    joiningDate: today,
    status: 'Active' as 'Active' | 'Inactive',
  });

  const performanceRows = useMemo(
    () =>
      computeStaffPerformance({
        staffList: staff,
        appointments,
        referrals,
        reportEntries,
        reportDeliveries,
        mode: periodMode,
        dayFilter,
        monthFilter,
      }),
    [staff, appointments, referrals, reportEntries, reportDeliveries, periodMode, dayFilter, monthFilter]
  );

  const perfByStaffId = useMemo(() => {
    const map = new Map<string, StaffPerformanceRow>();
    performanceRows.forEach((r) => map.set(r.staff.staffId, r));
    return map;
  }, [performanceRows]);

  const summaryTotals = useMemo(() => {
    return performanceRows.reduce(
      (acc, r) => {
        acc.booked += r.bookedAppointments;
        acc.present += r.actualPresentPatients;
        acc.referrals += r.referrals;
        acc.verified += r.rpVerified;
        acc.uniquePatients += r.uniquePatientsServed;
        acc.reportsHandled += r.reportsReceived + r.reportsDelivered;
        acc.fees += r.appointmentFees;
        return acc;
      },
      { booked: 0, present: 0, referrals: 0, verified: 0, uniquePatients: 0, reportsHandled: 0, fees: 0 }
    );
  }, [performanceRows]);

  const sortedStaff = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...staff]
      .sort((a, b) => a.staffNumber - b.staffNumber)
      .filter((s) => {
        if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
        if (!q) return true;
        return (
          s.staffId.toLowerCase().includes(q) ||
          String(s.staffNumber).includes(q) ||
          s.name.toLowerCase().includes(q) ||
          s.mobile.includes(q) ||
          s.designation.toLowerCase().includes(q)
        );
      });
  }, [staff, searchTerm, statusFilter]);

  const drilldownRecords = useMemo(() => {
    if (!selectedPerfRow) return { apts: [], refs: [] };
    const sid = selectedPerfRow.staff.staffId;
    const { uniqueReferrals } = deduplicateReferrals(referrals);
    const apts = appointments.filter(
      (a) =>
        !a.isDeleted &&
        a.appointmentStatus !== 'Cancelled' &&
        a.staffId === sid &&
        matchesPeriod(a.date, periodMode, dayFilter, monthFilter)
    );
    const refs = uniqueReferrals.filter(
      (r) =>
        r.referralSourceType === 'Internal Staff' &&
        r.staffId === sid &&
        matchesPeriod(r.date, periodMode, dayFilter, monthFilter)
    );
    return { apts, refs };
  }, [selectedPerfRow, appointments, referrals, periodMode, dayFilter, monthFilter]);

  const openNew = () => {
    setEditingStaff(null);
    const num = nextStaffNumber;
    setForm({
      staffId: `STF-${String(num).padStart(2, '0')}`,
      staffNumber: String(num),
      name: '',
      mobile: '',
      address: '',
      designation: 'Counter & Support Staff',
      joiningDate: getDhakaDateString(),
      status: 'Active',
    });
    setShowForm(true);
  };

  const openEdit = (item: StaffMember) => {
    setEditingStaff(item);
    setForm({
      staffId: item.staffId,
      staffNumber: String(item.staffNumber),
      name: item.name,
      mobile: item.mobile,
      address: item.address,
      designation: item.designation,
      joiningDate: item.joiningDate,
      status: item.status,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const num = Math.trunc(Number(form.staffNumber));
    if (form.name.trim().length < 2 || !form.mobile.trim() || Number.isNaN(num) || num < 1) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (!isValidBdPhone(form.mobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }
    const duplicateNum = staff.find(
      (s) => s.staffNumber === num && (!editingStaff || s.staffId !== editingStaff.staffId)
    );
    if (duplicateNum) {
      onToast(
        'error',
        lang === 'bn'
          ? `স্টাফ নম্বর ${num} ইতিমধ্যে ব্যবহৃত হচ্ছে। অন্য নম্বর দিন।`
          : `Staff number #${num} is already assigned to ${duplicateNum.name}.`
      );
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const rec: StaffMember = {
          staffId: form.staffId,
          staffNumber: num,
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          address: form.address.trim(),
          designation: form.designation.trim(),
          joiningDate: form.joiningDate,
          status: form.status,
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          staff: editingStaff
            ? prev.staff.map((s) => (s.staffId === rec.staffId ? rec : s))
            : [...prev.staff, rec],
        }));
      } else {
        await saveStaffMember(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            staffId: form.staffId,
            staffNumber: num,
            name: form.name,
            mobile: form.mobile,
            address: form.address,
            designation: form.designation,
            joiningDate: form.joiningDate,
            status: form.status,
          },
          Boolean(editingStaff),
          editingStaff
        );
        await refreshAll();
      }
      onToast('success', editingStaff ? t.common.updatedSuccess : t.common.savedSuccess);
      setShowForm(false);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (item: StaffMember) => {
    const nextStatus = item.status === 'Active' ? 'Inactive' : 'Active';
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          staff: prev.staff.map((s) =>
            s.staffId === item.staffId ? { ...s, status: nextStatus } : s
          ),
        }));
      } else {
        await saveStaffMember(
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

  const handleArchive = async (item: StaffMember) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'স্টাফ রেকর্ড আর্কাইভের সতর্কতা' : 'Confirm Archive Staff',
      message:
        lang === 'bn'
          ? `আপনি কি স্টাফ "${item.name}"-এর তথ্য আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive staff member "${item.name}"?`,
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
          staff: prev.staff.filter((s) => s.staffId !== item.staffId),
        }));
      } else {
        await softArchiveRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          'staff',
          item.staffId,
          'staff',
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
      `staff-performance-${monthFilter}`,
      'Staff Performance',
      sortedStaff,
      [
        { header: 'Staff #', value: (s) => s.staffNumber },
        { header: 'Staff ID', value: (s) => s.staffId },
        { header: 'Name', value: (s) => s.name },
        { header: 'Designation', value: (s) => s.designation },
        { header: 'Mobile', value: (s) => s.mobile },
        { header: 'Booked Appointments', value: (s) => perfByStaffId.get(s.staffId)?.bookedAppointments || 0 },
        { header: 'Actual Present', value: (s) => perfByStaffId.get(s.staffId)?.actualPresentPatients || 0 },
        { header: 'Absent', value: (s) => perfByStaffId.get(s.staffId)?.absentPatients || 0 },
        { header: 'Unique Referrals', value: (s) => perfByStaffId.get(s.staffId)?.referrals || 0 },
        { header: 'RP Verified', value: (s) => perfByStaffId.get(s.staffId)?.rpVerified || 0 },
        { header: 'Unique Patients Served', value: (s) => perfByStaffId.get(s.staffId)?.uniquePatientsServed || 0 },
        { header: 'Reports Received', value: (s) => perfByStaffId.get(s.staffId)?.reportsReceived || 0 },
        { header: 'Reports Delivered', value: (s) => perfByStaffId.get(s.staffId)?.reportsDelivered || 0 },
        { header: 'Status', value: (s) => s.status },
      ]
    );
  };

  return (
    <div className="space-y-5">
      {/* Monthly Staff Performance KPI Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'মোট স্টাফ' : 'Total Staff'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
            {staff.filter((s) => s.status === 'Active').length} / {staff.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'মোট সিরিয়াল' : 'Booked Apts'}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{summaryTotals.booked}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'প্রকৃত উপস্থিত রোগী' : 'Actual Present'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summaryTotals.present}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'স্টাফ রেফারেল' : 'Staff Referrals'}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{summaryTotals.referrals}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{summaryTotals.uniquePatients}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'রিপোর্ট পরিচালনা' : 'Reports Handled'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-800 mt-1">{summaryTotals.reportsHandled}</p>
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
              placeholder={lang === 'bn' ? 'স্টাফ নম্বর, নাম বা মোবাইল...' : 'Staff number, name, mobile...'}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]"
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
            {lang === 'bn' ? 'নতুন স্টাফ যোগ করুন' : 'Add Staff Member'}
          </button>
        </div>
      </div>

      {/* Add / Edit Staff Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editingStaff
                ? lang === 'bn'
                  ? 'স্টাফের তথ্য সম্পাদনা'
                  : 'Edit Staff Member'
                : lang === 'bn'
                ? 'নতুন স্টাফ যোগ করুন (আনলিমিটেড)'
                : 'New Staff Member'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.staffId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'স্টাফ নম্বর (১, ২... ১৬+) *' : 'Staff Number *'}
              </label>
              <input
                type="number"
                min="1"
                value={form.staffNumber}
                onChange={(e) => {
                  const val = e.target.value;
                  setForm((prev) => ({
                    ...prev,
                    staffNumber: val,
                    staffId: editingStaff
                      ? prev.staffId
                      : `STF-${String(Math.max(1, Math.trunc(Number(val) || 1))).padStart(2, '0')}`,
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'স্টাফের নাম *' : 'Staff Name *'}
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
                {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile *'}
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
                {lang === 'bn' ? 'পদবী' : 'Designation'}
              </label>
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm({ ...form, designation: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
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

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ঠিকানা' : 'Address'}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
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
              {saving ? t.common.loading : editingStaff ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* Staff Performance Drilldown */}
      {selectedPerfRow && (
        <div className="no-print bg-white border border-[#F26722]/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'স্টাফ পারফরম্যান্স বিস্তারিত' : 'Staff Monthly Performance Detail'} · {periodSubtitle}
              </p>
              <h4 className="text-sm font-bold text-slate-900">
                #{selectedPerfRow.staff.staffNumber} {selectedPerfRow.staff.name} ({selectedPerfRow.staff.designation})
              </h4>
              <p className="text-xs text-slate-600 mt-1 tabular-nums">
                {lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}: {selectedPerfRow.uniquePatientsServed} ·{' '}
                {lang === 'bn' ? 'উপস্থিত' : 'Present'}: {selectedPerfRow.actualPresentPatients} / {selectedPerfRow.bookedAppointments} ·{' '}
                {lang === 'bn' ? 'রেফারেল' : 'Referrals'}: {selectedPerfRow.referrals} ({selectedPerfRow.rpVerified} verified) ·{' '}
                {lang === 'bn' ? 'ফি' : 'Apt Fees'}: {formatBDT(selectedPerfRow.appointmentFees, lang)}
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

      {/* A4 Print Preview OR Staff Directory & Monthly Performance Table */}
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
            title={lang === 'bn' ? 'স্টাফ তালিকা ও মাসিক পারফরম্যান্স রিপোর্ট' : 'STAFF DIRECTORY & PERFORMANCE REPORT'}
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
                  <th className="py-2 px-2">#</th>
                  <th className="py-2 px-2">Staff</th>
                  <th className="py-2 px-2 text-right">Booked</th>
                  <th className="py-2 px-2 text-right">Present</th>
                  <th className="py-2 px-2 text-right">Referrals</th>
                  <th className="py-2 px-2 text-right">RP Ver.</th>
                  <th className="py-2 px-2 text-right">Unique Pts</th>
                  <th className="py-2 px-2 text-right">Rpts Rec/Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sortedStaff.map((item) => {
                  const perf = perfByStaffId.get(item.staffId);
                  return (
                    <tr key={item.staffId}>
                      <td className="py-2 px-2 tabular-nums">{item.staffNumber}</td>
                      <td className="py-2 px-2 font-medium">{item.name} ({item.designation})</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.bookedAppointments || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.actualPresentPatients || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.referrals || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{perf?.rpVerified || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-bold">{perf?.uniquePatientsServed || 0}</td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {perf?.reportsReceived || 0} / {perf?.reportsDelivered || 0}
                      </td>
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
                  <th className="py-3 px-4 font-semibold">#</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'স্টাফ ও পদবী' : 'Staff & Designation'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'মোবাইল' : 'Mobile'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'সিরিয়াল / উপস্থিত' : 'Booked / Present'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'রেফারেল (যাচাই)' : 'Referrals (Ver.)'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'একক রোগী' : 'Unique Pts'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'রিপোর্ট গ্রহণ/ডেলিভারি' : 'Rpts Rec/Del'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedStaff.map((item) => {
                  const perf = perfByStaffId.get(item.staffId);
                  return (
                    <tr key={item.staffId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold tabular-nums text-[#F26722]">
                        <p>{item.staffNumber}</p>
                        <p className="text-[11.5px] font-mono font-normal text-slate-400">{item.staffId}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="text-xs text-slate-500">{item.designation}</p>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-slate-700 text-xs">{item.mobile}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs">
                        <span className="text-slate-500">{perf?.bookedAppointments || 0}</span> /{' '}
                        <span className="font-bold text-[#047857]">{perf?.actualPresentPatients || 0}</span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs">
                        <span className="font-bold text-[#F26722]">{perf?.referrals || 0}</span>{' '}
                        <span className="text-slate-400">({perf?.rpVerified || 0})</span>
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-slate-900">
                        {perf?.uniquePatientsServed || 0}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-xs text-slate-600">
                        {perf?.reportsReceived || 0} / {perf?.reportsDelivered || 0}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={item.status === 'Active' ? 'text-[#047857]' : 'text-slate-400'}>
                          {item.status === 'Active' ? t.common.active : t.common.inactive}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmArchiveId === item.staffId ? (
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
                                onClick={() => setConfirmArchiveId(item.staffId)}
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
                {sortedStaff.length === 0 && (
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
