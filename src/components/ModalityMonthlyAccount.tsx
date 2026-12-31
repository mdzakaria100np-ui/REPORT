import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit2,
  FileDown,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  Search,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { DailyModalityAccount, MonthlyAccountClosure } from '../types/hospital';
import {
  saveModalityAccountEntry,
  setMonthlyClosureStatus,
  softArchiveModalityEntry,
} from '../services/firestoreService';
import {
  formatBDT,
  formatDisplayDate,
  generateRecordId,
  getClosureDocId,
  getDhakaDateString,
  getDhakaYearMonth,
  getMonthName,
  roundMoney,
} from '../utils/timezone';
import { exportAccountStatementExcel } from '../utils/exportUtils';
import { PrintReportLayout } from './PrintReportLayout';
import { DateInput } from './DateInput';

interface ModalityMonthlyAccountProps {
  accountType: 'ultrasound' | 'ecg';
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function ModalityMonthlyAccount({ accountType, onToast }: ModalityMonthlyAccountProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();
  const { ultrasoundAccounts, ecgAccounts, monthlyClosures, tests, refreshAll, setDemoStore } =
    useHospitalData();
  const t = TRANSLATIONS[lang];

  const { year: curYear, month: curMonth } = getDhakaYearMonth();
  const [selectedYear, setSelectedYear] = useState(curYear);
  const [selectedMonth, setSelectedMonth] = useState(curMonth);
  const [dateFilter, setDateFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [printPreview, setPrintPreview] = useState(false);
  const [editing, setEditing] = useState<DailyModalityAccount | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingLock, setTogglingLock] = useState(false);

  const records = accountType === 'ultrasound' ? ultrasoundAccounts : ecgAccounts;
  const closureDocId = getClosureDocId(accountType, selectedYear, selectedMonth);
  const closure = monthlyClosures.find((c) => c.closureId === closureDocId) || null;
  const isLocked = closure?.status === 'locked';
  const canEditPeriod = isSuperAdmin || !isLocked;

  const [inChargeInput, setInChargeInput] = useState(
    closure?.inChargeName || settings?.inChargeDefaultName || 'Department In-Charge'
  );
  const [preparedByInput, setPreparedByInput] = useState(
    closure?.preparedBy || userAccount?.fullName || ''
  );

  useEffect(() => {
    setInChargeInput(
      closure?.inChargeName || settings?.inChargeDefaultName || 'Department In-Charge'
    );
    setPreparedByInput(closure?.preparedBy || userAccount?.fullName || '');
  }, [closure?.closureId, closure?.inChargeName, closure?.preparedBy, settings?.inChargeDefaultName, userAccount?.fullName]);

  const [form, setForm] = useState({
    entryId: '',
    date: getDhakaDateString(),
    quantity: '1',
    originalAmount: '',
    discount: '0',
    notes: '',
  });

  const modalityTests = useMemo(() => {
    const targetCat = accountType === 'ultrasound' ? 'Ultrasound' : 'ECG';
    return tests.filter((tst) => tst.status === 'Active' && tst.category === targetCat);
  }, [tests, accountType]);

  // All non-deleted entries for the selected month (or filtered date), sorted chronologically
  const monthFullRecords = useMemo(() => {
    return [...records]
      .filter((r) => {
        if (dateFilter) return r.date === dateFilter;
        return r.year === selectedYear && r.month === selectedMonth;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.entryId.localeCompare(b.entryId));
  }, [records, selectedYear, selectedMonth, dateFilter]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return monthFullRecords;
    return monthFullRecords.filter(
      (r) =>
        r.date.includes(q) ||
        r.entryId.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
    );
  }, [monthFullRecords, searchTerm]);

  // Automatic Monthly Totals across the selected month/filter (using full period records for accuracy)
  const summary = useMemo(() => {
    const totals = monthFullRecords.reduce(
      (acc, r) => {
        acc.qty += r.quantity;
        acc.original = roundMoney(acc.original + r.originalAmount);
        acc.discount = roundMoney(acc.discount + r.discount);
        acc.net = roundMoney(acc.net + r.netTotal);
        acc.days.add(r.date);
        return acc;
      },
      { qty: 0, original: 0, discount: 0, net: 0, days: new Set<string>() }
    );
    const discountRate =
      totals.original > 0 ? Math.round((totals.discount / totals.original) * 1000) / 10 : 0;
    return {
      qty: totals.qty,
      original: totals.original,
      discount: totals.discount,
      net: totals.net,
      activeDays: totals.days.size,
      discountRate,
    };
  }, [monthFullRecords]);

  // Check if form.date targets a locked month
  const formDateLockInfo = useMemo(() => {
    if (!form.date || form.date.length !== 10) return { locked: false, monthLabel: '' };
    const [y, m] = form.date.split('-').map(Number);
    if (!y || !m) return { locked: false, monthLabel: '' };
    const targetClosureId = getClosureDocId(accountType, y, m);
    const targetClosure = monthlyClosures.find((c) => c.closureId === targetClosureId);
    return {
      locked: targetClosure?.status === 'locked',
      monthLabel: `${getMonthName(m, lang)} ${y}`,
    };
  }, [form.date, accountType, monthlyClosures, lang]);

  // Warn when creating/editing an entry on a date that already has logged records
  const sameDateExisting = useMemo(() => {
    if (!form.date) return [];
    return records.filter((r) => r.date === form.date && r.entryId !== editing?.entryId);
  }, [records, form.date, editing?.entryId]);

  const shiftMonth = (delta: number) => {
    let nextMonth = selectedMonth + delta;
    let nextYear = selectedYear;
    if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    } else if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    }
    setSelectedYear(nextYear);
    setSelectedMonth(nextMonth);
    setDateFilter('');
  };

  const openNew = () => {
    if (!canEditPeriod) {
      onToast(
        'error',
        lang === 'bn'
          ? 'এই মাসের হিসাব চূড়ান্ত ও লক করা আছে। শুধুমাত্র সুপার অ্যাডমিন পরিবর্তন করতে পারবেন।'
          : 'This monthly record is finalized and locked. Only Super Admin can modify it.'
      );
      return;
    }
    setEditing(null);
    const todayStr = getDhakaDateString();
    const defaultDate =
      selectedYear === curYear && selectedMonth === curMonth
        ? todayStr
        : `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
    setForm({
      entryId: generateRecordId(accountType === 'ultrasound' ? 'US' : 'ECG'),
      date: defaultDate,
      quantity: '1',
      originalAmount: '',
      discount: '0',
      notes: '',
    });
    setShowForm(true);
  };

  const openEdit = (item: DailyModalityAccount) => {
    if (!canEditPeriod) {
      onToast(
        'error',
        lang === 'bn'
          ? 'চূড়ান্তকৃত মাসিক হিসাব অননুমোদিত ব্যবহারকারী পরিবর্তন করতে পারবেন না।'
          : 'Finalized monthly records cannot be changed by unauthorized users.'
      );
      return;
    }
    setEditing(item);
    setForm({
      entryId: item.entryId,
      date: item.date,
      quantity: String(item.quantity),
      originalAmount: String(item.originalAmount),
      discount: String(item.discount),
      notes: item.notes,
    });
    setShowForm(true);
  };

  const liveNetTotal = roundMoney(
    Math.max(0, (Number(form.originalAmount) || 0) - (Number(form.discount) || 0))
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const qty = Number(form.quantity);
    const orig = Number(form.originalAmount);
    const disc = Number(form.discount);

    if (
      !form.date ||
      Number.isNaN(qty) ||
      qty < 0 ||
      Number.isNaN(orig) ||
      orig < 0 ||
      Number.isNaN(disc) ||
      disc < 0
    ) {
      onToast('error', t.common.invalidAmount);
      return;
    }
    if (disc > orig) {
      onToast('error', t.common.discountExceedsPrice);
      return;
    }
    if ((formDateLockInfo.locked || (editing && isLocked)) && !isSuperAdmin) {
      onToast(
        'error',
        lang === 'bn'
          ? 'চূড়ান্তকৃত মাসের হিসাব পরিবর্তন বা সংরক্ষণ করার অনুমতি নেই।'
          : 'Finalized monthly records cannot be modified by non-admin users.'
      );
      return;
    }

    setSaving(true);
    try {
      const [y, m] = form.date.split('-').map(Number);
      if (demoMode) {
        const rec: DailyModalityAccount = {
          entryId: form.entryId,
          date: form.date,
          year: y,
          month: m,
          closureDocId: getClosureDocId(accountType, y, m),
          quantity: Math.trunc(qty),
          originalAmount: roundMoney(orig),
          discount: roundMoney(disc),
          netTotal: roundMoney(orig - disc),
          notes: form.notes.trim(),
          isDeleted: false,
          createdBy: editing?.createdBy || 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          [accountType === 'ultrasound' ? 'ultrasoundAccounts' : 'ecgAccounts']: editing
            ? (accountType === 'ultrasound' ? prev.ultrasoundAccounts : prev.ecgAccounts).map((x) =>
                x.entryId === rec.entryId ? rec : x
              )
            : [rec, ...(accountType === 'ultrasound' ? prev.ultrasoundAccounts : prev.ecgAccounts)],
        }));
      } else {
        await saveModalityAccountEntry(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          accountType,
          {
            entryId: form.entryId,
            date: form.date,
            quantity: Math.trunc(qty),
            originalAmount: roundMoney(orig),
            discount: roundMoney(disc),
            notes: form.notes.trim(),
          },
          Boolean(editing),
          editing,
          isSuperAdmin
        );
        await refreshAll();
      }
      if (y !== selectedYear || m !== selectedMonth) {
        setSelectedYear(y);
        setSelectedMonth(m);
        setDateFilter('');
      }
      onToast('success', editing ? t.common.updatedSuccess : t.common.savedSuccess);
      setShowForm(false);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveEntry = async (item: DailyModalityAccount) => {
    if (!canEditPeriod) {
      onToast(
        'error',
        lang === 'bn'
          ? 'চূড়ান্তকৃত মাসিক হিসাব আর্কাইভ বা পরিবর্তন করা যাবে না।'
          : 'Finalized monthly records cannot be archived by unauthorized users.'
      );
      return;
    }
    const ok = await confirm({
      title: lang === 'bn' ? 'হিসাব এন্ট্রি আর্কাইভের সতর্কতা' : 'Confirm Archive Entry',
      message:
        lang === 'bn'
          ? `আপনি কি ${formatDisplayDate(item.date)} তারিখের এই এন্ট্রিটি (${item.entryId}) আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive entry ${item.entryId} dated ${formatDisplayDate(item.date)}?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, আর্কাইভ করুন' : 'Yes, Archive',
      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
      variant: 'danger',
    });
    if (!ok) {
      return;
    }
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          [accountType === 'ultrasound' ? 'ultrasoundAccounts' : 'ecgAccounts']: (accountType ===
          'ultrasound'
            ? prev.ultrasoundAccounts
            : prev.ecgAccounts
          ).filter((x) => x.entryId !== item.entryId),
        }));
      } else {
        await softArchiveModalityEntry(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          accountType,
          item,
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

  const handleToggleLock = async () => {
    if (!isSuperAdmin) return;
    setTogglingLock(true);
    try {
      const nextStatus: 'open' | 'locked' = isLocked ? 'open' : 'locked';
      if (demoMode) {
        const nextClosure: MonthlyAccountClosure = {
          closureId: closureDocId,
          accountType,
          year: selectedYear,
          month: selectedMonth,
          status: nextStatus,
          preparedBy: preparedByInput.trim() || userAccount?.fullName || 'Super Admin',
          inChargeName: inChargeInput.trim() || 'Department In-Charge',
          approvedBy: nextStatus === 'locked' ? userAccount?.fullName || 'Super Admin' : '',
          approvedDate: nextStatus === 'locked' ? getDhakaDateString() : '',
          totalQuantity: summary.qty,
          totalOriginalAmount: summary.original,
          totalDiscount: summary.discount,
          totalNetAmount: summary.net,
          createdBy: closure?.createdBy || 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => {
          const exists = prev.monthlyClosures.some((c) => c.closureId === closureDocId);
          return {
            ...prev,
            monthlyClosures: exists
              ? prev.monthlyClosures.map((c) => (c.closureId === closureDocId ? nextClosure : c))
              : [...prev.monthlyClosures, nextClosure],
          };
        });
      } else {
        await setMonthlyClosureStatus(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            accountType,
            year: selectedYear,
            month: selectedMonth,
            status: nextStatus,
            preparedBy: preparedByInput.trim() || userAccount!.fullName,
            inChargeName: inChargeInput.trim() || 'Department In-Charge',
            totalQuantity: summary.qty,
            totalOriginalAmount: summary.original,
            totalDiscount: summary.discount,
            totalNetAmount: summary.net,
          },
          closure
        );
        await refreshAll();
      }
      onToast(
        'success',
        isLocked
          ? lang === 'bn'
            ? 'মাসিক হিসাব পুনরায় খোলা হয়েছে (সংশোধনযোগ্য)'
            : 'Monthly account reopened for authorized edits'
          : lang === 'bn'
          ? 'মাসিক হিসাব অনুমোদিত ও স্থায়ীভাবে লক করা হয়েছে'
          : 'Monthly account finalized & locked'
      );
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setTogglingLock(false);
    }
  };

  const statementTitleEn =
    accountType === 'ultrasound' ? 'ULTRASOUND MONTHLY STATEMENT' : 'ECG MONTHLY STATEMENT';
  const statementTitleBn =
    accountType === 'ultrasound'
      ? 'আল্ট্রাসাউন্ড মাসিক হিসাব বিবরণী'
      : 'ইসিজি (ECG) মাসিক হিসাব বিবরণী';
  const periodLabel = dateFilter
    ? `${dateFilter} (${getMonthName(selectedMonth, lang)} ${selectedYear})`
    : `${getMonthName(selectedMonth, lang)} ${selectedYear}`;

  const handleExportExcel = () => {
    exportAccountStatementExcel(
      `${accountType}-statement-${selectedYear}-${String(selectedMonth).padStart(2, '0')}`,
      accountType === 'ultrasound' ? 'Ultrasound Monthly' : 'ECG Monthly',
      {
        hospitalName: (lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn) || t.hospitalName,
        hospitalAddress:
          (lang === 'bn' ? settings?.addressBn : settings?.addressEn) || t.hospitalAddress,
        hospitalPhone: settings?.phone,
        statementTitle: lang === 'bn' ? statementTitleBn : statementTitleEn,
        periodLabel,
        statusLabel: isLocked
          ? lang === 'bn'
            ? 'অনুমোদিত ও লক করা'
            : 'Approved & Locked'
          : lang === 'bn'
          ? 'চলমান (উন্মুক্ত)'
          : 'Open',
        preparedBy: preparedByInput || '-',
        inChargeName: inChargeInput || '-',
        approvedBy: closure?.approvedBy,
        approvedDate: closure?.approvedDate ? formatDisplayDate(closure.approvedDate) : undefined,
        generatedDate: formatDisplayDate(getDhakaDateString()),
      },
      monthFullRecords,
      [
        { header: 'SL', value: (_r, idx) => idx + 1 },
        { header: 'Date', value: (r) => formatDisplayDate(r.date) },
        { header: 'Entry ID', value: (r) => r.entryId },
        { header: 'Quantity', value: (r) => r.quantity },
        { header: 'Original Amount (BDT)', value: (r) => r.originalAmount },
        { header: 'Discount (BDT)', value: (r) => r.discount },
        { header: 'Net Total (BDT)', value: (r) => r.netTotal },
        { header: 'Notes', value: (r) => r.notes || '-' },
      ],
      [
        '',
        'GRAND TOTAL',
        `${monthFullRecords.length} entries`,
        summary.qty,
        roundMoney(summary.original),
        roundMoney(summary.discount),
        roundMoney(summary.net),
        '',
      ],
      {
        preparedBy: t.common.preparedBy,
        inChargeName: t.common.inChargeName,
        inChargeSignature: t.common.inChargeSignature,
        approvedBy: lang === 'bn' ? 'অনুমোদনকারী' : 'Approved By',
      }
    );
    onToast('success', lang === 'bn' ? 'এক্সেল স্টেটমেন্ট ডাউনলোড হয়েছে।' : 'Excel statement exported.');
  };

  const handleDirectPdfExport = () => {
    if (!printPreview) {
      setPrintPreview(true);
      window.requestAnimationFrame(() => window.print());
    } else {
      window.print();
    }
  };

  const renderPrintableStatement = () => (
    <PrintReportLayout
      title={lang === 'bn' ? statementTitleBn : statementTitleEn}
      subtitle={`${periodLabel} · ${
        isLocked
          ? lang === 'bn'
            ? 'অনুমোদিত ও চূড়ান্ত'
            : 'Approved & Finalized'
          : lang === 'bn'
          ? 'চলমান খসড়া'
          : 'Open Working Ledger'
      }`}
      lang={lang}
      hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
      hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
      hospitalPhone={settings?.phone}
      preparedBy={preparedByInput}
      inChargeName={inChargeInput}
      showInChargeSignature={true}
      statementDate={closure?.approvedDate || getDhakaDateString()}
    >
      {/* Statement Summary Metadata Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 print:grid-cols-4 gap-3 mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs">
        <div>
          <p className="text-slate-500">
            {accountType === 'ultrasound'
              ? lang === 'bn'
                ? 'মোট আল্ট্রাসাউন্ড'
                : 'Total Ultrasounds'
              : lang === 'bn'
              ? 'মোট ইসিজি'
              : 'Total ECGs'}
          </p>
          <p className="font-bold text-slate-900 tabular-nums text-sm mt-0.5">{summary.qty}</p>
        </div>
        <div>
          <p className="text-slate-500">{lang === 'bn' ? 'মোট মূল টাকা' : 'Total Original'}</p>
          <p className="font-bold text-slate-900 tabular-nums text-sm mt-0.5">
            {formatBDT(summary.original, lang)}
          </p>
        </div>
        <div>
          <p className="text-slate-500">{lang === 'bn' ? 'মোট ছাড়' : 'Total Discount'}</p>
          <p className="font-bold text-amber-800 tabular-nums text-sm mt-0.5">
            {formatBDT(summary.discount, lang)}
          </p>
        </div>
        <div>
          <p className="text-slate-500">{lang === 'bn' ? 'নিট প্রদেয়' : 'Net Payable'}</p>
          <p className="font-bold text-[#B45309] tabular-nums text-sm mt-0.5">
            {formatBDT(summary.net, lang)}
          </p>
        </div>
      </div>

      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b-2 border-slate-800">
            <th className="py-2 px-2 w-10">#</th>
            <th className="py-2 px-2">{t.common.date}</th>
            <th className="py-2 px-2">Entry ID</th>
            <th className="py-2 px-2 text-right">{lang === 'bn' ? 'সংখ্যা' : 'Quantity'}</th>
            <th className="py-2 px-2 text-right">{lang === 'bn' ? 'মূল টাকা' : 'Original Amount'}</th>
            <th className="py-2 px-2 text-right">{lang === 'bn' ? 'ছাড়' : 'Discount'}</th>
            <th className="py-2 px-2 text-right">{lang === 'bn' ? 'নিট মোট' : 'Net Total'}</th>
            <th className="py-2 px-2">{t.common.notes}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {monthFullRecords.map((r, idx) => (
            <tr key={r.entryId}>
              <td className="py-2 px-2 tabular-nums text-slate-500">{idx + 1}</td>
              <td className="py-2 px-2 tabular-nums">{formatDisplayDate(r.date)}</td>
              <td className="py-2 px-2 font-mono text-[11.5px] text-slate-600">{r.entryId}</td>
              <td className="py-2 px-2 text-right tabular-nums">{r.quantity}</td>
              <td className="py-2 px-2 text-right tabular-nums">{formatBDT(r.originalAmount, lang)}</td>
              <td className="py-2 px-2 text-right tabular-nums">{formatBDT(r.discount, lang)}</td>
              <td className="py-2 px-2 text-right tabular-nums font-semibold">
                {formatBDT(r.netTotal, lang)}
              </td>
              <td className="py-2 px-2">{r.notes || '-'}</td>
            </tr>
          ))}
          {monthFullRecords.length === 0 && (
            <tr>
              <td colSpan={8} className="py-8 text-center text-slate-500">
                {t.common.noRecords}
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-800 font-bold bg-slate-50">
            <td colSpan={3} className="py-2.5 px-2">
              {t.common.grandTotal} ({summary.activeDays} {lang === 'bn' ? 'দিন' : 'days'})
            </td>
            <td className="py-2.5 px-2 text-right tabular-nums">{summary.qty}</td>
            <td className="py-2.5 px-2 text-right tabular-nums">{formatBDT(summary.original, lang)}</td>
            <td className="py-2.5 px-2 text-right tabular-nums">{formatBDT(summary.discount, lang)}</td>
            <td className="py-2.5 px-2 text-right tabular-nums">{formatBDT(summary.net, lang)}</td>
            <td className="py-2.5 px-2" />
          </tr>
        </tfoot>
      </table>

      {isLocked && closure?.approvedBy && (
        <p className="mt-4 text-[11.5px] text-slate-600 tabular-nums">
          {lang === 'bn' ? 'চূড়ান্ত অনুমোদন:' : 'Finalized & Locked By:'}{' '}
          <span className="font-semibold text-slate-900">{closure.approvedBy}</span> ·{' '}
          {formatDisplayDate(closure.approvedDate)}
        </p>
      )}
    </PrintReportLayout>
  );

  return (
    <div className="space-y-5">
      {/* Monthly Totals KPI Row */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {accountType === 'ultrasound'
              ? lang === 'bn'
                ? 'মোট আল্ট্রাসাউন্ড সংখ্যা'
                : 'Total Ultrasound Qty'
              : lang === 'bn'
              ? 'মোট ইসিজি সংখ্যা'
              : 'Total ECG Qty'}
          </p>
          <p className="text-2xl font-bold tabular-nums text-[#F26722] mt-1">{summary.qty}</p>
          <p className="text-[11.5px] text-slate-500 mt-1 tabular-nums">
            {summary.activeDays} {lang === 'bn' ? 'দিন' : 'days'} · {monthFullRecords.length}{' '}
            {lang === 'bn' ? 'টি এন্ট্রি' : 'entries'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'মোট মূল টাকা' : 'Total Original Amount'}
          </p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
            {formatBDT(summary.original, lang)}
          </p>
          <p className="text-[11.5px] text-slate-500 mt-1">
            {getMonthName(selectedMonth, lang)} {selectedYear}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট ছাড়' : 'Total Discount'}</p>
          <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">
            {formatBDT(summary.discount, lang)}
          </p>
          <p className="text-[11.5px] text-slate-500 mt-1 tabular-nums">
            {summary.discountRate}% {lang === 'bn' ? 'ছাড় হার' : 'discount rate'}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'নিট প্রদেয় টাকা' : 'Net Payable Amount'}
          </p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">
            {formatBDT(summary.net, lang)}
          </p>
          <p className="text-[11.5px] text-slate-500 mt-1">
            {isLocked
              ? lang === 'bn'
                ? 'অনুমোদিত ও লক করা'
                : 'Approved & Locked'
              : lang === 'bn'
              ? 'উন্মুক্ত হিসাব'
              : 'Open Ledger'}
          </p>
        </div>
      </div>

      {/* Period Filter, Search & Export Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700"
                title={lang === 'bn' ? 'পূর্ববর্তী মাস' : 'Previous month'}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div>
                <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.month}</label>
                <select
                  value={selectedMonth}
                  onChange={(e) => {
                    setSelectedMonth(Number(e.target.value));
                    setDateFilter('');
                  }}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      {getMonthName(m, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-slate-700"
                title={lang === 'bn' ? 'পরবর্তী মাস' : 'Next month'}
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.year}</label>
              <input
                type="number"
                min="2020"
                max="2100"
                value={selectedYear}
                onChange={(e) => {
                  setSelectedYear(Number(e.target.value) || curYear);
                  setDateFilter('');
                }}
                className="w-24 px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">
                {lang === 'bn' ? 'নির্দিষ্ট তারিখ ফিল্টার' : 'Date Filter'}
              </label>
              <div className="flex items-center gap-1.5">
                <DateInput
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                />
                {dateFilter && (
                  <button
                    type="button"
                    onClick={() => setDateFilter('')}
                    className="p-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-100"
                    title={t.common.reset}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="min-w-[200px]">
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.search}</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={lang === 'bn' ? 'তারিখ, আইডি বা নোট...' : 'Date, Entry ID or note...'}
                  className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSuperAdmin && (
              <button
                type="button"
                disabled={togglingLock}
                onClick={handleToggleLock}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 ${
                  isLocked
                    ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    : 'border-[#F7941D]/55 bg-[#FFF8EB] text-[#9E4E04] hover:bg-[#FEF0D1]'
                }`}
              >
                {isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                {togglingLock
                  ? t.common.loading
                  : isLocked
                  ? lang === 'bn'
                    ? 'হিসাব পুনরায় খুলুন'
                    : 'Reopen Month'
                  : lang === 'bn'
                  ? 'অনুমোদন ও লক করুন'
                  : 'Approve & Lock Month'}
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>

            <button
              type="button"
              onClick={handleDirectPdfExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'PDF এক্সপোর্ট (A4)' : 'Export PDF (A4)'}
            </button>

            <button
              type="button"
              onClick={() => setPrintPreview(!printPreview)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-medium whitespace-nowrap shrink-0 ${
                printPreview
                  ? 'border-[#F26722] bg-[#FFF0E6] text-[#5C1F05]'
                  : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview
                ? lang === 'bn'
                  ? 'টেবিলে ফিরুন'
                  : 'Back to Ledger'
                : lang === 'bn'
                ? 'A4 প্রিন্ট প্রিভিউ'
                : 'A4 Print Layout'}
            </button>

            {canEditPeriod && (
              <button
                type="button"
                onClick={openNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                {lang === 'bn' ? 'দৈনিক হিসাব এন্ট্রি' : 'Add Daily Entry'}
              </button>
            )}
          </div>
        </div>

        {/* Sign-Off / Finalization & In-Charge Configuration Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.preparedBy}</label>
              <input
                type="text"
                value={preparedByInput}
                disabled={isLocked && !isSuperAdmin}
                onChange={(e) => setPreparedByInput(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.inChargeName}</label>
              <input
                type="text"
                value={inChargeInput}
                disabled={isLocked && !isSuperAdmin}
                onChange={(e) => setInChargeInput(e.target.value)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-500"
              />
            </div>
          </div>

          {isLocked ? (
            <div className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0" />
              <span>
                {isSuperAdmin
                  ? lang === 'bn'
                    ? `চূড়ান্ত ও লক করা (${closure?.approvedBy || ''} · ${formatDisplayDate(closure?.approvedDate)}) — সুপার অ্যাডমিন হিসেবে প্রয়োজনে পুনরায় খুলতে পারবেন।`
                    : `Finalized & Locked (${closure?.approvedBy || ''} · ${formatDisplayDate(closure?.approvedDate)}) — Super Admin override available.`
                  : lang === 'bn'
                  ? `চূড়ান্তকৃত মাস (${closure?.approvedBy || ''} · ${formatDisplayDate(closure?.approvedDate)}) — অননুমোদিত পরিবর্তন ও ডিলিট সম্পূর্ণ বন্ধ।`
                  : `Finalized Month (${closure?.approvedBy || ''} · ${formatDisplayDate(closure?.approvedDate)}) — Locked against unauthorized modifications.`}
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'প্রস্তুতকারক ও ইন-চার্জের নাম A4 প্রিন্ট, PDF এবং এক্সেল স্টেটমেন্টের স্বাক্ষর অংশে যুক্ত হবে।'
                : 'Prepared By and In-Charge Name populate the signature block on A4 Print, PDF, and Excel statements.'}
            </p>
          )}
        </div>
      </div>

      {/* Add/Edit Daily Entry Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn'
                  ? 'দৈনিক হিসাব সংশোধন'
                  : 'Edit Daily Accounting Entry'
                : lang === 'bn'
                ? 'নতুন দৈনিক হিসাব এন্ট্রি'
                : 'New Daily Accounting Entry'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.entryId}</span>
          </div>

          {modalityTests.length > 0 && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-slate-700">
                {lang === 'bn' ? 'তালিকাভুক্ত রেট রেফারেন্স:' : 'Catalog Rate Reference:'}
              </span>
              {modalityTests.slice(0, 5).map((tst) => (
                <span key={tst.testId} className="tabular-nums">
                  {tst.testName}: {formatBDT(tst.standardPrice, lang)}
                </span>
              ))}
            </div>
          )}

          {formDateLockInfo.locked && !isSuperAdmin && (
            <div className="flex items-center gap-2 text-xs text-[#7A2B06] bg-[#FFF0E6] border border-[#9A3406]/35 rounded-lg px-3 py-2.5">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                {lang === 'bn'
                  ? `${formDateLockInfo.monthLabel} মাসের হিসাব লক করা হয়েছে। এই তারিখে এন্ট্রি বা পরিবর্তন করা যাবে না।`
                  : `${formDateLockInfo.monthLabel} is finalized and locked. You cannot add or modify records for this date.`}
              </span>
            </div>
          )}

          {sameDateExisting.length > 0 && (
            <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
              <span className="tabular-nums">
                {lang === 'bn'
                  ? `${formatDisplayDate(form.date)} তারিখে ইতিমধ্যে ${sameDateExisting.length}টি এন্ট্রি আছে (মোট সংখ্যা: ${sameDateExisting.reduce((s, r) => s + r.quantity, 0)}, নিট: ${formatBDT(sameDateExisting.reduce((s, r) => s + r.netTotal, 0), lang)})। শিফট আলাদা না হলে ডুপ্লিকেট এন্ট্রি এড়িয়ে চলুন।`
                  : `${sameDateExisting.length} entry already logged on ${formatDisplayDate(form.date)} (Qty: ${sameDateExisting.reduce((s, r) => s + r.quantity, 0)}, Net: ${formatBDT(sameDateExisting.reduce((s, r) => s + r.netTotal, 0), lang)}). Only add another if entering a separate shift.`}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date} *</label>
              <DateInput
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {accountType === 'ultrasound'
                  ? lang === 'bn'
                    ? 'আল্ট্রাসাউন্ড সংখ্যা *'
                    : 'No. of Ultrasounds *'
                  : lang === 'bn'
                  ? 'ইসিজি সংখ্যা *'
                  : 'No. of ECGs *'}
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মোট মূল টাকা *' : 'Total Original Amount *'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.originalAmount}
                onChange={(e) => setForm({ ...form, originalAmount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মোট ছাড় (Discount)' : 'Discount (BDT)'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.discount}
                onChange={(e) => setForm({ ...form, discount: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder={
                  lang === 'bn'
                    ? 'উদাঃ সকাল ও বিকালের শিফট মোট হিসাব'
                    : 'e.g., Morning & evening shift combined'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                {lang === 'bn' ? 'নিট মোট:' : 'Net Total:'}
              </span>
              <span className="text-sm font-bold tabular-nums text-[#047857]">
                {formatBDT(liveNetTotal, lang)}
              </span>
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
              disabled={saving || (formDateLockInfo.locked && !isSuperAdmin)}
              className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] disabled:opacity-50 text-white rounded-lg"
            >
              {saving ? t.common.loading : editing ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* A4 Print Statement View OR Interactive Daily Ledger */}
      {printPreview ? (
        <div className="space-y-4">
          <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs text-slate-600">
              {lang === 'bn'
                ? 'A4 প্রিন্ট বা PDF সংরক্ষণের জন্য প্রস্তুত — ইন-চার্জ স্বাক্ষর ফুটারে যুক্ত হয়েছে।'
                : 'Ready for A4 Print or Save as PDF — includes automatic monthly totals and In-Charge signature.'}
            </p>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট / PDF সংরক্ষণ' : 'Print / Save A4 PDF'}
            </button>
          </div>

          {renderPrintableStatement()}
        </div>
      ) : (
        <>
          <div className="no-print bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                    <th className="py-3 px-4 font-semibold">Entry ID</th>
                    <th className="py-3 px-4 font-semibold text-right">
                      {lang === 'bn' ? 'সংখ্যা' : 'Quantity'}
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      {lang === 'bn' ? 'মূল টাকা' : 'Original Amount'}
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      {lang === 'bn' ? 'ছাড়' : 'Discount'}
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      {lang === 'bn' ? 'নিট মোট' : 'Net Total'}
                    </th>
                    <th className="py-3 px-4 font-semibold">{t.common.notes}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.map((r) => (
                    <tr key={r.entryId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 tabular-nums font-medium text-slate-900">{formatDisplayDate(r.date)}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">{r.entryId}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#F26722]">
                        {r.quantity}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatBDT(r.originalAmount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-amber-700">
                        {formatBDT(r.discount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-[#047857]">
                        {formatBDT(r.netTotal, lang)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{r.notes || '-'}</td>
                      <td className="py-3 px-4 text-right">
                        {canEditPeriod ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title={t.common.edit}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {confirmArchiveId === r.entryId ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleArchiveEntry(r)}
                                  className="px-2 py-1 rounded bg-[#BE123C] text-white text-[11.5px] font-medium inline-flex items-center gap-1"
                                >
                                  <Check className="w-3 h-3" />
                                  {t.common.confirmAction}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmArchiveId(null)}
                                  className="p-1 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(r.entryId)}
                                className="p-1.5 rounded-lg border border-slate-200 text-[#F26722] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span
                            className="inline-flex items-center gap-1 text-xs text-slate-400"
                            title={lang === 'bn' ? 'লক করা' : 'Locked'}
                          >
                            <Lock className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {filteredRecords.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                        <p>{t.common.noRecords}</p>
                        {canEditPeriod && (
                          <button
                            type="button"
                            onClick={openNew}
                            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-medium"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {lang === 'bn' ? 'প্রথম দৈনিক হিসাব যোগ করুন' : 'Log First Daily Entry'}
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
                {monthFullRecords.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-200 font-bold text-sm">
                      <td colSpan={2} className="py-3 px-4">
                        {t.common.grandTotal}
                        {searchTerm.trim() ? ` (${getMonthName(selectedMonth, lang)})` : ''}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#F26722]">
                        {summary.qty}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatBDT(summary.original, lang)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-amber-700">
                        {formatBDT(summary.discount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#047857]">
                        {formatBDT(summary.net, lang)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Native browser Ctrl+P fallback renders the exact A4 statement cleanly */}
          <div className="hidden print:block">{renderPrintableStatement()}</div>
        </>
      )}
    </div>
  );
}
