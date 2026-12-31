import { FormEvent, useMemo, useState } from 'react';
import { Archive, Edit2, FileSpreadsheet, Plus, Printer, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { RpRecord } from '../types/hospital';
import { saveSimpleRpRecord, softArchiveReferralAndRpPair } from '../services/firestoreService';
import { formatDisplayDate, getDhakaDateString } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { PcDoctorAutocomplete } from '../components/PcDoctorAutocomplete';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';

interface RpRegisterPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function RpRegisterPage({ onToast }: RpRegisterPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();
  const { rpRecords, doctors, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();

  const [periodMode, setPeriodMode] = useState<'ALL' | 'MONTH' | 'DAY'>('ALL');
  const [monthFilter, setMonthFilter] = useState(today.slice(0, 7));
  const [dayFilter, setDayFilter] = useState(today);
  const [searchTerm, setSearchTerm] = useState('');
  const [patientName, setPatientName] = useState('');
  const [pcDoctorName, setPcDoctorName] = useState('');
  const [editingRp, setEditingRp] = useState<RpRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [printPreview, setPrintPreview] = useState(false);

  const visibleRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rpRecords
      .filter((rp) => !rp.isDeleted && rp.rpStatus !== 'Cancelled')
      .filter((rp) => {
        if (periodMode === 'DAY') return (rp.date || '') === dayFilter;
        if (periodMode === 'MONTH') return (rp.date || '').slice(0, 7) === monthFilter;
        return true;
      })
      .filter((rp) => {
        if (!q) return true;
        return (
          (rp.patientName || '').toLowerCase().includes(q) ||
          (rp.sourcePersonName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const d = (a.date || '').localeCompare(b.date || '');
        if (d !== 0) return d;
        return (a.rpId || '').localeCompare(b.rpId || '');
      });
  }, [rpRecords, periodMode, monthFilter, dayFilter, searchTerm]);

  const periodSubtitle =
    periodMode === 'DAY'
      ? `${lang === 'bn' ? 'তারিখ' : 'Date'}: ${formatDisplayDate(dayFilter)}`
      : periodMode === 'MONTH'
      ? `${lang === 'bn' ? 'মাস' : 'Month'}: ${formatMonthLabel(monthFilter, lang)}`
      : lang === 'bn'
      ? 'সব তারিখ'
      : 'All Dates';

  const resetForm = () => {
    setPatientName('');
    setPcDoctorName('');
    setEditingRp(null);
  };

  const handleStartEdit = (rp: RpRecord) => {
    setPrintPreview(false);
    setEditingRp(rp);
    setPatientName(rp.patientName || '');
    setPcDoctorName(rp.sourcePersonName || '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanPatient = patientName.trim();
    const cleanDoctor = pcDoctorName.trim();

    if (!cleanPatient) {
      onToast('error', lang === 'bn' ? 'রোগীর নাম লিখুন।' : 'Please enter patient name.');
      return;
    }
    if (!cleanDoctor) {
      onToast('error', lang === 'bn' ? 'পিসি ডাক্তারের নাম লিখুন।' : 'Please enter PC doctor name.');
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        if (editingRp) {
          setDemoStore((prev) => ({
            ...prev,
            rpRecords: prev.rpRecords.map((item) =>
              item.rpId === editingRp.rpId
                ? { ...item, patientName: cleanPatient, sourcePersonName: cleanDoctor }
                : item
            ),
            referrals: editingRp.referralId
              ? prev.referrals.map((ref) =>
                  ref.referralId === editingRp.referralId
                    ? { ...ref, patientName: cleanPatient, referrerName: cleanDoctor, pcDoctorName: cleanDoctor }
                    : ref
                )
              : prev.referrals,
          }));
        } else {
          const newRp: RpRecord = {
            rpId: `RP-${Date.now()}`,
            referralId: '',
            date: today,
            patientId: '',
            patientName: cleanPatient,
            patientMobile: '',
            referralSourceType: 'PC Doctor',
            sourcePersonName: cleanDoctor,
            diagnosticTests: '',
            rpStatus: 'Submitted',
            submittedBy: userAccount?.fullName || 'Demo',
            verifiedBy: '',
            notes: '',
            isDeleted: false,
            createdBy: 'demo',
            updatedBy: 'demo',
          };
          setDemoStore((prev) => ({ ...prev, rpRecords: [...prev.rpRecords, newRp] }));
        }
      } else {
        await saveSimpleRpRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            rpId: editingRp?.rpId,
            date: editingRp?.date || today,
            patientName: cleanPatient,
            pcDoctorName: cleanDoctor,
            referralId: editingRp?.referralId || '',
          },
          Boolean(editingRp),
          editingRp
        );
        await refreshAll();
      }
      onToast(
        'success',
        editingRp
          ? lang === 'bn'
            ? 'সফলভাবে আপডেট করা হয়েছে।'
            : 'Updated successfully.'
          : lang === 'bn'
          ? 'নতুন RP এন্ট্রি যুক্ত হয়েছে।'
          : 'RP entry added.'
      );
      resetForm();
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (rp: RpRecord) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'সতর্কতা! মুছে ফেলবেন?' : 'Confirm Delete Entry',
      message:
        lang === 'bn'
          ? `আপনি কি রোগী "${rp.patientName}" (পিসি: ${rp.sourcePersonName || '-'})-এর এন্ট্রিটি মুছে ফেলতে চান?`
          : `Are you sure you want to remove the entry for "${rp.patientName}"?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete',
      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          rpRecords: prev.rpRecords.filter((r) => r.rpId !== rp.rpId),
          referrals: rp.referralId
            ? prev.referrals.filter((r) => r.referralId !== rp.referralId)
            : prev.referrals,
        }));
      } else {
        await softArchiveReferralAndRpPair(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          rp.referralId,
          rp.rpId,
          null,
          rp,
          true
        );
        await refreshAll();
      }
      if (editingRp?.rpId === rp.rpId) resetForm();
      onToast('success', lang === 'bn' ? 'এন্ট্রি মুছে ফেলা হয়েছে।' : 'Entry removed.');
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleExport = () => {
    const exportPeriod =
      periodMode === 'DAY' ? dayFilter : periodMode === 'MONTH' ? monthFilter : today;
    exportToExcel(
      `rp-register-${exportPeriod}`,
      'RP Register',
      visibleRecords.map((r, i) => ({ sl: i + 1, ...r })),
      [
        { header: lang === 'bn' ? 'ক্রমিক নং' : 'SL', value: (r) => r.sl },
        { header: lang === 'bn' ? 'রোগীর নাম' : 'Patient Name', value: (r) => r.patientName },
        { header: lang === 'bn' ? 'পিসি ডাক্তারের নাম' : 'PC Doctor Name', value: (r) => r.sourcePersonName || '-' },
      ]
    );
  };

  return (
    <div className="space-y-4">
      {/* Compact Add / Edit Form */}
      <form
        onSubmit={handleSubmit}
        className="no-print bg-white border border-orange-200/80 rounded-xl p-4 shadow-2xs space-y-3"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#5C1F05]">
            {editingRp
              ? lang === 'bn'
                ? 'আরপি (RP) তথ্য এডিট করুন'
                : 'Edit RP Entry'
              : lang === 'bn'
              ? 'আরপি (RP) রেজিস্টার — নতুন এন্ট্রি'
              : 'RP Register — Add Entry'}
          </h3>
          {editingRp && (
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <X className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
            </label>
            <input
              type="text"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              placeholder={lang === 'bn' ? 'রোগীর পূর্ণ নাম লিখুন' : 'Enter patient name'}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]"
              required
            />
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'পিসি ডাক্তারের নাম *' : 'PC Doctor Name *'}
            </label>
            <PcDoctorAutocomplete
              value={pcDoctorName}
              onChange={(val) => setPcDoctorName(val)}
              extraNames={doctors.map((d) => d.name)}
              placeholder={lang === 'bn' ? 'পিসি ডাক্তারের নাম লিখুন বা বাছাই করুন' : 'Type or pick PC doctor'}
              required
            />
          </div>

          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#F26722] hover:bg-[#D95616] text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {editingRp
                ? lang === 'bn'
                  ? 'আপডেট'
                  : 'Update'
                : lang === 'bn'
                ? 'যোগ করুন'
                : 'Add'}
            </button>
          </div>
        </div>
      </form>

      {/* Period Filter, Search & Export Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            {(
              [
                { key: 'ALL', label: lang === 'bn' ? 'সব' : 'All' },
                { key: 'MONTH', label: lang === 'bn' ? 'মাসিক' : 'Monthly' },
                { key: 'DAY', label: lang === 'bn' ? 'দৈনিক' : 'Daily' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriodMode(opt.key)}
                className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                  periodMode === opt.key ? 'bg-white text-[#F26722] shadow-2xs' : 'text-slate-600'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {periodMode === 'MONTH' && (
            <MonthInput value={monthFilter} onChange={setMonthFilter} />
          )}

          {periodMode === 'DAY' && (
            <DateInput
              value={dayFilter}
              onChange={(e) => setDayFilter(e.target.value)}
              className="min-w-[130px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
          )}

          <div className="relative flex-1 min-w-[180px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'রোগী বা পিসি ডাক্তারের নাম দিয়ে খুঁজুন...'
                  : 'Search patient or PC doctor...'
              }
              className="w-full pl-9 pr-3 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-slate-600 tabular-nums px-2">
            {lang === 'bn' ? `মোট: ${visibleRecords.length}` : `Total: ${visibleRecords.length}`}
          </span>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          <button
            type="button"
            onClick={() => {
              if (printPreview) {
                setPrintPreview(false);
              } else {
                setPrintPreview(true);
                requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F26722] hover:bg-[#D95616] text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            {printPreview ? (lang === 'bn' ? 'তালিকায় ফিরুন' : 'Back') : (lang === 'bn' ? 'প্রিন্ট (A4)' : 'Print (A4)')}
          </button>
        </div>
      </div>

      {/* Simple Print View OR 3-Column Table */}
      {printPreview ? (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}
            </button>
          </div>
          <PrintReportLayout
            title={lang === 'bn' ? 'আরপি (RP) রেজিস্টার' : 'RP REGISTER'}
            subtitle={`${periodSubtitle} · ${lang === 'bn' ? `মোট এন্ট্রি: ${visibleRecords.length}` : `Total: ${visibleRecords.length}`}`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone || '01711-488344'}
            preparedBy={userAccount?.fullName}
            statementDate={today}
          >
            <table className="w-full text-left border-collapse text-xs border border-slate-400">
              <thead>
                <tr className="border-b-2 border-slate-900 bg-slate-100">
                  <th className="py-2 px-3 w-20 border-r border-slate-400 text-center">
                    {lang === 'bn' ? 'ক্রমিক' : 'SL'}
                  </th>
                  <th className="py-2 px-3 border-r border-slate-400">
                    {lang === 'bn' ? 'রোগীর নাম' : 'Patient Name'}
                  </th>
                  <th className="py-2 px-3">
                    {lang === 'bn' ? 'পিসি ডাক্তারের নাম' : 'PC Doctor Name'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((rp, idx) => (
                  <tr key={rp.rpId} className="border-b border-slate-300">
                    <td className="py-2 px-3 text-center font-semibold tabular-nums border-r border-slate-300">
                      {idx + 1}
                    </td>
                    <td className="py-2 px-3 font-medium border-r border-slate-300">
                      {rp.patientName}
                    </td>
                    <td className="py-2 px-3">{rp.sourcePersonName || '-'}</td>
                  </tr>
                ))}
                {visibleRecords.length === 0 && (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </PrintReportLayout>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-orange-50/70 border-b border-orange-200 text-xs text-[#5C1F05]">
                  <th className="py-3 px-4 w-20 text-center font-bold">
                    {lang === 'bn' ? 'ক্রমিক' : 'SL'}
                  </th>
                  <th className="py-3 px-4 font-bold">
                    {lang === 'bn' ? 'রোগীর নাম' : 'Patient Name'}
                  </th>
                  <th className="py-3 px-4 font-bold">
                    {lang === 'bn' ? 'পিসি ডাক্তারের নাম' : 'PC Doctor Name'}
                  </th>
                  <th className="py-3 px-4 w-32 text-right font-bold">
                    {lang === 'bn' ? 'এডিট' : 'Edit'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRecords.map((rp, idx) => (
                  <tr
                    key={rp.rpId}
                    className={`hover:bg-orange-50/35 ${
                      editingRp?.rpId === rp.rpId ? 'bg-[#FFF0E6]' : ''
                    }`}
                  >
                    <td className="py-3 px-4 text-center font-bold text-[#F26722] tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {rp.patientName}
                    </td>
                    <td className="py-3 px-4 text-slate-800">
                      {rp.sourcePersonName || '-'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(rp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-200 bg-white hover:bg-orange-50 text-[#C9480B] text-xs font-semibold cursor-pointer"
                          title={lang === 'bn' ? 'এডিট করুন' : 'Edit'}
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'এডিট' : 'Edit'}</span>
                        </button>
                        {(isSuperAdmin || !rp.referralId) && (
                          <button
                            type="button"
                            onClick={() => handleArchive(rp)}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                            title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                          >
                            <Archive className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {visibleRecords.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-slate-500">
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
