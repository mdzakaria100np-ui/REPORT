import { FormEvent, useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Edit2,
  FileSpreadsheet,
  Info,
  Plus,
  Printer,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';
import { TRANSLATIONS } from '../i18n/translations';
import {
  getReportCategoryLabel,
  getReportDocKey,
  PageKey,
  REPORT_CATEGORY_OPTIONS,
  ReportCategory,
  ReportEntry,
  ReportEntryStatus,
} from '../types/hospital';
import {
  createMultiCategoryReportEntriesSafe,
  softArchiveReportPair,
  upsertReportEntrySynced,
} from '../services/firestoreService';
import {
  formatDisplayDate,
  generateRecordId,
  getDhakaDateString,
  getDhakaYearMonth,
  sanitizeId,
} from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';

const CATEGORIES: ReportCategory[] = REPORT_CATEGORY_OPTIONS;

type PeriodMode = 'all' | 'daily' | 'monthly';

interface GroupedReportEntry {
  groupKey: string;
  reportId: string;
  date: string;
  entries: ReportEntry[];
  pendingCount: number;
  deliveredCount: number;
  cancelledCount: number;
  deliveredByNames: string[];
  overallStatus: 'Delivered' | 'Partial' | 'Pending' | 'Cancelled';
}

interface ReportEntryPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigate?: (page: PageKey) => void;
}

