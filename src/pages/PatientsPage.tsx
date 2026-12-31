import { FormEvent, useMemo, useState } from 'react';
import { Plus, Search, Edit2, Eye, AlertCircle, FileSpreadsheet, Archive } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { Gender, PageKey, Patient } from '../types/hospital';
import { savePatient, softArchiveRecord } from '../services/firestoreService';
import { formatDisplayDate, generateRecordId, getDhakaDateString, isValidBdPhone } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';

interface PatientsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigate: (page: PageKey) => void;
}

export function PatientsPage({ onToast, onNavigate }: PatientsPageProps) {
  const { lang, userAccount, demoMode, hasPermission, isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const {
    patients,
    appointments,
    referrals,
    reportDeliveries,
    setPreselectedPatientId,
    refreshAll,
    setDemoStore,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [searchTerm, setSearchTerm] = useState('');
  const [genderFilter, setGenderFilter] = useState<'ALL' | Gender>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Patient | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const todayStr = getDhakaDateString();

  const [form, setForm] = useState({
    patientId: '',
    name: '',
    age: '',
    gender: 'Male' as Gender,
    mobile: '',
    address: '',
    registrationDate: todayStr,
  });

  const duplicateMobileMatches = useMemo(() => {
    const m = form.mobile.trim();
    if (!m || m.length < 6) return [];
    return patients.filter(
      (p) => p.mobile.includes(m) && (!editing || p.patientId !== editing.patientId)
    );
  }, [form.mobile, patients, editing]);

  const patientStats = useMemo(() => {
    const todayCount = patients.filter((p) => p.registrationDate === todayStr).length;
    const activeAptCount = appointments.filter((a) => a.appointmentStatus !== 'Cancelled').length;
    return {
      total: patients.length,
      todayCount,
      activeAptCount,
    };
  }, [patients, appointments, todayStr]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return patients.filter((p) => {
      if (genderFilter !== 'ALL' && p.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        p.patientId.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.mobile.includes(q) ||
        (p.address || '').toLowerCase().includes(q)
      );
    });
  }, [patients, searchTerm, genderFilter]);

  const openNew = () => {
    setEditing(null);
    setForm({
      patientId: generateRecordId('LB-P'),
      name: '',
      age: '',
      gender: 'Male',
      mobile: '',
      address: '',
      registrationDate: getDhakaDateString(),
    });
    setShowForm(true);
  };

  const openEdit = (p: Patient) => {
    setEditing(p);
    setForm({
      patientId: p.patientId,
      name: p.name,
      age: p.age,
      gender: p.gender,
      mobile: p.mobile,
      address: p.address,
      registrationDate: p.registrationDate,
    });
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2 || !form.age.trim() || !form.mobile.trim()) {
      onToast(
        'error',
        form.name.trim().length < 2 && form.name.trim().length > 0
          ? lang === 'bn'
            ? 'রোগীর নাম কমপক্ষে ২ অক্ষরের হতে হবে'
            : 'Patient name must be at least 2 characters'
          : t.common.requiredField
      );
      return;
    }
    if (!isValidBdPhone(form.mobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    setSaving(true);
    try {
      if (demoMode) {
        const rec: Patient = {
          patientId: form.patientId,
          name: form.name.trim(),
          age: form.age.trim(),
          gender: form.gender,
          mobile: form.mobile.trim(),
          address: form.address.trim(),
          registrationDate: form.registrationDate,
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({
          ...prev,
          patients: editing
            ? prev.patients.map((p) => (p.patientId === rec.patientId ? rec : p))
            : [rec, ...prev.patients],
        }));
      } else {
        await savePatient(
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

  const handleArchive = async (p: Patient) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'রোগীর রেকর্ড আর্কাইভের সতর্কতা' : 'Confirm Archive Patient',
      message:
        lang === 'bn'
          ? `আপনি কি রোগী "${p.name}" (${p.patientId})-এর রেকর্ড আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive patient "${p.name}" (${p.patientId})?`,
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
          patients: prev.patients.filter((item) => item.patientId !== p.patientId),
        }));
      } else {
        await softArchiveRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          'patients',
          p.patientId,
          'patients',
          p
        );
        await refreshAll();
      }
      if (selectedPatient?.patientId === p.patientId) {
        setSelectedPatient(null);
      }
      setConfirmArchiveId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleExportExcel = () => {
    exportToExcel(
      `patients-register-${getDhakaDateString()}`,
      'Patients',
      filtered,
      [
        { header: 'Patient ID', value: (p) => p.patientId },
        { header: 'Patient Name', value: (p) => p.name },
        { header: 'Age', value: (p) => p.age },
        { header: 'Gender', value: (p) => p.gender },
        { header: 'Mobile', value: (p) => p.mobile },
        { header: 'Address', value: (p) => p.address || '-' },
        { header: 'Registration Date', value: (p) => formatDisplayDate(p.registrationDate) },
      ]
    );
  };

  const patientHistory = useMemo(() => {
    if (!selectedPatient) return { apts: [], refs: [], reports: [] };
    return {
      apts: appointments.filter((a) => a.patientId === selectedPatient.patientId),
      refs: referrals.filter((r) => r.patientId === selectedPatient.patientId),
      reports: reportDeliveries.filter((d) => d.patientId === selectedPatient.patientId),
    };
  }, [selectedPatient, appointments, referrals, reportDeliveries]);

  return (
    <div className="space-y-5">
      {/* Compact Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট নিবন্ধিত রোগী' : 'Total Registered Patients'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{patientStats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'আজকের নতুন নিবন্ধন' : "Today's Registrations"}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{patientStats.todayCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'সক্রিয় অ্যাপয়েন্টমেন্ট' : 'Linked Appointments'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{patientStats.activeAptCount}</p>
        </div>
      </div>

      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'bn' ? 'রোগীর নাম, মোবাইল, ঠিকানা বা আইডি...' : 'Search name, mobile, address, or ID...'}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as 'ALL' | Gender)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="ALL">{lang === 'bn' ? 'সকল লিঙ্গ' : 'All Genders'}</option>
            <option value="Male">{lang === 'bn' ? 'পুরুষ (Male)' : 'Male'}</option>
            <option value="Female">{lang === 'bn' ? 'মহিলা (Female)' : 'Female'}</option>
            <option value="Other">{lang === 'bn' ? 'অন্যান্য (Other)' : 'Other'}</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {lang === 'bn' ? 'নতুন রোগী নিবন্ধন' : 'Register Patient'}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn' ? 'রোগীর তথ্য সম্পাদনা' : 'Edit Patient Record'
                : lang === 'bn' ? 'নতুন রোগী নিবন্ধন' : 'New Patient Registration'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.patientId}</span>
          </div>

          {duplicateMobileMatches.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {lang === 'bn'
                    ? 'এই মোবাইল নম্বরে বিদ্যমান রোগী পাওয়া গেছে — অপ্রয়োজনীয় ডুপ্লিকেট এড়িয়ে যান:'
                    : 'Existing patient(s) found with this mobile number — avoid creating duplicates:'}
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {duplicateMobileMatches.map((m) => (
                    <button
                      key={m.patientId}
                      type="button"
                      onClick={() => {
                        setShowForm(false);
                        setSelectedPatient(m);
                      }}
                      className="underline font-medium text-[#F26722]"
                    >
                      {m.name} ({m.patientId})
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
              </label>
              <input
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'বয়স *' : 'Age *'}
              </label>
              <input
                type="text"
                value={form.age}
                onChange={(e) => setForm({ ...form, age: e.target.value })}
                placeholder="35"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'লিঙ্গ *' : 'Gender *'}
              </label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as Gender })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Male">{lang === 'bn' ? 'পুরুষ (Male)' : 'Male'}</option>
                <option value="Female">{lang === 'bn' ? 'মহিলা (Female)' : 'Female'}</option>
                <option value="Other">{lang === 'bn' ? 'অন্যান্য (Other)' : 'Other'}</option>
              </select>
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

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'ঠিকানা' : 'Address'}
              </label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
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

      {/* Selected Patient 360 History Panel */}
      {selectedPatient && (
        <div className="bg-white border border-[#F26722]/30 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <p className="text-xs font-mono text-slate-500">{selectedPatient.patientId}</p>
              <h3 className="text-base font-bold text-slate-900">
                {selectedPatient.name} · {selectedPatient.age} · {selectedPatient.gender}
              </h3>
              <p className="text-xs text-slate-600">{selectedPatient.mobile} · {selectedPatient.address || '-'}</p>
            </div>
            <div className="flex items-center gap-2">
              {hasPermission('appointments') && (
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedPatientId(selectedPatient.patientId);
                    onNavigate('appointments');
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] text-white rounded-lg"
                >
                  {t.dashboard.newAppointment}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedPatient(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-slate-900 mb-2">
                {lang === 'bn' ? 'পূর্ববর্তী অ্যাপয়েন্টমেন্ট' : 'Appointments'} ({patientHistory.apts.length})
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {patientHistory.apts.map((a) => (
                  <div key={a.appointmentId} className="pb-1.5 border-b border-slate-100">
                    <p className="font-medium text-slate-800">{formatDisplayDate(a.date)} · #{a.serialNumber}</p>
                    <p className="text-slate-500">{a.doctorName} · {t.statuses[a.attendanceStatus]}</p>
                  </div>
                ))}
                {patientHistory.apts.length === 0 && <p className="text-slate-400">{t.common.noRecords}</p>}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-slate-900 mb-2">
                {lang === 'bn' ? 'পূর্ববর্তী রেফারেল' : 'Referrals'} ({patientHistory.refs.length})
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {patientHistory.refs.map((r) => (
                  <div key={r.referralId} className="pb-1.5 border-b border-slate-100">
                    <p className="font-medium text-slate-800">{formatDisplayDate(r.date)} · {r.referralSourceType}</p>
                    <p className="text-slate-500">{r.diagnosticTests || '-'} · {t.statuses[r.submissionStatus]}</p>
                  </div>
                ))}
                {patientHistory.refs.length === 0 && <p className="text-slate-400">{t.common.noRecords}</p>}
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-3">
              <p className="font-semibold text-slate-900 mb-2">
                {lang === 'bn' ? 'লিঙ্কড ডায়াগনস্টিক রিপোর্ট' : 'Diagnostic Reports'} ({patientHistory.reports.length})
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {patientHistory.reports.map((d) => (
                  <div key={d.reportId} className="pb-1.5 border-b border-slate-100">
                    <p className="font-medium text-slate-800">{d.reportId} · {d.reportCategory}</p>
                    <p className="text-slate-500">{d.reportType} · {t.statuses[d.deliveryStatus]}</p>
                  </div>
                ))}
                {patientHistory.reports.length === 0 && <p className="text-slate-400">{t.common.noRecords}</p>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Patients Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী আইডি' : 'Patient ID'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগীর নাম' : 'Patient Name'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'বয়স ও লিঙ্গ' : 'Age / Gender'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'মোবাইল' : 'Mobile'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ঠিকানা' : 'Address'}</th>
                <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'নিবন্ধনের তারিখ' : 'Reg. Date'}</th>
                <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr key={p.patientId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-xs text-[#F26722] font-semibold">{p.patientId}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{p.age} · {p.gender}</td>
                  <td className="py-3 px-4 tabular-nums text-slate-700">{p.mobile}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{p.address || '-'}</td>
                  <td className="py-3 px-4 tabular-nums text-xs text-slate-600">{formatDisplayDate(p.registrationDate)}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedPatient(p)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title={lang === 'bn' ? 'রোগীর ইতিহাস' : 'View History'}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title={t.common.edit}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {isSuperAdmin && (
                        confirmArchiveId === p.patientId ? (
                          <div className="inline-flex items-center gap-1 bg-[#FFF0E6] border border-[#9A3406]/35 rounded-lg px-2 py-0.5 text-[11.5px]">
                            <button
                              type="button"
                              onClick={() => handleArchive(p)}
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
                            onClick={() => setConfirmArchiveId(p.patientId)}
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
    </div>
  );
}
