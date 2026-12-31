import { FormEvent, useMemo, useState } from 'react';
import { AlertTriangle, Archive, Edit2, FileSpreadsheet, Plus, Printer, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { OtRecord } from '../types/hospital';
import { saveOtRecord, softArchiveRecord } from '../services/firestoreService';
import { formatBDT, formatDisplayDate, generateRecordId, getDhakaDateString, roundMoney } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';
import { matchesPeriod, PeriodMode } from '../utils/performanceMetrics';

interface OtManagementPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function OtManagementPage({ onToast }: OtManagementPageProps) {
  const { lang, userAccount, demoMode, settings, isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { otRecords, doctors, patients, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const currentMonth = today.slice(0, 7);

  const [searchTerm, setSearchTerm] = useState('');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTH');
  const [dayFilter, setDayFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(currentMonth);
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  const [showForm, setShowForm] = useState(false);
  const [printPreview, setPrintPreview] = useState(false);
  const [editing, setEditing] = useState<OtRecord | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [patientLookup, setPatientLookup] = useState('');
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    otRecordId: '',
    date: today,
    patientId: '',
    patientName: '',
    otName: '',
    doctorId: '',
    doctorName: '',
    originalPrice: '',
    discount: '0',
    notes: '',
  });

  const patientMatches = useMemo(() => {
    const q = patientLookup.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.mobile.includes(q) ||
          p.patientId.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [patients, patientLookup]);

  const doctorOptions = useMemo(() => {
    const set = new Set<string>();
    doctors.forEach((d) => set.add(d.name));
    otRecords.forEach((o) => {
      if (o.doctorName) set.add(o.doctorName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [doctors, otRecords]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return otRecords
      .filter((o) => {
        if (!matchesPeriod(o.date, periodMode, dayFilter, monthFilter)) return false;
        if (doctorFilter !== 'ALL' && o.doctorName !== doctorFilter) return false;
        if (!q) return true;
        return (
          o.otRecordId.toLowerCase().includes(q) ||
          o.patientId.toLowerCase().includes(q) ||
          o.patientName.toLowerCase().includes(q) ||
          o.otName.toLowerCase().includes(q) ||
          o.doctorName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [otRecords, searchTerm, periodMode, dayFilter, monthFilter, doctorFilter]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, r) => {
        acc.original = roundMoney(acc.original + r.originalPrice);
        acc.discount = roundMoney(acc.discount + r.discount);
        acc.net = roundMoney(acc.net + r.netAmount);
        return acc;
      },
      { original: 0, discount: 0, net: 0 }
    );
  }, [filtered]);

  const doctorBreakdown = useMemo(() => {
    const map = new Map<string, { count: number; original: number; discount: number; net: number }>();
    filtered.forEach((r) => {
      const prev = map.get(r.doctorName) || { count: 0, original: 0, discount: 0, net: 0 };
      prev.count += 1;
      prev.original = roundMoney(prev.original + r.originalPrice);
      prev.discount = roundMoney(prev.discount + r.discount);
      prev.net = roundMoney(prev.net + r.netAmount);
      map.set(r.doctorName, prev);
    });
    return Array.from(map.entries()).sort((a, b) => b[1].net - a[1].net);
  }, [filtered]);

  const duplicateOtAlert = useMemo(() => {
    if (editing || !form.patientName.trim() || !form.otName.trim()) return null;
    const match = otRecords.find(
      (o) =>
        o.date === form.date &&
        o.patientName.trim().toLowerCase() === form.patientName.trim().toLowerCase() &&
        o.otName.trim().toLowerCase() === form.otName.trim().toLowerCase()
    );
    if (!match) return null;
    return lang === 'bn'
      ? `একই তারিখে (${formatDisplayDate(form.date)}) এই রোগীর জন্য "${match.otName}" ওটি রেকর্ড (${match.otRecordId}) ইতিমধ্যে আছে।`
      : `An OT record (${match.otRecordId}) for "${match.otName}" already exists for this patient on ${formatDisplayDate(form.date)}.`;
  }, [editing, form.date, form.patientName, form.otName, otRecords, lang]);

  const openNew = () => {
    setEditing(null);
    setPatientLookup('');
    setForm({
      otRecordId: generateRecordId('OT'),
      date: periodMode === 'DAY' && dayFilter ? dayFilter : getDhakaDateString(),
      patientId: '',
      patientName: '',
      otName: '',
      doctorId: doctors[0]?.doctorId || '',
      doctorName: doctors[0]?.name || '',
      originalPrice: '',
      discount: '0',
      notes: '',
    });
    setShowForm(true);
  };

  const openEdit = (item: OtRecord) => {
    setEditing(item);
    setPatientLookup('');
    setForm({
      otRecordId: item.otRecordId,
      date: item.date,
      patientId: item.patientId,
      patientName: item.patientName,
      otName: item.otName,
      doctorId: item.doctorId,
      doctorName: item.doctorName,
      originalPrice: String(item.originalPrice),
      discount: String(item.discount),
      notes: item.notes,
    });
    setShowForm(true);
  };

  const liveNetAmount = roundMoney(
    Math.max(0, (Number(form.originalPrice) || 0) - (Number(form.discount) || 0))
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const orig = roundMoney(Number(form.originalPrice));
    const disc = roundMoney(Number(form.discount));
    if (form.patientName.trim().length < 2 || form.otName.trim().length < 2 || form.doctorName.trim().length < 2) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (Number.isNaN(orig) || orig < 0 || Number.isNaN(disc) || disc < 0) {
      onToast('error', t.common.invalidAmount);
      return;
    }
    if (disc > orig) {
      onToast('error', t.common.discountExceedsPrice);
      return;
    }
    if (duplicateOtAlert) {
      onToast('error', duplicateOtAlert);
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const rec: OtRecord = {
          otRecordId: form.otRecordId,
          date: form.date,
          patientId: form.patientId,
          patientName: form.patientName.trim(),
          otName: form.otName.trim(),
          doctorId: form.doctorId,
          doctorName: form.doctorName.trim(),
          originalPrice: orig,
          discount: disc,
          netAmount: roundMoney(orig - disc),
          notes: form.notes.trim(),
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          otRecords: editing
            ? prev.otRecords.map((o) => (o.otRecordId === rec.otRecordId ? rec : o))
            : [rec, ...prev.otRecords],
        }));
      } else {
        await saveOtRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            otRecordId: form.otRecordId,
            date: form.date,
            patientId: form.patientId,
            patientName: form.patientName.trim(),
            otName: form.otName.trim(),
            doctorId: form.doctorId,
            doctorName: form.doctorName.trim(),
            originalPrice: orig,
            discount: disc,
            notes: form.notes.trim(),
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

  const handleArchive = async (item: OtRecord) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'OT রেকর্ড আর্কাইভের সতর্কতা' : 'Confirm Archive OT Record',
      message:
        lang === 'bn'
          ? `আপনি কি রোগী "${item.patientName}"-এর OT রেকর্ডটি আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive the OT record for "${item.patientName}"?`,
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
          otRecords: prev.otRecords.filter((o) => o.otRecordId !== item.otRecordId),
        }));
      } else {
        await softArchiveRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          'ot_records',
          item.otRecordId,
          'ot_records',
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

  const periodSubtitle =
    periodMode === 'DAY'
      ? `${t.common.date}: ${formatDisplayDate(dayFilter)}`
      : periodMode === 'MONTH'
      ? `${t.common.month}: ${formatMonthLabel(monthFilter, lang)}`
      : t.common.all;

  return (
    <div className="space-y-5">
      {/* Totals Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট ওটি সংখ্যা' : 'Total OT Cases'}</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{filtered.length}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট মূল মূল্য' : 'Total Original'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{formatBDT(totals.original, lang)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট ছাড়' : 'Total Discount'}</p>
          <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">{formatBDT(totals.discount, lang)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট নিট পরিমাণ' : 'Total Net Amount'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{formatBDT(totals.net, lang)}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'bn' ? 'রোগী, ওটি নাম বা ডাক্তার...' : 'Patient, OT name, doctor...'}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-[11.5px] text-slate-500 mb-1">
              {lang === 'bn' ? 'সময়কাল' : 'Period'}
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

          <div>
            <label className="block text-[11.5px] text-slate-500 mb-1">
              {lang === 'bn' ? 'সার্জন / ডাক্তার' : 'Doctor Filter'}
            </label>
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">{t.common.all}</option>
              {doctorOptions.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportToExcel(`ot-report-${monthFilter}`, 'OT Records', filtered, [
                { header: 'OT Record ID', value: (r) => r.otRecordId },
                { header: 'Date', value: (r) => formatDisplayDate(r.date) },
                { header: 'Patient ID', value: (r) => r.patientId },
                { header: 'Patient Name', value: (r) => r.patientName },
                { header: 'OT Name', value: (r) => r.otName },
                { header: 'Doctor Name', value: (r) => r.doctorName },
                { header: 'Original Price', value: (r) => r.originalPrice },
                { header: 'Discount', value: (r) => r.discount },
                { header: 'Net Amount', value: (r) => r.netAmount },
                { header: 'Notes', value: (r) => r.notes },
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
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg"
          >
            <Plus className="w-4 h-4" />
            {lang === 'bn' ? 'নতুন ওটি রেকর্ড' : 'Add OT Record'}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn'
                  ? 'ওটি রেকর্ড সম্পাদনা'
                  : 'Edit OT Record'
                : lang === 'bn'
                ? 'নতুন ওটি রেকর্ড'
                : 'New OT Record'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.otRecordId}</span>
          </div>

          {duplicateOtAlert && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-[#FFF0E6] border border-[#9A3406]/35 text-xs text-[#7A2B06]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{duplicateOtAlert}</span>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'নিবন্ধিত রোগী খুঁজুন (ঐচ্ছিক)' : 'Link Registered Patient (Optional)'}
            </label>
            <input
              type="text"
              value={patientLookup}
              onChange={(e) => setPatientLookup(e.target.value)}
              placeholder={lang === 'bn' ? 'রোগীর নাম, মোবাইল বা আইডি...' : 'Patient name, mobile, or ID...'}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
            />
            {patientMatches.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {patientMatches.map((p) => (
                  <button
                    key={p.patientId}
                    type="button"
                    onClick={() => {
                      setForm((prev) => ({ ...prev, patientId: p.patientId, patientName: p.name }));
                      setPatientLookup('');
                    }}
                    className="px-2.5 py-1 text-xs bg-white border border-[#F26722]/50 text-[#F26722] rounded-lg hover:bg-[#FFF0E6]"
                  >
                    {p.name} ({p.patientId}) · {p.mobile}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date} *</label>
              <DateInput
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
              </label>
              <input
                type="text"
                value={form.patientName}
                onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'অপারেশন (OT) নাম *' : 'OT Procedure Name *'}
              </label>
              <input
                type="text"
                value={form.otName}
                onChange={(e) => setForm({ ...form, otName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'সার্জন / ডাক্তার *' : 'Doctor Name *'}
              </label>
              <input
                type="text"
                list="ot-doctors-list"
                value={form.doctorName}
                onChange={(e) => {
                  const found = doctors.find((d) => d.name === e.target.value);
                  setForm({ ...form, doctorName: e.target.value, doctorId: found?.doctorId || '' });
                }}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <datalist id="ot-doctors-list">
                {doctors.map((d) => (
                  <option key={d.doctorId} value={d.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মূল মূল্য (BDT) *' : 'Original Price (BDT) *'}
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.originalPrice}
                onChange={(e) => setForm({ ...form, originalPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ছাড় (Discount)' : 'Discount (BDT)'}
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

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                {lang === 'bn' ? 'নিট পরিমাণ:' : 'Net Amount:'}
              </span>
              <span className="text-sm font-bold tabular-nums text-[#047857]">
                {formatBDT(liveNetAmount, lang)}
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
              disabled={saving || Boolean(duplicateOtAlert)}
              className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] text-white rounded-lg disabled:opacity-50"
            >
              {saving ? t.common.loading : editing ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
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
            title={lang === 'bn' ? 'অপারেশন থিয়েটার (OT) হিসাব বিবরণী' : 'OPERATION THEATRE (OT) REPORT'}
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
                  <th className="py-2 px-2">Date</th>
                  <th className="py-2 px-2">OT ID</th>
                  <th className="py-2 px-2">Patient</th>
                  <th className="py-2 px-2">OT Name</th>
                  <th className="py-2 px-2">Doctor</th>
                  <th className="py-2 px-2 text-right">Original</th>
                  <th className="py-2 px-2 text-right">Discount</th>
                  <th className="py-2 px-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((o) => (
                  <tr key={o.otRecordId}>
                    <td className="py-2 px-2 tabular-nums">{formatDisplayDate(o.date)}</td>
                    <td className="py-2 px-2 font-mono">{o.otRecordId}</td>
                    <td className="py-2 px-2">{o.patientName}</td>
                    <td className="py-2 px-2">{o.otName}</td>
                    <td className="py-2 px-2">{o.doctorName}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{formatBDT(o.originalPrice, lang)}</td>
                    <td className="py-2 px-2 text-right tabular-nums">{formatBDT(o.discount, lang)}</td>
                    <td className="py-2 px-2 text-right tabular-nums font-semibold">{formatBDT(o.netAmount, lang)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-800 font-bold">
                  <td colSpan={5} className="py-2 px-2 text-right">{t.common.grandTotal}:</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatBDT(totals.original, lang)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatBDT(totals.discount, lang)}</td>
                  <td className="py-2 px-2 text-right tabular-nums">{formatBDT(totals.net, lang)}</td>
                </tr>
              </tfoot>
            </table>
          </PrintReportLayout>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="py-3 px-4 font-semibold">OT ID</th>
                    <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                    <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                    <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'অপারেশনের নাম' : 'OT Name'}</th>
                    <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ডাক্তার' : 'Doctor'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'মূল্য' : 'Original'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'ছাড়' : 'Discount'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'নিট' : 'Net'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((o) => (
                    <tr key={o.otRecordId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-[#F26722]">{o.otRecordId}</td>
                      <td className="py-3 px-4 tabular-nums text-xs text-slate-600">{formatDisplayDate(o.date)}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{o.patientName}</p>
                        {o.patientId && <p className="text-[11.5px] font-mono text-slate-400">{o.patientId}</p>}
                      </td>
                      <td className="py-3 px-4 text-slate-800">{o.otName}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">{o.doctorName}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{formatBDT(o.originalPrice, lang)}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-amber-700">{formatBDT(o.discount, lang)}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-[#047857]">
                        {formatBDT(o.netAmount, lang)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmArchiveId === o.otRecordId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleArchive(o)}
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
                              onClick={() => openEdit(o)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title={t.common.edit}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(o.otRecordId)}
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
                  ))}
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

          {doctorBreakdown.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h4 className="text-xs font-bold text-slate-900 mb-3">
                {lang === 'bn' ? 'ডাক্তার-ভিত্তিক ওটি পরিসংখ্যান ও হিসাব' : 'Doctor-wise OT Summary & Financials'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                {doctorBreakdown.map(([docName, val]) => (
                  <div key={docName} className="border border-slate-200 rounded-lg p-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{docName}</span>
                      <span className="tabular-nums font-bold text-[#F26722] shrink-0">
                        {val.count} {lang === 'bn' ? 'কেস' : 'cases'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-slate-500 tabular-nums">
                      <span>{lang === 'bn' ? 'মূল' : 'Orig'}: {formatBDT(val.original, lang)}</span>
                      <span>{lang === 'bn' ? 'ছাড়' : 'Disc'}: {formatBDT(val.discount, lang)}</span>
                      <span className="font-semibold text-[#047857]">{formatBDT(val.net, lang)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
