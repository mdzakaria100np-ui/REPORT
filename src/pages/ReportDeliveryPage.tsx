import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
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
  getReportDocKey,
  REPORT_CATEGORY_OPTIONS,
  ReportCategory,
  ReportDelivery,
  WhatsappConfirmStatus,
} from '../types/hospital';
import {
  completeReportDeliveriesBatchSafe,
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

interface GroupedDelivery {
  groupKey: string;
  reportId: string;
  entryDate: string;
  effectiveDate: string;
  items: ReportDelivery[];
  pendingItems: ReportDelivery[];
  deliveredItems: ReportDelivery[];
  cancelledItems: ReportDelivery[];
  deliveredByNames: string[];
  methods: DeliveryMethod[];
  latestDeliveryDate: string;
  latestDeliveryTime: string;
  overallStatus: 'Pending' | 'Partial' | 'Delivered' | 'Cancelled';
  hasPendingWhatsappConfirm: boolean;
}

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
  const [statusTab, setStatusTab] = useState<'ALL' | 'Pending' | 'Delivered' | 'Cancelled'>('Pending');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ReportCategory>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | DeliveryMethod>('ALL');
  const [personFilter, setPersonFilter] = useState('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [monthFilter, setMonthFilter] = useState(defaultMonth);

  const [activeDeliverGroupKey, setActiveDeliverGroupKey] = useState<string | null>(null);
  const [selectedDocKeys, setSelectedDocKeys] = useState<string[]>([]);
  const [editingDelivery, setEditingDelivery] = useState<ReportDelivery | null>(null);
  const [historyGroupKey, setHistoryGroupKey] = useState<string | null>(null);
  const [confirmArchiveKey, setConfirmArchiveKey] = useState<string | null>(null);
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

  const entryDateByDocKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of reportEntries) {
      map.set(getReportDocKey(e), e.date);
    }
    return map;
  }, [reportEntries]);

  const entryDateByReportId = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of reportEntries) {
      const k = e.reportId.trim().toLowerCase();
      const prev = map.get(k) || '';
      if (!prev || e.date > prev) map.set(k, e.date);
    }
    return map;
  }, [reportEntries]);

  // All groups (unfiltered by period) for instant modals & exact lookup
  const allGroups = useMemo<GroupedDelivery[]>(() => {
    const map = new Map<string, ReportDelivery[]>();
    for (const d of reportDeliveries) {
      const key = d.reportId.trim().toLowerCase();
      const arr = map.get(key) || [];
      arr.push(d);
      map.set(key, arr);
    }

    const groups: GroupedDelivery[] = [];
    map.forEach((items, groupKey) => {
      const sorted = [...items].sort((a, b) => a.reportCategory.localeCompare(b.reportCategory));
      const pendingItems = sorted.filter((i) => i.deliveryStatus === 'Pending');
      const deliveredItems = sorted.filter((i) => i.deliveryStatus === 'Delivered');
      const cancelledItems = sorted.filter((i) => i.deliveryStatus === 'Cancelled');

      const entryDate =
        sorted.reduce((max, i) => {
          const dt = entryDateByDocKey.get(getReportDocKey(i)) || '';
          return dt > max ? dt : max;
        }, '') ||
        entryDateByReportId.get(groupKey) ||
        '';

      const latestDelivered = deliveredItems.reduce<ReportDelivery | null>((acc, cur) => {
        if (!cur.deliveryDate) return acc;
        if (!acc || cur.deliveryDate > acc.deliveryDate) return cur;
        return acc;
      }, null);

      const deliveredByNames = Array.from(
        new Set(deliveredItems.map((i) => (i.deliveredBy || '').trim()).filter(Boolean))
      );
      const methods = Array.from(new Set(deliveredItems.map((i) => i.deliveryMethod)));

      let overallStatus: GroupedDelivery['overallStatus'] = 'Pending';
      if (deliveredItems.length > 0 && pendingItems.length === 0) overallStatus = 'Delivered';
      else if (deliveredItems.length > 0 && pendingItems.length > 0) overallStatus = 'Partial';
      else if (cancelledItems.length === sorted.length) overallStatus = 'Cancelled';

      const effectiveDate = latestDelivered?.deliveryDate || entryDate;

      groups.push({
        groupKey,
        reportId: sorted[0].reportId,
        entryDate,
        effectiveDate,
        items: sorted,
        pendingItems,
        deliveredItems,
        cancelledItems,
        deliveredByNames,
        methods,
        latestDeliveryDate: latestDelivered?.deliveryDate || '',
        latestDeliveryTime: latestDelivered?.deliveryTime || '',
        overallStatus,
        hasPendingWhatsappConfirm: deliveredItems.some(
          (i) =>
            i.deliveryMethod === 'WhatsApp Delivery' &&
            i.whatsappConfirmationStatus === 'Pending External Confirmation'
        ),
      });
    });

    return groups.sort(
      (a, b) =>
        b.effectiveDate.localeCompare(a.effectiveDate) ||
        b.reportId.localeCompare(a.reportId, undefined, { numeric: true })
    );
  }, [reportDeliveries, entryDateByDocKey, entryDateByReportId]);

  const activeDeliverGroup = useMemo(
    () => (activeDeliverGroupKey ? allGroups.find((g) => g.groupKey === activeDeliverGroupKey) || null : null),
    [activeDeliverGroupKey, allGroups]
  );

  const historyGroup = useMemo(
    () => (historyGroupKey ? allGroups.find((g) => g.groupKey === historyGroupKey) || null : null),
    [historyGroupKey, allGroups]
  );

  const openDeliverGroupModal = useCallback(
    (group: GroupedDelivery) => {
      if (group.pendingItems.length === 0) {
        onToast(
          'error',
          lang === 'bn'
            ? `রিপোর্ট ${group.reportId}-এর সব আইটেম ইতোমধ্যে ডেলিভারি/বাতিল হয়েছে।`
            : `All reports under ${group.reportId} are already delivered or cancelled.`
        );
        return;
      }
      setHistoryGroupKey(null);
      setEditingDelivery(null);
      setActiveDeliverGroupKey(group.groupKey);
      // Pre-select ALL pending reports under this Report ID for one-click bulk delivery!
      setSelectedDocKeys(group.pendingItems.map((i) => getReportDocKey(i)));
      const knownMobile = group.items.find((i) => i.patientMobile)?.patientMobile || '';
      setDeliverForm({
        deliveryDate: getDhakaDateString(),
        deliveryTime: getDhakaDisplayTime(),
        deliveredBy: userAccount?.fullName || '',
        deliveryMethod: 'Direct Counter Delivery',
        whatsappRecipient: knownMobile,
        whatsappConfirmationStatus: 'Not Applicable',
        notes: '',
      });
    },
    [lang, onToast, userAccount?.fullName]
  );

  // Consume handoff from ReportEntryPage or DashboardPage
  useEffect(() => {
    if (!preselectedReportId) return;
    const key = preselectedReportId.trim().toLowerCase();
    const foundGroup = allGroups.find((g) => g.groupKey === key);
    setSearchTerm(preselectedReportId);
    setPeriodMode('all');
    if (foundGroup) {
      if (foundGroup.pendingItems.length > 0) {
        setStatusTab('Pending');
        openDeliverGroupModal(foundGroup);
      } else {
        setStatusTab('Delivered');
      }
    } else {
      setStatusTab('ALL');
    }
    setPreselectedReportId(null);
  }, [preselectedReportId, allGroups, setPreselectedReportId, openDeliverGroupModal]);

  const deliveryPersons = useMemo(() => {
    const names = new Set<string>();
    reportDeliveries.forEach((d) => {
      if (d.deliveredBy) names.add(d.deliveredBy);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [reportDeliveries]);

  const periodGroups = useMemo(() => {
    return allGroups.filter((g) => {
      if (periodMode === 'all') return true;
      const eff = g.effectiveDate || g.entryDate;
      if (periodMode === 'daily' && dateFilter) return eff === dateFilter || g.entryDate === dateFilter;
      if (periodMode === 'monthly' && monthFilter)
        return eff.startsWith(monthFilter) || g.entryDate.startsWith(monthFilter);
      return true;
    });
  }, [allGroups, periodMode, dateFilter, monthFilter]);

  const exactReportGroupMatch = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q || q.length < 2) return null;
    return allGroups.find((g) => g.groupKey === q) || null;
  }, [searchTerm, allGroups]);

  const filteredGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return periodGroups.filter((g) => {
      if (statusTab === 'Pending' && g.pendingItems.length === 0) return false;
      if (statusTab === 'Delivered' && g.deliveredItems.length === 0) return false;
      if (statusTab === 'Cancelled' && g.cancelledItems.length === 0) return false;
      if (categoryFilter !== 'ALL' && !g.items.some((i) => i.reportCategory === categoryFilter)) {
        return false;
      }
      if (methodFilter !== 'ALL' && !g.deliveredItems.some((i) => i.deliveryMethod === methodFilter)) {
        return false;
      }
      if (
        personFilter !== 'ALL' &&
        !g.deliveredByNames.includes(personFilter) &&
        !g.items.some((i) => i.receivedBy === personFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        g.reportId.toLowerCase().includes(q) ||
        g.items.some(
          (i) =>
            i.reportCategory.toLowerCase().includes(q) ||
            getReportCategoryLabel(i.reportCategory, 'bn').toLowerCase().includes(q) ||
            (i.deliveredBy || '').toLowerCase().includes(q) ||
            (i.patientName || '').toLowerCase().includes(q) ||
            (i.patientMobile || '').includes(q)
        )
      );
    });
  }, [periodGroups, searchTerm, statusTab, categoryFilter, methodFilter, personFilter]);

  const counts = useMemo(() => {
    const pendingGroups = periodGroups.filter((g) => g.pendingItems.length > 0).length;
    const deliveredItems = periodGroups.flatMap((g) => g.deliveredItems);
    const pendingItemsCount = periodGroups.reduce((s, g) => s + g.pendingItems.length, 0);
    return {
      pendingGroups,
      pendingItemsCount,
      deliveredCount: deliveredItems.length,
      directCount: deliveredItems.filter((d) => d.deliveryMethod === 'Direct Counter Delivery').length,
      whatsappCount: deliveredItems.filter((d) => d.deliveryMethod === 'WhatsApp Delivery').length,
      cancelledCount: periodGroups.reduce((s, g) => s + g.cancelledItems.length, 0),
    };
  }, [periodGroups]);

  const historyAuditTrail = useMemo(() => {
    if (!historyGroup) return [];
    return auditLogs.filter(
      (l) => l.recordId.toLowerCase() === historyGroup.reportId.toLowerCase()
    );
  }, [historyGroup, auditLogs]);

  const toggleDeliverSelection = (docKey: string) => {
    setSelectedDocKeys((prev) =>
      prev.includes(docKey) ? prev.filter((k) => k !== docKey) : [...prev, docKey]
    );
  };

  const handleCopyWhatsappNotice = async (reportId: string, categories: ReportCategory[]) => {
    const hospitalTitle =
      lang === 'bn'
        ? settings?.hospitalNameBn || t.hospitalName
        : settings?.hospitalNameEn || t.hospitalName;
    const catList = categories.map((c) => getReportCategoryLabel(c, lang)).join(', ');
    const message =
      lang === 'bn'
        ? `${hospitalTitle}\nআপনার ডায়াগনস্টিক রিপোর্ট (আইডি: ${reportId} — ${catList}) প্রস্তুত/ডেলিভারি করা হয়েছে।`
        : `${hospitalTitle}\nYour diagnostic report(s) (ID: ${reportId} — ${catList}) are ready/delivered.`;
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

  const handleBulkDeliverSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeDeliverGroup) return;

    const chosenItems = activeDeliverGroup.pendingItems.filter((item) =>
      selectedDocKeys.includes(getReportDocKey(item))
    );
    if (chosenItems.length === 0) {
      onToast(
        'error',
        lang === 'bn'
          ? 'ডেলিভারি করার জন্য কমপক্ষে একটি রিপোর্ট সিলেক্ট করুন।'
          : 'Please select at least one pending report to deliver.'
      );
      return;
    }

    if (deliverForm.deliveredBy.trim().length < 2 || deliverForm.deliveryTime.trim().length < 3) {
      onToast(
        'error',
        lang === 'bn'
          ? 'ডেলিভারিকারীর নাম (কমপক্ষে ২ অক্ষর) ও ডেলিভারির সময় আবশ্যক।'
          : 'Delivered By name (min 2 chars) and Delivery Time are required.'
      );
      return;
    }

    if (
      deliverForm.deliveryMethod === 'WhatsApp Delivery' &&
      (!deliverForm.whatsappRecipient.trim() || !isValidBdPhone(deliverForm.whatsappRecipient))
    ) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    setSaving(true);
    try {
      const targetDocKeySet = new Set(chosenItems.map((i) => getReportDocKey(i)));
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.map((d) =>
            targetDocKeySet.has(getReportDocKey(d))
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
            targetDocKeySet.has(getReportDocKey(r))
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
        await completeReportDeliveriesBatchSafe(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            reportId: activeDeliverGroup.reportId,
            items: chosenItems.map((i) => ({
              docId: getReportDocKey(i),
              reportCategory: i.reportCategory,
            })),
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
      onToast(
        'success',
        lang === 'bn'
          ? `আইডি ${activeDeliverGroup.reportId}-এর ${chosenItems.length}টি রিপোর্ট এক সাথে ডেলিভারি সম্পন্ন হয়েছে।`
          : `${chosenItems.length} report(s) under ${activeDeliverGroup.reportId} delivered together.`
      );
      setActiveDeliverGroupKey(null);
      setSelectedDocKeys([]);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleWhatsappConfirmGroup = async (group: GroupedDelivery) => {
    const pendingWA = group.deliveredItems.filter(
      (i) =>
        i.deliveryMethod === 'WhatsApp Delivery' &&
        i.whatsappConfirmationStatus === 'Pending External Confirmation'
    );
    if (pendingWA.length === 0) return;

    try {
      const targetKeys = new Set(pendingWA.map((i) => getReportDocKey(i)));
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.map((d) =>
            targetKeys.has(getReportDocKey(d))
              ? { ...d, whatsappConfirmationStatus: 'Confirmed by Staff' }
              : d
          ),
        }));
      } else {
        for (const item of pendingWA) {
          await updateWhatsappConfirmation(
            { uid: userAccount!.uid, username: userAccount!.fullName },
            getReportDocKey(item),
            'Confirmed by Staff',
            item.notes
          );
        }
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const openEditDelivery = (item: ReportDelivery) => {
    setActiveDeliverGroupKey(null);
    setHistoryGroupKey(null);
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
      const docKey = getReportDocKey(editingDelivery);
      const updates = {
        patientName: editDeliveryForm.patientName.trim() || '-',
        patientMobile: editDeliveryForm.patientMobile.trim(),
        reportCategory: editDeliveryForm.reportCategory,
        reportType: editDeliveryForm.reportType.trim() || getReportCategoryLabel(editDeliveryForm.reportCategory, 'bn'),
        receivedBy: editDeliveryForm.receivedBy.trim() || userAccount?.fullName || 'Staff',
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
            getReportDocKey(d) === docKey ? { ...d, ...updates } : d
          ),
          reportEntries: prev.reportEntries.map((r) =>
            getReportDocKey(r) === docKey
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
          docKey,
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

  const handleArchive = async (item: ReportDelivery) => {
    const docKey = getReportDocKey(item);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.filter((d) => getReportDocKey(d) !== docKey),
          reportEntries: prev.reportEntries.filter((e) => getReportDocKey(e) !== docKey),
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
      setConfirmArchiveKey(null);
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
      filteredGroups,
      [
        { header: 'Report ID', value: (g) => g.reportId },
        { header: 'Entry Date', value: (g) => (g.entryDate ? formatDisplayDate(g.entryDate) : '-') },
        {
          header: 'Reports Received',
          value: (g) => g.items.map((i) => getReportCategoryLabel(i.reportCategory, lang)).join(', '),
        },
        {
          header: 'Reports Delivered',
          value: (g) =>
            g.deliveredItems.map((i) => getReportCategoryLabel(i.reportCategory, lang)).join(', ') || '-',
        },
        {
          header: 'Reports Pending',
          value: (g) =>
            g.pendingItems.map((i) => getReportCategoryLabel(i.reportCategory, lang)).join(', ') || '-',
        },
        { header: 'Delivery Method', value: (g) => g.methods.join(', ') || '-' },
        { header: 'Delivered By', value: (g) => g.deliveredByNames.join(', ') || '-' },
        {
          header: 'Delivery Date/Time',
          value: (g) =>
            g.latestDeliveryDate
              ? formatDisplayDateTime(g.latestDeliveryDate, g.latestDeliveryTime, ' ')
              : '-',
        },
        { header: 'Status', value: (g) => g.overallStatus },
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
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'অপেক্ষমাণ আইডি' : 'Pending IDs'}</p>
          <p className="text-2xl font-bold tabular-nums text-amber-700 mt-1">
            {counts.pendingGroups}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              ({counts.pendingItemsCount})
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'ডেলিভারি সম্পন্ন রিপোর্ট' : 'Delivered Reports'}</p>
          <p className="text-2xl font-bold tabular-nums text-[#047857] mt-1">{counts.deliveredCount}</p>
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
          <p className="text-2xl font-bold tabular-nums text-slate-700 mt-1">{counts.cancelledCount}</p>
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
                  ? 'রিপোর্ট আইডি, ক্যাটাগরি বা ডেলিভারিকারী খুঁজুন...'
                  : 'Search Report ID, category, or delivered by...'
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
              <option key={c} value={c}>
                {getReportCategoryLabel(c, lang)}
              </option>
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
            <option value="ALL">{lang === 'bn' ? 'ডেলিভারিকারী' : 'Delivered By'}</option>
            {deliveryPersons.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Exact Report ID Guard Banner */}
      {exactReportGroupMatch && exactReportGroupMatch.pendingItems.length === 0 && exactReportGroupMatch.deliveredItems.length > 0 && statusTab !== 'Delivered' && (
        <div className="no-print bg-[#FFF0E6] border border-[#9A3406]/35 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#5C1F05]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#F26722]" />
            <div>
              <p className="font-bold">
                {lang === 'bn'
                  ? `ডুপ্লিকেট সতর্কতা: আইডি ${exactReportGroupMatch.reportId}-এর সব রিপোর্ট ইতোমধ্যে ডেলিভারি হয়েছে`
                  : `All reports under ID ${exactReportGroupMatch.reportId} are already delivered`}
              </p>
              <p className="mt-0.5 text-[#7A2B06]">
                {exactReportGroupMatch.deliveredItems
                  .map((i) => getReportCategoryLabel(i.reportCategory, lang))
                  .join(', ')}
                {' · '}
                {exactReportGroupMatch.deliveredByNames.join(', ')}
                {exactReportGroupMatch.latestDeliveryDate
                  ? ` (${formatDisplayDateTime(
                      exactReportGroupMatch.latestDeliveryDate,
                      exactReportGroupMatch.latestDeliveryTime,
                      ' '
                    )})`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setHistoryGroupKey(exactReportGroupMatch.groupKey)}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#9A3406]/55 text-[#5C1F05] rounded-lg hover:bg-[#FFE0CC] shrink-0"
          >
            {lang === 'bn' ? 'বিস্তারিত দেখুন' : 'View Details'}
          </button>
        </div>
      )}

      {exactReportGroupMatch && exactReportGroupMatch.pendingItems.length > 0 && statusTab !== 'Pending' && (
        <div className="no-print bg-[#FFF0E6] border border-[#F26722]/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#5C1F05]">
            <p className="font-bold">
              {exactReportGroupMatch.reportId} —{' '}
              {exactReportGroupMatch.pendingItems
                .map((i) => getReportCategoryLabel(i.reportCategory, lang))
                .join(', ')}
            </p>
            <p className="text-[#F26722] mt-0.5">
              {lang === 'bn'
                ? `${exactReportGroupMatch.pendingItems.length}টি রিপোর্ট ডেলিভারির জন্য অপেক্ষমাণ আছে।`
                : `${exactReportGroupMatch.pendingItems.length} report(s) pending delivery.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openDeliverGroupModal(exactReportGroupMatch)}
            className="px-3 py-1.5 text-xs font-semibold bg-[#F26722] text-white rounded-lg hover:bg-[#D95616] shrink-0"
          >
            {lang === 'bn' ? 'সব এক সাথে ডেলিভারি দিন' : 'Deliver All Together'}
          </button>
        </div>
      )}

      {/* Bulk / Single Delivery Action Form */}
      {activeDeliverGroup && (
        <form
          onSubmit={handleBulkDeliverSubmit}
          className="no-print bg-white border-2 border-[#F26722]/60 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'bn'
                  ? `রিপোর্ট ডেলিভারি — আইডি: ${activeDeliverGroup.reportId}`
                  : `Complete Delivery — ID: ${activeDeliverGroup.reportId}`}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'bn'
                  ? `এন্ট্রি তারিখ: ${formatDisplayDate(activeDeliverGroup.entryDate)} · মোট রিপোর্ট: ${activeDeliverGroup.items.length}টি (ডেলিভারি হয়েছে: ${activeDeliverGroup.deliveredItems.length}টি, বাকি: ${activeDeliverGroup.pendingItems.length}টি)`
                  : `Entry Date: ${formatDisplayDate(activeDeliverGroup.entryDate)} · Total: ${activeDeliverGroup.items.length} (Delivered: ${activeDeliverGroup.deliveredItems.length}, Pending: ${activeDeliverGroup.pendingItems.length})`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveDeliverGroupKey(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {t.common.cancel}
            </button>
          </div>

          {/* Pending Checkboxes — all checked by default for 1-click bulk delivery */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">
                {lang === 'bn'
                  ? 'যে রিপোর্টগুলো ডেলিভারি দেবেন সিলেক্ট করুন (সব এক সাথে সিলেক্ট করা আছে):'
                  : 'Select reports to deliver together (all pending pre-selected):'}
              </p>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDocKeys(activeDeliverGroup.pendingItems.map((i) => getReportDocKey(i)))
                  }
                  className="text-[#F26722] font-semibold hover:underline"
                >
                  {lang === 'bn' ? 'সব সিলেক্ট' : 'Select All'}
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedDocKeys([])}
                  className="text-slate-600 hover:underline"
                >
                  {lang === 'bn' ? 'মুছুন' : 'Clear'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {activeDeliverGroup.pendingItems.map((item) => {
                const key = getReportDocKey(item);
                const checked = selectedDocKeys.includes(key);
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => toggleDeliverSelection(key)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-all ${
                      checked
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-1 ring-emerald-400/40'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded flex items-center justify-center border ${
                        checked
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-300'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    {getReportCategoryLabel(item.reportCategory, lang)}
                  </button>
                );
              })}
            </div>

            {activeDeliverGroup.deliveredItems.length > 0 && (
              <p className="text-[11.5px] text-emerald-700 pt-1">
                {lang === 'bn' ? 'আগে ডেলিভারি হয়েছে:' : 'Already delivered:'}{' '}
                {activeDeliverGroup.deliveredItems
                  .map(
                    (i) =>
                      `${getReportCategoryLabel(i.reportCategory, lang)} (${i.deliveredBy || '-'})`
                  )
                  .join(', ')}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                {lang === 'bn' ? 'কে ডেলিভারি দিলেন (নাম) *' : 'Delivered By *'}
              </label>
              <input
                type="text"
                list="delivery-staff-list"
                value={deliverForm.deliveredBy}
                onChange={(e) => setDeliverForm({ ...deliverForm, deliveredBy: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-medium"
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
                    placeholder="01XXXXXXXXX"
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

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={deliverForm.notes}
                onChange={(e) => setDeliverForm({ ...deliverForm, notes: e.target.value })}
                placeholder={lang === 'bn' ? 'ঐচ্ছিক মন্তব্য...' : 'Optional remarks...'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {deliverForm.deliveryMethod === 'WhatsApp Delivery' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <p>
                {lang === 'bn'
                  ? 'হোয়াটসঅ্যাপে রিপোর্ট পাঠানোর পর ম্যানুয়াল নিশ্চিতকরণ নির্বাচন করুন। নিচের বাটন থেকে বার্তা কপি করতে পারেন।'
                  : 'Copy the notice below to share on WhatsApp, then record confirmation status.'}
              </p>
              <button
                type="button"
                onClick={() =>
                  handleCopyWhatsappNotice(
                    activeDeliverGroup.reportId,
                    activeDeliverGroup.pendingItems
                      .filter((i) => selectedDocKeys.includes(getReportDocKey(i)))
                      .map((i) => i.reportCategory)
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-amber-300 text-amber-900 rounded-lg font-medium shrink-0 hover:bg-amber-100"
              >
                <Copy className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'বার্তা কপি করুন' : 'Copy Notice'}
              </button>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setActiveDeliverGroupKey(null)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || selectedDocKeys.length === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-[#047857] hover:bg-[#065f46] disabled:bg-slate-400 text-white rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving
                ? t.common.loading
                : selectedDocKeys.length > 1
                ? lang === 'bn'
                  ? `সব এক সাথে ডেলিভারি দিন (${selectedDocKeys.length}টি)`
                  : `Deliver All Together (${selectedDocKeys.length})`
                : lang === 'bn'
                ? 'ডেলিভারি সম্পন্ন করুন'
                : 'Confirm Delivery'}
            </button>
          </div>
        </form>
      )}

      {/* Super Admin Edit Individual Report Delivery */}
      {isSuperAdmin && editingDelivery && (
        <form
          onSubmit={handleEditDeliverySubmit}
          className="no-print bg-white border border-[#F26722]/35 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#5C1F05]">
                {lang === 'bn' ? 'রিপোর্ট ডেলিভারি সম্পাদনা (সুপার অ্যাডমিন)' : 'Edit Report Delivery (Super Admin)'}
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                {editingDelivery.reportId} · {getReportCategoryLabel(editingDelivery.reportCategory, lang)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingDelivery(null)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {t.common.cancel}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}
              </label>
              <select
                value={editDeliveryForm.reportCategory}
                onChange={(e) =>
                  setEditDeliveryForm({ ...editDeliveryForm, reportCategory: e.target.value as ReportCategory })
                }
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
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারি মাধ্যম' : 'Delivery Method'}
              </label>
              <select
                value={editDeliveryForm.deliveryMethod}
                onChange={(e) =>
                  setEditDeliveryForm({ ...editDeliveryForm, deliveryMethod: e.target.value as DeliveryMethod })
                }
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
                onChange={(e) =>
                  setEditDeliveryForm({ ...editDeliveryForm, whatsappRecipient: e.target.value })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={editDeliveryForm.deliveryStatus}
                onChange={(e) =>
                  setEditDeliveryForm({ ...editDeliveryForm, deliveryStatus: e.target.value as DeliveryStatus })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Pending">{t.statuses.Pending}</option>
                <option value="Delivered">{t.statuses.Delivered}</option>
                <option value="Cancelled">{t.statuses.Cancelled}</option>
              </select>
            </div>

            <div>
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
              className="px-4 py-2 text-xs font-semibold bg-[#F26722] text-white rounded-lg"
            >
              {saving ? t.common.loading : t.common.update}
            </button>
          </div>
        </form>
      )}

      {/* Full Group Details & History Drawer */}
      {historyGroup && (
        <div className="no-print bg-white border border-[#F26722]/35 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs font-mono text-[#F26722] font-semibold">
                {lang === 'bn' ? 'রিপোর্ট আইডি' : 'Report ID'}: {historyGroup.reportId}
              </p>
              <h3 className="text-base font-bold text-slate-900">
                {lang === 'bn'
                  ? 'কী কী রিপোর্ট এসেছে ও কে ডেলিভারি দিল — পূর্ণ বিবরণ'
                  : 'Complete Arrival & Delivery Breakdown'}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {historyGroup.pendingItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => openDeliverGroupModal(historyGroup)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#F26722] text-white rounded-lg hover:bg-[#D95616]"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'বাকি সব ডেলিভারি দিন' : 'Deliver Remaining'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setHistoryGroupKey(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                  <th className="py-2 px-3 font-semibold">{t.common.status}</th>
                  <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'মাধ্যম' : 'Method'}</th>
                  <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'কে ডেলিভারি দিল' : 'Delivered By'}</th>
                  <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                  {isSuperAdmin && (
                    <th className="py-2 px-3 font-semibold text-right">{t.common.actions}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyGroup.items.map((item) => {
                  const docKey = getReportDocKey(item);
                  return (
                    <tr key={docKey}>
                      <td className="py-2 px-3 font-semibold text-slate-900">
                        {getReportCategoryLabel(item.reportCategory, lang)}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`font-semibold ${
                            item.deliveryStatus === 'Delivered'
                              ? 'text-[#047857]'
                              : item.deliveryStatus === 'Cancelled'
                              ? 'text-slate-500'
                              : 'text-amber-700'
                          }`}
                        >
                          {t.statuses[item.deliveryStatus]}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-slate-700">
                        {item.deliveryStatus === 'Delivered' ? item.deliveryMethod : '-'}
                        {item.deliveryMethod === 'WhatsApp Delivery' && item.whatsappRecipient ? (
                          <span className="block text-[11px] text-slate-500 tabular-nums">
                            {item.whatsappRecipient} ({item.whatsappConfirmationStatus})
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {item.deliveredBy || '-'}
                      </td>
                      <td className="py-2 px-3 tabular-nums text-slate-600">
                        {item.deliveryDate
                          ? formatDisplayDateTime(item.deliveryDate, item.deliveryTime, ' ')
                          : '-'}
                      </td>
                      {isSuperAdmin && (
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditDelivery(item)}
                              className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title={t.common.edit}
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            {confirmArchiveKey === docKey ? (
                              <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-semibold">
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
                                className="p-1 rounded border border-slate-200 text-[#9A3406] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {historyAuditTrail.length > 0 && (
            <div className="border border-slate-200 rounded-lg p-3 text-xs">
              <p className="font-semibold text-slate-900 mb-1.5">
                {lang === 'bn' ? 'অডিট ও কার্যক্রমের ইতিহাস' : 'Activity Trail'} ({historyAuditTrail.length})
              </p>
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {historyAuditTrail.map((log) => (
                  <div key={log.logId} className="flex items-center justify-between border-b border-slate-100 pb-1">
                    <span className="text-slate-800">
                      <strong>{log.actionType}</strong> · {log.username}
                    </span>
                    <span className="text-slate-500 tabular-nums">
                      {formatDisplayDateTime(log.date, log.time, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* A4 Printable Delivery Report OR Grouped Table */}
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
                  <th className="py-2 px-2">{lang === 'bn' ? 'কী কী রিপোর্ট এসেছে' : 'Arrived'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'কী কী ডেলিভারি হয়েছে' : 'Delivered'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'মাধ্যম' : 'Method'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'কে ডেলিভারি দিল' : 'Delivered By'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'সময়' : 'Time'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredGroups.map((g) => (
                  <tr key={g.groupKey}>
                    <td className="py-1.5 px-2 tabular-nums whitespace-nowrap">
                      {g.entryDate ? formatDisplayDate(g.entryDate) : '-'}
                    </td>
                    <td className="py-1.5 px-2 font-mono font-semibold">{g.reportId}</td>
                    <td className="py-1.5 px-2">
                      {g.items.map((i) => getReportCategoryLabel(i.reportCategory, lang)).join(', ')}
                    </td>
                    <td className="py-1.5 px-2">
                      {g.deliveredItems.length > 0
                        ? g.deliveredItems.map((i) => getReportCategoryLabel(i.reportCategory, lang)).join(', ')
                        : '-'}
                    </td>
                    <td className="py-1.5 px-2">{g.methods.join(', ') || '-'}</td>
                    <td className="py-1.5 px-2 font-medium">{g.deliveredByNames.join(', ') || '-'}</td>
                    <td className="py-1.5 px-2 tabular-nums">
                      {g.latestDeliveryDate
                        ? formatDisplayDateTime(g.latestDeliveryDate, g.latestDeliveryTime, ' ')
                        : '-'}
                    </td>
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
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'তারিখ ও রিপোর্ট আইডি' : 'Date & Report ID'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'কী কী রিপোর্ট এসেছে' : 'Arrived Reports'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ডেলিভারি হয়েছে / বাকি' : 'Delivered / Pending'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'মাধ্যম' : 'Method'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'কে ডেলিভারি দিল ও সময়' : 'Delivered By & Time'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGroups.map((group) => (
                  <tr key={group.groupKey} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono text-sm font-bold text-[#F26722]">{group.reportId}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {group.entryDate ? formatDisplayDate(group.entryDate) : '-'}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {group.items.length} {lang === 'bn' ? 'টি রিপোর্ট' : 'items'}
                      </p>
                    </td>

                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {group.items.map((item) => (
                          <span
                            key={getReportDocKey(item)}
                            className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs font-medium text-slate-800"
                          >
                            {getReportCategoryLabel(item.reportCategory, lang)}
                          </span>
                        ))}
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="space-y-1.5">
                        {group.deliveredItems.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {group.deliveredItems.map((item) => (
                              <span
                                key={getReportDocKey(item)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800"
                              >
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                                {getReportCategoryLabel(item.reportCategory, lang)}
                              </span>
                            ))}
                          </div>
                        )}
                        {group.pendingItems.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {group.pendingItems.map((item) => (
                              <span
                                key={getReportDocKey(item)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800"
                              >
                                <Clock className="w-3 h-3 text-amber-600 shrink-0" />
                                {getReportCategoryLabel(item.reportCategory, lang)}
                              </span>
                            ))}
                          </div>
                        )}
                        {group.cancelledItems.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {group.cancelledItems.map((item) => (
                              <span
                                key={getReportDocKey(item)}
                                className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs text-slate-500 line-through"
                              >
                                {getReportCategoryLabel(item.reportCategory, lang)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-4 text-xs text-slate-700">
                      {group.methods.length > 0 ? (
                        <div className="space-y-0.5">
                          {group.methods.map((m) => (
                            <p key={m} className="font-medium text-slate-800">
                              {m}
                            </p>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-xs">
                      {group.deliveredByNames.length > 0 ? (
                        <div className="space-y-0.5">
                          <p className="font-semibold text-slate-900">
                            {group.deliveredByNames.join(', ')}
                          </p>
                          {group.latestDeliveryDate && (
                            <p className="text-slate-500 tabular-nums">
                              {formatDisplayDateTime(group.latestDeliveryDate, group.latestDeliveryTime, ' ')}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHistoryGroupKey(group.groupKey)}
                          className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                          title={lang === 'bn' ? 'পূর্ণ বিবরণ ও ইতিহাস' : 'Full Breakdown & History'}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {group.pendingItems.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openDeliverGroupModal(group)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {group.pendingItems.length > 1
                              ? lang === 'bn'
                                ? `সব ডেলিভারি দিন (${group.pendingItems.length})`
                                : `Deliver All (${group.pendingItems.length})`
                              : lang === 'bn'
                              ? 'ডেলিভারি করুন'
                              : 'Deliver'}
                          </button>
                        )}
                        {group.hasPendingWhatsappConfirm && (
                          <button
                            type="button"
                            onClick={() => handleWhatsappConfirmGroup(group)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#F7941D]/55 text-[#B45309] hover:bg-[#FFF8EB] text-xs font-medium"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            {lang === 'bn' ? 'WA নিশ্চিত' : 'Confirm WA'}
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
