import { useMemo, useState } from 'react';
import {
  Archive,
  Check,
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
import { getReferralSourceLabel, ReferralSource, RpRecord, RpStatus } from '../types/hospital';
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

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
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

  const selectableRows = useMemo(
    () => filtered.filter((rp) => !(rp.rpStatus === 'Verified' && !isSuperAdmin) && rp.rpStatus !== 'Cancelled'),
    [filtered, isSuperAdmin]
  );

  const selectedRecords = useMemo(
    () => selectableRows.filter((rp) => selectedIds.includes(rp.rpId)),
    [selectableRows, selectedIds]
  );

  const toggleSelect = (rpId: string) => {
    setSelectedIds((prev) =>
      prev.includes(rpId) ? prev.filter((id) => id !== rpId) : [...prev, rpId]
    );
  };

  const toggleSelectAll = () => {
    if (selectedRecords.length === selectableRows.length && selectableRows.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableRows.map((rp) => rp.rpId));
    }
  };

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
      setSelectedIds((prev) => prev.filter((id) => id !== rp.rpId));
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleBulkStatusChange = async (targetStatus: 'Submitted' | 'Verified') => {
    const targets = selectedRecords.filter((rp) =>
      targetStatus === 'Submitted' ? rp.rpStatus === 'Not Submitted' : rp.rpStatus !== 'Verified'
    );
    if (targets.length === 0) {
      onToast(
        'info',
        lang === 'bn'
          ? 'নির্বাচিত রেকর্ডগুলোর মধ্যে পরিবর্তন করার মতো কোনো RP নেই।'
          : 'No eligible RP records in selection.'
      );
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const targetIdSet = new Set(targets.map((x) => x.rpId));
        const targetRefSet = new Set(targets.map((x) => x.referralId));
        setDemoStore((prev) => ({
          ...prev,
          rpRecords: prev.rpRecords.map((item) =>
            targetIdSet.has(item.rpId)
              ? {
                  ...item,
                  rpStatus: targetStatus,
                  submittedBy: item.submittedBy || userAccount!.fullName,
                  verifiedBy: targetStatus === 'Verified' ? userAccount!.fullName : item.verifiedBy,
                }
              : item
          ),
          referrals: prev.referrals.map((ref) =>
            targetRefSet.has(ref.referralId) ? { ...ref, submissionStatus: targetStatus } : ref
          ),
        }));
      } else {
        for (const rp of targets) {
          await updateRpStatusSynced(
            { uid: userAccount!.uid, username: userAccount!.fullName },
            rp,
            targetStatus,
            rp.notes || '',
            isSuperAdmin
          );
        }
        await refreshAll();
      }
      setSelectedIds([]);
      onToast(
        'success',
        lang === 'bn'
          ? `${targets.length}টি RP এক সাথে ${targetStatus === 'Submitted' ? 'জমা' : 'যাচাই'} সম্পন্ন হয়েছে।`
          : `${targets.length} RP record(s) marked as ${targetStatus}.`
      );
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
      setSelectedIds((prev) => prev.filter((id) => id !== rp.rpId));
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
      {/* Clean 4-Card KPI Summary Strip */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'সক্রিয় RP রেকর্ড' : 'Active RP Records'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">
            {counts.total}
            {counts.cancelled > 0 && (
              <span className="text-xs font-normal text-slate-400 ml-1.5">
                ({counts.cancelled} {lang === 'bn' ? 'বাতিল' : 'cancelled'})
              </span>
            )}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{t.statuses['Not Submitted']}</p>
          <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">{counts.notSubmitted}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{t.statuses.Submitted}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{counts.submitted}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{t.statuses.Verified}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{counts.verified}</p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Not Submitted', 'Submitted', 'Verified', 'Cancelled'] as const).map((s) => (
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
              {(['MONTH', 'DAY', 'ALL'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriodMode(p)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    periodMode === p ? 'bg-white text-[#F26722] shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {p === 'MONTH' ? (lang === 'bn' ? 'মাসিক' : 'Monthly') : p === 'DAY' ? (lang === 'bn' ? 'দৈনিক' : 'Daily') : t.common.all}
                </button>
              ))}
            </div>

            {periodMode === 'MONTH' && (
              <input
                type="month"
                value={monthFilter}
                onChange={(e) => setMonthFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums bg-white"
              />
            )}

            {periodMode === 'DAY' && (
              <input
                type="date"
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums bg-white"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                exportToExcel(`rp-register-${monthFilter}`, 'RP Register', filtered, [
                  { header: 'RP ID', value: (r) => r.rpId },
                  { header: 'Referral ID', value: (r) => r.referralId },
                  { header: 'Date', value: (r) => formatDisplayDate(r.date) },
                  { header: 'Patient', value: (r) => r.patientName },
                  { header: 'Mobile', value: (r) => r.patientMobile },
                  { header: 'Source Type', value: (r) => getReferralSourceLabel(r.referralSourceType, lang) },
                  { header: 'Referrer', value: (r) => r.sourcePersonName },
                  { header: 'Tests', value: (r) => r.diagnosticTests },
                  { header: 'Status', value: (r) => r.rpStatus },
                  { header: 'Submitted By', value: (r) => r.submittedBy },
                  { header: 'Verified By', value: (r) => r.verifiedBy },
                  { header: 'Notes', value: (r) => r.notes },
                ])
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>
            <button
              type="button"
              onClick={() => setPrintPreview(!printPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F26722] hover:bg-[#D95616] text-white rounded-lg text-xs font-medium"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? t.common.cancel : t.common.printPdf}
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
                  ? 'RP আইডি, রোগী, মোবাইল বা রেফারারের নাম...'
                  : 'RP ID, patient, mobile, or referrer...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'ALL' | ReferralSource)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white sm:w-72"
          >
            <option value="ALL">{lang === 'bn' ? 'সকল উৎস' : 'All Sources'}</option>
            <option value="PC Doctor">{getReferralSourceLabel('PC Doctor', lang)}</option>
            <option value="Internal Staff">{getReferralSourceLabel('Internal Staff', lang)}</option>
            <option value="Marketing Personnel">{getReferralSourceLabel('Marketing Personnel', lang)}</option>
            <option value="General/Direct">{getReferralSourceLabel('General/Direct', lang)}</option>
          </select>
        </div>
      </div>

      {/* One-Click Bulk RP Action Bar */}
      {selectedRecords.length > 0 && !printPreview && (
        <div className="no-print bg-[#FFF0E6] border border-[#F26722]/40 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-[#5C1F05]">
            {lang === 'bn'
              ? `নির্বাচিত: ${selectedRecords.length}টি RP রেকর্ড`
              : `Selected: ${selectedRecords.length} RP record(s)`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {selectedRecords.some((r) => r.rpStatus === 'Not Submitted') && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleBulkStatusChange('Submitted')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'এক সাথে জমা দিন' : 'Bulk Submit'}
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => handleBulkStatusChange('Verified')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#047857] hover:bg-[#065f46] text-white text-xs font-semibold"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'এক সাথে যাচাই করুন' : 'Bulk Verify'}
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium"
            >
              {lang === 'bn' ? 'বাতিল' : 'Clear'}
            </button>
          </div>
        </div>
      )}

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
            <div className="grid grid-cols-4 gap-2 mb-3 text-xs border border-slate-300 rounded p-2">
              <div>{lang === 'bn' ? 'সক্রিয়' : 'Active'}: <strong>{counts.total}</strong></div>
              <div>{t.statuses['Not Submitted']}: <strong>{counts.notSubmitted}</strong></div>
              <div>{t.statuses.Submitted}: <strong>{counts.submitted}</strong></div>
              <div>{t.statuses.Verified}: <strong>{counts.verified}</strong></div>
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  <th className="py-2 px-2">RP ID</th>
                  <th className="py-2 px-2">{t.common.date}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'উৎস ও রেফারার' : 'Source & Referrer'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'টেস্টসমূহ' : 'Tests'}</th>
                  <th className="py-2 px-2">{lang === 'bn' ? 'জমা / যাচাই' : 'Sub / Ver'}</th>
                  <th className="py-2 px-2">{t.common.status}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((rp) => (
                  <tr key={rp.rpId}>
                    <td className="py-2 px-2 font-mono">{rp.rpId}</td>
                    <td className="py-2 px-2 tabular-nums">{formatDisplayDate(rp.date)}</td>
                    <td className="py-2 px-2">
                      {rp.patientName}
                      {rp.patientMobile ? ` (${rp.patientMobile})` : ''}
                    </td>
                    <td className="py-2 px-2">
                      {rp.sourcePersonName} ({getReferralSourceLabel(rp.referralSourceType, lang)})
                    </td>
                    <td className="py-2 px-2">{rp.diagnosticTests || '-'}</td>
                    <td className="py-2 px-2">
                      {rp.submittedBy || '-'} / {rp.verifiedBy || '-'}
                    </td>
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
                  <th className="py-3 px-3 w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                        selectableRows.length > 0 && selectedRecords.length === selectableRows.length
                          ? 'bg-[#F26722] border-[#F26722] text-white'
                          : 'bg-white border-slate-300'
                      }`}
                      title={lang === 'bn' ? 'সব সিলেক্ট করুন' : 'Select All'}
                    >
                      {selectableRows.length > 0 && selectedRecords.length === selectableRows.length && (
                        <Check className="w-3 h-3" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-3 font-semibold">{t.common.date}</th>
                  <th className="py-3 px-3 font-semibold">{lang === 'bn' ? 'RP / রেফারেল আইডি' : 'RP / Referral ID'}</th>
                  <th className="py-3 px-3 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-3 px-3 font-semibold">{lang === 'bn' ? 'উৎস ও রেফারার' : 'Source & Referrer'}</th>
                  <th className="py-3 px-3 font-semibold">{lang === 'bn' ? 'জমা ও যাচাই' : 'Submitted / Verified'}</th>
                  <th className="py-3 px-3 font-semibold">{t.common.status}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((rp) => {
                  const locked = rp.rpStatus === 'Verified' && !isSuperAdmin;
                  const canSelect = !locked && rp.rpStatus !== 'Cancelled';
                  const isChecked = selectedIds.includes(rp.rpId);
                  return (
                    <tr
                      key={rp.rpId}
                      className={`hover:bg-slate-50/70 ${isChecked ? 'bg-[#FFF8F3]' : ''}`}
                    >
                      <td className="py-3 px-3">
                        {canSelect ? (
                          <button
                            type="button"
                            onClick={() => toggleSelect(rp.rpId)}
                            className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${
                              isChecked
                                ? 'bg-[#F26722] border-[#F26722] text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {isChecked && <Check className="w-3 h-3" />}
                          </button>
                        ) : null}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(rp.date)}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs whitespace-nowrap">
                        <p className="font-semibold text-[#F26722]">{rp.rpId}</p>
                        <p className="text-slate-400">{rp.referralId}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-semibold text-slate-900">{rp.patientName}</p>
                        {rp.patientMobile && (
                          <p className="text-xs text-slate-500 tabular-nums">{rp.patientMobile}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs">
                        <p className="font-semibold text-slate-800">{rp.sourcePersonName}</p>
                        <p className="text-slate-500">{getReferralSourceLabel(rp.referralSourceType, lang)}</p>
                        {rp.diagnosticTests && (
                          <p className="text-slate-600 mt-0.5">{rp.diagnosticTests}</p>
                        )}
                        {rp.notes && <p className="text-slate-400 mt-0.5">{rp.notes}</p>}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">
                        <p>
                          {lang === 'bn' ? 'জমা' : 'Sub'}:{' '}
                          <span className="font-medium text-slate-800">{rp.submittedBy || '-'}</span>
                        </p>
                        <p>
                          {lang === 'bn' ? 'যাচাই' : 'Ver'}:{' '}
                          <span className="font-medium text-slate-800">{rp.verifiedBy || '-'}</span>
                        </p>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border ${
                            rp.rpStatus === 'Verified'
                              ? 'bg-emerald-50 border-emerald-200 text-[#047857]'
                              : rp.rpStatus === 'Submitted'
                              ? 'bg-[#FFF0E6] border-[#F26722]/30 text-[#C9480B]'
                              : rp.rpStatus === 'Cancelled'
                              ? 'bg-slate-100 border-slate-200 text-slate-500'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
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
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F26722] hover:bg-[#D95616] text-white text-xs font-semibold"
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
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#047857] hover:bg-[#065f46] text-white text-xs font-semibold"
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
                                {lang === 'bn' ? 'খুলুন' : 'Reopen'}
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