export function ReportEntryPage({ onToast, onNavigate }: ReportEntryPageProps) {
  const { lang, userAccount, demoMode, settings, hasPermission, isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const {
    reportEntries,
    staff,
    setPreselectedReportId,
    refreshAll,
    setDemoStore,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const todayStr = getDhakaDateString();
  const { year: curYear, month: curMonth } = getDhakaYearMonth();
  const defaultMonth = `${curYear}-${String(curMonth).padStart(2, '0')}`;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pending' | 'Delivered' | 'Cancelled'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ReportCategory>('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [monthFilter, setMonthFilter] = useState(defaultMonth);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ReportEntry | null>(null);
  const [confirmArchiveKey, setConfirmArchiveKey] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  // Simplified 3-field form: Date, Report ID (given ID), Report Categories (multi-select for new)
  const [dateValue, setDateValue] = useState(todayStr);
  const [reportIdValue, setReportIdValue] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<ReportCategory[]>(['Lab']);

  // Single-item edit state
  const [editCategory, setEditCategory] = useState<ReportCategory>('Lab');
  const [editStatus, setEditStatus] = useState<ReportEntryStatus>('Received');
  const [editDeliveredBy, setEditDeliveredBy] = useState('');

  // Existing categories for the typed Report ID (prevents duplicate category under same ID)
  const existingForTypedId = useMemo(() => {
    if (editing || !reportIdValue.trim()) return [] as ReportEntry[];
    const safeId = sanitizeId(reportIdValue).toLowerCase();
    if (!safeId) return [];
    return reportEntries.filter((r) => sanitizeId(r.reportId).toLowerCase() === safeId);
  }, [editing, reportIdValue, reportEntries]);

  const existingCategorySet = useMemo(() => {
    return new Set<ReportCategory>(existingForTypedId.map((r) => r.reportCategory));
  }, [existingForTypedId]);

  const periodFiltered = useMemo(() => {
    return reportEntries.filter((e) => {
      if (periodMode === 'daily' && dateFilter && e.date !== dateFilter) return false;
      if (periodMode === 'monthly' && monthFilter && !e.date.startsWith(monthFilter)) return false;
      return true;
    });
  }, [reportEntries, periodMode, dateFilter, monthFilter]);

  const groupedAll = useMemo<GroupedReportEntry[]>(() => {
    const map = new Map<string, ReportEntry[]>();
    for (const entry of periodFiltered) {
      const key = entry.reportId.trim().toLowerCase();
      const arr = map.get(key) || [];
      arr.push(entry);
      map.set(key, arr);
    }

    const groups: GroupedReportEntry[] = [];
    map.forEach((entries, groupKey) => {
      const sortedEntries = [...entries].sort((a, b) => a.reportCategory.localeCompare(b.reportCategory));
      const latestDate = sortedEntries.reduce((max, e) => (e.date > max ? e.date : max), sortedEntries[0].date);
      const pendingCount = sortedEntries.filter(
        (e) => e.currentStatus === 'Pending' || e.currentStatus === 'Received'
      ).length;
      const deliveredCount = sortedEntries.filter((e) => e.currentStatus === 'Delivered').length;
      const cancelledCount = sortedEntries.filter((e) => e.currentStatus === 'Cancelled').length;
      const deliveredByNames = Array.from(
        new Set(sortedEntries.map((e) => (e.deliveredBy || '').trim()).filter(Boolean))
      );

      let overallStatus: GroupedReportEntry['overallStatus'] = 'Pending';
      if (deliveredCount > 0 && pendingCount === 0) overallStatus = 'Delivered';
      else if (deliveredCount > 0 && pendingCount > 0) overallStatus = 'Partial';
      else if (cancelledCount === sortedEntries.length) overallStatus = 'Cancelled';

      groups.push({
        groupKey,
        reportId: sortedEntries[0].reportId,
        date: latestDate,
        entries: sortedEntries,
        pendingCount,
        deliveredCount,
        cancelledCount,
        deliveredByNames,
        overallStatus,
      });
    });

    return groups.sort(
      (a, b) => b.date.localeCompare(a.date) || b.reportId.localeCompare(a.reportId, undefined, { numeric: true })
    );
  }, [periodFiltered]);

  const summary = useMemo(() => {
    const todayIds = new Set(
      reportEntries.filter((e) => e.date === todayStr).map((e) => e.reportId.trim().toLowerCase())
    );
    const todayItems = reportEntries.filter((e) => e.date === todayStr).length;
    const pendingItems = periodFiltered.filter(
      (e) => e.currentStatus === 'Pending' || e.currentStatus === 'Received'
    ).length;
    const deliveredItems = periodFiltered.filter((e) => e.currentStatus === 'Delivered').length;
    return {
      todayIdsCount: todayIds.size,
      todayItems,
      periodTotalIds: groupedAll.length,
      periodTotalItems: periodFiltered.length,
      pendingItems,
      deliveredItems,
    };
  }, [reportEntries, periodFiltered, groupedAll.length, todayStr]);

  const filteredGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return groupedAll.filter((g) => {
      if (statusFilter === 'Pending' && g.pendingCount === 0) return false;
      if (statusFilter === 'Delivered' && g.deliveredCount === 0) return false;
      if (statusFilter === 'Cancelled' && g.cancelledCount === 0) return false;
      if (categoryFilter !== 'ALL' && !g.entries.some((e) => e.reportCategory === categoryFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        g.reportId.toLowerCase().includes(q) ||
        g.entries.some(
          (e) =>
            e.reportCategory.toLowerCase().includes(q) ||
            getReportCategoryLabel(e.reportCategory, 'bn').toLowerCase().includes(q) ||
            (e.deliveredBy || '').toLowerCase().includes(q) ||
            (e.receivedBy || '').toLowerCase().includes(q)
        )
      );
    });
  }, [groupedAll, searchTerm, statusFilter, categoryFilter]);

  const openNew = (prefillReportId = '', prefillDate = '') => {
    setEditing(null);
    setDateValue(prefillDate || getDhakaDateString());
    setReportIdValue(prefillReportId);
    if (prefillReportId) {
      const taken = new Set(
        reportEntries
          .filter((r) => sanitizeId(r.reportId).toLowerCase() === sanitizeId(prefillReportId).toLowerCase())
          .map((r) => r.reportCategory)
      );
      const firstOpen = CATEGORIES.find((c) => !taken.has(c));
      setSelectedCategories(firstOpen ? [firstOpen] : []);
    } else {
      setSelectedCategories([]);
    }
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
    setDateValue(entry.date);
    setReportIdValue(entry.reportId);
    setEditCategory(entry.reportCategory);
    setEditStatus(entry.currentStatus);
    setEditDeliveredBy(entry.deliveredBy || '');
    setShowForm(true);
  };

  const toggleCategory = (cat: ReportCategory) => {
    if (existingCategorySet.has(cat)) return;
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const safeReportId = sanitizeId(reportIdValue);

    if (!dateValue) {
      onToast('error', lang === 'bn' ? 'তারিখ নির্বাচন করুন।' : 'Please select a date.');
      return;
    }
    if (!safeReportId) {
      onToast(
        'error',
        lang === 'bn' ? 'রিপোর্ট আইডি (প্রদত্ত আইডি) লিখুন।' : 'Please enter the Report ID.'
      );
      return;
    }

    if (editing) {
      if (editStatus === 'Cancelled' && editing.currentStatus !== 'Cancelled') {
        const ok = await confirm({
          title: lang === 'bn' ? 'রিপোর্ট বাতিলের সতর্কতা' : 'Confirm Cancel Report',
          message:
            lang === 'bn'
              ? `আপনি কি রিপোর্ট আইডি "${editing.reportId}" বাতিল (Cancelled) করতে চান?`
              : `Are you sure you want to mark report "${editing.reportId}" as Cancelled?`,
          confirmText: lang === 'bn' ? 'হ্যাঁ, বাতিল করুন' : 'Yes, Cancel',
          cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
          variant: 'danger',
        });
        if (!ok) return;
      }
      setSaving(true);
      try {
        const docKey = getReportDocKey(editing);
        const nextType = getReportCategoryLabel(editCategory, 'bn');
        if (demoMode) {
          setDemoStore((prev) => ({
            ...prev,
            reportEntries: prev.reportEntries.map((r) =>
              getReportDocKey(r) === docKey
                ? {
                    ...r,
                    date: dateValue,
                    reportCategory: editCategory,
                    reportType: nextType,
                    currentStatus: editStatus,
                    deliveredBy: isSuperAdmin ? editDeliveredBy.trim() : r.deliveredBy,
                  }
                : r
            ),
            reportDeliveries: prev.reportDeliveries.map((d) =>
              getReportDocKey(d) === docKey && (d.deliveryStatus !== 'Delivered' || isSuperAdmin)
                ? {
                    ...d,
                    reportCategory: editCategory,
                    reportType: nextType,
                    deliveryStatus:
                      isSuperAdmin && editStatus === 'Delivered'
                        ? 'Delivered'
                        : editStatus === 'Cancelled'
                        ? 'Cancelled'
                        : 'Pending',
                    ...(isSuperAdmin ? { deliveredBy: editDeliveredBy.trim() } : {}),
                  }
                : d
            ),
          }));
        } else {
          await upsertReportEntrySynced(
            { uid: userAccount!.uid, username: userAccount!.fullName },
            {
              entryId: editing.entryId,
              date: dateValue,
              reportId: editing.reportId,
              patientId: editing.patientId || 'WALKIN',
              patientName: editing.patientName || '-',
              patientMobile: editing.patientMobile || '',
              reportCategory: editCategory,
              reportType: nextType,
              receivedBy: editing.receivedBy || userAccount?.fullName || 'Staff',
              deliveredBy: isSuperAdmin ? editDeliveredBy.trim() : editing.deliveredBy || '',
              currentStatus: editStatus,
              remarks: editing.remarks || '',
            },
            true,
            editing,
            isSuperAdmin,
            docKey
          );
          await refreshAll();
        }
        onToast('success', t.common.updatedSuccess);
        setShowForm(false);
        setEditing(null);
      } catch (err) {
        onToast('error', (err as Error).message || t.common.errorOccurred);
      } finally {
        setSaving(false);
      }
      return;
    }

    const categoriesToAdd = selectedCategories.filter((c) => !existingCategorySet.has(c));
    if (categoriesToAdd.length === 0) {
      onToast(
        'error',
        lang === 'bn'
          ? 'কমপক্ষে একটি নতুন রিপোর্ট ক্যাটাগরি নির্বাচন করুন।'
          : 'Please select at least one report category.'
      );
      return;
    }

    setSaving(true);
    try {
      const receivedBy = userAccount?.fullName || 'Staff';
      if (demoMode) {
        const newEntries: ReportEntry[] = [];
        const newDeliveries: typeof reportEntries = [];
        setDemoStore((prev) => {
          const addedEntries: ReportEntry[] = [];
          const addedDeliveries = [];
          for (const cat of categoriesToAdd) {
            const docId = sanitizeId(`${safeReportId}__${sanitizeId(cat)}`);
            if (prev.reportEntries.some((r) => getReportDocKey(r) === docId)) continue;
            const catLabel = getReportCategoryLabel(cat, 'bn');
            addedEntries.push({
              docId,
              entryId: generateRecordId('ENT'),
              date: dateValue,
              reportId: safeReportId,
              patientId: 'WALKIN',
              patientName: '-',
              patientMobile: '',
              reportCategory: cat,
              reportType: catLabel,
              receivedBy,
              deliveredBy: '',
              currentStatus: 'Received',
              remarks: '',
              isDeleted: false,
              createdBy: 'demo',
              updatedBy: 'demo',
            });
            addedDeliveries.push({
              docId,
              deliveryId: generateRecordId('DEL'),
              deliveryDate: '',
              deliveryTime: '',
              reportId: safeReportId,
              patientId: 'WALKIN',
              patientName: '-',
              patientMobile: '',
              reportCategory: cat,
              reportType: catLabel,
              receivedBy,
              deliveredBy: '',
              deliveryMethod: 'Direct Counter Delivery' as const,
              whatsappRecipient: '',
              whatsappConfirmationStatus: 'Not Applicable' as const,
              deliveryStatus: 'Pending' as const,
              notes: '',
              isDeleted: false,
              createdBy: 'demo',
              updatedBy: 'demo',
            });
          }
          newEntries.push(...addedEntries);
          void newDeliveries;
          return {
            ...prev,
            reportEntries: [...addedEntries, ...prev.reportEntries],
            reportDeliveries: [...addedDeliveries, ...prev.reportDeliveries],
          };
        });
        onToast(
          'success',
          lang === 'bn'
            ? `আইডি ${safeReportId}-এ ${categoriesToAdd.length}টি রিপোর্ট যুক্ত হয়েছে।`
            : `Added ${categoriesToAdd.length} report(s) under ID ${safeReportId}.`
        );
      } else {
        const res = await createMultiCategoryReportEntriesSafe(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            date: dateValue,
            reportId: safeReportId,
            categories: categoriesToAdd,
            receivedBy,
          }
        );
        await refreshAll();
        if (res.created.length > 0) {
          const skipNote =
            res.skipped.length > 0
              ? lang === 'bn'
                ? ` (${res.skipped.length}টি আগেই ছিল)`
                : ` (${res.skipped.length} already existed)`
              : '';
          onToast(
            'success',
            lang === 'bn'
              ? `আইডি ${safeReportId}-এ ${res.created.length}টি রিপোর্ট যুক্ত হয়েছে${skipNote}।`
              : `Added ${res.created.length} report(s) under ID ${safeReportId}${skipNote}.`
          );
        } else {
          onToast(
            'info',
            lang === 'bn'
              ? 'নির্বাচিত সব ক্যাটাগরি আগেই এই আইডিতে যুক্ত আছে।'
              : 'Selected categories already exist under this Report ID.'
          );
        }
      }
      setReportIdValue('');
      setSelectedCategories([]);
      setShowForm(false);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (item: ReportEntry) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'সতর্কতা! রিপোর্ট এন্ট্রি আর্কাইভ করবেন?' : 'Warning! Archive Report Entry?',
      message:
        lang === 'bn'
          ? `রিপোর্ট আইডি "${item.reportId}" (${getReportCategoryLabel(item.reportCategory, lang)}, তারিখ: ${formatDisplayDate(item.date)}) আর্কাইভ করতে চান?`
          : `Are you sure you want to archive report "${item.reportId}" (${getReportCategoryLabel(item.reportCategory, lang)})?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, আর্কাইভ করুন' : 'Yes, Archive',
      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
    });
    if (!ok) {
      setConfirmArchiveKey(null);
      return;
    }
    const docKey = getReportDocKey(item);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportEntries: prev.reportEntries.filter((r) => getReportDocKey(r) !== docKey),
          reportDeliveries: prev.reportDeliveries.filter((d) => getReportDocKey(d) !== docKey),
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
      setConfirmArchiveKey(null);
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
      filteredGroups,
      [
        { header: 'Date', value: (g) => formatDisplayDate(g.date) },
        { header: 'Report ID', value: (g) => g.reportId },
        {
          header: 'Reports Received',
          value: (g) => g.entries.map((e) => getReportCategoryLabel(e.reportCategory, lang)).join(', '),
        },
        {
          header: 'Delivered Reports',
          value: (g) =>
            g.entries
              .filter((e) => e.currentStatus === 'Delivered')
              .map((e) => getReportCategoryLabel(e.reportCategory, lang))
              .join(', ') || '-',
        },
        {
          header: 'Pending Reports',
          value: (g) =>
            g.entries
              .filter((e) => e.currentStatus === 'Pending' || e.currentStatus === 'Received')
              .map((e) => getReportCategoryLabel(e.reportCategory, lang))
              .join(', ') || '-',
        },
        { header: 'Delivered By', value: (g) => g.deliveredByNames.join(', ') || '-' },
      ]
    );
  };

  const periodSubtitle =
    periodMode === 'daily'
      ? `${t.common.date}: ${formatDisplayDate(dateFilter)}`
      : periodMode === 'monthly'
      ? `${t.common.month}: ${formatMonthLabel(monthFilter, lang)}`
      : lang === 'bn'
      ? 'সকল সময়কাল'
      : 'All Dates';

  return (
    <div className="space-y-5">
      {/* Compact Summary KPI Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'আজকের রিপোর্ট আইডি' : "Today's Report IDs"}
          </p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">
            {summary.todayIdsCount}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              ({summary.todayItems} {lang === 'bn' ? 'টি রিপোর্ট' : 'items'})
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'নির্বাচিত সময়ে মোট আইডি' : 'Total IDs in Period'}
          </p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
            {summary.periodTotalIds}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              ({summary.periodTotalItems} {lang === 'bn' ? 'টি রিপোর্ট' : 'items'})
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'ডেলিভারি বাকি রিপোর্ট' : 'Pending Reports'}
          </p>
          <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">{summary.pendingItems}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'ডেলিভারি সম্পন্ন রিপোর্ট' : 'Delivered Reports'}
          </p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summary.deliveredItems}</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Pending', 'Delivered', 'Cancelled'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    statusFilter === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {s === 'ALL'
                    ? t.common.all
                    : s === 'Pending'
                    ? lang === 'bn'
                      ? 'ডেলিভারি বাকি'
                      : 'Pending'
                    : t.statuses[s]}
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
                <DateInput
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="min-w-[126px] pl-8 pr-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            )}

            {periodMode === 'monthly' && (
              <MonthInput value={monthFilter} onChange={setMonthFilter} />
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
              onClick={() => openNew()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-semibold rounded-lg"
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
                  ? 'রিপোর্ট আইডি, ক্যাটাগরি বা ডেলিভারিকারীর নাম...'
                  : 'Search Report ID, category, or delivered by...'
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
              <option key={c} value={c}>
                {getReportCategoryLabel(c, lang)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Simplified 3-field Report Entry Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="no-print bg-white border border-[#F26722]/40 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {editing
                  ? lang === 'bn'
                    ? 'রিপোর্ট এন্ট্রি সম্পাদনা'
                    : 'Edit Report Entry'
                  : lang === 'bn'
                  ? 'দ্রুত রিপোর্ট এন্ট্রি (তারিখ, আইডি ও ক্যাটাগরি)'
                  : 'Quick Report Entry (Date, ID & Categories)'}
              </h3>
              {!editing && (
                <p className="text-xs text-slate-500 mt-0.5">
                  {lang === 'bn'
                    ? 'একই রিপোর্ট আইডির অধীনে একাধিক ক্যাটাগরি (যেমন: ল্যাব, এক্সরে, ইসিজি, আল্ট্রাসনো) একসাথে সিলেক্ট করুন।'
                    : 'Select one or multiple categories under the same Report ID.'}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditing(null);
              }}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {t.common.cancel}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'তারিখ *' : 'Date *'}
              </label>
              <DateInput
                value={dateValue}
                onChange={(e) => setDateValue(e.target.value)}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'রিপোর্ট আইডি (প্রদত্ত আইডি) *' : 'Report ID (Given ID) *'}
              </label>
              <input
                type="text"
                value={reportIdValue}
                onChange={(e) => setReportIdValue(e.target.value)}
                disabled={Boolean(editing)}
                placeholder={lang === 'bn' ? 'যেমন: 1025 বা LB-204' : 'e.g. 1025 or LB-204'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono font-semibold disabled:bg-slate-100"
                autoFocus={!editing}
                required
              />
            </div>
          </div>

          {!editing && existingForTypedId.length > 0 && (
            <div className="p-3 rounded-lg bg-[#FFF8EB] border border-[#F7941D]/40 text-xs text-[#7A2B06] flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <div>
                <p className="font-semibold">
                  {lang === 'bn'
                    ? `আইডি "${sanitizeId(reportIdValue)}" ইতোমধ্যে রয়েছে — নিচে আগে যুক্ত ক্যাটাগরিগুলো দেখানো হলো:`
                    : `ID "${sanitizeId(reportIdValue)}" already has:`}
                </p>
                <p className="mt-0.5">
                  {existingForTypedId
                    .map((r) => `${getReportCategoryLabel(r.reportCategory, lang)} (${t.statuses[r.currentStatus]})`)
                    .join(', ')}
                  {' · '}
                  {lang === 'bn' ? 'আপনি চাইলে নতুন ক্যাটাগরি যুক্ত করতে পারেন।' : 'You can add more categories below.'}
                </p>
              </div>
            </div>
          )}

          {editing ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {lang === 'bn' ? 'রিপোর্ট ক্যাটাগরি *' : 'Report Category *'}
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as ReportCategory)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {getReportCategoryLabel(c, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {t.common.status}
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ReportEntryStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Received">{t.statuses.Received}</option>
                  <option value="Pending">{t.statuses.Pending}</option>
                  {isSuperAdmin && <option value="Delivered">{t.statuses.Delivered}</option>}
                  <option value="Cancelled">{t.statuses.Cancelled}</option>
                </select>
              </div>
              {isSuperAdmin && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'ডেলিভারিকারী' : 'Delivered By'}
                  </label>
                  <input
                    type="text"
                    list="entry-edit-staff-list"
                    value={editDeliveredBy}
                    onChange={(e) => setEditDeliveredBy(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  <datalist id="entry-edit-staff-list">
                    {staff.map((s) => (
                      <option key={s.staffId} value={s.name} />
                    ))}
                  </datalist>
                </div>
              )}
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-xs font-semibold text-slate-700">
                  {lang === 'bn'
                    ? 'রিপোর্ট ক্যাটাগরি নির্বাচন করুন (একাধিক সিলেক্ট করা যাবে) *'
                    : 'Select Report Categories (Multi-select) *'}
                </label>
                <span className="text-xs font-semibold text-[#F26722]">
                  {lang === 'bn'
                    ? `নির্বাচিত: ${selectedCategories.length} টি`
                    : `Selected: ${selectedCategories.length}`}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                {CATEGORIES.map((cat) => {
                  const alreadyAdded = existingCategorySet.has(cat);
                  const isSelected = selectedCategories.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => toggleCategory(cat)}
                      className={`flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all text-left ${
                        alreadyAdded
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-not-allowed opacity-80'
                          : isSelected
                          ? 'bg-[#FFF0E6] border-[#F26722] text-[#9A3406] ring-1 ring-[#F26722]/40'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-[#F26722]/50 hover:bg-slate-50'
                      }`}
                    >
                      <span>{getReportCategoryLabel(cat, lang)}</span>
                      {alreadyAdded ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                      ) : isSelected ? (
                        <Check className="w-3.5 h-3.5 shrink-0 text-[#F26722]" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditing(null);
              }}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || (!editing && selectedCategories.length === 0)}
              className="px-5 py-2 text-xs font-semibold bg-[#F26722] hover:bg-[#D95616] disabled:bg-slate-400 text-white rounded-lg"
            >
              {saving
                ? t.common.loading
                : editing
                ? t.common.update
                : lang === 'bn'
                ? `${selectedCategories.length > 0 ? selectedCategories.length + 'টি ' : ''}রিপোর্ট সংরক্ষণ করুন`
                : `Save ${selectedCategories.length || ''} Report(s)`}
            </button>
          </div>
        </form>
      )}

      {/* A4 Printable Register OR Grouped Table */}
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
            subtitle={`${periodSubtitle} · ${lang === 'bn' ? 'মোট আইডি' : 'Total IDs'}: ${filteredGroups.length}`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={periodMode === 'daily' ? dateFilter : todayStr}
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  <th className="py-2 px-2">{t.common.date}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'রিপোর্ট আইডি' : 'Report ID'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'কী কী রিপোর্ট এসেছে' : 'Reports Received'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'ডেলিভারি অবস্থা' : 'Delivery Status'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'কে ডেলিভারি দিল' : 'Delivered By'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredGroups.map((group) => (
                  <tr key={group.groupKey}>
                    <td className="py-1.5 px-2 tabular-nums whitespace-nowrap">{formatDisplayDate(group.date)}</td>
                    <td className="py-1.5 px-2 font-mono font-semibold">{group.reportId}</td>
                    <td className="py-1.5 px-2">
                      {group.entries
                        .map(
                          (e) =>
                            `${getReportCategoryLabel(e.reportCategory, lang)}${
                              e.currentStatus === 'Delivered' ? ' ✓' : ''
                            }`
                        )
                        .join(', ')}
                    </td>
                    <td className="py-1.5 px-2">
                      {group.deliveredCount}/{group.entries.length}{' '}
                      {lang === 'bn' ? 'ডেলিভারি' : 'Delivered'}
                    </td>
                    <td className="py-1.5 px-2">{group.deliveredByNames.join(', ') || '-'}</td>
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
                  <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রিপোর্ট আইডি' : 'Report ID'}</th>
                  <th className="py-3 px-4 font-semibold">
                    {lang === 'bn' ? 'কী কী রিপোর্ট এসেছে (ক্যাটাগরি)' : 'Categories Received'}
                  </th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'কে ডেলিভারি দিল' : 'Delivered By'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGroups.map((group) => (
                  <tr key={group.groupKey} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(group.date)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-sm font-bold text-[#F26722]">
                        {group.reportId}
                      </span>
                      <p className="text-[11px] text-slate-400">
                        {group.entries.length} {lang === 'bn' ? 'টি রিপোর্ট' : 'items'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {group.entries.map((item) => {
                          const docKey = getReportDocKey(item);
                          const isDeliv = item.currentStatus === 'Delivered';
                          const isCanc = item.currentStatus === 'Cancelled';
                          return (
                            <div
                              key={docKey}
                              className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg border text-xs font-medium ${
                                isDeliv
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                  : isCanc
                                  ? 'bg-slate-100 border-slate-200 text-slate-500 line-through'
                                  : 'bg-amber-50 border-amber-200 text-amber-900'
                              }`}
                            >
                              {isDeliv ? (
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                              ) : (
                                <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                              )}
                              <span>{getReportCategoryLabel(item.reportCategory, lang)}</span>
                              {(!isDeliv || isSuperAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => openEdit(item)}
                                  className="p-0.5 rounded hover:bg-black/5 text-slate-500"
                                  title={t.common.edit}
                                >
                                  <Edit2 className="w-3 h-3" />
                                </button>
                              )}
                              {isSuperAdmin &&
                                (confirmArchiveKey === docKey ? (
                                  <span className="inline-flex items-center gap-1 ml-0.5 text-[10.5px] font-semibold">
                                    <button
                                      type="button"
                                      onClick={() => handleArchive(item)}
                                      className="text-red-600 hover:underline"
                                    >
                                      {t.common.yes}
                                    </button>
                                    /
                                    <button
                                      type="button"
                                      onClick={() => setConfirmArchiveKey(null)}
                                      className="text-slate-600 hover:underline"
                                    >
                                      {t.common.no}
                                    </button>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmArchiveKey(docKey)}
                                    className="p-0.5 rounded hover:bg-black/5 text-[#9A3406]"
                                    title={t.common.archive}
                                  >
                                    <Archive className="w-3 h-3" />
                                  </button>
                                ))}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap text-xs font-semibold">
                      {group.overallStatus === 'Delivered' ? (
                        <span className="text-[#047857]">
                          {lang === 'bn' ? 'সব ডেলিভারি সম্পন্ন' : 'All Delivered'}
                        </span>
                      ) : group.overallStatus === 'Partial' ? (
                        <span className="text-[#B45309]">
                          {group.deliveredCount}/{group.entries.length}{' '}
                          {lang === 'bn' ? 'ডেলিভারি' : 'Delivered'}
                        </span>
                      ) : group.overallStatus === 'Cancelled' ? (
                        <span className="text-slate-500">{t.statuses.Cancelled}</span>
                      ) : (
                        <span className="text-amber-700">
                          {lang === 'bn' ? 'ডেলিভারি বাকি' : 'Pending'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">
                      {group.deliveredByNames.length > 0 ? group.deliveredByNames.join(', ') : '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openNew(group.reportId, group.date)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-medium"
                          title={lang === 'bn' ? 'এই আইডিতে আরও ক্যাটাগরি যোগ করুন' : 'Add category to this ID'}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {lang === 'bn' ? 'ক্যাটাগরি' : 'Add'}
                        </button>
                        {onNavigate &&
                          (hasPermission('report_delivery') || isSuperAdmin) &&
                          group.pendingCount > 0 && (
                            <button
                              type="button"
                              onClick={() => handleGoToDelivery(group.reportId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-medium"
                            >
                              <Send className="w-3.5 h-3.5" />
                              {lang === 'bn' ? 'ডেলিভারি' : 'Deliver'}
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
                {filteredGroups.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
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
