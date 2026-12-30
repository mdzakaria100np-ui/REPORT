import { FormEvent, useMemo, useState } from 'react';
import { Plus, Search, Edit2, Power, BarChart2, FileSpreadsheet, Printer, X, CalendarPlus, CalendarOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import {
  CLINICAL_DEPARTMENT_GROUP_LABEL,
  CLINICAL_DEPARTMENTS,
  Doctor,
  matchesClinicalDepartment,
} from '../types/hospital';
import { saveDoctor } from '../services/firestoreService';
import {
  formatBDT,
  formatDisplayDate,
  formatDisplayTime12h,
  generateRecordId,
  getDhakaDateString,
  getDhakaYearMonth,
  getWeekdayFromDateString,
  isValidBdPhone,
  shiftDateString,
} from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { PcDoctorsDirectoryTab } from '../components/PcDoctorsDirectoryTab';
import { getAllPcDoctors } from '../data/pcDoctors';
import { DAY_LABELS_BN, formatChamberDaysLabel } from '../data/chamberDoctors';

const DAYS_LIST = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

interface DoctorsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function DoctorsPage({ onToast }: DoctorsPageProps) {
  const { lang, userAccount, demoMode, settings } = useAuth();
  const { doctors, appointments, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [activeTab, setActiveTab] = useState<'all' | 'chamber' | 'pc'>('all');
  const [pcCount, setPcCount] = useState<number>(() => getAllPcDoctors().length);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Inactive'>('Active');
  const [dayFilter, setDayFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<Doctor | null>(null);
  const [statsDoctor, setStatsDoctor] = useState<Doctor | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customSpecialtyMode, setCustomSpecialtyMode] = useState(false);

  const [form, setForm] = useState({
    doctorId: '',
    name: '',
    specialty: '',
    degree: '',
    designation: '',
    mobile: '',
    chamberDays: ['Sat', 'Sun', 'Tue', 'Thu'] as string[],
    extraChamberDates: [] as string[],
    unavailableDates: [] as string[],
    chamberStartTime: '16:00',
    chamberEndTime: '20:00',
    appointmentFee: '600',
    status: 'Active' as 'Active' | 'Inactive',
    notes: '',
  });
  const [newExtraDate, setNewExtraDate] = useState('');
  const [newOffStart, setNewOffStart] = useState('');
  const [newOffEnd, setNewOffEnd] = useState('');

  const { year: curYear, month: curMonth } = getDhakaYearMonth();
  const monthPrefix = `${curYear}-${String(curMonth).padStart(2, '0')}`;

  const doctorStatsMap = useMemo(() => {
    const map = new Map<string, { total: number; present: number; monthlyPresent: number; monthlyFees: number }>();
    for (const apt of appointments) {
      if (apt.appointmentStatus === 'Cancelled') continue;
      const prev = map.get(apt.doctorId) || { total: 0, present: 0, monthlyPresent: 0, monthlyFees: 0 };
      prev.total += 1;
      const isActual = apt.attendanceStatus === 'Present' || apt.appointmentStatus === 'Completed';
      if (isActual) {
        prev.present += 1;
        if (apt.date.startsWith(monthPrefix)) {
          prev.monthlyPresent += 1;
          prev.monthlyFees += apt.appointmentFee;
        }
      }
      map.set(apt.doctorId, prev);
    }
    return map;
  }, [appointments, monthPrefix]);

  const selectedDoctorAppointments = useMemo(() => {
    if (!statsDoctor) return [];
    return appointments
      .filter((a) => a.doctorId === statsDoctor.doctorId)
      .sort((a, b) => b.date.localeCompare(a.date) || a.serialNumber - b.serialNumber)
      .slice(0, 30);
  }, [appointments, statsDoctor]);

  const activeChamberCount = useMemo(
    () => doctors.filter((d) => d.status === 'Active').length,
    [doctors]
  );

  const statusFilteredTotal = useMemo(
    () => doctors.filter((d) => statusFilter === 'ALL' || d.status === statusFilter).length,
    [doctors, statusFilter]
  );

  const dayCounts = useMemo(() => {
    const counts: Record<string, number> = { DAILY: 0 };
    for (const day of DAYS_LIST) counts[day] = 0;
    for (const d of doctors) {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) continue;
      if (d.chamberDays.length >= 6) counts.DAILY += 1;
      for (const day of d.chamberDays) {
        if (counts[day] !== undefined) counts[day] += 1;
      }
    }
    return counts;
  }, [doctors, statusFilter]);

  const filteredDoctors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return doctors.filter((d) => {
      if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
      if (departmentFilter !== 'ALL' && !matchesClinicalDepartment(d.specialty, departmentFilter)) {
        return false;
      }
      if (dayFilter === 'DAILY') {
        if (d.chamberDays.length < 6) return false;
      } else if (dayFilter !== 'ALL') {
        if (!d.chamberDays.includes(dayFilter)) return false;
      }
      if (!q) return true;
      return (
        d.doctorId.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        (d.degree || '').toLowerCase().includes(q) ||
        (d.designation || '').toLowerCase().includes(q) ||
        (d.notes || '').toLowerCase().includes(q) ||
        d.mobile.includes(q)
      );
    });
  }, [doctors, searchTerm, statusFilter, departmentFilter, dayFilter]);

  const openNewForm = () => {
    setEditingDoctor(null);
    setCustomSpecialtyMode(false);
    setForm({
      doctorId: generateRecordId('DOC'),
      name: '',
      specialty: '',
      degree: '',
      designation: '',
      mobile: '',
      chamberDays: ['Sat', 'Sun', 'Tue', 'Thu'],
      extraChamberDates: [],
      unavailableDates: [],
      chamberStartTime: '16:00',
      chamberEndTime: '20:00',
      appointmentFee: '600',
      status: 'Active',
      notes: '',
    });
    setNewExtraDate('');
    setNewOffStart('');
    setNewOffEnd('');
    setShowForm(true);
  };

  const openEditForm = (docItem: Doctor) => {
    setEditingDoctor(docItem);
    const isStandard = (CLINICAL_DEPARTMENTS as readonly string[]).includes(docItem.specialty);
    setCustomSpecialtyMode(Boolean(docItem.specialty) && !isStandard);
    setForm({
      doctorId: docItem.doctorId,
      name: docItem.name,
      specialty: docItem.specialty,
      degree: docItem.degree,
      designation: docItem.designation,
      mobile: docItem.mobile,
      chamberDays: [...docItem.chamberDays],
      extraChamberDates: [...(docItem.extraChamberDates || [])].sort(),
      unavailableDates: [...(docItem.unavailableDates || [])].sort(),
      chamberStartTime: docItem.chamberStartTime,
      chamberEndTime: docItem.chamberEndTime,
      appointmentFee: String(docItem.appointmentFee),
      status: docItem.status,
      notes: docItem.notes,
    });
    setNewExtraDate('');
    setNewOffStart('');
    setNewOffEnd('');
    setShowForm(true);
  };

  const toggleDay = (day: string) => {
    setForm((prev) => ({
      ...prev,
      chamberDays: prev.chamberDays.includes(day)
        ? prev.chamberDays.filter((d) => d !== day)
        : [...prev.chamberDays, day],
    }));
  };

  const addExtraChamberDate = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newExtraDate)) return;
    setForm((prev) => ({
      ...prev,
      extraChamberDates: Array.from(new Set([...prev.extraChamberDates, newExtraDate])).sort(),
      unavailableDates: prev.unavailableDates.filter((d) => d !== newExtraDate),
    }));
    setNewExtraDate('');
  };

  const removeExtraChamberDate = (dateStr: string) => {
    setForm((prev) => ({
      ...prev,
      extraChamberDates: prev.extraChamberDates.filter((d) => d !== dateStr),
    }));
  };

  const addUnavailableDateRange = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newOffStart)) return;
    const endDate =
      /^\d{4}-\d{2}-\d{2}$/.test(newOffEnd) && newOffEnd >= newOffStart ? newOffEnd : newOffStart;
    const toAdd: string[] = [];
    let cursor = newOffStart;
    for (let i = 0; i < 31 && cursor <= endDate; i++) {
      toAdd.push(cursor);
      cursor = shiftDateString(cursor, 1);
    }
    setForm((prev) => ({
      ...prev,
      unavailableDates: Array.from(new Set([...prev.unavailableDates, ...toAdd])).sort(),
      extraChamberDates: prev.extraChamberDates.filter((d) => !toAdd.includes(d)),
    }));
    setNewOffStart('');
    setNewOffEnd('');
  };

  const removeUnavailableDate = (dateStr: string) => {
    setForm((prev) => ({
      ...prev,
      unavailableDates: prev.unavailableDates.filter((d) => d !== dateStr),
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2 || !form.specialty.trim() || !form.mobile.trim()) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (!isValidBdPhone(form.mobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }
    const fee = Number(form.appointmentFee);
    if (Number.isNaN(fee) || fee < 0) {
      onToast('error', t.common.invalidAmount);
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const record: Doctor = {
          doctorId: form.doctorId,
          name: form.name.trim(),
          specialty: form.specialty.trim(),
          degree: form.degree.trim(),
          designation: form.designation.trim(),
          mobile: form.mobile.trim(),
          chamberDays: form.chamberDays,
          extraChamberDates: form.extraChamberDates,
          unavailableDates: form.unavailableDates,
          chamberStartTime: form.chamberStartTime,
          chamberEndTime: form.chamberEndTime,
          appointmentFee: fee,
          status: form.status,
          notes: form.notes.trim(),
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          doctors: editingDoctor
            ? prev.doctors.map((d) => (d.doctorId === record.doctorId ? record : d))
            : [record, ...prev.doctors],
        }));
      } else {
        await saveDoctor(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            doctorId: form.doctorId,
            name: form.name,
            specialty: form.specialty,
            degree: form.degree,
            designation: form.designation,
            mobile: form.mobile,
            chamberDays: form.chamberDays,
            extraChamberDates: form.extraChamberDates,
            unavailableDates: form.unavailableDates,
            chamberStartTime: form.chamberStartTime,
            chamberEndTime: form.chamberEndTime,
            appointmentFee: fee,
            status: form.status,
            notes: form.notes,
          },
          Boolean(editingDoctor),
          editingDoctor
        );
        await refreshAll();
      }
      onToast('success', editingDoctor ? t.common.updatedSuccess : t.common.savedSuccess);
      setShowForm(false);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (docItem: Doctor) => {
    const nextStatus = docItem.status === 'Active' ? 'Inactive' : 'Active';
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          doctors: prev.doctors.map((d) =>
            d.doctorId === docItem.doctorId ? { ...d, status: nextStatus } : d
          ),
        }));
      } else {
        await saveDoctor(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          { ...docItem, status: nextStatus },
          true,
          docItem
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message);
    }
  };

  const handleExportDoctors = () => {
    exportToExcel(
      `doctors-report-${getDhakaDateString()}`,
      'Doctors & Stats',
      filteredDoctors,
      [
        { header: 'Doctor ID', value: (d) => d.doctorId },
        { header: 'Name', value: (d) => d.name },
        { header: 'Specialty', value: (d) => d.specialty },
        { header: 'Degree', value: (d) => d.degree },
        { header: 'Designation', value: (d) => d.designation },
        { header: 'Mobile', value: (d) => d.mobile },
        { header: 'Chamber Days', value: (d) => formatChamberDaysLabel(d.chamberDays, lang) },
        {
          header: 'Time',
          value: (d) =>
            `${formatDisplayTime12h(d.chamberStartTime)} - ${formatDisplayTime12h(d.chamberEndTime)}`,
        },
        { header: 'Notes / Schedule', value: (d) => d.notes || '' },
        { header: 'Fee (BDT)', value: (d) => d.appointmentFee },
        { header: 'Monthly Present Patients', value: (d) => doctorStatsMap.get(d.doctorId)?.monthlyPresent || 0 },
        { header: 'Total Present Patients', value: (d) => doctorStatsMap.get(d.doctorId)?.present || 0 },
        { header: 'Status', value: (d) => d.status },
      ]
    );
  };

  const handleExportDoctorAppointments = () => {
    if (!statsDoctor) return;
    exportToExcel(
      `doctor-appointments-${statsDoctor.doctorId}`,
      statsDoctor.name,
      selectedDoctorAppointments,
      [
        { header: 'Date', value: (a) => formatDisplayDate(a.date) },
        { header: 'Serial', value: (a) => a.serialNumber },
        { header: 'Patient Name', value: (a) => a.patientName },
        { header: 'Mobile', value: (a) => a.patientMobile },
        { header: 'Source', value: (a) => a.referralSource },
        { header: 'Fee (BDT)', value: (a) => a.appointmentFee },
        { header: 'Attendance', value: (a) => a.attendanceStatus },
        { header: 'Status', value: (a) => a.appointmentStatus },
      ]
    );
  };

  return (
    <div className="space-y-5">
      {/* Chamber Doctors / PC Doctors Prominent Switcher */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-3 rounded-xl border text-left transition-all ${
            activeTab === 'all'
              ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B] shadow-sm'
              : 'bg-white text-[#5C1F05] border-slate-200 hover:bg-orange-50'
          }`}
        >
          <p className="text-[11.5px] font-semibold opacity-85">
            {lang === 'bn' ? 'একসাথে দেখুন' : 'Combined View'}
          </p>
          <p className="text-sm font-extrabold tabular-nums mt-0.5">
            {lang === 'bn'
              ? `সকল ডাক্তার (${activeChamberCount + pcCount})`
              : `All Doctors (${activeChamberCount + pcCount})`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('chamber')}
          className={`px-4 py-3 rounded-xl border text-left transition-all ${
            activeTab === 'chamber'
              ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B] shadow-sm'
              : 'bg-white text-[#5C1F05] border-slate-200 hover:bg-orange-50'
          }`}
        >
          <p className="text-[11.5px] font-semibold opacity-85">
            {lang === 'bn' ? 'সিরিয়াল ও কনসালটেন্ট' : 'Consultants & Chamber'}
          </p>
          <p className="text-sm font-extrabold tabular-nums mt-0.5">
            {lang === 'bn'
              ? `চেম্বার ডাক্তার (${activeChamberCount})`
              : `Chamber Doctors (${activeChamberCount})`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('pc')}
          className={`px-4 py-3 rounded-xl border text-left transition-all ${
            activeTab === 'pc'
              ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B] shadow-sm'
              : 'bg-white text-[#5C1F05] border-slate-200 hover:bg-orange-50'
          }`}
        >
          <p className="text-[11.5px] font-semibold opacity-85">
            {lang === 'bn' ? '১৬টি মার্কেটিং লোকেশন' : '16 Marketing Locations'}
          </p>
          <p className="text-sm font-extrabold tabular-nums mt-0.5">
            {lang === 'bn'
              ? `পিসি (PC) ডাক্তার তালিকা (${pcCount})`
              : `PC Doctors Directory (${pcCount})`}
          </p>
        </button>
      </div>

      {activeTab === 'pc' ? (
        <PcDoctorsDirectoryTab onToast={onToast} onCountChange={setPcCount} />
      ) : (
        <>
          {/* Toolbar */}
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'ডাক্তারের নাম, ডিগ্রি, বিভাগ, হাসপাতাল বা মোবাইল...'
                        : 'Doctor name, degree, specialty, hospital, mobile...'
                    }
                    className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  />
                </div>

                <select
                  value={departmentFilter}
                  onChange={(e) => setDepartmentFilter(e.target.value)}
                  className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-700 max-w-[260px]"
                  aria-label="Filter by department"
                >
                  <option value="ALL">
                    {lang === 'bn' ? 'সকল বিভাগ (Department)' : 'All Departments'}
                  </option>
                  <optgroup label={CLINICAL_DEPARTMENT_GROUP_LABEL}>
                    {CLINICAL_DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </optgroup>
                </select>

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
                  onClick={handleExportDoctors}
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
                  onClick={openNewForm}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  {lang === 'bn' ? 'নতুন ডাক্তার যোগ করুন' : 'Add Doctor'}
                </button>
              </div>
            </div>

            {/* Chamber Day Filter Pills matching the official poster schedule */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDayFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  dayFilter === 'ALL'
                    ? 'bg-[#F26722] text-white border-[#F26722]'
                    : 'bg-orange-50/60 text-[#7A2B06] border-slate-200 hover:bg-orange-100'
                }`}
              >
                {lang === 'bn'
                  ? `সকল দিন (${statusFilteredTotal})`
                  : `All Days (${statusFilteredTotal})`}
              </button>
              <button
                type="button"
                onClick={() => setDayFilter('DAILY')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  dayFilter === 'DAILY'
                    ? 'bg-[#F26722] text-white border-[#F26722]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
                }`}
              >
                {lang === 'bn' ? `প্রতিদিন (${dayCounts.DAILY})` : `Daily (${dayCounts.DAILY})`}
              </button>
              {DAYS_LIST.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => setDayFilter(day)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    dayFilter === day
                      ? 'bg-[#F26722] text-white border-[#F26722]'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-50'
                  }`}
                >
                  {lang === 'bn' ? `${DAY_LABELS_BN[day]} (${dayCounts[day]})` : `${day} (${dayCounts[day]})`}
                </button>
              ))}
            </div>
          </div>

      {/* Add / Edit Modal Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editingDoctor
                ? lang === 'bn' ? 'ডাক্তারের তথ্য সম্পাদনা' : 'Edit Doctor Profile'
                : lang === 'bn' ? 'নতুন ডাক্তার নিবন্ধন' : 'Register New Doctor'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.doctorId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডাক্তারের নাম *' : 'Doctor Name *'}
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
                {lang === 'bn' ? 'বিভাগ / ডিপার্টমেন্ট *' : 'Department / Specialty *'}
              </label>
              <select
                value={customSpecialtyMode ? '__CUSTOM__' : form.specialty}
                onChange={(e) => {
                  if (e.target.value === '__CUSTOM__') {
                    setCustomSpecialtyMode(true);
                    if ((CLINICAL_DEPARTMENTS as readonly string[]).includes(form.specialty)) {
                      setForm({ ...form, specialty: '' });
                    }
                  } else {
                    setCustomSpecialtyMode(false);
                    setForm({ ...form, specialty: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                required={!customSpecialtyMode}
              >
                <option value="">
                  {lang === 'bn' ? '-- ডিপার্টমেন্ট নির্বাচন করুন --' : '-- Select Department --'}
                </option>
                <optgroup label={CLINICAL_DEPARTMENT_GROUP_LABEL}>
                  {CLINICAL_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </optgroup>
                <option value="__CUSTOM__">
                  {lang === 'bn' ? 'অন্যান্য (নিজে লিখুন)' : 'Other (Custom)'}
                </option>
              </select>
              {customSpecialtyMode && (
                <input
                  type="text"
                  value={form.specialty}
                  onChange={(e) => setForm({ ...form, specialty: e.target.value })}
                  placeholder={lang === 'bn' ? 'বিভাগের নাম লিখুন...' : 'Enter department name...'}
                  className="mt-2 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  required
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডিগ্রি' : 'Degree'}
              </label>
              <input
                type="text"
                value={form.degree}
                onChange={(e) => setForm({ ...form, degree: e.target.value })}
                placeholder="MBBS, FCPS..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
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
                {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
              </label>
              <input
                type="text"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                placeholder="017XXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট ফি (BDT) *' : 'Appointment Fee (BDT) *'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.appointmentFee}
                onChange={(e) => setForm({ ...form, appointmentFee: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'চেম্বার শুরুর সময়' : 'Chamber Start Time'}
              </label>
              <input
                type="time"
                value={form.chamberStartTime}
                onChange={(e) => setForm({ ...form, chamberStartTime: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'চেম্বার শেষের সময়' : 'Chamber End Time'}
              </label>
              <input
                type="time"
                value={form.chamberEndTime}
                onChange={(e) => setForm({ ...form, chamberEndTime: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.common.status}
              </label>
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {lang === 'bn' ? 'নিয়মিত চেম্বারের দিনসমূহ' : 'Regular Chamber Days'}
            </label>
            <div className="flex flex-wrap gap-2">
              {DAYS_LIST.map((day) => {
                const active = form.chamberDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      active
                        ? 'bg-[#F26722] text-white border-[#F26722]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {lang === 'bn' ? DAY_LABELS_BN[day] || day : day}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Extra Chamber Dates & Unavailable Dates / Weeks */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 bg-orange-50/40 border border-orange-200/70 rounded-xl p-4">
            <div className="space-y-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                <CalendarPlus className="w-3.5 h-3.5" />
                {lang === 'bn'
                  ? 'অতিরিক্ত বসার তারিখ (নির্দিষ্ট বারের বাইরে)'
                  : 'Extra Chamber Dates (Outside regular days)'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={newExtraDate}
                  onChange={(e) => setNewExtraDate(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-emerald-300 rounded-lg tabular-nums"
                />
                <button
                  type="button"
                  onClick={addExtraChamberDate}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-700 text-white hover:bg-emerald-800 whitespace-nowrap"
                >
                  {lang === 'bn' ? '+ যোগ করুন' : '+ Add'}
                </button>
              </div>
              {form.extraChamberDates.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {form.extraChamberDates.map((dStr) => {
                    const wk = getWeekdayFromDateString(dStr);
                    return (
                      <span
                        key={dStr}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-300 text-emerald-900 text-[11px] font-semibold tabular-nums"
                      >
                        {formatDisplayDate(dStr)} ({lang === 'bn' ? DAY_LABELS_BN[wk.key] || wk.key : wk.key})
                        <button
                          type="button"
                          onClick={() => removeExtraChamberDate(dStr)}
                          className="text-emerald-700 hover:text-rose-700"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-800">
                <CalendarOff className="w-3.5 h-3.5" />
                {lang === 'bn'
                  ? 'বন্ধ / যে তারিখ বা সপ্তাহে বসবেন না'
                  : 'Off / Unavailable Date or Week'}
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={newOffStart}
                  onChange={(e) => setNewOffStart(e.target.value)}
                  className="flex-1 min-w-[125px] px-2.5 py-1.5 text-xs bg-white border border-rose-300 rounded-lg tabular-nums"
                  title={lang === 'bn' ? 'শুরুর তারিখ' : 'Start date'}
                />
                <span className="text-[11px] text-slate-500">{lang === 'bn' ? 'থেকে' : 'to'}</span>
                <input
                  type="date"
                  value={newOffEnd}
                  min={newOffStart || undefined}
                  onChange={(e) => setNewOffEnd(e.target.value)}
                  className="flex-1 min-w-[125px] px-2.5 py-1.5 text-xs bg-white border border-rose-300 rounded-lg tabular-nums"
                  title={lang === 'bn' ? 'শেষ তারিখ (ঐচ্ছিক - পুরো সপ্তাহ বন্ধ করতে)' : 'End date (optional for a full week)'}
                />
                <button
                  type="button"
                  onClick={addUnavailableDateRange}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-700 text-white hover:bg-rose-800 whitespace-nowrap"
                >
                  {lang === 'bn' ? '+ বন্ধ দিন' : '+ Mark Off'}
                </button>
              </div>
              {form.unavailableDates.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1 max-h-24 overflow-y-auto">
                  {form.unavailableDates.map((dStr) => {
                    const wk = getWeekdayFromDateString(dStr);
                    return (
                      <span
                        key={dStr}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-300 text-rose-900 text-[11px] font-semibold tabular-nums"
                      >
                        {formatDisplayDate(dStr)} ({lang === 'bn' ? DAY_LABELS_BN[wk.key] || wk.key : wk.key})
                        <button
                          type="button"
                          onClick={() => removeUnavailableDate(dStr)}
                          className="text-rose-700 hover:text-rose-950"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] text-white rounded-lg disabled:opacity-60"
            >
              {saving ? t.common.loading : editingDoctor ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* Doctor-wise Appointment Report & Monthly Stats Drawer */}
      {statsDoctor && (
        <div className="no-print bg-white border border-[#F26722]/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs text-slate-500">
                {lang === 'bn' ? 'ডাক্তার-ভিত্তিক অ্যাপয়েন্টমেন্ট রিপোর্ট ও মাসিক পরিসংখ্যান' : 'Doctor-wise Appointment Report & Monthly Statistics'}
              </p>
              <h4 className="text-sm font-bold text-slate-900">{statsDoctor.name} ({statsDoctor.specialty})</h4>
              <p className="text-xs text-slate-600 mt-1 tabular-nums">
                {lang === 'bn' ? 'মোট অ্যাপয়েন্টমেন্ট' : 'Total Booked'}: {doctorStatsMap.get(statsDoctor.doctorId)?.total || 0} ·{' '}
                {lang === 'bn' ? 'মোট প্রকৃত রোগী' : 'Total Present'}: {doctorStatsMap.get(statsDoctor.doctorId)?.present || 0} ·{' '}
                {lang === 'bn' ? 'চলতি মাসে প্রকৃত রোগী' : 'This Month Present'}: {doctorStatsMap.get(statsDoctor.doctorId)?.monthlyPresent || 0} ·{' '}
                {lang === 'bn' ? 'চলতি মাসের ফি' : 'Monthly Fee Total'}: {formatBDT(doctorStatsMap.get(statsDoctor.doctorId)?.monthlyFees || 0, lang)}
              </p>
            </div>
            <div className="flex items-center gap-2 self-start">
              <button
                type="button"
                onClick={handleExportDoctorAppointments}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                {t.common.exportExcel}
              </button>
              <button
                type="button"
                onClick={() => setStatsDoctor(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-2 px-3">{t.common.date}</th>
                  <th className="py-2 px-3">Serial</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'উৎস' : 'Source'}</th>
                  <th className="py-2 px-3 text-right">{lang === 'bn' ? 'ফি' : 'Fee'}</th>
                  <th className="py-2 px-3">{lang === 'bn' ? 'উপস্থিতি' : 'Attendance'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedDoctorAppointments.map((apt) => (
                  <tr key={apt.appointmentId}>
                    <td className="py-2 px-3 tabular-nums">{formatDisplayDate(apt.date)}</td>
                    <td className="py-2 px-3 font-bold tabular-nums">#{apt.serialNumber}</td>
                    <td className="py-2 px-3">{apt.patientName} ({apt.patientMobile})</td>
                    <td className="py-2 px-3">{apt.referralSource}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{formatBDT(apt.appointmentFee, lang)}</td>
                    <td className="py-2 px-3">{apt.attendanceStatus} / {apt.appointmentStatus}</td>
                  </tr>
                ))}
                {selectedDoctorAppointments.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">{t.common.noRecords}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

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
            title={lang === 'bn' ? 'ডাক্তার তালিকা ও মাসিক রোগী পরিসংখ্যান' : 'DOCTOR DIRECTORY & MONTHLY PATIENT STATISTICS'}
            subtitle={`${lang === 'bn' ? 'মোট ডাক্তার' : 'Total Doctors'}: ${filteredDoctors.length}`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={getDhakaDateString()}
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  <th className="py-2 px-2">ID</th>
                  <th className="py-2 px-2">Doctor</th>
                  <th className="py-2 px-2">Specialty</th>
                  <th className="py-2 px-2">Chamber</th>
                  <th className="py-2 px-2 text-right">Fee</th>
                  <th className="py-2 px-2 text-right">Monthly Pts</th>
                  <th className="py-2 px-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredDoctors.map((d) => (
                  <tr key={d.doctorId}>
                    <td className="py-2 px-2 font-mono">{d.doctorId}</td>
                    <td className="py-2 px-2">
                      <p className="font-semibold">{d.name}</p>
                      <p className="text-[11.5px] text-slate-600">{d.degree}</p>
                      {d.designation && <p className="text-[11.5px] text-slate-600">{d.designation}</p>}
                    </td>
                    <td className="py-2 px-2">{d.specialty}</td>
                    <td className="py-2 px-2">
                      <p className="font-medium">{formatChamberDaysLabel(d.chamberDays, lang)}</p>
                      <p className="tabular-nums text-[11.5px]">
                        {formatDisplayTime12h(d.chamberStartTime)} - {formatDisplayTime12h(d.chamberEndTime)}
                      </p>
                      {(d.notes || '').includes('সার্জারি করা হয়') && (
                        <p className="text-[11.5px] font-semibold text-[#F26722]">
                          {lang === 'bn' ? 'সার্জারি করা হয়' : 'Surgery available'}
                        </p>
                      )}
                      {d.notes && <p className="text-[11.5px] text-slate-600">{d.notes}</p>}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">
                      {d.appointmentFee > 0 ? formatBDT(d.appointmentFee, lang) : '-'}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums">{doctorStatsMap.get(d.doctorId)?.monthlyPresent || 0}</td>
                    <td className="py-2 px-2">{d.status}</td>
                  </tr>
                ))}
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
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ডাক্তারের নাম ও ডিগ্রি' : 'Doctor & Degree'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'বিভাগ' : 'Specialty'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'চেম্বার সময়' : 'Chamber Schedule'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'ফি' : 'Fee'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'মাসিক রোগী' : 'Monthly Pts'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDoctors.map((docItem) => {
                  const stat = doctorStatsMap.get(docItem.doctorId);
                  return (
                    <tr key={docItem.doctorId} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">{docItem.doctorId}</td>
                      <td className="py-3 px-4 min-w-[260px]">
                        <p className="font-bold text-slate-900">{docItem.name}</p>
                        {docItem.degree && (
                          <p className="text-xs text-slate-600 mt-0.5 leading-snug">{docItem.degree}</p>
                        )}
                        {docItem.designation && (
                          <p className="text-[11.5px] text-[#7A2B06] mt-0.5 leading-snug">{docItem.designation}</p>
                        )}
                        <p className="text-[11.5px] text-slate-500 tabular-nums mt-0.5">{docItem.mobile}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 min-w-[160px]">{docItem.specialty}</td>
                      <td className="py-3 px-4 text-xs text-slate-600 min-w-[190px]">
                        <p className="font-semibold text-[#F26722]">
                          {formatChamberDaysLabel(docItem.chamberDays, lang)}
                          {(docItem.notes || '').includes('১ম ও ৩য় শুক্রবার') && (
                            <span className="ml-1.5 text-[11.5px] font-bold text-indigo-700">
                              ({lang === 'bn' ? '১ম ও ৩য়' : '1st & 3rd'})
                            </span>
                          )}
                          {(docItem.notes || '').includes('২য় ও ৪র্থ শুক্রবার') && (
                            <span className="ml-1.5 text-[11.5px] font-bold text-indigo-700">
                              ({lang === 'bn' ? '২য় ও ৪র্থ' : '2nd & 4th'})
                            </span>
                          )}
                        </p>
                        <p className="tabular-nums text-slate-600 mt-0.5">
                          {formatDisplayTime12h(docItem.chamberStartTime)} - {formatDisplayTime12h(docItem.chamberEndTime)}
                        </p>
                        {(docItem.notes || '').includes('সার্জারি করা হয়') && (
                          <p className="text-[11.5px] font-semibold text-emerald-700 mt-0.5">
                            {lang === 'bn' ? '✓ সার্জারি করা হয়' : '✓ Surgery available'}
                          </p>
                        )}
                        {(docItem.extraChamberDates?.length || 0) > 0 && (
                          <p className="text-[11px] font-semibold text-emerald-700 mt-0.5 tabular-nums">
                            {lang === 'bn'
                              ? `+ অতিরিক্ত তারিখ: ${docItem.extraChamberDates!.length} টি`
                              : `+ Extra dates: ${docItem.extraChamberDates!.length}`}
                          </p>
                        )}
                        {(docItem.unavailableDates?.length || 0) > 0 && (
                          <p className="text-[11px] font-semibold text-rose-700 mt-0.5 tabular-nums">
                            {lang === 'bn'
                              ? `• বন্ধ/ছুটি: ${docItem.unavailableDates!.length} দিন`
                              : `• Off dates: ${docItem.unavailableDates!.length}`}
                          </p>
                        )}
                        {docItem.notes && (
                          <p className="text-[11.5px] text-slate-500 mt-1 leading-snug">{docItem.notes}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-medium tabular-nums text-slate-900 whitespace-nowrap">
                        {docItem.appointmentFee > 0 ? (
                          formatBDT(docItem.appointmentFee, lang)
                        ) : (
                          <span className="text-[11.5px] font-normal text-slate-400">
                            {lang === 'bn' ? 'সেট নেই' : 'Not set'}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-[#F26722]">
                        {stat?.monthlyPresent || 0}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium">
                        <span className={docItem.status === 'Active' ? 'text-[#047857]' : 'text-slate-400'}>
                          {docItem.status === 'Active' ? t.common.active : t.common.inactive}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setStatsDoctor(docItem)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title="Statistics & Appointments"
                          >
                            <BarChart2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditForm(docItem)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title={t.common.edit}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(docItem)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title={docItem.status === 'Active' ? t.common.deactivate : t.common.activate}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredDoctors.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
          {activeTab === 'all' && !printPreview && (
            <PcDoctorsDirectoryTab
              onToast={onToast}
              externalSearchTerm={searchTerm}
              showSectionHeader
              onCountChange={setPcCount}
            />
          )}
        </>
      )}
    </div>
  );
}
