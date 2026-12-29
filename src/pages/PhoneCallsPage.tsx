import { FormEvent, useMemo, useState } from 'react';
import { Plus, Search, Edit2, PhoneCall as PhoneIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { CallStatus, PhoneCall } from '../types/hospital';
import { savePhoneCall } from '../services/firestoreService';
import { formatDisplayDate, formatDisplayTime12h, generateRecordId, getDhakaDateString, getDhakaDisplayTime, isValidBdPhone } from '../utils/timezone';

interface PhoneCallsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function PhoneCallsPage({ onToast }: PhoneCallsPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin } = useAuth();
  const { phoneCalls, doctors, staff, refreshAll, setDemoStore } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'ALL' | 'FOLLOW_UP'>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<PhoneCall | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    callId: '',
    date: getDhakaDateString(),
    time: getDhakaDisplayTime(),
    callerName: '',
    mobile: '',
    subject: '',
    doctorName: '',
    reportId: '',
    handledBy: userAccount?.fullName || '',
    details: '',
    followUpRequired: false,
    followUpDate: '',
    callStatus: 'Open' as CallStatus,
  });

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return phoneCalls.filter((c) => {
      if (filterMode === 'FOLLOW_UP' && (!c.followUpRequired || c.callStatus === 'Resolved' || c.callStatus === 'Closed')) {
        return false;
      }
      if (!q) return true;
      return (
        c.callId.toLowerCase().includes(q) ||
        c.callerName.toLowerCase().includes(q) ||
        c.mobile.includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.handledBy.toLowerCase().includes(q) ||
        c.reportId.toLowerCase().includes(q)
      );
    });
  }, [phoneCalls, searchTerm, filterMode]);

  const pendingFollowUpCount = useMemo(
    () => phoneCalls.filter((c) => c.followUpRequired && c.callStatus !== 'Resolved' && c.callStatus !== 'Closed').length,
    [phoneCalls]
  );

  const openNew = () => {
    setEditing(null);
    setForm({
      callId: generateRecordId('CALL'),
      date: getDhakaDateString(),
      time: getDhakaDisplayTime(),
      callerName: '',
      mobile: '',
      subject: '',
      doctorName: '',
      reportId: '',
      handledBy: userAccount?.fullName || '',
      details: '',
      followUpRequired: false,
      followUpDate: '',
      callStatus: 'Open',
    });
    setShowForm(true);
  };

  const openEdit = (call: PhoneCall) => {
    setEditing(call);
    setForm({
      callId: call.callId,
      date: call.date,
      time: call.time,
      callerName: call.callerName,
      mobile: call.mobile,
      subject: call.subject,
      doctorName: call.doctorName,
      reportId: call.reportId,
      handledBy: call.handledBy,
      details: call.details,
      followUpRequired: call.followUpRequired,
      followUpDate: call.followUpDate,
      callStatus: call.callStatus,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.callerName.trim() || !form.mobile.trim() || !form.subject.trim() || !form.handledBy.trim()) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (!isValidBdPhone(form.mobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const rec: PhoneCall = {
          ...form,
          callerName: form.callerName.trim(),
          mobile: form.mobile.trim(),
          subject: form.subject.trim(),
          doctorName: form.doctorName.trim(),
          reportId: form.reportId.trim(),
          handledBy: form.handledBy.trim(),
          details: form.details.trim(),
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          phoneCalls: editing
            ? prev.phoneCalls.map((c) => (c.callId === rec.callId ? rec : c))
            : [rec, ...prev.phoneCalls],
        }));
      } else {
        await savePhoneCall(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          form,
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

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'bn' ? 'কলার, মোবাইল, বিষয় বা স্টাফ...' : 'Caller, mobile, subject, staff...'}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFilterMode('ALL')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                filterMode === 'ALL' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.common.all} ({phoneCalls.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('FOLLOW_UP')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                filterMode === 'FOLLOW_UP' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {lang === 'bn' ? 'ফলো-আপ বাকি' : 'Pending Follow-Up'} ({pendingFollowUpCount})
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg shrink-0"
        >
          <Plus className="w-4 h-4" />
          {lang === 'bn' ? 'নতুন কল রেকর্ড' : 'Log Phone Call'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <PhoneIcon className="w-4 h-4 text-[#F26722]" />
              {editing
                ? lang === 'bn' ? 'ফোন কল সম্পাদনা' : 'Update Phone Call'
                : lang === 'bn' ? 'নতুন ফোন কল রেজিস্টার' : 'New Phone Call Log'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.callId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date} *</label>
              <input
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.time} *</label>
              <input
                type="text"
                value={form.time}
                onChange={(e) => setForm({ ...form, time: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'কলারের নাম *' : 'Caller Name *'}
              </label>
              <input
                type="text"
                value={form.callerName}
                onChange={(e) => setForm({ ...form, callerName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
              </label>
              <input
                type="text"
                value={form.mobile}
                onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'কলের বিষয় *' : 'Call Subject *'}
              </label>
              <input
                type="text"
                value={form.subject}
                onChange={(e) => setForm({ ...form, subject: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'কল গ্রহণকারী স্টাফ *' : 'Handled By *'}
              </label>
              <input
                type="text"
                list="call-staff-list"
                value={form.handledBy}
                onChange={(e) => setForm({ ...form, handledBy: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
              <datalist id="call-staff-list">
                {staff.map((s) => (
                  <option key={s.staffId} value={s.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'সংশ্লিষ্ট ডাক্তার (যদি থাকে)' : 'Relevant Doctor'}
              </label>
              <input
                type="text"
                list="call-doctors-list"
                value={form.doctorName}
                onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="call-doctors-list">
                {doctors.map((d) => (
                  <option key={d.doctorId} value={d.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'সংশ্লিষ্ট রিপোর্ট আইডি' : 'Relevant Report ID'}
              </label>
              <input
                type="text"
                value={form.reportId}
                onChange={(e) => setForm({ ...form, reportId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.status}</label>
              <select
                value={form.callStatus}
                onChange={(e) => setForm({ ...form, callStatus: e.target.value as CallStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Open">{t.statuses.Open}</option>
                <option value="Pending Follow-Up">{t.statuses['Pending Follow-Up']}</option>
                <option value="Resolved">{t.statuses.Resolved}</option>
                <option value="Closed">{t.statuses.Closed}</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'কলের বিস্তারিত বিবরণ' : 'Call Details'}
              </label>
              <input
                type="text"
                value={form.details}
                onChange={(e) => setForm({ ...form, details: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex items-end gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 py-2">
                <input
                  type="checkbox"
                  checked={form.followUpRequired}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      followUpRequired: e.target.checked,
                      callStatus: e.target.checked ? 'Pending Follow-Up' : form.callStatus,
                    })
                  }
                  className="rounded border-slate-300"
                />
                {lang === 'bn' ? 'ফলো-আপ প্রয়োজন' : 'Follow-up Required'}
              </label>
              {form.followUpRequired && (
                <input
                  type="date"
                  value={form.followUpDate}
                  onChange={(e) => setForm({ ...form, followUpDate: e.target.value })}
                  className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg tabular-nums"
                />
              )}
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

      {/* Calls Register Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-3 px-4 font-semibold">Call ID / Time</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'কলার ও মোবাইল' : 'Caller'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'বিষয় ও বিবরণ' : 'Subject & Details'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'গ্রহণকারী স্টাফ' : 'Handled By'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ফলো-আপ' : 'Follow-Up'}</th>
                <th className="py-3 px-4 font-semibold">{t.common.status}</th>
                <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => (
                <tr key={c.callId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 text-xs">
                    <p className="font-mono font-semibold text-[#F26722]">{c.callId}</p>
                    <p className="text-slate-500 tabular-nums">{formatDisplayDate(c.date)} · {formatDisplayTime12h(c.time)}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900">{c.callerName}</p>
                    <p className="text-xs text-slate-500 tabular-nums">{c.mobile}</p>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-slate-800">{c.subject}</p>
                    <p className="text-xs text-slate-500 line-clamp-2">
                      {c.details || '-'} {c.reportId ? `· Report: ${c.reportId}` : ''} {c.doctorName ? `· ${c.doctorName}` : ''}
                    </p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">{c.handledBy}</td>
                  <td className="py-3 px-4 text-xs tabular-nums">
                    {c.followUpRequired ? (
                      <span className="text-amber-700 font-medium">{c.followUpDate ? formatDisplayDate(c.followUpDate) : 'Required'}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    <span className={
                      c.callStatus === 'Resolved' || c.callStatus === 'Closed'
                        ? 'text-[#047857]'
                        : c.callStatus === 'Pending Follow-Up'
                        ? 'text-amber-700'
                        : 'text-[#F26722]'
                    }>
                      {t.statuses[c.callStatus]}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(c)}
                      className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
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
    </div>
  );
}
