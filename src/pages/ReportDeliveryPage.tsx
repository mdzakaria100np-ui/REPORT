import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  CheckCircle2,
  Copy,
  Edit2,
  Eye,
  FileSpreadsheet,
  MessageSquare,
  Printer,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import {
  DeliveryMethod,
  DeliveryStatus,
  getReportCategoryLabel,
  REPORT_CATEGORY_OPTIONS,
  ReportCategory,
  ReportDelivery,
  WhatsappConfirmStatus,
} from '../types/hospital';
import {
  completeReportDeliverySafe,
  softArchiveReportPair,
  updateReportDeliveryAdmin,
  updateWhatsappConfirmation,
} from '../services/firestoreService';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayTime12h,
  getDhakaDateString,
  getDhakaDisplayTime,
  getDhakaYearMonth,
  isValidBdPhone,
} from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';

const CATEGORIES: ReportCategory[] = REPORT_CATEGORY_OPTIONS;

type PeriodMode = 'all' | 'daily' | 'monthly';

interface ReportDeliveryPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ReportDeliveryPage({ onToast }: ReportDeliveryPageProps) {
  const { lang, userAccount, demoMode, settings, isSuperAdmin } = useAuth();
  const {
    reportDeliveries,
    reportEntries,
    staff,
    auditLogs,
    preselectedReportId,
    setPreselectedReportId,
    refreshAll,
    setDemoStore,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const todayStr = getDhakaDateString();
  const { year: curYear, month: curMonth } = getDhakaYearMonth();
  const defaultMonth = `${curYear}-${String(curMonth).padStart(2, '0')}`;

  const [searchTerm, setSearchTerm] = useState('');
  const [statusTab, setStatusTab] = useState<'ALL' | DeliveryStatus>('Pending');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ReportCategory>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | DeliveryMethod>('ALL');
  const [personFilter, setPersonFilter] = useState('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [monthFilter, setMonthFilter] = useState(defaultMonth);

  const [activeDeliverItem, setActiveDeliverItem] = useState<ReportDelivery | null>(null);
  const [editingDelivery, setEditingDelivery] = useState<ReportDelivery | null>(null);
  const [historyItem, setHistoryItem] = useState<ReportDelivery | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deliverForm, setDeliverForm] = useState({
    deliveryDate: todayStr,
    deliveryTime: getDhakaDisplayTime(),
    deliveredBy: userAccount?.fullName || '',
    deliveryMethod: 'Direct Counter Delivery' as DeliveryMethod,
    whatsappRecipient: '',
    whatsappConfirmationStatus: 'Not Applicable' as WhatsappConfirmStatus,
    notes: '',
  });

  const [editDeliveryForm, setEditDeliveryForm] = useState({
    patientName: '',
    patientMobile: '',
    reportCategory: 'Lab' as ReportCategory,
    reportType: '',
    receivedBy: '',
    deliveredBy: '',
    deliveryDate: '',
    deliveryTime: '',
    deliveryMethod: 'Direct Counter Delivery' as DeliveryMethod,
    whatsappRecipient: '',
    whatsappConfirmationStatus: 'Not Applicable' as WhatsappConfirmStatus,
    deliveryStatus: 'Pending' as DeliveryStatus,
    notes: '',
  });

  const openEditDelivery = (item: ReportDelivery) => {
    setActiveDeliverItem(null);
    setHistoryItem(null);
    setEditingDelivery(item);
    setEditDeliveryForm({
      patientName: item.patientName,
      patientMobile: item.patientMobile,
      reportCategory: item.reportCategory,
      reportType: item.reportType,
      receivedBy: item.receivedBy,
      deliveredBy: item.deliveredBy,
      deliveryDate: item.deliveryDate,
      deliveryTime: item.deliveryTime,
      deliveryMethod: item.deliveryMethod,
      whatsappRecipient: item.whatsappRecipient,
      whatsappConfirmationStatus: item.whatsappConfirmationStatus,
      deliveryStatus: item.deliveryStatus,
      notes: item.notes,
    });
  };

  const handleEditDeliverySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingDelivery) return;
    if (
      editDeliveryForm.patientName.trim().length < 2 ||
      !editDeliveryForm.patientMobile.trim() ||
      !editDeliveryForm.reportType.trim() ||
      !editDeliveryForm.receivedBy.trim()
    ) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (!isValidBdPhone(editDeliveryForm.patientMobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }
    if (
      editDeliveryForm.deliveryStatus === 'Delivered' &&
      (editDeliveryForm.deliveredBy.trim().length < 2 || editDeliveryForm.deliveryTime.trim().length < 3)
    ) {
      onToast(
        'error',
        lang === 'bn'
          ? 'ডেলিভারি সম্পন্ন অবস্থার জন্য ডেলিভারিকারীর নাম ও সময় আবশ্যক।'
          : 'Delivered By and Delivery Time are required when status is Delivered.'
      );
      return;
    }

    setSaving(true);
    try {
      const updates = {
        patientName: editDeliveryForm.patientName.trim(),
        patientMobile: editDeliveryForm.patientMobile.trim(),
        reportCategory: editDeliveryForm.reportCategory,
        reportType: editDeliveryForm.reportType.trim(),
        receivedBy: editDeliveryForm.receivedBy.trim(),
        deliveredBy: editDeliveryForm.deliveredBy.trim(),
        deliveryDate: editDeliveryForm.deliveryDate,
        deliveryTime: editDeliveryForm.deliveryTime.trim(),
        deliveryMethod: editDeliveryForm.deliveryMethod,
        whatsappRecipient: editDeliveryForm.whatsappRecipient.trim(),
        whatsappConfirmationStatus: editDeliveryForm.whatsappConfirmationStatus,
        deliveryStatus: editDeliveryForm.deliveryStatus,
        notes: editDeliveryForm.notes.trim(),
      };

      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.map((d) =>
            d.reportId === editingDelivery.reportId ? { ...d, ...updates } : d
          ),
          reportEntries: prev.reportEntries.map((r) =>
            r.reportId === editingDelivery.reportId
              ? {
                  ...r,
                  patientName: updates.patientName,
                  patientMobile: updates.patientMobile,
                  reportCategory: updates.reportCategory,
                  reportType: updates.reportType,
                  receivedBy: updates.receivedBy,
                  deliveredBy: updates.deliveredBy,
                  currentStatus:
                    updates.deliveryStatus === 'Delivered'
                      ? 'Delivered'
                      : updates.deliveryStatus === 'Cancelled'
                      ? 'Cancelled'
                      : 'Pending',
                  remarks: updates.notes,
                }
              : r
          ),
        }));
      } else {
        await updateReportDeliveryAdmin(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          editingDelivery.reportId,
          updates,
          editingDelivery
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
      setEditingDelivery(null);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const entryByReportId = useMemo(() => {
    const map = new Map<string, (typeof reportEntries)[number]>();
    for (const e of reportEntries) {
      map.set(e.reportId, e);
    }
    return map;
  }, [reportEntries]);

  const openDeliverModal = useCallback(
    (item: ReportDelivery) => {
      if (item.deliveryStatus === 'Delivered') {
        onToast(
          'error',
          lang === 'bn'
            ? `রিপোর্ট ${item.reportId} ইতোমধ্যে ${formatDisplayDate(item.deliveryDate)} তারিখে (${item.deliveredBy}) ডেলিভারি করা হয়েছে।`
            : `Report ${item.reportId} was already delivered on ${formatDisplayDate(item.deliveryDate)} by ${item.deliveredBy}.`
        );
        return;
      }
      if (item.deliveryStatus === 'Cancelled') {
        onToast(
          'error',
          lang === 'bn'
            ? `রিপোর্ট ${item.reportId} বাতিলকৃত; ডেলিভারি করা যাবে না।`
            : `Report ${item.reportId} is cancelled and cannot be delivered.`
        );
        return;
      }
      setHistoryItem(null);
      setActiveDeliverItem(item);
      setDeliverForm({
        deliveryDate: getDhakaDateString(),
        deliveryTime: getDhakaDisplayTime(),
        deliveredBy: userAccount?.fullName || '',
        deliveryMethod: 'Direct Counter Delivery',
        whatsappRecipient: item.patientMobile,
        whatsappConfirmationStatus: 'Not Applicable',
        notes: item.notes || '',
      });
    },
    [lang, onToast, userAccount?.fullName]
  );

  // Consume handoff from ReportEntryPage or DashboardPage
  useEffect(() => {
    if (!preselectedReportId) return;
    const found = reportDeliveries.find(
      (d) => d.reportId.toLowerCase() === preselectedReportId.toLowerCase()
    );
    setSearchTerm(preselectedReportId);
    setPeriodMode('all');
    if (found) {
      setStatusTab(found.deliveryStatus);
      if (found.deliveryStatus === 'Pending') {
        openDeliverModal(found);
      }
    } else {
      setStatusTab('ALL');
    }
    setPreselectedReportId(null);
  }, [preselectedReportId, reportDeliveries, setPreselectedReportId, openDeliverModal]);

  const deliveryPersons = useMemo(() => {
    const names = new Set<string>();
    reportDeliveries.forEach((d) => {
      if (d.deliveredBy) names.add(d.deliveredBy);
      if (d.receivedBy) names.add(d.receivedBy);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [reportDeliveries]);

  const getEffectiveDate = useCallback(
    (d: ReportDelivery) => {
      if (d.deliveryDate) return d.deliveryDate;
      return entryByReportId.get(d.reportId)?.date || '';
    },
    [entryByReportId]
  );

  const periodDeliveries = useMemo(() => {
    return reportDeliveries.filter((d) => {
      if (periodMode === 'all') return true;
      const effDate = getEffectiveDate(d);
      if (periodMode === 'daily' && dateFilter) return effDate === dateFilter;
      if (periodMode === 'monthly' && monthFilter) return effDate.startsWith(monthFilter);
      return true;
    });
  }, [reportDeliveries, periodMode, dateFilter, monthFilter, getEffectiveDate]);

  // Exact Report ID counter duplicate/status guard when typing in search box
  const exactReportMatch = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q || q.length < 3) return null;
    return reportDeliveries.find((d) => d.reportId.toLowerCase() === q) || null;
  }, [searchTerm, reportDeliveries]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return periodDeliveries
      .filter((d) => {
        if (statusTab !== 'ALL' && d.deliveryStatus !== statusTab) return false;
        if (categoryFilter !== 'ALL' && d.reportCategory !== categoryFilter) return false;
        if (methodFilter !== 'ALL' && d.deliveryMethod !== methodFilter) return false;
        if (personFilter !== 'ALL' && d.deliveredBy !== personFilter && d.receivedBy !== personFilter) {
          return false;
        }
        if (!q) return true;
        return (
          d.reportId.toLowerCase().includes(q) ||
          d.deliveryId.toLowerCase().includes(q) ||
          d.patientId.toLowerCase().includes(q) ||
          d.patientName.toLowerCase().includes(q) ||
          d.patientMobile.includes(q) ||
          d.reportType.toLowerCase().includes(q) ||
          d.receivedBy.toLowerCase().includes(q) ||
          (d.deliveredBy || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => getEffectiveDate(b).localeCompare(getEffectiveDate(a)) || b.reportId.localeCompare(a.reportId));
  }, [
    periodDeliveries,
    searchTerm,
    statusTab,
    categoryFilter,
    methodFilter,
    personFilter,
    getEffectiveDate,
  ]);

  const counts = useMemo(() => {
    const deliveredItems = periodDeliveries.filter((d) => d.deliveryStatus === 'Delivered');
    return {
      pending: periodDeliveries.filter((d) => d.deliveryStatus === 'Pending').length,
      delivered: deliveredItems.length,
      directCount: deliveredItems.filter((d) => d.deliveryMethod === 'Direct Counter Delivery').length,
      whatsappCount: deliveredItems.filter((d) => d.deliveryMethod === 'WhatsApp Delivery').length,
      cancelled: periodDeliveries.filter((d) => d.deliveryStatus === 'Cancelled').length,
    };
  }, [periodDeliveries]);

  const historyAuditTrail = useMemo(() => {
    if (!historyItem) return [];
    return auditLogs.filter((l) => l.recordId === historyItem.reportId);
  }, [historyItem, auditLogs]);

  const handleCopyWhatsappNotice = async (item: {
    reportId: string;
    patientName: string;
    reportCategory: string;
    reportType: string;
  }) => {
    const hospitalTitle =
      lang === 'bn'
        ? settings?.hospitalNameBn || t.hospitalName
        : settings?.hospitalNameEn || t.hospitalName;
    const message =
      lang === 'bn'
        ? `${hospitalTitle}\nপ্রিয় ${item.patientName},\nআপনার ডায়াগনস্টিক রিপোর্ট (${item.reportId} - ${item.reportCategory}: ${item.reportType}) প্রস্তুত রয়েছে।`
        : `${hospitalTitle}\nDear ${item.patientName},\nYour diagnostic report (${item.reportId} - ${item.reportCategory}: ${item.reportType}) is ready.`;
    try {
      await navigator.clipboard.writeText(message);
      onToast(
        'success',
        lang === 'bn'
          ? 'হোয়াটসঅ্যাপ বার্তা ক্লিপবোর্ডে কপি হয়েছে'
          : 'WhatsApp notice copied to clipboard'
      );
    } catch {
      onToast('info', message);
    }
  };

  const handleDeliverSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDeliverItem) return;

    if (activeDeliverItem.deliveryStatus === 'Delivered') {
      onToast(
        'error',
        lang === 'bn'
          ? `রিপোর্ট ${activeDeliverItem.reportId} ইতোমধ্যে ডেলিভারি করা হয়েছে।`
          : `Report ${activeDeliverItem.reportId} is already delivered.`
      );
      return;
    }

    if (deliverForm.deliveredBy.trim().length < 2 || deliverForm.deliveryTime.trim().length < 3) {
      onToast(
        'error',
        lang === 'bn'
          ? 'অনুমোদিত ডেলিভারি কর্মীর নাম (কমপক্ষে ২ অক্ষর) ও ডেলিভারির সময় অবশ্যই উল্লেখ করতে হবে।'
          : 'Authorized delivery person name (min 2 chars) and delivery time are strictly required.'
      );
      return;
    }

    if (deliverForm.deliveryMethod === 'WhatsApp Delivery' && !isValidBdPhone(deliverForm.whatsappRecipient)) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const currentItem = reportDeliveries.find((d) => d.reportId === activeDeliverItem.reportId);
        if (currentItem?.deliveryStatus === 'Delivered') {
          throw new Error(`DUPLICATE_DELIVERY: Report ${activeDeliverItem.reportId} was already delivered.`);
        }
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.map((d) =>
            d.reportId === activeDeliverItem.reportId
              ? {
                  ...d,
                  deliveryDate: deliverForm.deliveryDate,
                  deliveryTime: deliverForm.deliveryTime,
                  deliveredBy: deliverForm.deliveredBy.trim(),
                  deliveryMethod: deliverForm.deliveryMethod,
                  whatsappRecipient: deliverForm.whatsappRecipient.trim(),
                  whatsappConfirmationStatus:
                    deliverForm.deliveryMethod === 'WhatsApp Delivery'
                      ? deliverForm.whatsappConfirmationStatus
                      : 'Not Applicable',
                  deliveryStatus: 'Delivered',
                  notes: deliverForm.notes.trim(),
                }
              : d
          ),
          reportEntries: prev.reportEntries.map((r) =>
            r.reportId === activeDeliverItem.reportId
              ? {
                  ...r,
                  currentStatus: 'Delivered',
                  deliveredBy: deliverForm.deliveredBy.trim(),
                  remarks: deliverForm.notes.trim(),
                }
              : r
          ),
        }));
      } else {
        await completeReportDeliverySafe(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            reportId: activeDeliverItem.reportId,
            deliveryDate: deliverForm.deliveryDate,
            deliveryTime: deliverForm.deliveryTime,
            deliveredBy: deliverForm.deliveredBy.trim(),
            deliveryMethod: deliverForm.deliveryMethod,
            whatsappRecipient: deliverForm.whatsappRecipient.trim(),
            whatsappConfirmationStatus:
              deliverForm.deliveryMethod === 'WhatsApp Delivery'
                ? deliverForm.whatsappConfirmationStatus
                : 'Not Applicable',
            notes: deliverForm.notes.trim(),
          }
        );
        await refreshAll();
      }
      onToast('success', lang === 'bn' ? 'রিপোর্ট ডেলিভারি সম্পন্ন হয়েছে' : 'Report marked as delivered');
      setActiveDeliverItem(null);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsappConfirm = async (item: ReportDelivery) => {
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.map((d) =>
            d.reportId === item.reportId
              ? { ...d, whatsappConfirmationStatus: 'Confirmed by Staff' }
              : d
          ),
        }));
      } else {
        await updateWhatsappConfirmation(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          item.reportId,
          'Confirmed by Staff',
          item.notes
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleArchive = async (item: ReportDelivery) => {
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.filter((d) => d.reportId !== item.reportId),
          reportEntries: prev.reportEntries.filter((e) => e.reportId !== item.reportId),
        }));
      } else {
        await softArchiveReportPair(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          item.reportId,
          null,
          item,
          isSuperAdmin
        );
        await refreshAll();
      }
      if (historyItem?.reportId === item.reportId) setHistoryItem(null);
      setConfirmArchiveId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleExport = () => {
    const periodLabel =
      periodMode === 'daily' ? dateFilter : periodMode === 'monthly' ? monthFilter : 'all';
    exportToExcel(
      `report-deliveries-${periodLabel}`,
      'Report Deliveries',
      filtered,
      [
        { header: 'Delivery ID', value: (r) => r.deliveryId },
        { header: 'Report ID', value: (r) => r.reportId },
        { header: 'Entry Date', value: (r) => (entryByReportId.get(r.reportId)?.date ? formatDisplayDate(entryByReportId.get(r.reportId)?.date) : '') },
        { header: 'Patient ID', value: (r) => r.patientId },
        { header: 'Patient Name', value: (r) => r.patientName },
        { header: 'Mobile', value: (r) => r.patientMobile },
        { header: 'Category', value: (r) => r.reportCategory },
        { header: 'Report Type', value: (r) => r.reportType },
        { header: 'Received By', value: (r) => r.receivedBy },
        { header: 'Delivered By', value: (r) => r.deliveredBy || '-' },
        { header: 'Delivery Date', value: (r) => (r.deliveryDate ? formatDisplayDate(r.deliveryDate) : '-') },
        { header: 'Delivery Time', value: (r) => (r.deliveryTime ? formatDisplayTime12h(r.deliveryTime) : '-') },
        { header: 'Method', value: (r) => r.deliveryMethod },
        { header: 'WhatsApp Recipient', value: (r) => r.whatsappRecipient || '-' },
        { header: 'WhatsApp Status', value: (r) => r.whatsappConfirmationStatus },
        { header: 'Status', value: (r) => r.deliveryStatus },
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
      {/* Counter Summary Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.dashboard.pendingDeliveries}</p>
          <p className="text-2xl font-bold tabular-nums text-amber-700 mt-1">{counts.pending}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.dashboard.completedDeliveries}</p>
          <p className="text-2xl font-bold tabular-nums text-[#047857] mt-1">{counts.delivered}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'কাউন্টার ডেলিভারি' : 'Direct Counter'}</p>
          <p className="text-2xl font-bold tabular-nums text-[#F26722] mt-1">{counts.directCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'হোয়াটসঅ্যাপ ডেলিভারি' : 'WhatsApp Delivery'}</p>
          <p className="text-2xl font-bold tabular-nums text-[#B45309] mt-1">{counts.whatsappCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'বাতিলকৃত রিপোর্ট' : 'Cancelled'}</p>
          <p className="text-2xl font-bold tabular-nums text-slate-700 mt-1">{counts.cancelled}</p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['Pending', 'Delivered', 'Cancelled', 'ALL'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusTab(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    statusTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ALL' ? t.common.all : t.statuses[tab]}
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
              onClick={handleExport}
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
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'রিপোর্ট আইডি, রোগী, মোবাইল বা কর্মী খুঁজুন...'
                  : 'Search Report ID, patient, mobile, or staff...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ReportCategory)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{lang === 'bn' ? 'সকল ক্যাটাগরি' : 'All Categories'}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{getReportCategoryLabel(c, lang)}</option>
            ))}
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as 'ALL' | DeliveryMethod)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{lang === 'bn' ? 'সকল মাধ্যম' : 'All Methods'}</option>
            <option value="Direct Counter Delivery">Direct Counter Delivery</option>
            <option value="WhatsApp Delivery">WhatsApp Delivery</option>
          </select>

          <select
            value={personFilter}
            onChange={(e) => setPersonFilter(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{lang === 'bn' ? 'গ্রহণ / ডেলিভারি কর্মী' : 'Received / Delivered By'}</option>
            {deliveryPersons.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Exact Report ID Duplicate Prevention / Instant Counter Guard Banner */}
      {exactReportMatch && exactReportMatch.deliveryStatus === 'Delivered' && statusTab !== 'Delivered' && (
        <div className="no-print bg-[#FFF0E6] border border-[#9A3406]/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#5C1F05]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F26722]" />
            <div>
              <p className="font-bold">
                {lang === 'bn'
                  ? `ডুপ্লিকেট ডেলিভারি সতর্কতা: রিপোর্ট ${exactReportMatch.reportId} ইতোমধ্যে ডেলিভারি করা হয়েছে`
                  : `Duplicate Delivery Guard: Report ${exactReportMatch.reportId} was already delivered`}
              </p>
              <p className="mt-0.5 text-[#7A2B06]">
                {exactReportMatch.patientName} · {formatDisplayDateTime(exactReportMatch.deliveryDate, exactReportMatch.deliveryTime, ' ')} ·{' '}
                {exactReportMatch.deliveredBy} ({exactReportMatch.deliveryMethod})
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryItem(exactReportMatch)}
              className="px-3 py-1.5 text-xs font-medium bg-white border border-[#9A3406]/55 text-[#5C1F05] rounded-lg hover:bg-[#FFE0CC]"
            >
              {lang === 'bn' ? 'ইতিহাস দেখুন' : 'View History'}
            </button>
            <button
              type="button"
              onClick={() => setStatusTab('Delivered')}
              className="px-3 py-1.5 text-xs font-medium bg-[#5A1803] text-white rounded-lg hover:bg-[#5C1C02]"
            >
              {lang === 'bn' ? 'ডেলিভারি তালিকায় যান' : 'Show Delivered'}
            </button>
          </div>
        </div>
      )}

      {exactReportMatch && exactReportMatch.deliveryStatus === 'Pending' && statusTab !== 'Pending' && (
        <div className="no-print bg-[#FFF0E6] border border-[#F26722]/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#5C1F05]">
            <p className="font-bold">
              {exactReportMatch.reportId} · {exactReportMatch.patientName} ({exactReportMatch.reportCategory}:{' '}
              {exactReportMatch.reportType})
            </p>
            <p className="text-[#F26722] mt-0.5">
              {lang === 'bn' ? 'এই রিপোর্টটি এখনো ডেলিভারির জন্য অপেক্ষমাণ রয়েছে।' : 'This report is pending delivery.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openDeliverModal(exactReportMatch)}
            className="px-3 py-1.5 text-xs font-medium bg-[#F26722] text-white rounded-lg hover:bg-[#F26722] shrink-0"
          >
            {lang === 'bn' ? 'এখনই ডেলিভারি করুন' : 'Deliver Now'}
          </button>
        </div>
      )}

      {/* Counter Delivery Action Form */}
      {activeDeliverItem && (
        <form onSubmit={handleDeliverSubmit} className="no-print bg-white border border-[#F26722]/50 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'bn' ? 'রিপোর্ট ডেলিভারি নিশ্চিত করুন' : 'Complete Counter Report Delivery'}
              </h3>
              <p className="text-xs text-slate-600">
                {activeDeliverItem.reportId} · {activeDeliverItem.patientName} ({activeDeliverItem.reportCategory}:{' '}
                {activeDeliverItem.reportType}) · {lang === 'bn' ? 'গ্রহণকারী' : 'Received By'}:{' '}
                {activeDeliverItem.receivedBy}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">{activeDeliverItem.deliveryId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির তারিখ *' : 'Delivery Date *'}
              </label>
              <input
                type="date"
                value={deliverForm.deliveryDate}
                onChange={(e) => setDeliverForm({ ...deliverForm, deliveryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির সময় *' : 'Delivery Time *'}
              </label>
              <input
                type="text"
                value={deliverForm.deliveryTime}
                onChange={(e) => setDeliverForm({ ...deliverForm, deliveryTime: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারিকারী কর্মীর নাম *' : 'Delivered By (Authorized Staff) *'}
              </label>
              <input
                type="text"
                list="delivery-staff-list"
                value={deliverForm.deliveredBy}
                onChange={(e) => setDeliverForm({ ...deliverForm, deliveredBy: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <datalist id="delivery-staff-list">
                {staff.map((s) => (
                  <option key={s.staffId} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারি মাধ্যম *' : 'Delivery Method *'}
              </label>
              <select
                value={deliverForm.deliveryMethod}
                onChange={(e) => {
                  const m = e.target.value as DeliveryMethod;
                  setDeliverForm({
                    ...deliverForm,
                    deliveryMethod: m,
                    whatsappConfirmationStatus:
                      m === 'WhatsApp Delivery' ? 'Pending External Confirmation' : 'Not Applicable',
                  });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Direct Counter Delivery">Direct Counter Delivery</option>
                <option value="WhatsApp Delivery">WhatsApp Delivery</option>
              </select>
            </div>

            {deliverForm.deliveryMethod === 'WhatsApp Delivery' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'হোয়াটসঅ্যাপ প্রাপক নম্বর *' : 'WhatsApp Recipient Number *'}
                  </label>
                  <input
                    type="text"
                    value={deliverForm.whatsappRecipient}
                    onChange={(e) => setDeliverForm({ ...deliverForm, whatsappRecipient: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'হোয়াটসঅ্যাপ নিশ্চিতকরণ অবস্থা' : 'WhatsApp Confirmation Status'}
                  </label>
                  <select
                    value={deliverForm.whatsappConfirmationStatus}
                    onChange={(e) =>
                      setDeliverForm({
                        ...deliverForm,
                        whatsappConfirmationStatus: e.target.value as WhatsappConfirmStatus,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Pending External Confirmation">Pending External Confirmation</option>
                    <option value="Confirmed by Staff">Confirmed by Staff (Manual Verification)</option>
                  </select>
                </div>
              </>
            )}

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={deliverForm.notes}
                onChange={(e) => setDeliverForm({ ...deliverForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {deliverForm.deliveryMethod === 'WhatsApp Delivery' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <p>
                {lang === 'bn'
                  ? 'হোয়াটসঅ্যাপে রিপোর্ট পাঠানোর পর ম্যানুয়াল নিশ্চিতকরণ নির্বাচন করুন। নিচের বাটন থেকে বার্তা কপি করতে পারেন।'
                  : 'Copy the patient notice below to share externally on WhatsApp, then record confirmation status.'}
              </p>
              <button
                type="button"
                onClick={() => handleCopyWhatsappNotice(activeDeliverItem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-lg font-medium shrink-0 hover:bg-amber-100"
              >
                <Copy className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'বার্তা কপি করুন' : 'Copy Notice'}
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveDeliverItem(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#047857] hover:bg-[#047857] text-white rounded-lg"
            >
              {saving ? t.common.loading : lang === 'bn' ? 'ডেলিভারি সম্পন্ন করুন' : 'Confirm Delivery'}
            </button>
          </div>
        </form>
      )}

      {/* Super Admin Full Edit Delivery Form */}
      {isSuperAdmin && editingDelivery && (
        <form onSubmit={handleEditDeliverySubmit} className="no-print bg-white border border-[#F26722]/35 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#5C1F05]">
                {lang === 'bn' ? 'রিপোর্ট ডেলিভারি সম্পাদনা (সুপার অ্যাডমিন)' : 'Edit Report Delivery (Super Admin)'}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {editingDelivery.reportId} · {editingDelivery.deliveryId}
              </p>
            </div>
            <span className="text-xs text-[#F26722] font-medium">
              {lang === 'bn' ? 'রিপোর্ট এন্ট্রি রেজিস্টারেও সিঙ্ক হবে' : 'Syncs with Report Entry register'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
              </label>
              <input
                type="text"
                value={editDeliveryForm.patientName}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, patientName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর মোবাইল *' : 'Patient Mobile *'}
              </label>
              <input
                type="text"
                value={editDeliveryForm.patientMobile}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, patientMobile: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}
              </label>
              <select
                value={editDeliveryForm.reportCategory}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, reportCategory: e.target.value as ReportCategory })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{getReportCategoryLabel(c, lang)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রিপোর্টের ধরন / টেস্ট *' : 'Report Type *'}
              </label>
              <input
                type="text"
                value={editDeliveryForm.reportType}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, reportType: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'গ্রহণকারী *' : 'Received By *'}
              </label>
              <input
                type="text"
                list="staff-delivery-edit-list"
                value={editDeliveryForm.receivedBy}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, receivedBy: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারিকারী' : 'Delivered By'}
              </label>
              <input
                type="text"
                list="staff-delivery-edit-list"
                value={editDeliveryForm.deliveredBy}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, deliveredBy: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="staff-delivery-edit-list">
                {staff.map((s) => (
                  <option key={s.staffId} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির তারিখ' : 'Delivery Date'}
              </label>
              <input
                type="date"
                value={editDeliveryForm.deliveryDate}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, deliveryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির সময়' : 'Delivery Time'}
              </label>
              <input
                type="text"
                value={editDeliveryForm.deliveryTime}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, deliveryTime: e.target.value })}
                placeholder="e.g. 04:30 PM"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির মাধ্যম' : 'Delivery Method'}
              </label>
              <select
                value={editDeliveryForm.deliveryMethod}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, deliveryMethod: e.target.value as DeliveryMethod })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Direct Counter Delivery">Direct Counter Delivery</option>
                <option value="WhatsApp Delivery">WhatsApp Delivery</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'WhatsApp নম্বর' : 'WhatsApp Recipient'}
              </label>
              <input
                type="text"
                value={editDeliveryForm.whatsappRecipient}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, whatsappRecipient: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'WhatsApp নিশ্চিতকরণ' : 'WhatsApp Confirmation'}
              </label>
              <select
                value={editDeliveryForm.whatsappConfirmationStatus}
                onChange={(e) =>
                  setEditDeliveryForm({
                    ...editDeliveryForm,
                    whatsappConfirmationStatus: e.target.value as WhatsappConfirmStatus,
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Not Applicable">Not Applicable</option>
                <option value="Pending External Confirmation">Pending External Confirmation</option>
                <option value="Confirmed by Staff">Confirmed by Staff</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={editDeliveryForm.deliveryStatus}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, deliveryStatus: e.target.value as DeliveryStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Pending">{t.statuses.Pending}</option>
                <option value="Delivered">{t.statuses.Delivered}</option>
                <option value="Cancelled">{t.statuses.Cancelled}</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={editDeliveryForm.notes}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingDelivery(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-[#F26722] hover:bg-[#F26722] text-white rounded-lg"
            >
              {saving ? t.common.loading : t.common.update}
            </button>
          </div>
        </form>
      )}

      {/* Delivery History & Traceability Drawer */}
      {historyItem && (
        <div className="no-print bg-white border border-[#F26722]/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs font-mono text-slate-500">
                {historyItem.reportId} · {historyItem.deliveryId}
              </p>
              <h3 className="text-base font-bold text-slate-900">
                {historyItem.patientName} ({historyItem.patientMobile}) · {historyItem.reportCategory} —{' '}
                {historyItem.reportType}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {historyItem.deliveryMethod === 'WhatsApp Delivery' && (
                <button
                  type="button"
                  onClick={() => handleCopyWhatsappNotice(historyItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'বার্তা কপি' : 'Copy Notice'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryItem(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-3 space-y-1">
              <p className="font-semibold text-slate-900 mb-1.5">
                {lang === 'bn' ? 'রিপোর্ট গ্রহণ তথ্য' : 'Entry & Receipt'}
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'এন্ট্রি আইডি' : 'Entry ID'}:{' '}
                <span className="font-mono text-slate-900">{entryByReportId.get(historyItem.reportId)?.entryId || '-'}</span>
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'এন্ট্রির তারিখ' : 'Entry Date'}:{' '}
                <span className="tabular-nums text-slate-900">{formatDisplayDate(entryByReportId.get(historyItem.reportId)?.date)}</span>
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'গ্রহণকারী' : 'Received By'}:{' '}
                <span className="font-medium text-slate-900">{historyItem.receivedBy}</span>
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'রোগী আইডি' : 'Patient ID'}:{' '}
                <span className="font-mono text-slate-900">{historyItem.patientId}</span>
              </p>
            </div>

            <div className="border border-slate-200 rounded-lg p-3 space-y-1">
              <p className="font-semibold text-slate-900 mb-1.5">
                {lang === 'bn' ? 'ডেলিভারি বিবরণ' : 'Delivery Record'}
              </p>
              <p className="text-slate-600">
                {t.common.status}: <span className="font-semibold text-slate-900">{t.statuses[historyItem.deliveryStatus]}</span>
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'মাধ্যম' : 'Method'}: <span className="text-slate-900">{historyItem.deliveryMethod}</span>
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'ডেলিভারিকারী' : 'Delivered By'}:{' '}
                <span className="font-medium text-slate-900">{historyItem.deliveredBy || '-'}</span>
              </p>
              <p className="text-slate-600">
                {lang === 'bn' ? 'তারিখ ও সময়' : 'Date & Time'}:{' '}
                <span className="tabular-nums text-slate-900">
                  {historyItem.deliveryDate ? formatDisplayDateTime(historyItem.deliveryDate, historyItem.deliveryTime, ' ') : '-'}
                </span>
              </p>
              {historyItem.deliveryMethod === 'WhatsApp Delivery' && (
                <p className="text-slate-600">
                  WhatsApp: <span className="tabular-nums text-slate-900">{historyItem.whatsappRecipient}</span> (
                  {historyItem.whatsappConfirmationStatus})
                </p>
              )}
              {historyItem.notes && (
                <p className="text-slate-600 pt-1">
                  {t.common.notes}: <span className="text-slate-800">{historyItem.notes}</span>
                </p>
              )}
            </div>

            <div className="border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-slate-900 mb-1.5">
                {lang === 'bn' ? 'অডিট ও কার্যক্রমের ইতিহাস' : 'Activity Trail'} ({historyAuditTrail.length})
              </p>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {historyAuditTrail.map((log) => (
                  <div key={log.logId} className="pb-1.5 border-b border-slate-100">
                    <p className="font-medium text-slate-800">
                      {log.actionType} · {log.username}
                    </p>
                    <p className="text-slate-500 tabular-nums">{formatDisplayDateTime(log.date, log.time, ' ')}</p>
                  </div>
                ))}
                {historyAuditTrail.length === 0 && (
                  <p className="text-slate-500">
                    {historyItem.deliveryStatus === 'Delivered'
                      ? `${formatDisplayDateTime(historyItem.deliveryDate, historyItem.deliveryTime, ' ')} · ${historyItem.deliveredBy}`
                      : t.common.noRecords}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* A4 Printable Delivery Report OR Interactive Table */}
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
            title={lang === 'bn' ? 'রিপোর্ট ডেলিভারি কাউন্টার রেজিস্টার' : 'REPORT DELIVERY COUNTER REGISTER'}
            subtitle={`${periodSubtitle} · ${lang === 'bn' ? 'মোট' : 'Total'}: ${filtered.length}`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={periodMode === 'daily' ? dateFilter : todayStr}
          >
            <div className="grid grid-cols-5 gap-2 mb-4 text-xs border border-slate-300 rounded p-2">
              <div>{t.statuses.Pending}: <strong>{counts.pending}</strong></div>
              <div>{t.statuses.Delivered}: <strong>{counts.delivered}</strong></div>
              <div>Direct: <strong>{counts.directCount}</strong></div>
              <div>WhatsApp: <strong>{counts.whatsappCount}</strong></div>
              <div>{t.statuses.Cancelled}: <strong>{counts.cancelled}</strong></div>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  <th className="py-2 px-2">Report ID</th>
                  <th className="py-2 px-2">Patient</th>
                  <th className="py-2 px-2">Category & Test</th>
                  <th className="py-2 px-2">Received By</th>
                  <th className="py-2 px-2">Delivered By</th>
                  <th className="py-2 px-2">Method</th>
                  <th className="py-2 px-2">Delivery Date/Time</th>
                  <th className="py-2 px-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((item) => (
                  <tr key={item.reportId}>
                    <td className="py-1.5 px-2 font-mono font-semibold">{item.reportId}</td>
                    <td className="py-1.5 px-2">{item.patientName} ({item.patientMobile})</td>
                    <td className="py-1.5 px-2">{item.reportCategory} · {item.reportType}</td>
                    <td className="py-1.5 px-2">{item.receivedBy}</td>
                    <td className="py-1.5 px-2">{item.deliveredBy || '-'}</td>
                    <td className="py-1.5 px-2">{item.deliveryMethod}</td>
                    <td className="py-1.5 px-2 tabular-nums">
                      {item.deliveryDate ? formatDisplayDateTime(item.deliveryDate, item.deliveryTime, ' ') : '-'}
                    </td>
                    <td className="py-1.5 px-2">{t.statuses[item.deliveryStatus]}</td>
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
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রিপোর্ট ও ডেলিভারি আইডি' : 'Report / Delivery ID'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রিপোর্ট বিবরণ' : 'Report Details'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'মাধ্যম ও হোয়াটসঅ্যাপ' : 'Method'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'কর্মী ও সময়' : 'Staff & Time'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.reportId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs">
                      <p className="font-semibold text-[#F26722]">{item.reportId}</p>
                      <p className="text-slate-400">{item.deliveryId}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{item.patientName}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{item.patientMobile}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-800">{item.reportCategory}</p>
                      <p className="text-xs text-slate-500">{item.reportType}</p>
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <p className="text-slate-800 font-medium">{item.deliveryMethod}</p>
                      {item.deliveryMethod === 'WhatsApp Delivery' && (
                        <p className="text-slate-500 tabular-nums">
                          {item.whatsappRecipient} · {item.whatsappConfirmationStatus}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600">
                      <p>{lang === 'bn' ? 'গ্রহণ' : 'Recv'}: {item.receivedBy}</p>
                      <p>
                        {lang === 'bn' ? 'ডেলিভারি' : 'Deliv'}: {item.deliveredBy || '-'}
                        {item.deliveryDate ? ` (${formatDisplayDateTime(item.deliveryDate, item.deliveryTime, ' ')})` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs font-semibold">
                      <span
                        className={
                          item.deliveryStatus === 'Delivered'
                            ? 'text-[#047857]'
                            : item.deliveryStatus === 'Cancelled'
                            ? 'text-[#F26722]'
                            : 'text-amber-700'
                        }
                      >
                        {t.statuses[item.deliveryStatus]}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHistoryItem(item)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title={lang === 'bn' ? 'ডেলিভারি ইতিহাস' : 'Delivery History'}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {item.deliveryStatus === 'Pending' && (
                          <button
                            type="button"
                            onClick={() => openDeliverModal(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {lang === 'bn' ? 'ডেলিভারি করুন' : 'Deliver'}
                          </button>
                        )}
                        {item.deliveryStatus === 'Delivered' &&
                          item.deliveryMethod === 'WhatsApp Delivery' &&
                          item.whatsappConfirmationStatus === 'Pending External Confirmation' && (
                            <button
                              type="button"
                              onClick={() => handleWhatsappConfirm(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F7941D]/55 text-[#B45309] hover:bg-[#FFF8EB] text-xs font-medium"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              {lang === 'bn' ? 'WA নিশ্চিত করুন' : 'Confirm WA'}
                            </button>
                          )}
                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => openEditDelivery(item)}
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
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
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
