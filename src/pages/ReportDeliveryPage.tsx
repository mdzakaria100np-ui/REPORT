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
  Info,
  MessageSquare,
  Plus,
  Printer,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';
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
  quickCreateAndDeliverBatchSafe,
  softArchiveReportPair,
  updateReportDeliveryAdmin,
  updateWhatsappConfirmation,
} from '../services/firestoreService';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  generateRecordId,
  getDhakaDateString,
  getDhakaDisplayTime,
  getDhakaYearMonth,
  isValidBdPhone,
  sanitizeId,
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
  receivedByNames: string[];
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
  const confirm = useConfirm();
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
  const [statusTab, setStatusTab] = useState<'ALL' | 'Pending' | 'Delivered' | 'Cancelled'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ReportCategory>('ALL');
  const [methodFilter, setMethodFilter] = useState<'ALL' | DeliveryMethod>('ALL');
  const [personFilter, setPersonFilter] = useState('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('all');
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [monthFilter, setMonthFilter] = useState(defaultMonth);

  // Unified Report-Entry-style form for both quick direct delivery & pending bulk delivery
  const [showDeliverForm, setShowDeliverForm] = useState(false);
  const [deliveryDate, setDeliveryDate] = useState(todayStr);
  const [deliveryTime, setDeliveryTime] = useState(getDhakaDisplayTime());
  const [reportIdInput, setReportIdInput] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<ReportCategory[]>([]);
  const [deliveredBy, setDeliveredBy] = useState(userAccount?.fullName || '');
  const [receivedBy, setReceivedBy] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('Direct Counter Delivery');
  const [whatsappRecipient, setWhatsappRecipient] = useState('');
  const [whatsappConfirmationStatus, setWhatsappConfirmationStatus] =
    useState<WhatsappConfirmStatus>('Not Applicable');
  const [notes, setNotes] = useState('');

  const [editingDelivery, setEditingDelivery] = useState<ReportDelivery | null>(null);
  const [historyGroupKey, setHistoryGroupKey] = useState<string | null>(null);
  const [confirmArchiveKey, setConfirmArchiveKey] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [saving, setSaving] = useState(false);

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
      const receivedByNames = Array.from(
        new Set(deliveredItems.map((i) => (i.receivedBy || '').trim()).filter(Boolean))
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
        receivedByNames,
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

  const historyGroup = useMemo(
    () => (historyGroupKey ? allGroups.find((g) => g.groupKey === historyGroupKey) || null : null),
    [historyGroupKey, allGroups]
  );

  // Live lookup of what already exists for the typed Report ID inside the unified form
  const typedGroup = useMemo(() => {
    const safeId = sanitizeId(reportIdInput).toLowerCase();
    if (!safeId) return null;
    return allGroups.find((g) => g.groupKey === safeId) || null;
  }, [reportIdInput, allGroups]);

  const deliveredCatsForTypedId = useMemo(() => {
    if (!typedGroup) return new Set<ReportCategory>();
    return new Set(typedGroup.deliveredItems.map((i) => i.reportCategory));
  }, [typedGroup]);

  const pendingCatsForTypedId = useMemo(() => {
    if (!typedGroup) return new Set<ReportCategory>();
    return new Set(typedGroup.pendingItems.map((i) => i.reportCategory));
  }, [typedGroup]);

  const cancelledCatsForTypedId = useMemo(() => {
    if (!typedGroup) return new Set<ReportCategory>();
    return new Set(typedGroup.cancelledItems.map((i) => i.reportCategory));
  }, [typedGroup]);

  const openQuickDeliverForm = useCallback(
    (prefillGroup?: GroupedDelivery) => {
      setHistoryGroupKey(null);
      setEditingDelivery(null);
      setDeliveryDate(getDhakaDateString());
      setDeliveryTime(getDhakaDisplayTime());
      setDeliveredBy(userAccount?.fullName || '');
      setReceivedBy('');
      setDeliveryMethod('Direct Counter Delivery');
      setWhatsappConfirmationStatus('Not Applicable');
      setNotes('');
      if (prefillGroup) {
        setReportIdInput(prefillGroup.reportId);
        // Pre-check all pending categories for one-click bulk delivery!
        setSelectedCategories(prefillGroup.pendingItems.map((i) => i.reportCategory));
        setWhatsappRecipient(prefillGroup.items.find((i) => i.patientMobile)?.patientMobile || '');
      } else {
        setReportIdInput('');
        setSelectedCategories([]);
        setWhatsappRecipient('');
      }
      setShowDeliverForm(true);
    },
    [userAccount?.fullName]
  );

  // Auto-preselect pending categories when user types an existing Report ID manually
  const handleReportIdChange = (raw: string) => {
    setReportIdInput(raw);
    const safeId = sanitizeId(raw).toLowerCase();
    if (!safeId) return;
    const match = allGroups.find((g) => g.groupKey === safeId);
    if (match && match.pendingItems.length > 0) {
      setSelectedCategories(match.pendingItems.map((i) => i.reportCategory));
      const knownMobile = match.items.find((i) => i.patientMobile)?.patientMobile || '';
      if (knownMobile) setWhatsappRecipient(knownMobile);
    }
  };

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
        openQuickDeliverForm(foundGroup);
      } else {
        setStatusTab('Delivered');
      }
    } else {
      setStatusTab('ALL');
    }
    setPreselectedReportId(null);
  }, [preselectedReportId, allGroups, setPreselectedReportId, openQuickDeliverForm]);

  const deliveryPersons = useMemo(() => {
    const names = new Set<string>();
    reportDeliveries.forEach((d) => {
      if (d.deliveredBy) names.add(d.deliveredBy);
      if (d.receivedBy) names.add(d.receivedBy);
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

  const summary = useMemo(() => {
    const todayIds = new Set(
      allGroups
        .filter((g) => g.entryDate === todayStr || g.latestDeliveryDate === todayStr)
        .map((g) => g.groupKey)
    );
    const todayDelivered = reportDeliveries.filter(
      (d) => d.deliveryStatus === 'Delivered' && d.deliveryDate === todayStr
    ).length;
    const deliveredItems = periodGroups.flatMap((g) => g.deliveredItems);
    const pendingItems = periodGroups.reduce((s, g) => s + g.pendingItems.length, 0);
    return {
      todayIdsCount: todayIds.size,
      todayDelivered,
      periodTotalIds: periodGroups.length,
      periodTotalItems: periodGroups.reduce((s, g) => s + g.items.length, 0),
      pendingItems,
      deliveredItems: deliveredItems.length,
      directCount: deliveredItems.filter((d) => d.deliveryMethod === 'Direct Counter Delivery').length,
      whatsappCount: deliveredItems.filter((d) => d.deliveryMethod === 'WhatsApp Delivery').length,
    };
  }, [allGroups, periodGroups, reportDeliveries, todayStr]);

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
            (i.receivedBy || '').toLowerCase().includes(q) ||
            (i.patientName || '').toLowerCase().includes(q) ||
            (i.patientMobile || '').includes(q)
        )
      );
    });
  }, [periodGroups, searchTerm, statusTab, categoryFilter, methodFilter, personFilter]);

  const historyAuditTrail = useMemo(() => {
    if (!historyGroup) return [];
    return auditLogs.filter(
      (l) => l.recordId.toLowerCase() === historyGroup.reportId.toLowerCase()
    );
  }, [historyGroup, auditLogs]);

  const toggleCategory = (cat: ReportCategory) => {
    if (deliveredCatsForTypedId.has(cat) || cancelledCatsForTypedId.has(cat)) return;
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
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

  const handleDirectOrBulkDeliverSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const safeReportId = sanitizeId(reportIdInput);

    if (!deliveryDate) {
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

    const categoriesToDeliver = selectedCategories.filter(
      (c) => !deliveredCatsForTypedId.has(c) && !cancelledCatsForTypedId.has(c)
    );
    if (categoriesToDeliver.length === 0) {
      onToast(
        'error',
        lang === 'bn'
          ? 'কমপক্ষে একটি রিপোর্ট ক্যাটাগরি নির্বাচন করুন।'
          : 'Please select at least one report category to deliver.'
      );
      return;
    }

    if (deliveredBy.trim().length < 2 || deliveryTime.trim().length < 3) {
      onToast(
        'error',
        lang === 'bn'
          ? 'ডেলিভারিকারীর নাম (কমপক্ষে ২ অক্ষর) ও ডেলিভারির সময় আবশ্যক।'
          : 'Delivered By name (min 2 chars) and Delivery Time are required.'
      );
      return;
    }

    if (
      deliveryMethod === 'WhatsApp Delivery' &&
      (!whatsappRecipient.trim() || !isValidBdPhone(whatsappRecipient))
    ) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    const existingDocIdsByCategory: Partial<Record<ReportCategory, string>> = {};
    if (typedGroup) {
      for (const item of typedGroup.items) {
        existingDocIdsByCategory[item.reportCategory] = getReportDocKey(item);
      }
    }

    setSaving(true);
    try {
      const safeDeliveredBy = deliveredBy.trim();
      const safeReceivedBy = receivedBy.trim();
      const safeWhatsapp = whatsappRecipient.trim();
      const safeWaStatus: WhatsappConfirmStatus =
        deliveryMethod === 'WhatsApp Delivery' ? whatsappConfirmationStatus : 'Not Applicable';

      if (demoMode) {
        setDemoStore((prev) => {
          const nextDeliveries = [...prev.reportDeliveries];
          const nextEntries = [...prev.reportEntries];

          for (const cat of categoriesToDeliver) {
            const docId = sanitizeId(
              existingDocIdsByCategory[cat] || `${safeReportId}__${sanitizeId(cat)}`
            );
            const catLabel = getReportCategoryLabel(cat, 'bn');
            const dIdx = nextDeliveries.findIndex((d) => getReportDocKey(d) === docId);
            if (dIdx >= 0) {
              nextDeliveries[dIdx] = {
                ...nextDeliveries[dIdx],
                deliveryDate,
                deliveryTime,
                deliveredBy: safeDeliveredBy,
                ...(safeReceivedBy ? { receivedBy: safeReceivedBy } : {}),
                deliveryMethod,
                whatsappRecipient: safeWhatsapp,
                whatsappConfirmationStatus: safeWaStatus,
                deliveryStatus: 'Delivered',
                notes: notes.trim(),
              };
            } else {
              nextDeliveries.unshift({
                docId,
                deliveryId: generateRecordId('DEL'),
                deliveryDate,
                deliveryTime,
                reportId: safeReportId,
                patientId: 'WALKIN',
                patientName: '-',
                patientMobile: '',
                reportCategory: cat,
                reportType: catLabel,
                receivedBy: safeReceivedBy,
                deliveredBy: safeDeliveredBy,
                deliveryMethod,
                whatsappRecipient: safeWhatsapp,
                whatsappConfirmationStatus: safeWaStatus,
                deliveryStatus: 'Delivered',
                notes: notes.trim(),
                isDeleted: false,
                createdBy: 'demo',
                updatedBy: 'demo',
              });
            }

            const eIdx = nextEntries.findIndex((r) => getReportDocKey(r) === docId);
            if (eIdx >= 0) {
              nextEntries[eIdx] = {
                ...nextEntries[eIdx],
                currentStatus: 'Delivered',
                deliveredBy: safeDeliveredBy,
                ...(safeReceivedBy ? { receivedBy: safeReceivedBy } : {}),
                remarks: notes.trim(),
              };
            } else {
              nextEntries.unshift({
                docId,
                entryId: generateRecordId('ENT'),
                date: deliveryDate,
                reportId: safeReportId,
                patientId: 'WALKIN',
                patientName: '-',
                patientMobile: '',
                reportCategory: cat,
                reportType: catLabel,
                receivedBy: safeReceivedBy,
                deliveredBy: safeDeliveredBy,
                currentStatus: 'Delivered',
                remarks: notes.trim(),
                isDeleted: false,
                createdBy: 'demo',
                updatedBy: 'demo',
              });
            }
          }

          return {
            ...prev,
            reportDeliveries: nextDeliveries,
            reportEntries: nextEntries,
          };
        });
      } else {
        await quickCreateAndDeliverBatchSafe(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            date: deliveryDate,
            reportId: safeReportId,
            categories: categoriesToDeliver,
            existingDocIdsByCategory,
            deliveryTime,
            deliveredBy: safeDeliveredBy,
            receivedBy: safeReceivedBy,
            deliveryMethod,
            whatsappRecipient: safeWhatsapp,
            whatsappConfirmationStatus: safeWaStatus,
            notes: notes.trim(),
          }
        );
        await refreshAll();
      }

      onToast(
        'success',
        lang === 'bn'
          ? `আইডি ${safeReportId}-এর ${categoriesToDeliver.length}টি রিপোর্ট এক সাথে ডেলিভারি সম্পন্ন হয়েছে।`
          : `${categoriesToDeliver.length} report(s) under ${safeReportId} delivered together.`
      );
      setReportIdInput('');
      setSelectedCategories([]);
      setReceivedBy('');
      setNotes('');
      setShowDeliverForm(false);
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
    setShowDeliverForm(false);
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
      if (
        editDeliveryForm.deliveryStatus === 'Cancelled' &&
        editingDelivery.deliveryStatus !== 'Cancelled'
      ) {
        const ok = await confirm({
          title: lang === 'bn' ? 'ডেলিভারি বাতিলের সতর্কতা' : 'Confirm Cancel Delivery',
          message:
            lang === 'bn'
              ? `আপনি কি রিপোর্ট আইডি "${editingDelivery.reportId}"-এর ডেলিভারি বাতিল (Cancelled) করতে চান?`
              : `Are you sure you want to cancel delivery for report "${editingDelivery.reportId}"?`,
          confirmText: lang === 'bn' ? 'হ্যাঁ, বাতিল করুন' : 'Yes, Cancel',
          cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
          variant: 'danger',
        });
        if (!ok) return;
      }
      const docKey = getReportDocKey(editingDelivery);
      const updates = {
        patientName: editDeliveryForm.patientName.trim() || '-',
        patientMobile: editDeliveryForm.patientMobile.trim(),
        reportCategory: editDeliveryForm.reportCategory,
        reportType:
          editDeliveryForm.reportType.trim() ||
          getReportCategoryLabel(editDeliveryForm.reportCategory, 'bn'),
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
    const ok = await confirm({
      title: lang === 'bn' ? 'সতর্কতা! রিপোর্ট ডেলিভারি আর্কাইভ করবেন?' : 'Warning! Archive Report Delivery?',
      message:
        lang === 'bn'
          ? `রিপোর্ট আইডি "${item.reportId}" (${getReportCategoryLabel(item.reportCategory, lang)}) আর্কাইভ করতে চান?`
          : `Are you sure you want to archive report delivery "${item.reportId}" (${getReportCategoryLabel(item.reportCategory, lang)})?`,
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
        { header: 'Date', value: (g) => (g.entryDate ? formatDisplayDate(g.entryDate) : '-') },
        { header: 'Report ID', value: (g) => g.reportId },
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
        { header: 'Delivered By (কে দিল)', value: (g) => g.deliveredByNames.join(', ') || '-' },
        { header: 'Received By (কে নিল)', value: (g) => g.receivedByNames.join(', ') || '-' },
        {
          header: 'Delivery Date/Time',
          value: (g) =>
            g.latestDeliveryDate
              ? formatDisplayDateTime(g.latestDeliveryDate, g.latestDeliveryTime, ' ')
              : '-',
        },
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

  const validSelectedCount = selectedCategories.filter(
    (c) => !deliveredCatsForTypedId.has(c) && !cancelledCatsForTypedId.has(c)
  ).length;

  return (
    <div className="space-y-5">
      {/* Compact 4-Card Summary KPI Strip (matching Report Entry Register) */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'আজকের ডেলিভারি আইডি' : "Today's IDs"}
          </p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">
            {summary.todayIdsCount}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              ({summary.todayDelivered} {lang === 'bn' ? 'টি ডেলিভারি' : 'delivered'})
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
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">
            {summary.deliveredItems}
            <span className="text-[11px] font-normal text-slate-500 ml-1.5">
              ({summary.directCount}C · {summary.whatsappCount}W)
            </span>
          </p>
        </div>
      </div>

      {/* Filters & Toolbar (matching Report Entry Register) */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Pending', 'Delivered', 'Cancelled'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusTab(tab)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    statusTab === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab === 'ALL'
                    ? t.common.all
                    : tab === 'Pending'
                    ? lang === 'bn'
                      ? 'ডেলিভারি বাকি'
                      : 'Pending'
                    : t.statuses[tab]}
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
            <button
              type="button"
              onClick={() => openQuickDeliverForm()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-semibold rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {lang === 'bn' ? 'নতুন ডেলিভারি' : 'New Delivery'}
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
                  ? 'রিপোর্ট আইডি, ক্যাটাগরি বা ডেলিভারিকারীর নাম...'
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
      {exactReportGroupMatch &&
        exactReportGroupMatch.pendingItems.length === 0 &&
        exactReportGroupMatch.deliveredItems.length > 0 &&
        statusTab !== 'Delivered' &&
        statusTab !== 'ALL' && (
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

      {/* Unified Quick Report Delivery Form (mirrors Report Entry Register) */}
      {showDeliverForm && (
        <form
          onSubmit={handleDirectOrBulkDeliverSubmit}
          className="no-print bg-white border border-[#F26722]/40 rounded-xl p-5 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'bn'
                  ? 'দ্রুত রিপোর্ট ডেলিভারি (তারিখ, আইডি ও ক্যাটাগরি)'
                  : 'Quick Report Delivery (Date, ID & Categories)'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'bn'
                  ? 'একই রিপোর্ট আইডির অধীনে থাকা সব ক্যাটাগরি একসাথে সিলেক্ট করে এক ক্লিকে ডেলিভারি দিন। নতুন আইডি হলে স্বয়ংক্রিয়ভাবে রিপোর্ট এন্ট্রিতেও যুক্ত হবে।'
                  : 'Select one or multiple categories under one Report ID and deliver together. Syncs automatically with Report Entry Register.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeliverForm(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              {t.common.cancel}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'তারিখ *' : 'Date *'}
              </label>
              <DateInput
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'রিপোর্ট আইডি (প্রদত্ত আইডি) *' : 'Report ID (Given ID) *'}
              </label>
              <input
                type="text"
                value={reportIdInput}
                onChange={(e) => handleReportIdChange(e.target.value)}
                placeholder={lang === 'bn' ? 'যেমন: 1025 বা LB-204' : 'e.g. 1025 or LB-204'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono font-semibold"
                autoFocus
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির সময় *' : 'Delivery Time *'}
              </label>
              <input
                type="text"
                value={deliveryTime}
                onChange={(e) => setDeliveryTime(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'কে দিল (ডেলিভারিকারী) *' : 'Delivered By *'}
              </label>
              <input
                type="text"
                list="delivery-staff-list"
                value={deliveredBy}
                onChange={(e) => setDeliveredBy(e.target.value)}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'কে নিল (গ্রহণকারী)' : 'Received By'}
              </label>
              <input
                type="text"
                list="report-receiver-list"
                value={receivedBy}
                onChange={(e) => setReceivedBy(e.target.value)}
                placeholder={lang === 'bn' ? 'রোগী নিজে / আত্মীয় / নাম' : 'Patient / relative / name'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-medium"
              />
              <datalist id="report-receiver-list">
                <option value={lang === 'bn' ? 'রোগী নিজে' : 'Self (Patient)'} />
                <option value={lang === 'bn' ? 'পরিবারের সদস্য' : 'Family Member'} />
                {staff.map((s) => (
                  <option key={s.staffId} value={s.name} />
                ))}
              </datalist>
            </div>
          </div>

          {typedGroup && (
            <div className="p-3 rounded-lg bg-[#FFF8EB] border border-[#F7941D]/40 text-xs text-[#7A2B06] flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#D97706]" />
              <div>
                <p className="font-semibold">
                  {lang === 'bn'
                    ? `আইডি "${typedGroup.reportId}" এন্ট্রি রেজিস্টারে পাওয়া গেছে:`
                    : `ID "${typedGroup.reportId}" found in register:`}
                </p>
                <p className="mt-0.5">
                  {typedGroup.pendingItems.length > 0 && (
                    <span>
                      {lang === 'bn' ? 'ডেলিভারি বাকি: ' : 'Pending: '}
                      <strong>
                        {typedGroup.pendingItems
                          .map((i) => getReportCategoryLabel(i.reportCategory, lang))
                          .join(', ')}
                      </strong>
                    </span>
                  )}
                  {typedGroup.pendingItems.length > 0 && typedGroup.deliveredItems.length > 0 && ' · '}
                  {typedGroup.deliveredItems.length > 0 && (
                    <span>
                      {lang === 'bn' ? 'আগে ডেলিভারি হয়েছে: ' : 'Already delivered: '}
                      <strong>
                        {typedGroup.deliveredItems
                          .map(
                            (i) =>
                              `${getReportCategoryLabel(i.reportCategory, lang)} (${i.deliveredBy || '-'})`
                          )
                          .join(', ')}
                      </strong>
                    </span>
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Multi-select Report Categories Grid (exact same feel as Report Entry Register!) */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="block text-xs font-semibold text-slate-700">
                {lang === 'bn'
                  ? 'রিপোর্ট ক্যাটাগরি নির্বাচন করুন (একসাথে ডেলিভারি হবে) *'
                  : 'Select Report Categories to Deliver Together *'}
              </label>
              <div className="flex items-center gap-3 text-xs">
                {typedGroup && typedGroup.pendingItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCategories(typedGroup.pendingItems.map((i) => i.reportCategory))
                    }
                    className="text-[#F26722] font-semibold hover:underline"
                  >
                    {lang === 'bn' ? 'সব বাকি সিলেক্ট' : 'Select All Pending'}
                  </button>
                )}
                {selectedCategories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedCategories([])}
                    className="text-slate-500 hover:underline"
                  >
                    {lang === 'bn' ? 'মুছুন' : 'Clear'}
                  </button>
                )}
                <span className="font-semibold text-[#047857]">
                  {lang === 'bn'
                    ? `নির্বাচিত: ${validSelectedCount} টি`
                    : `Selected: ${validSelectedCount}`}
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {CATEGORIES.map((cat) => {
                const alreadyDelivered = deliveredCatsForTypedId.has(cat);
                const isCancelled = cancelledCatsForTypedId.has(cat);
                const isPendingExisting = pendingCatsForTypedId.has(cat);
                const isSelected = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    disabled={alreadyDelivered || isCancelled}
                    onClick={() => toggleCategory(cat)}
                    className={`flex items-center justify-between gap-1.5 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all text-left ${
                      alreadyDelivered
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 cursor-not-allowed opacity-85'
                        : isCancelled
                        ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed line-through'
                        : isSelected
                        ? 'bg-[#FFF0E6] border-[#F26722] text-[#9A3406] ring-1 ring-[#F26722]/40'
                        : isPendingExisting
                        ? 'bg-amber-50 border-amber-300 text-amber-900 hover:border-[#F26722]'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-[#F26722]/50 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{getReportCategoryLabel(cat, lang)}</span>
                    {alreadyDelivered ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                    ) : isSelected ? (
                      <Check className="w-3.5 h-3.5 shrink-0 text-[#F26722]" />
                    ) : isPendingExisting ? (
                      <Clock className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Delivery Method + Optional Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-1">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারি মাধ্যম *' : 'Delivery Method *'}
              </label>
              <select
                value={deliveryMethod}
                onChange={(e) => {
                  const m = e.target.value as DeliveryMethod;
                  setDeliveryMethod(m);
                  setWhatsappConfirmationStatus(
                    m === 'WhatsApp Delivery' ? 'Pending External Confirmation' : 'Not Applicable'
                  );
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Direct Counter Delivery">Direct Counter Delivery</option>
                <option value="WhatsApp Delivery">WhatsApp Delivery</option>
              </select>
            </div>

            {deliveryMethod === 'WhatsApp Delivery' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'হোয়াটসঅ্যাপ প্রাপক নম্বর *' : 'WhatsApp Recipient Number *'}
                  </label>
                  <input
                    type="text"
                    value={whatsappRecipient}
                    onChange={(e) => setWhatsappRecipient(e.target.value)}
                    placeholder="01XXXXXXXXX"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'হোয়াটসঅ্যাপ নিশ্চিতকরণ অবস্থা' : 'WhatsApp Confirmation'}
                  </label>
                  <select
                    value={whatsappConfirmationStatus}
                    onChange={(e) =>
                      setWhatsappConfirmationStatus(e.target.value as WhatsappConfirmStatus)
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Pending External Confirmation">Pending External Confirmation</option>
                    <option value="Confirmed by Staff">Confirmed by Staff (Manual Verification)</option>
                  </select>
                </div>
              </>
            )}

            <div className={deliveryMethod === 'WhatsApp Delivery' ? 'sm:col-span-2 lg:col-span-3' : 'lg:col-span-2'}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t.common.notes}
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={lang === 'bn' ? 'ঐচ্ছিক মন্তব্য...' : 'Optional remarks...'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {deliveryMethod === 'WhatsApp Delivery' && (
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
                    sanitizeId(reportIdInput) || reportIdInput,
                    selectedCategories.filter(
                      (c) => !deliveredCatsForTypedId.has(c) && !cancelledCatsForTypedId.has(c)
                    )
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
              onClick={() => setShowDeliverForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || validSelectedCount === 0}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-[#047857] hover:bg-[#065f46] disabled:bg-slate-400 text-white rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              {saving
                ? t.common.loading
                : validSelectedCount > 1
                ? lang === 'bn'
                  ? `সব এক সাথে ডেলিভারি দিন (${validSelectedCount}টি)`
                  : `Deliver All Together (${validSelectedCount})`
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
                {lang === 'bn' ? 'কে দিল (ডেলিভারিকারী)' : 'Delivered By'}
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
                {lang === 'bn' ? 'কে নিল (গ্রহণকারী)' : 'Received By'}
              </label>
              <input
                type="text"
                list="report-receiver-list"
                value={editDeliveryForm.receivedBy}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, receivedBy: e.target.value })}
                placeholder={lang === 'bn' ? 'রোগী নিজে / আত্মীয় / নাম' : 'Patient / relative / name'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ডেলিভারির তারিখ' : 'Delivery Date'}
              </label>
              <DateInput
                value={editDeliveryForm.deliveryDate}
                onChange={(e) => setEditDeliveryForm({ ...editDeliveryForm, deliveryDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                  onClick={() => openQuickDeliverForm(historyGroup)}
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
                  <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'কে দিল' : 'Delivered By'}</th>
                  <th className="py-2 px-3 font-semibold">{lang === 'bn' ? 'কে নিল' : 'Received By'}</th>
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
                      <td className="py-2 px-3 font-medium text-slate-900">
                        {item.receivedBy || '-'}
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

      {/* A4 Printable Register OR Unified Report-Entry-Style Table */}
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
                  <th className="py-2 px-2">{lang === 'bn' ? 'কে দিল' : 'Delivered By'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'কে নিল' : 'Received By'}</th>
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
                    <td className="py-1.5 px-2 font-medium">{g.receivedByNames.join(', ') || '-'}</td>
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
                  <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রিপোর্ট আইডি' : 'Report ID'}</th>
                  <th className="py-3 px-4 font-semibold">
                    {lang === 'bn'
                      ? 'কী কী রিপোর্ট এসেছে / ডেলিভারি হয়েছে (ক্যাটাগরি)'
                      : 'Categories (Arrived / Delivered)'}
                  </th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
                  <th className="py-3 px-4 font-semibold">
                    {lang === 'bn' ? 'কে দিল, কে নিল ও মাধ্যম' : 'Delivered / Received & Method'}
                  </th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredGroups.map((group) => (
                  <tr key={group.groupKey} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-4 tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {group.entryDate ? formatDisplayDate(group.entryDate) : '-'}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className="font-mono text-sm font-bold text-[#F26722]">
                        {group.reportId}
                      </span>
                      <p className="text-[11px] text-slate-400">
                        {group.items.length} {lang === 'bn' ? 'টি রিপোর্ট' : 'items'}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {group.items.map((item) => {
                          const docKey = getReportDocKey(item);
                          const isDeliv = item.deliveryStatus === 'Delivered';
                          const isCanc = item.deliveryStatus === 'Cancelled';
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
                              {isSuperAdmin && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditDelivery(item)}
                                    className="p-0.5 rounded hover:bg-black/5 text-slate-500"
                                    title={t.common.edit}
                                  >
                                    <Edit2 className="w-3 h-3" />
                                  </button>
                                  {confirmArchiveKey === docKey ? (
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
                                  )}
                                </>
                              )}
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
                          {group.deliveredItems.length}/{group.items.length}{' '}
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
                    <td className="py-3 px-4 text-xs">
                      {group.deliveredByNames.length > 0 || group.receivedByNames.length > 0 ? (
                        <div className="space-y-0.5">
                          <p className="text-slate-900">
                            <span className="text-slate-500 font-medium">
                              {lang === 'bn' ? 'দিল: ' : 'By: '}
                            </span>
                            <span className="font-semibold">
                              {group.deliveredByNames.join(', ') || '-'}
                            </span>
                          </p>
                          <p className="text-slate-900">
                            <span className="text-slate-500 font-medium">
                              {lang === 'bn' ? 'নিল: ' : 'To: '}
                            </span>
                            <span className="font-semibold">
                              {group.receivedByNames.join(', ') || '-'}
                            </span>
                          </p>
                          {group.methods.length > 0 && (
                            <p className="text-slate-600">{group.methods.join(', ')}</p>
                          )}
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
                        {group.pendingItems.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => openQuickDeliverForm(group)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {group.pendingItems.length > 1
                              ? lang === 'bn'
                                ? `সব ডেলিভারি দিন (${group.pendingItems.length})`
                                : `Deliver All (${group.pendingItems.length})`
                              : lang === 'bn'
                              ? 'ডেলিভারি দিন'
                              : 'Deliver'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openQuickDeliverForm(group)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-xs font-medium"
                            title={lang === 'bn' ? 'এই আইডিতে আরও রিপোর্ট ডেলিভারি করুন' : 'Deliver another category'}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {lang === 'bn' ? 'ক্যাটাগরি' : 'Add'}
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
