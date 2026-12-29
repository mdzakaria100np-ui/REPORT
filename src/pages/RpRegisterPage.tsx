import { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit2,
  FileSpreadsheet,
  Lock,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { ReferralSource, RpRecord, RpStatus } from '../types/hospital';
import { softArchiveReferralAndRpPair, updateRpStatusSynced } from '../services/firestoreService';
import { formatDisplayDate, getDhakaDateString } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { matchesPeriod, PeriodMode } from '../utils/performanceMetrics';

interface RpRegisterPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function RpRegisterPage({ onToast }: RpRegisterPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const { rpRecords, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const currentMonth = today.slice(0, 7);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RpStatus>('ALL');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | ReferralSource>('ALL');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTH');
  const [dayFilter, setDayFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(currentMonth);
  const [printPreview, setPrintPreview] = useState(false);

  const [editingNoteRp, setEditingNoteRp] = useState<RpRecord | null>(null);
  const [noteText, setNoteText] = useState('');
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const periodScoped = useMemo(() => {
    return rpRecords.filter((rp) => matchesPeriod(rp.date, periodMode, dayFilter, monthFilter));
  }, [rpRecords, periodMode, dayFilter, monthFilter]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return periodScoped.filter((rp) => {
      if (statusFilter !== 'ALL' && rp.rpStatus !== statusFilter) return false;
      if (sourceFilter !== 'ALL' && rp.referralSourceType !== sourceFilter) return false;
      if (!q) return true;
      return (
        rp.rpId.toLowerCase().includes(q) ||
        rp.referralId.toLowerCase().includes(q) ||
        rp.patientId.toLowerCase().includes(q) ||
        rp.patientName.toLowerCase().includes(q) ||
        rp.patientMobile.includes(q) ||
        rp.sourcePersonName.toLowerCase().includes(q) ||
        rp.diagnosticTests.toLowerCase().includes(q)
      );
    });
  }, [periodScoped, searchTerm, statusFilter, sourceFilter]);

  const counts = useMemo(
    () => ({
      total: periodScoped.filter((r) => r.rpStatus !== 'Cancelled').length,
      notSubmitted: periodScoped.filter((r) => r.rpStatus === 'Not Submitted').length,
      submitted: periodScoped.filter((r) => r.rpStatus === 'Submitted').length,
      verified: periodScoped.filter((r) => r.rpStatus === 'Verified').length,
      cancelled: periodScoped.filter((r) => r.rpStatus === 'Cancelled').length,
    }),
    [periodScoped]
  );

  const changeRpStatus = async (rp: RpRecord, nextStatus: RpStatus, customNotes?: string) => {
    const finalNotes = customNotes !== undefined ? customNotes.trim() : rp.notes;
    setSaving(true);
    try {
      if (demoMode) {
        const nextSubmittedBy =
          nextStatus === 'Submitted' || nextStatus === 'Verified'
            ? rp.submittedBy || userAccount!.fullName
            : nextStatus === 'Not Submitted'
            ? ''
            : rp.submittedBy;
        const nextVerifiedBy =
          nextStatus === 'Verified'
            ? userAccount!.fullName
            : nextStatus === 'Not Submitted' || nextStatus === 'Submitted'
            ? ''
            : rp.verifiedBy;

        setDemoStore((prev) => ({
          ...prev,
          rpRecords: prev.rpRecords.map((item) =>
            item.rpId === rp.rpId
              ? {
                  ...item,
                  rpStatus: nextStatus,
                  submittedBy: nextSubmittedBy,
                  verifiedBy: nextVerifiedBy,
                  notes: finalNotes,
                }
              : item
          ),
          referrals: prev.referrals.map((ref) =>
            ref.referralId === rp.referralId
              ? { ...ref, submissionStatus: nextStatus, notes: finalNotes }
              : ref
          ),
        }));
      } else {
        await updateRpStatusSynced(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          rp,
          nextStatus,
          finalNotes,
          isSuperAdmin
        );
        await refreshAll();
      }
      setEditingNoteRp(null);
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (rp: RpRecord) => {
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          rpRecords: prev.rpRecords.filter((r) => r.rpId !== rp.rpId),
          referrals: prev.referrals.filter((r) => r.referralId !== rp.referralId),
        }));
      } else {
        await softArchiveReferralAndRpPair(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          rp.referralId,
          rp.rpId,
          null,
          rp,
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

  const periodSubtitle =
    periodMode === 'DAY'
      ? `${t.common.date}: ${formatDisplayDate(dayFilter)}`
      : periodMode === 'MONTH'
      ? `${t.common.month}: ${monthFilter}`
      : t.common.all;

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'সক্রিয় RP' : 'Active RP Records'}</p>
          <p className="text-2xl font-bold tabular-nums text-slate-900 mt-1">{counts.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.statuses['Not Submitted']}</p>
          <p className="text-2xl font-bold tabular-nums text-amber-700 mt-1">{counts.notSubmitted}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.statuses.Submitted}</p>
          <p className="text-2xl font-bold tabular-nums text-[#F26722] mt-1">{counts.submitted}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.statuses.Verified}</p>
          <p className="text-2xl font-bold tabular-nums text-[#047857] mt-1">{counts.verified}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">{t.statuses.Cancelled}</p>
          <p className="text-2xl font-bold tabular-nums text-[#F26722] mt-1">{counts.cancelled}</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'RP আইডি, রোগী, মোবাইল বা রেফারার...'
                    : 'RP ID, patient, mobile, or referrer...'
                }
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">
                {lang === 'bn' ? 'সময়কাল' : 'Period'}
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
                <input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums bg-white"
                />
              </div>
            )}

            {periodMode === 'DAY' && (
              <div>
                <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.date}</label>
                <input
                  type="date"
                  value={dayFilter}
                  onChange={(e) => setDayFilter(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums bg-white"
                />
              </div>
            )}

            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">
                {lang === 'bn' ? 'উৎস' : 'Source'}
              </label>
              <select
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value as 'ALL' | ReferralSource)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">{t.common.all}</option>
                <option value="PC Doctor">PC Doctor</option>
                <option value="Internal Staff">Internal Staff</option>
                <option value="Marketing Personnel">Marketing Personnel</option>
                <option value="General/Direct">General/Direct</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                exportToExcel(`rp-register-${monthFilter}`, 'RP Register', filtered, [
                  { header: 'RP ID', value: (r) => r.rpId },
                  { header: 'Referral ID', value: (r) => r.referralId },
                  { header: 'Date', value: (r) => formatDisplayDate(r.date) },
                  { header: 'Patient ID', value: (r) => r.patientId },
                  { header: 'Patient', value: (r) => r.patientName },
                  { header: 'Mobile', value: (r) => r.patientMobile },
                  { header: 'Source Type', value: (r) => r.referralSourceType },
                  { header: 'Referrer', value: (r) => r.sourcePersonName },
                  { header: 'Tests', value: (r) => r.diagnosticTests },
                  { header: 'Status', value: (r) => r.rpStatus },
                  { header: 'Submitted By', value: (r) => r.submittedBy },
                  { header: 'Verified By', value: (r) => r.verifiedBy },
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
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F26722] text-white rounded-lg text-xs font-medium"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? t.common.cancel : t.common.printPdf}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(['ALL', 'Not Submitted', 'Submitted', 'Verified', 'Cancelled'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md ${
                statusFilter === s ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {s === 'ALL' ? t.common.all : t.statuses[s]}
            </button>
          ))}
        </div>
      </div>

      {/* Inline RP Remarks Editor */}
      {editingNoteRp && (
        <div className="no-print bg-white border border-[#F26722]/30 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900">
              {lang === 'bn' ? 'RP মন্তব্য / নোট সম্পাদনা' : 'Update RP Submission Note'} ·{' '}
              <span className="font-mono text-[#F26722]">{editingNoteRp.rpId}</span>
            </h4>
            <span className="text-xs text-slate-500">
              {editingNoteRp.patientName} · {editingNoteRp.sourcePersonName}
            </span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder={lang === 'bn' ? 'জমা বা যাচাই সংক্রান্ত মন্তব্য লিখুন...' : 'Enter submission or verification note...'}
              className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => changeRpStatus(editingNoteRp, editingNoteRp.rpStatus, noteText)}
                className="px-3 py-2 text-xs font-medium bg-[#F26722] text-white rounded-lg"
              >
                {t.common.save}
              </button>
              {editingNoteRp.rpStatus === 'Not Submitted' && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => changeRpStatus(editingNoteRp, 'Submitted', noteText)}
                  className="px-3 py-2 text-xs font-medium bg-[#047857] text-white rounded-lg"
                >
                  {lang === 'bn' ? 'নোটসহ জমা দিন' : 'Save & Submit'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingNoteRp(null)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A4 Print Preview OR Table */}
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
            title={lang === 'bn' ? 'আরপি (RP) রেজিস্টার রিপোর্ট' : 'RP SUBMISSION & VERIFICATION REGISTER'}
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
                  <th className="py-2 px-2">RP ID</th>
                  <th className="py-2 px-2">Date</th>
                  <th className="py-2 px-2">Patient</th>
                  <th className="py-2 px-2">Source & Referrer</th>
                  <th className="py-2 px-2">Tests</th>
                  <th className="py-2 px-2">Submitted / Verified</th>
                  <th className="py-2 px-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((rp) => (
                  <tr key={rp.rpId}>
                    <td className="py-2 px-2 font-mono">{rp.rpId}</td>
                    <td className="py-2 px-2 tabular-nums">{formatDisplayDate(rp.date)}</td>
                    <td className="py-2 px-2">{rp.patientName} ({rp.patientMobile})</td>
                    <td className="py-2 px-2">{rp.sourcePersonName} ({rp.referralSourceType})</td>
                    <td className="py-2 px-2">{rp.diagnosticTests || '-'}</td>
                    <td className="py-2 px-2">{rp.submittedBy || '-'} / {rp.verifiedBy || '-'}</td>
                    <td className="py-2 px-2 font-semibold">{t.statuses[rp.rpStatus]}</td>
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
                  <th className="py-3 px-4 font-semibold">RP / Referral ID</th>
                  <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'উৎস ও রেফারার' : 'Source & Referrer'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'জমা ও যাচাই' : 'Submitted / Verified'}</th>
                  <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((rp) => {
                  const locked = rp.rpStatus === 'Verified' && !isSuperAdmin;
                  return (
                    <tr key={rp.rpId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs">
                        <p className="font-semibold text-[#F26722]">{rp.rpId}</p>
                        <p className="text-slate-400">{rp.referralId}</p>
                      </td>
                      <td className="py-3 px-4 tabular-nums text-xs text-slate-600">{formatDisplayDate(rp.date)}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{rp.patientName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{rp.patientMobile}</p>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className="font-medium text-slate-800">{rp.sourcePersonName}</p>
                        <p className="text-slate-500">
                          {rp.referralSourceType} · {rp.diagnosticTests || '-'}
                        </p>
                        {rp.notes && <p className="text-slate-400 mt-0.5">{rp.notes}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <p>{lang === 'bn' ? 'জমা' : 'Sub'}: {rp.submittedBy || '-'}</p>
                        <p>{lang === 'bn' ? 'যাচাই' : 'Ver'}: {rp.verifiedBy || '-'}</p>
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={
                            rp.rpStatus === 'Verified'
                              ? 'text-[#047857]'
                              : rp.rpStatus === 'Submitted'
                              ? 'text-[#F26722]'
                              : rp.rpStatus === 'Cancelled'
                              ? 'text-[#F26722]'
                              : 'text-amber-700'
                          }
                        >
                          {t.statuses[rp.rpStatus]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmArchiveId === rp.rpId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleArchive(rp)}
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
                        ) : locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-500 text-xs">
                            <Lock className="w-3 h-3" />
                            {t.statuses.Verified}
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteRp(rp);
                                setNoteText(rp.notes || '');
                              }}
                              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100"
                              title={t.common.notes}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {rp.rpStatus === 'Not Submitted' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => changeRpStatus(rp, 'Submitted')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#F26722]/30 text-[#F26722] hover:bg-[#FFF0E6] text-xs font-medium"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {lang === 'bn' ? 'জমা দিন' : 'Submit'}
                              </button>
                            )}
                            {rp.rpStatus !== 'Verified' && rp.rpStatus !== 'Cancelled' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => changeRpStatus(rp, 'Verified')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#F7941D]/35 text-[#B45309] hover:bg-[#FFF8EB] text-xs font-medium"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" />
                                {lang === 'bn' ? 'যাচাই' : 'Verify'}
                              </button>
                            )}
                            {rp.rpStatus !== 'Cancelled' && rp.rpStatus !== 'Verified' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => changeRpStatus(rp, 'Cancelled')}
                                className="p-1.5 rounded border border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6]"
                                title={t.common.cancel}
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isSuperAdmin && (rp.rpStatus === 'Verified' || rp.rpStatus === 'Cancelled') && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => changeRpStatus(rp, 'Submitted')}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-200 text-amber-800 hover:bg-amber-50 text-xs font-medium"
                                title={lang === 'bn' ? 'পুনরায় খুলুন' : 'Reopen to Submitted'}
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                {lang === 'bn' ? 'পুনরায় খুলুন' : 'Reopen'}
                              </button>
                            )}
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(rp.rpId)}
                                className="p-1.5 rounded border border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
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
