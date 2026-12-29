import { FormEvent, useMemo, useState } from 'react';
import {
  AlertCircle,
  Archive,
  Calendar,
  Edit2,
  FileSpreadsheet,
  Plus,
  Printer,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { getReportCategoryLabel, PageKey, REPORT_CATEGORY_OPTIONS, ReportCategory, ReportEntry, ReportEntryStatus } from '../types/hospital';
import { savePatient, softArchiveReportPair, upsertReportEntrySynced } from '../services/firestoreService';
import {
  formatDisplayDate,
  generateRecordId,
  getDhakaDateString,
  getDhakaYearMonth,
  isValidBdPhone,
  sanitizeId,
} from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';

const CATEGORIES: ReportCategory[] = REPORT_CATEGORY_OPTIONS;

type PeriodMode = 'all' | 'daily' | 'monthly';

interface ReportEntryPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigate?: (page: PageKey) => void;
}

export function ReportEntryPage({ onToast, onNavigate }: ReportEntryPageProps) {
  const { lang, userAccount, demoMode, settings, hasPermission, isSuperAdmin } = useAuth();
  const {
    reportEntries,
    patients,
    staff,
    tests,
    setPreselectedReportId,
    refreshAll,
    setDemoStore,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const todayStr = getDhakaDateString();
  const { year: curYear, month: curMonth } = getDhakaYearMonth();
  const defaultMonth = `${curYear}-${String(curMonth).padStart(2, '0')}`;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReportEntryStatus>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ReportCategory>('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [monthFilter, setMonthFilter] = useState(defaultMonth);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ReportEntry | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [patientLookup, setPatientLookup] = useState('');

  const [form, setForm] = useState({
    entryId: '',
    date: todayStr,
    reportId: '',
    patientId: '',
    patientName: '',
    patientMobile: '',
    reportCategory: 'Lab' as ReportCategory,
    reportType: '',
    receivedBy: '',
    deliveredBy: '',
    currentStatus: 'Received' as ReportEntryStatus,
    remarks: '',
  });

  const activeTests = useMemo(() => tests.filter((item) => item.status === 'Active'), [tests]);

  const patientSuggestions = useMemo(() => {
    const q = patientLookup.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.mobile.includes(q) ||
          p.patientId.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [patients, patientLookup]);

  const duplicateReportMatch = useMemo(() => {
    if (editing || !form.reportId.trim()) return null;
    const safeId = sanitizeId(form.reportId);
    if (!safeId) return null;
    return reportEntries.find((r) => r.reportId.toLowerCase() === safeId.toLowerCase()) || null;
  }, [editing, form.reportId, reportEntries]);

  const periodFiltered = useMemo(() => {
    return reportEntries.filter((e) => {
      if (periodMode === 'daily' && dateFilter && e.date !== dateFilter) return false;
      if (periodMode === 'monthly' && monthFilter && !e.date.startsWith(monthFilter)) return false;
      return true;
    });
  }, [reportEntries, periodMode, dateFilter, monthFilter]);

  const summary = useMemo(() => {
    const todayCount = reportEntries.filter((e) => e.date === todayStr).length;
    const pendingOrReceived = periodFiltered.filter(
      (e) => e.currentStatus === 'Pending' || e.currentStatus === 'Received'
    ).length;
    const delivered = periodFiltered.filter((e) => e.currentStatus === 'Delivered').length;
    const cancelled = periodFiltered.filter((e) => e.currentStatus === 'Cancelled').length;
    const byCategory = CATEGORIES.map((cat) => ({
      category: cat,
      count: periodFiltered.filter((e) => e.reportCategory === cat).length,
    }));
    return {
      todayCount,
      periodTotal: periodFiltered.length,
      pendingOrReceived,
      delivered,
      cancelled,
      byCategory,
    };
  }, [reportEntries, periodFiltered, todayStr]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return periodFiltered
      .filter((e) => {
        if (statusFilter !== 'ALL' && e.currentStatus !== statusFilter) return false;
        if (categoryFilter !== 'ALL' && e.reportCategory !== categoryFilter) return false;
        if (!q) return true;
        return (
          e.reportId.toLowerCase().includes(q) ||
          e.entryId.toLowerCase().includes(q) ||
          e.patientId.toLowerCase().includes(q) ||
          e.patientName.toLowerCase().includes(q) ||
          e.patientMobile.includes(q) ||
          e.reportType.toLowerCase().includes(q) ||
          e.receivedBy.toLowerCase().includes(q) ||
          (e.deliveredBy || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.reportId.localeCompare(a.reportId));
  }, [periodFiltered, searchTerm, statusFilter, categoryFilter]);

  const openNew = () => {
    setEditing(null);
    setPatientLookup('');
    setForm({
      entryId: generateRecordId('ENT'),
      date: getDhakaDateString(),
      reportId: `RPT-${Date.now().toString().slice(-6)}`,
      patientId: '',
      patientName: '',
      patientMobile: '',
      reportCategory: 'Lab',
      reportType: '',
      receivedBy: userAccount?.fullName || '',
      deliveredBy: '',
      currentStatus: 'Pending',
      remarks: '',
    });
    setShowForm(true);
  };

  const openEdit = (entry: ReportEntry) => {
    if (entry.currentStatus === 'Delivered' && !isSuperAdmin) {
      onToast(
        'error',
        lang === 'bn'
          ? 'ডেলিভারি সম্পন্ন রিপোর্ট এন্ট্রি শুধুমাত্র সুপার অ্যাডমিন পরিবর্তন করতে পারবেন।'
          : 'Delivered report entries can only be edited by Super Admin.'
      );
      return;
    }
    setEditing(entry);
    setForm({
      entryId: entry.entryId,
      date: entry.date,
      reportId: entry.reportId,
      patientId: entry.patientId,
      patientName: entry.patientName,
      patientMobile: entry.patientMobile,
      reportCategory: entry.reportCategory,
      reportType: entry.reportType,
      receivedBy: entry.receivedBy,
      deliveredBy: entry.deliveredBy,
      currentStatus: entry.currentStatus,
      remarks: entry.remarks,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const safeReportId = sanitizeId(form.reportId);

    if (
      safeReportId.length < 2 ||
      form.patientName.trim().length < 2 ||
      !form.patientMobile.trim() ||
      !form.reportType.trim() ||
      !form.receivedBy.trim()
    ) {
      onToast(
        'error',
        form.patientName.trim().length < 2 && form.patientName.trim().length > 0
          ? lang === 'bn'
            ? 'রোগীর নাম কমপক্ষে ২ অক্ষরের হতে হবে'
            : 'Patient name must be at least 2 characters'
          : t.common.requiredField
      );
      return;
    }
    if (!isValidBdPhone(form.patientMobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }
    if (duplicateReportMatch) {
      onToast(
        'error',
        lang === 'bn'
          ? `রিপোর্ট আইডি ${duplicateReportMatch.reportId} ইতোমধ্যে নিবন্ধিত আছে। অনুগ্রহ করে ভিন্ন আইডি দিন।`
          : `Duplicate Report ID "${duplicateReportMatch.reportId}" already exists.`
      );
      return;
    }

    setSaving(true);
    try {
      let patientId = form.patientId;
      if (!patientId) {
        const matched = patients.find(
          (p) =>
            p.mobile.trim() === form.patientMobile.trim() &&
            p.name.trim().toLowerCase() === form.patientName.trim().toLowerCase()
        );
        if (matched) {
          patientId = matched.patientId;
        } else {
          patientId = generateRecordId('LB-P');
          if (demoMode) {
            setDemoStore((prev) => ({
              ...prev,
              patients: [
                {
                  patientId,
                  name: form.patientName.trim(),
                  age: '30',
                  gender: 'Other',
                  mobile: form.patientMobile.trim(),
                  address: '',
                  registrationDate: form.date,
                  isDeleted: false,
                  createdBy: 'demo',
                  updatedBy: 'demo',
                },
                ...prev.patients,
              ],
            }));
          } else {
            await savePatient(
              { uid: userAccount!.uid, username: userAccount!.fullName },
              {
                patientId,
                name: form.patientName.trim(),
                age: '30',
                gender: 'Other',
                mobile: form.patientMobile.trim(),
                address: '',
                registrationDate: form.date,
              },
              false
            );
          }
        }
      }

      if (demoMode) {
        if (!editing && reportEntries.some((r) => r.reportId === safeReportId)) {
          throw new Error(`DUPLICATE_REPORT_ID: Report ID "${safeReportId}" already exists.`);
        }
        const rec: ReportEntry = {
          docId: safeReportId,
          entryId: form.entryId,
          date: form.date,
          reportId: safeReportId,
          patientId,
          patientName: form.patientName.trim(),
          patientMobile: form.patientMobile.trim(),
          reportCategory: form.reportCategory,
          reportType: form.reportType.trim(),
          receivedBy: form.receivedBy.trim(),
          deliveredBy: form.deliveredBy.trim(),
          currentStatus: form.currentStatus,
          remarks: form.remarks.trim(),
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => {
          const existsDelivery = prev.reportDeliveries.some((d) => d.reportId === safeReportId);
          return {
            ...prev,
            reportEntries: editing
              ? prev.reportEntries.map((r) => (r.reportId === safeReportId ? rec : r))
              : [rec, ...prev.reportEntries],
            reportDeliveries: existsDelivery
              ? prev.reportDeliveries.map((d) =>
                  d.reportId === safeReportId && (d.deliveryStatus !== 'Delivered' || isSuperAdmin)
                    ? {
                        ...d,
                        ...(isSuperAdmin
                          ? { patientName: rec.patientName, patientMobile: rec.patientMobile }
                          : {}),
                        reportCategory: rec.reportCategory,
                        reportType: rec.reportType,
                        receivedBy: rec.receivedBy,
                        deliveryStatus:
                          isSuperAdmin && rec.currentStatus === 'Delivered'
                            ? d.deliveryStatus
                            : rec.currentStatus === 'Cancelled'
                            ? 'Cancelled'
                            : 'Pending',
                        notes: rec.remarks,
                      }
                    : d
                )
              : [
                  {
                    docId: safeReportId,
                    deliveryId: generateRecordId('DEL'),
                    deliveryDate: '',
                    deliveryTime: '',
                    reportId: safeReportId,
                    patientId,
                    patientName: rec.patientName,
                    patientMobile: rec.patientMobile,
                    reportCategory: rec.reportCategory,
                    reportType: rec.reportType,
                    receivedBy: rec.receivedBy,
                    deliveredBy: '',
                    deliveryMethod: 'Direct Counter Delivery',
                    whatsappRecipient: rec.patientMobile,
                    whatsappConfirmationStatus: 'Not Applicable',
                    deliveryStatus: rec.currentStatus === 'Cancelled' ? 'Cancelled' : 'Pending',
                    notes: rec.remarks,
                    isDeleted: false,
                    createdBy: 'demo',
                    updatedBy: 'demo',
                  },
                  ...prev.reportDeliveries,
                ],
          };
        });
      } else {
        await upsertReportEntrySynced(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            entryId: form.entryId,
            date: form.date,
            reportId: safeReportId,
            patientId,
            patientName: form.patientName.trim(),
            patientMobile: form.patientMobile.trim(),
            reportCategory: form.reportCategory,
            reportType: form.reportType.trim(),
            receivedBy: form.receivedBy.trim(),
            deliveredBy: form.deliveredBy.trim(),
            currentStatus: form.currentStatus,
            remarks: form.remarks.trim(),
          },
          Boolean(editing),
          editing,
          isSuperAdmin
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

  const handleArchive = async (item: ReportEntry) => {
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportEntries: prev.reportEntries.filter((r) => r.reportId !== item.reportId),
          reportDeliveries: prev.reportDeliveries.filter((d) => d.reportId !== item.reportId),
        }));
      } else {
        await softArchiveReportPair(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          item.reportId,
          item,
          null,
          isSuperAdmin
        );
        await refreshAll();
      }
      setConfirmArchiveId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleGoToDelivery = (reportId: string) => {
    if (!onNavigate) return;
    setPreselectedReportId(reportId);
    onNavigate('report_delivery');
  };

  const handleExportExcel = () => {
    const periodLabel =
      periodMode === 'daily' ? dateFilter : periodMode === 'monthly' ? monthFilter : 'all';
    exportToExcel(
      `report-entries-${periodLabel}`,
      'Report Entries',
      filtered,
      [
        { header: 'Report ID', value: (r) => r.reportId },
        { header: 'Entry ID', value: (r) => r.entryId },
        { header: 'Date', value: (r) => formatDisplayDate(r.date) },
        { header: 'Patient ID', value: (r) => r.patientId },
        { header: 'Patient Name', value: (r) => r.patientName },
        { header: 'Mobile', value: (r) => r.patientMobile },
        { header: 'Category', value: (r) => r.reportCategory },
        { header: 'Report Type', value: (r) => r.reportType },
        { header: 'Received By', value: (r) => r.receivedBy },
        { header: 'Delivered By', value: (r) => r.deliveredBy || '-' },
        { header: 'Status', value: (r) => r.currentStatus },
        { header: 'Remarks', value: (r) => r.remarks || '' },
      ]
    );
  };

  const periodSubtitle =
    periodMode === 'daily'
      ? `${t.common.date}: ${formatDisplayDate(dateFilter)}`
      : periodMode === 'monthly'
      ? `${t.common.month}: ${monthFilter}`
      : lang === 'bn'
      ? 'সকল সময়কাল'
      : 'All Dates';

  return (
    <div className="space-y-5">
      {/* Daily / Monthly Summary KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'আজকের রিপোর্ট এন্ট্রি' : "Today's Entries"}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{summary.todayCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'নির্বাচিত সময়কালে মোট' : 'Total in Period'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{summary.periodTotal}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'ডেলিভারি অপেক্ষমাণ / প্রাপ্ত' : 'Pending / Received'}</p>
          <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">{summary.pendingOrReceived}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summary.delivered}</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Received', 'Pending', 'Delivered', 'Cancelled'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    statusFilter === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s === 'ALL' ? t.common.all : t.statuses[s]}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: t.common.all },
                  { id: 'daily', label: lang === 'bn' ? 'দৈনিক' : 'Daily' },
                  { id: 'monthly', label: lang === 'bn' ? 'মাসিক' : 'Monthly' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPeriodMode(m.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    periodMode === m.id ? 'bg-white text-[#F26722] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {periodMode === 'daily' && (
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums bg-white"
                />
              </div>
            )}

            {periodMode === 'monthly' && (
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums bg-white"
              />
            )}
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
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {lang === 'bn' ? 'নতুন রিপোর্ট এন্ট্রি' : 'New Report Entry'}
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'রিপোর্ট আইডি, রোগী, মোবাইল, টেস্ট বা কর্মী...'
                  : 'Search Report ID, patient, mobile, test, or staff...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ReportCategory)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white sm:w-52"
          >
            <option value="ALL">{lang === 'bn' ? 'সকল ক্যাটাগরি' : 'All Categories'}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{getReportCategoryLabel(c, lang)}</option>
            ))}
          </select>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn'
                  ? 'রিপোর্ট এন্ট্রি আপডেট (ডেলিভারি কাউন্টারে সিঙ্ককৃত)'
                  : 'Update Report Entry (Synced with Delivery)'
                : lang === 'bn'
                ? 'নতুন রিপোর্ট এন্ট্রি রেজিস্টার'
                : 'New Report Entry'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.entryId}</span>
          </div>

          {duplicateReportMatch && (
            <div className="p-3 rounded-lg bg-[#FFF0E6] border border-[#9A3406]/35 text-xs text-[#5C1F05] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#F26722]" />
              <div>
                <p className="font-semibold">
                  {lang === 'bn'
                    ? `সতর্কতা: রিপোর্ট আইডি "${duplicateReportMatch.reportId}" ইতোমধ্যে নিবন্ধিত আছে!`
                    : `Duplicate Report ID Blocked: "${duplicateReportMatch.reportId}" already exists!`}
                </p>
                <p className="text-[#F26722] mt-0.5">
                  {duplicateReportMatch.patientName} ({duplicateReportMatch.reportCategory}:{' '}
                  {duplicateReportMatch.reportType}) · {t.statuses[duplicateReportMatch.currentStatus]}
                </p>
              </div>
            </div>
          )}

          {!editing && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'বিদ্যমান রোগী লিঙ্ক করুন' : 'Link Existing Patient'}
              </label>
              <input
                type="text"
                value={patientLookup}
                onChange={(e) => setPatientLookup(e.target.value)}
                placeholder={lang === 'bn' ? 'রোগীর নাম, মোবাইল বা আইডি লিখুন...' : 'Search patient by name, mobile, or ID...'}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
              {patientSuggestions.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {patientSuggestions.map((p) => (
                    <button
                      key={p.patientId}
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({
                          ...prev,
                          patientId: p.patientId,
                          patientName: p.name,
                          patientMobile: p.mobile,
                        }));
                        setPatientLookup('');
                      }}
                      className="px-3 py-1.5 text-xs bg-white border border-[#F26722]/50 text-[#F26722] rounded-lg hover:bg-[#FFF0E6]"
                    >
                      {p.name} · {p.mobile} ({p.patientId})
                    </button>
                  ))}
                </div>
              )}
              {form.patientId && (
                <p className="mt-1.5 text-xs text-[#047857] font-medium">
                  {lang === 'bn' ? 'লিঙ্কড রোগী আইডি:' : 'Linked Patient ID:'} {form.patientId}{' '}
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, patientId: '' }))}
                    className="underline text-slate-600 ml-2"
                  >
                    {lang === 'bn' ? 'সরান' : 'Clear'}
                  </button>
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date} *</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রিপোর্ট আইডি *' : 'Report ID *'}
              </label>
              <input
                type="text"
                value={form.reportId}
                onChange={(e) => setForm({ ...form, reportId: e.target.value })}
                disabled={Boolean(editing)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রিপোর্ট ক্যাটাগরি *' : 'Report Category *'}
              </label>
              <select
                value={form.reportCategory}
                onChange={(e) => setForm({ ...form, reportCategory: e.target.value as ReportCategory })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{getReportCategoryLabel(c, lang)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রিপোর্টের ধরন / টেস্টের নাম *' : 'Report Type / Test *'}
              </label>
              <input
                type="text"
                list="report-tests-list"
                value={form.reportType}
                onChange={(e) => setForm({ ...form, reportType: e.target.value })}
                placeholder="CBC, USG Whole Abdomen..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <datalist id="report-tests-list">
                {activeTests.map((tst) => (
                  <option key={tst.testId} value={tst.testName} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
              </label>
              <input
                type="text"
                value={form.patientName}
                onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর মোবাইল *' : 'Patient Mobile *'}
              </label>
              <input
                type="text"
                value={form.patientMobile}
                onChange={(e) => setForm({ ...form, patientMobile: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'গ্রহণকারী (Received By) *' : 'Received By *'}
              </label>
              <input
                type="text"
                list="staff-names-list"
                value={form.receivedBy}
                onChange={(e) => setForm({ ...form, receivedBy: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <datalist id="staff-names-list">
                {staff.map((s) => (
                  <option key={s.staffId} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={form.currentStatus}
                onChange={(e) => setForm({ ...form, currentStatus: e.target.value as ReportEntryStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Received">{t.statuses.Received}</option>
                <option value="Pending">{t.statuses.Pending}</option>
                {isSuperAdmin && <option value="Delivered">{t.statuses.Delivered}</option>}
                <option value="Cancelled">{t.statuses.Cancelled}</option>
              </select>
            </div>

            {isSuperAdmin && editing && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'ডেলিভারিকারী (Delivered By)' : 'Delivered By'}
                </label>
                <input
                  type="text"
                  list="staff-names-list"
                  value={form.deliveredBy}
                  onChange={(e) => setForm({ ...form, deliveredBy: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.remarks}</label>
              <input
                type="text"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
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
              disabled={saving || Boolean(duplicateReportMatch)}
              className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] disabled:bg-slate-400 text-white rounded-lg"
            >
              {saving ? t.common.loading : editing ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* A4 Printable Register OR Table */}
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
            title={lang === 'bn' ? 'রিপোর্ট এন্ট্রি রেজিস্টার' : 'DIAGNOSTIC REPORT ENTRY REGISTER'}
            subtitle={`${periodSubtitle} · ${lang === 'bn' ? 'মোট' : 'Total'}: ${filtered.length}`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={periodMode === 'daily' ? dateFilter : todayStr}
          >
            <div className="grid grid-cols-3 gap-2 mb-4 text-xs border border-slate-300 rounded p-2">
              <div>{lang === 'bn' ? 'মোট এন্ট্রি' : 'Total'}: <strong>{summary.periodTotal}</strong></div>
              <div>{lang === 'bn' ? 'অপেক্ষমাণ/প্রাপ্ত' : 'Pending/Recv'}: <strong>{summary.pendingOrReceived}</strong></div>
              <div>{lang === 'bn' ? 'ডেলিভারি সম্পন্ন' : 'Delivered'}: <strong>{summary.delivered}</strong></div>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  <th className="py-2 px-2">Report ID</th>
                  <th className="py-2 px-2">Date</th>
                  <th className="py-2 px-2">Patient</th>
                  <th className="py-2 px-2">Category & Test</th>
                  <th className="py-2 px-2">Received By</th>
                  <th className="py-2 px-2">Delivered By</th>
                  <th className="py-2 px-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => (
                  <tr key={item.reportId}>
                    <td className="py-1.5 px-2 font-mono font-semibold">{item.reportId}</td>
                    <td className="py-1.5 px-2 tabular-nums">{formatDisplayDate(item.date)}</td>
                    <td className="py-1.5 px-2">{item.patientName} ({item.patientMobile})</td>
                    <td className="py-1.5 px-2">{item.reportCategory} · {item.reportType}</td>
                    <td className="py-1.5 px-2">{item.receivedBy}</td>
                    <td className="py-1.5 px-2">{item.deliveredBy || '-'}</td>
                    <td className="py-1.5 px-2">{t.statuses[item.currentStatus]}</td>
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
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রিপোর্ট আইডি' : 'Report ID'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ক্যাটাগরি ও ধরন' : 'Category & Type'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'গ্রহণকারী' : 'Received By'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ডেলিভারিকারী' : 'Delivered By'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.reportId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#F26722]">
                      {item.reportId}
                      <p className="text-[11.5px] font-normal text-slate-400">{item.entryId}</p>
                    </td>
                    <td className="py-3 px-4 tabular-nums text-xs text-slate-600">{formatDisplayDate(item.date)}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{item.patientName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{item.patientMobile} · {item.patientId}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-800">{item.reportCategory}</p>
                      <p className="text-xs text-slate-500">{item.reportType}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{item.receivedBy}</td>
                    <td className="py-3 px-4 text-xs text-slate-700">{item.deliveredBy || '-'}</td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          item.currentStatus === 'Delivered'
                            ? 'text-[#047857]'
                            : item.currentStatus === 'Cancelled'
                            ? 'text-[#F26722]'
                            : 'text-amber-700'
                        }
                      >
                        {t.statuses[item.currentStatus]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {onNavigate &&
                          (hasPermission('report_delivery') || isSuperAdmin) &&
                          (item.currentStatus === 'Pending' || item.currentStatus === 'Received') && (
                            <button
                              type="button"
                              onClick={() => handleGoToDelivery(item.reportId)}
                              className="p-1.5 rounded-lg border border-[#F26722]/30 text-[#F26722] hover:bg-[#FFF0E6]"
                              title={lang === 'bn' ? 'ডেলিভারি কাউন্টারে পাঠান' : 'Open in Delivery Counter'}
                            >
                              <Send className="w-3.5 h-3.5" />
                            </button>
                          )}
                        {(item.currentStatus !== 'Delivered' || isSuperAdmin) && (
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title={t.common.edit}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isSuperAdmin && (
                          confirmArchiveId === item.reportId ? (
                            <div className="inline-flex items-center gap-1 bg-[#FFF0E6] border border-[#9A3406]/35 rounded-lg px-2 py-0.5 text-[11.5px]">
                              <button
                                type="button"
                                onClick={() => handleArchive(item)}
                                className="text-[#F26722] font-semibold hover:underline"
                              >
                                {t.common.yes}
                              </button>
                              <span className="text-slate-400">/</span>
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(null)}
                                className="text-slate-600 hover:underline"
                              >
                                {t.common.no}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId(item.reportId)}
                              className="p-1.5 rounded-lg border border-slate-200 text-[#9A3406] hover:bg-[#FFF0E6]"
                              title={t.common.archive}
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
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
    </div>
  );
}
