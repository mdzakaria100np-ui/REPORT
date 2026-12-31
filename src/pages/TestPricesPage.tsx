import { FormEvent, useMemo, useState } from 'react';
import { Archive, Edit2, FileSpreadsheet, History, Plus, Power, Printer, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { ActiveStatus, DiagnosticTest, getReportCategoryLabel, REPORT_CATEGORY_OPTIONS, ReportCategory } from '../types/hospital';
import { saveTestWithPriceHistory, softArchiveRecord } from '../services/firestoreService';
import { formatBDT, formatDisplayDate, generateRecordId, getDhakaDateString, roundMoney } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { DiseaseTestGuideSection } from '../components/DiseaseTestGuideSection';
import { DISEASE_TEST_GUIDE } from '../data/diseaseTestGuide';

const CATEGORIES: ReportCategory[] = REPORT_CATEGORY_OPTIONS;

interface TestPricesPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function TestPricesPage({ onToast }: TestPricesPageProps) {
  const { lang, userAccount, demoMode, hasPermission, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();
  const { tests, priceHistory, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [activeTab, setActiveTab] = useState<'all' | 'prices' | 'guide'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ReportCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ActiveStatus>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [printPreview, setPrintPreview] = useState(false);
  const [editing, setEditing] = useState<DiagnosticTest | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const canManagePrices = hasPermission('test_prices');

  const [form, setForm] = useState({
    testId: '',
    testName: '',
    category: 'Lab' as ReportCategory,
    standardPrice: '',
    discountAllowance: '0',
    effectiveDate: getDhakaDateString(),
    status: 'Active' as ActiveStatus,
    notes: '',
  });

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return tests.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.testId.toLowerCase().includes(q) ||
        item.testName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        getReportCategoryLabel(item.category, 'bn').toLowerCase().includes(q) ||
        getReportCategoryLabel(item.category, 'en').toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q)
      );
    });
  }, [tests, searchTerm, categoryFilter, statusFilter]);

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    if (!q) return priceHistory;
    return priceHistory.filter(
      (h) =>
        h.testName.toLowerCase().includes(q) ||
        h.testId.toLowerCase().includes(q) ||
        h.category.toLowerCase().includes(q) ||
        getReportCategoryLabel(h.category, 'bn').toLowerCase().includes(q) ||
        getReportCategoryLabel(h.category, 'en').toLowerCase().includes(q) ||
        h.changedBy.toLowerCase().includes(q)
    );
  }, [priceHistory, historySearch]);

  const summary = useMemo(() => {
    const active = tests.filter((x) => x.status === 'Active');
    const avgPrice =
      active.length > 0 ? roundMoney(active.reduce((s, x) => s + x.standardPrice, 0) / active.length) : 0;
    return {
      total: tests.length,
      active: active.length,
      inactive: tests.length - active.length,
      avgPrice,
      historyCount: priceHistory.length,
    };
  }, [tests, priceHistory]);

  const openNew = () => {
    setEditing(null);
    setForm({
      testId: generateRecordId('TST'),
      testName: '',
      category: 'Lab',
      standardPrice: '',
      discountAllowance: '0',
      effectiveDate: getDhakaDateString(),
      status: 'Active',
      notes: '',
    });
    setShowForm(true);
  };

  const openEdit = (item: DiagnosticTest) => {
    setEditing(item);
    setForm({
      testId: item.testId,
      testName: item.testName,
      category: item.category,
      standardPrice: String(item.standardPrice),
      discountAllowance: String(item.discountAllowance),
      effectiveDate: item.effectiveDate,
      status: item.status,
      notes: item.notes,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const price = roundMoney(Number(form.standardPrice));
    const disc = roundMoney(Number(form.discountAllowance));
    if (form.testName.trim().length < 2 || Number.isNaN(price) || price < 0 || Number.isNaN(disc) || disc < 0) {
      onToast('error', t.common.invalidAmount);
      return;
    }
    if (disc > price) {
      onToast('error', t.common.discountExceedsPrice);
      return;
    }

    const dupTest = tests.find(
      (x) =>
        x.testName.trim().toLowerCase() === form.testName.trim().toLowerCase() &&
        x.category === form.category &&
        (!editing || x.testId !== editing.testId)
    );
    if (dupTest) {
      onToast(
        'error',
        lang === 'bn'
          ? `এই ক্যাটাগরিতে "${dupTest.testName}" ইতিমধ্যে বিদ্যমান (${dupTest.testId})।`
          : `Test "${dupTest.testName}" already exists in ${dupTest.category} (${dupTest.testId}).`
      );
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const rec: DiagnosticTest = {
          testId: form.testId,
          testName: form.testName.trim(),
          category: form.category,
          standardPrice: price,
          discountAllowance: disc,
          effectiveDate: form.effectiveDate,
          status: form.status,
          notes: form.notes.trim(),
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        const shouldLogHistory =
          !editing || editing.standardPrice !== price || editing.discountAllowance !== disc;

        setDemoStore((prev) => ({
          ...prev,
          tests: editing
            ? prev.tests.map((x) => (x.testId === rec.testId ? rec : x))
            : [rec, ...prev.tests],
          priceHistory: shouldLogHistory
            ? [
                {
                  historyId: generateRecordId('PH'),
                  testId: rec.testId,
                  testName: rec.testName,
                  category: rec.category,
                  previousPrice: editing ? editing.standardPrice : price,
                  newPrice: price,
                  previousDiscountAllowance: editing ? editing.discountAllowance : disc,
                  newDiscountAllowance: disc,
                  effectiveDate: rec.effectiveDate,
                  changedBy: userAccount!.fullName,
                  createdBy: 'demo',
                  updatedBy: 'demo',
                },
                ...prev.priceHistory,
              ]
            : prev.priceHistory,
        }));
      } else {
        await saveTestWithPriceHistory(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            testId: form.testId,
            testName: form.testName,
            category: form.category,
            standardPrice: price,
            discountAllowance: disc,
            effectiveDate: form.effectiveDate,
            status: form.status,
            notes: form.notes,
          },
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

  const toggleStatus = async (item: DiagnosticTest) => {
    const nextStatus: ActiveStatus = item.status === 'Active' ? 'Inactive' : 'Active';
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          tests: prev.tests.map((x) => (x.testId === item.testId ? { ...x, status: nextStatus } : x)),
        }));
      } else {
        await saveTestWithPriceHistory(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          { ...item, status: nextStatus },
          true,
          item
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleArchive = async (item: DiagnosticTest) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'টেস্ট আর্কাইভ করার সতর্কতা' : 'Confirm Archive Test',
      message:
        lang === 'bn'
          ? `আপনি কি টেস্ট "${item.testName}" আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive test "${item.testName}"?`,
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
          tests: prev.tests.filter((x) => x.testId !== item.testId),
        }));
      } else {
        await softArchiveRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          'tests',
          item.testId,
          'tests',
          item
        );
        await refreshAll();
      }
      setConfirmArchiveId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  return (
    <div className="space-y-5">
      {/* View Switcher: Combined / Test Price List / Disease-wise Test Guide */}
      <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-3 rounded-xl border text-left transition-all cursor-pointer ${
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
              ? `সকল তথ্য (${tests.length} মূল্য + ${DISEASE_TEST_GUIDE.length} গাইড)`
              : `All (${tests.length} Prices + ${DISEASE_TEST_GUIDE.length} Guide)`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('prices')}
          className={`px-4 py-3 rounded-xl border text-left transition-all cursor-pointer ${
            activeTab === 'prices'
              ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B] shadow-sm'
              : 'bg-white text-[#5C1F05] border-slate-200 hover:bg-orange-50'
          }`}
        >
          <p className="text-[11.5px] font-semibold opacity-85">
            {lang === 'bn' ? 'ডায়াগনস্টিক মূল্য তালিকা' : 'Standard Fee Schedule'}
          </p>
          <p className="text-sm font-extrabold tabular-nums mt-0.5">
            {lang === 'bn'
              ? `টেস্ট ও মূল্য তালিকা (${tests.length})`
              : `Test Price List (${tests.length})`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('guide')}
          className={`px-4 py-3 rounded-xl border text-left transition-all cursor-pointer ${
            activeTab === 'guide'
              ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B] shadow-sm'
              : 'bg-white text-[#5C1F05] border-slate-200 hover:bg-orange-50'
          }`}
        >
          <p className="text-[11.5px] font-semibold opacity-85">
            {lang === 'bn' ? 'অফিসিয়াল রেফারেন্স চার্ট' : 'Official Reference Chart'}
          </p>
          <p className="text-sm font-extrabold tabular-nums mt-0.5">
            {lang === 'bn'
              ? `কোন রোগের কোন টেস্ট (${DISEASE_TEST_GUIDE.length})`
              : `Disease Test Guide (${DISEASE_TEST_GUIDE.length})`}
          </p>
        </button>
      </div>

      {activeTab === 'guide' ? (
        <DiseaseTestGuideSection onToast={onToast} />
      ) : (
        <>
      {/* KPI Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'মোট টেস্ট' : 'Total Tests'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{summary.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'সক্রিয় টেস্ট' : 'Active Tests'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summary.active}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'গড় টেস্ট ফি' : 'Avg Standard Price'}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{formatBDT(summary.avgPrice, lang)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-[11.5px] text-slate-500">{lang === 'bn' ? 'মূল্য পরিবর্তন লগ' : 'Price History Logs'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-800 mt-1">{summary.historyCount}</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'টেস্টের নাম, রোগের নাম বা আইডি খুঁজুন...'
                  : 'Search test name, disease, or ID...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ReportCategory)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{t.common.all}</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{getReportCategoryLabel(c, lang)}</option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['ALL', 'Active', 'Inactive'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                  statusFilter === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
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
            onClick={() => setShowHistory(!showHistory)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium text-slate-700"
          >
            <History className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'মূল্য ইতিহাস' : 'Price History'} ({priceHistory.length})
          </button>
          <button
            type="button"
            onClick={() =>
              exportToExcel(`test-price-list-${getDhakaDateString()}`, 'Test Prices', filtered, [
                { header: 'Test ID', value: (x) => x.testId },
                { header: 'Test Name', value: (x) => x.testName },
                { header: 'Category', value: (x) => getReportCategoryLabel(x.category, lang) },
                { header: 'Standard Price (BDT)', value: (x) => x.standardPrice },
                { header: 'Discount Allowance (BDT)', value: (x) => x.discountAllowance },
                { header: 'Effective Date', value: (x) => formatDisplayDate(x.effectiveDate) },
                { header: 'Status', value: (x) => x.status },
                { header: 'Notes', value: (x) => x.notes },
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          <button
            type="button"
            onClick={() => setPrintPreview(!printPreview)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium text-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
            {printPreview ? t.common.cancel : t.common.printPdf}
          </button>
          {canManagePrices && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {lang === 'bn' ? 'নতুন টেস্ট' : 'Add Test'}
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn'
                  ? 'টেস্ট ও মূল্য আপডেট'
                  : 'Update Test & Price'
                : lang === 'bn'
                ? 'নতুন টেস্ট যোগ করুন'
                : 'Add Diagnostic Test'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.testId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'টেস্টের নাম *' : 'Test Name *'}
              </label>
              <input
                type="text"
                value={form.testName}
                onChange={(e) => setForm({ ...form, testName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ক্যাটাগরি *' : 'Category *'}
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as ReportCategory })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{getReportCategoryLabel(c, lang)}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'নির্ধারিত মূল্য (BDT) *' : 'Standard Price (BDT) *'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.standardPrice}
                onChange={(e) => setForm({ ...form, standardPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'সর্বোচ্চ ছাড় সীমা (BDT)' : 'Discount Allowance (BDT)'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.discountAllowance}
                onChange={(e) => setForm({ ...form, discountAllowance: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'কার্যকর তারিখ' : 'Effective Date'}
              </label>
              <DateInput
                value={form.effectiveDate}
                onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as ActiveStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Active">{t.common.active}</option>
                <option value="Inactive">{t.common.inactive}</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
              {saving ? t.common.loading : editing ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {showHistory && (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-slate-900">
              {lang === 'bn' ? 'অপরিবর্তনীয় মূল্য পরিবর্তনের ইতিহাস' : 'Immutable Price Change History'}
            </h3>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder={lang === 'bn' ? 'টেস্ট বা ব্যবহারকারী...' : 'Filter history...'}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
              <button
                type="button"
                onClick={() =>
                  exportToExcel(`price-history-${getDhakaDateString()}`, 'Price History', filteredHistory, [
                    { header: 'History ID', value: (h) => h.historyId },
                    { header: 'Test ID', value: (h) => h.testId },
                    { header: 'Test Name', value: (h) => h.testName },
                    { header: 'Category', value: (h) => getReportCategoryLabel(h.category, lang) },
                    { header: 'Previous Price', value: (h) => h.previousPrice },
                    { header: 'New Price', value: (h) => h.newPrice },
                    { header: 'Prev Discount', value: (h) => h.previousDiscountAllowance },
                    { header: 'New Discount', value: (h) => h.newDiscountAllowance },
                    { header: 'Effective Date', value: (h) => formatDisplayDate(h.effectiveDate) },
                    { header: 'Changed By', value: (h) => h.changedBy },
                  ])
                }
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Excel
              </button>
            </div>
          </div>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 px-2">Test</th>
                  <th className="py-2 px-2 text-right">Prev Price</th>
                  <th className="py-2 px-2 text-right">New Price</th>
                  <th className="py-2 px-2 text-right">Discount Limit</th>
                  <th className="py-2 px-2">Effective Date</th>
                  <th className="py-2 px-2">Changed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredHistory.map((h) => (
                  <tr key={h.historyId}>
                    <td className="py-2 px-2 font-medium text-slate-800">{h.testName} ({getReportCategoryLabel(h.category, lang)})</td>
                    <td className="py-2 px-2 text-right tabular-nums">{formatBDT(h.previousPrice, lang)}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-semibold text-[#F26722]">
                      {formatBDT(h.newPrice, lang)}
                    </td>
                    <td className="py-2 px-2 text-right tabular-nums text-slate-600">
                      {formatBDT(h.previousDiscountAllowance, lang)} → {formatBDT(h.newDiscountAllowance, lang)}
                    </td>
                    <td className="py-2 px-2 tabular-nums">{formatDisplayDate(h.effectiveDate)}</td>
                    <td className="py-2 px-2">{h.changedBy}</td>
                  </tr>
                ))}
                {filteredHistory.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-slate-400">
                      {t.common.noRecords}
                    </td>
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
              {lang === 'bn' ? 'প্রিন্ট / PDF' : 'Print / A4 PDF'}
            </button>
          </div>
          <PrintReportLayout
            title={lang === 'bn' ? 'ডায়াগনস্টিক টেস্ট ও মূল্য তালিকা' : 'DIAGNOSTIC TEST PRICE LIST'}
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
                  <th className="py-2 px-2">Test ID</th>
                  <th className="py-2 px-2">Test Name</th>
                  <th className="py-2 px-2">Category</th>
                  <th className="py-2 px-2 text-right">Price</th>
                  <th className="py-2 px-2 text-right">Max Discount</th>
                  <th className="py-2 px-2">Effective Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered
                  .filter((x) => x.status === 'Active')
                  .map((item) => (
                    <tr key={item.testId}>
                      <td className="py-2 px-2 font-mono">{item.testId}</td>
                      <td className="py-2 px-2 font-medium">{item.testName}</td>
                      <td className="py-2 px-2">{getReportCategoryLabel(item.category, lang)}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-semibold">
                        {formatBDT(item.standardPrice, lang)}
                      </td>
                      <td className="py-2 px-2 text-right tabular-nums">
                        {formatBDT(item.discountAllowance, lang)}
                      </td>
                      <td className="py-2 px-2 tabular-nums">{formatDisplayDate(item.effectiveDate)}</td>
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
                  <th className="py-3 px-4 font-semibold">Test ID</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'টেস্টের নাম' : 'Test Name'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'মূল্য' : 'Standard Price'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'ছাড় সীমা' : 'Discount Limit'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'কার্যকর তারিখ' : 'Effective'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  {canManagePrices && <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.testId} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-xs text-slate-600">{item.testId}</td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{item.testName}</p>
                      {item.notes && <p className="text-xs text-slate-400">{item.notes}</p>}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700">{getReportCategoryLabel(item.category, lang)}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold text-[#F26722]">
                      {formatBDT(item.standardPrice, lang)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                      {formatBDT(item.discountAllowance, lang)}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-xs text-slate-600">{formatDisplayDate(item.effectiveDate)}</td>
                    <td className="py-3 px-4 text-xs font-medium">
                      <span className={item.status === 'Active' ? 'text-[#047857]' : 'text-slate-400'}>
                        {item.status === 'Active' ? t.common.active : t.common.inactive}
                      </span>
                    </td>
                    {canManagePrices && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmArchiveId === item.testId ? (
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
                                onClick={() => setConfirmArchiveId(item.testId)}
                                className="p-1.5 rounded-lg border border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={canManagePrices ? 8 : 7} className="py-10 text-center text-sm text-slate-500">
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
            <DiseaseTestGuideSection
              onToast={onToast}
              externalSearchTerm={searchTerm}
              showSectionHeader
            />
          )}
        </>
      )}
    </div>
  );
}
