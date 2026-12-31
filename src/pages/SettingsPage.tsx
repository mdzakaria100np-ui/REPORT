import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import { Database, Download, HardDriveUpload, Save, ServerCog, ShieldAlert, Upload, Users } from 'lucide-react';
import { DEFAULT_SETTINGS, useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import {
  gatherFullHospitalBackup,
  initializeHospitalBaseline,
  restoreHospitalBackup,
  saveHospitalSettings,
} from '../services/firestoreService';
import { Language } from '../types/hospital';
import { exportFullJsonBackup } from '../utils/exportUtils';
import { formatDisplayDate, getDhakaDateString, getDhakaDisplayTime } from '../utils/timezone';

interface SettingsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function SettingsPage({ onToast }: SettingsPageProps) {
  const { lang, userAccount, settings, demoMode, isSuperAdmin, refreshProfile } = useAuth();
  const {
    staff,
    tests,
    doctors,
    patients,
    appointments,
    reportEntries,
    reportDeliveries,
    referrals,
    rpRecords,
    otRecords,
    ultrasoundAccounts,
    ecgAccounts,
    refreshAll,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const confirm = useConfirm();
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [initializingBase, setInitializingBase] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);

  const [form, setForm] = useState({
    hospitalNameBn: settings?.hospitalNameBn || DEFAULT_SETTINGS.hospitalNameBn,
    hospitalNameEn: settings?.hospitalNameEn || DEFAULT_SETTINGS.hospitalNameEn,
    softwareTitleBn: settings?.softwareTitleBn || DEFAULT_SETTINGS.softwareTitleBn,
    softwareTitleEn: settings?.softwareTitleEn || DEFAULT_SETTINGS.softwareTitleEn,
    addressBn: settings?.addressBn || DEFAULT_SETTINGS.addressBn,
    addressEn: settings?.addressEn || DEFAULT_SETTINGS.addressEn,
    phone: settings?.phone || DEFAULT_SETTINGS.phone,
    defaultLanguage: (settings?.defaultLanguage || DEFAULT_SETTINGS.defaultLanguage) as Language,
    inChargeDefaultName: settings?.inChargeDefaultName || DEFAULT_SETTINGS.inChargeDefaultName,
    whatsappIntegrationNote:
      settings?.whatsappIntegrationNote || DEFAULT_SETTINGS.whatsappIntegrationNote,
  });

  useEffect(() => {
    if (settings) {
      setForm({
        hospitalNameBn: settings.hospitalNameBn,
        hospitalNameEn: settings.hospitalNameEn,
        softwareTitleBn: settings.softwareTitleBn,
        softwareTitleEn: settings.softwareTitleEn,
        addressBn: settings.addressBn,
        addressEn: settings.addressEn,
        phone: settings.phone,
        defaultLanguage: settings.defaultLanguage,
        inChargeDefaultName: settings.inChargeDefaultName,
        whatsappIntegrationNote: settings.whatsappIntegrationNote,
      });
    }
  }, [settings]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!userAccount) return;

    if (
      form.hospitalNameBn.trim().length < 2 ||
      form.hospitalNameEn.trim().length < 2 ||
      form.softwareTitleBn.trim().length < 2 ||
      form.softwareTitleEn.trim().length < 2
    ) {
      onToast('error', t.common.requiredField);
      return;
    }

    if (demoMode) {
      onToast(
        'info',
        lang === 'bn'
          ? 'ডেমো মোডে সেটিংস শুধুমাত্র প্রদর্শন করা হয়, ডাটাবেসে সংরক্ষণ করা হয় না।'
          : 'Demo Sandbox does not persist global configuration to Supabase.'
      );
      return;
    }

    setSavingSettings(true);
    try {
      await saveHospitalSettings(
        { uid: userAccount.uid, username: userAccount.fullName },
        {
          ...form,
          lastBackupExportAt: settings?.lastBackupExportAt || '',
          lastBackupExportBy: settings?.lastBackupExportBy || '',
        },
        settings
      );
      await refreshProfile();
      onToast('success', t.common.savedSuccess);
    } catch (err) {
      onToast('error', (err as Error)?.message || t.common.errorOccurred);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleInitializeBaseline = async () => {
    if (!userAccount) return;
    if (demoMode) {
      onToast(
        'info',
        lang === 'bn'
          ? 'ডেমো স্যান্ডবক্সে ইতিমধ্যে ১৬ জন স্টাফ ও নমুনা তথ্য রয়েছে।'
          : 'Demo Sandbox already includes 16 sample staff slots and baseline data.'
      );
      return;
    }

    setInitializingBase(true);
    try {
      const res = await initializeHospitalBaseline({
        uid: userAccount.uid,
        username: userAccount.fullName,
      });
      await refreshAll();
      onToast(
        'success',
        lang === 'bn'
          ? `বেসলাইন সেটআপ সম্পন্ন: ${res.categoriesAdded}টি টেস্ট ক্যাটাগরি ও রোল কনফিগারেশন তৈরি হয়েছে।`
          : `Baseline initialized: ${res.categoriesAdded} test categories and default roles configured.`
      );
    } catch (err) {
      onToast('error', (err as Error)?.message || t.common.errorOccurred);
    } finally {
      setInitializingBase(false);
    }
  };

  const handleFullBackupExport = async () => {
    if (!userAccount) return;

    const todayStr = getDhakaDateString();
    const timeStr = getDhakaDisplayTime();
    const stampLabel = `${formatDisplayDate(todayStr)} ${timeStr} (Asia/Dhaka)`;
    const filename = `LB-Hospital-Full-Backup-${todayStr}.json`;

    if (demoMode) {
      exportFullJsonBackup(filename, {
        exportedAt: stampLabel,
        exportedBy: userAccount.fullName,
        mode: 'demo_sandbox',
        collections: {
          doctors,
          staff,
          patients,
          appointments,
          reportEntries,
          reportDeliveries,
          referrals,
          rpRecords,
          tests,
          otRecords,
          ultrasoundAccounts,
          ecgAccounts,
        },
      });
      onToast('success', lang === 'bn' ? 'ডেমো ব্যাকআপ JSON ডাউনলোড হয়েছে।' : 'Demo JSON backup downloaded.');
      return;
    }

    setExportingBackup(true);
    try {
      const payload = await gatherFullHospitalBackup({
        uid: userAccount.uid,
        username: userAccount.fullName,
      });
      exportFullJsonBackup(filename, payload);

      // Persist backup metadata only after JSON export completes
      await saveHospitalSettings(
        { uid: userAccount.uid, username: userAccount.fullName },
        {
          ...form,
          lastBackupExportAt: stampLabel,
          lastBackupExportBy: userAccount.fullName,
        },
        settings
      );
      await refreshProfile();
      await refreshAll();

      onToast(
        'success',
        lang === 'bn'
          ? 'সম্পূর্ণ ডাটাবেস ব্যাকআপ ডাউনলোড এবং অডিট লগে সংরক্ষিত হয়েছে।'
          : 'Full database backup downloaded and logged.'
      );
    } catch (err) {
      onToast('error', (err as Error)?.message || t.common.errorOccurred);
    } finally {
      setExportingBackup(false);
    }
  };

  const handleRestoreFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !userAccount) return;

    if (demoMode) {
      onToast(
        'info',
        lang === 'bn'
          ? 'ডেমো মোডে ব্যাকআপ রিস্টোর বন্ধ রয়েছে।'
          : 'Backup restore is disabled in Demo Sandbox.'
      );
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { collections?: Record<string, unknown[]>; exportedAt?: string };
      if (!parsed || typeof parsed !== 'object' || !parsed.collections || typeof parsed.collections !== 'object') {
        onToast(
          'error',
          lang === 'bn'
            ? 'সঠিক ব্যাকআপ JSON ফাইল নির্বাচন করুন (collections পাওয়া যায়নি)।'
            : 'Invalid backup JSON format.'
        );
        return;
      }

      const entries = Object.entries(parsed.collections).filter(
        ([, val]) => Array.isArray(val) && val.length > 0
      );
      const totalRecords = entries.reduce((sum, [, val]) => sum + val.length, 0);

      if (totalRecords === 0) {
        onToast(
          'error',
          lang === 'bn' ? 'এই ব্যাকআপ ফাইলে কোনো রেকর্ড পাওয়া যায়নি।' : 'No records found in backup file.'
        );
        return;
      }

      const ok = await confirm({
        title: lang === 'bn' ? 'সতর্কতা! ব্যাকআপ রিস্টোর করবেন?' : 'Restore Backup Confirmation',
        message:
          lang === 'bn'
            ? `ফাইল: ${file.name} (${entries.length}টি টেবিল, মোট ${totalRecords}টি রেকর্ড)। রিস্টোর করলে একই আইডির রেকর্ডগুলো ব্যাকআপের তথ্য দিয়ে আপডেট হবে। আপনি কি নিশ্চিত?`
            : `Restore ${totalRecords} records across ${entries.length} tables from ${file.name}? Matching IDs will be overwritten safely.`,
        confirmText: lang === 'bn' ? 'হ্যাঁ, রিস্টোর করুন' : 'Yes, Restore',
        cancelText: lang === 'bn' ? 'না, বাতিল' : 'Cancel',
        variant: 'danger',
      });
      if (!ok) return;

      setRestoringBackup(true);
      const result = await restoreHospitalBackup(
        { uid: userAccount.uid, username: userAccount.fullName },
        parsed.collections
      );
      await refreshAll();
      await refreshProfile();
      onToast(
        'success',
        lang === 'bn'
          ? `রিস্টোর সম্পন্ন: ${result.collectionsRestored}টি টেবিলে মোট ${result.recordsRestored}টি রেকর্ড ফিরিয়ে আনা হয়েছে।`
          : `Restored ${result.recordsRestored} records across ${result.collectionsRestored} tables.`
      );
    } catch (err) {
      onToast(
        'error',
        (err as Error)?.message ||
          (lang === 'bn' ? 'ব্যাকআপ ফাইল পড়তে বা রিস্টোর করতে সমস্যা হয়েছে।' : 'Failed to restore backup.')
      );
    } finally {
      setRestoringBackup(false);
    }
  };

  if (!isSuperAdmin && !demoMode) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <ShieldAlert className="w-8 h-8 text-[#F26722] mx-auto mb-2" />
        <h3 className="text-base font-semibold text-slate-900">
          {lang === 'bn' ? 'সুপার অ্যাডমিন প্রবেশাধিকার প্রয়োজন' : 'Super Admin Access Required'}
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          {lang === 'bn'
            ? 'সফটওয়্যার সেটিংস ও ব্যাকআপ শুধুমাত্র সুপার অ্যাডমিনের জন্য সংরক্ষিত।'
            : 'Software settings and backup management are restricted to Super Admin.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hospital Bilingual Settings Form */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn' ? 'হাসপাতাল ও সফটওয়্যার কনফিগারেশন' : 'Hospital & Software Configuration'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'এই তথ্য সকল A4 প্রিন্ট হেডার, স্টেটমেন্ট এবং ড্যাশবোর্ডে ব্যবহৃত হয়।'
                : 'Displayed across all A4 print statements, reports, and navigation headers.'}
            </p>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F26722] hover:bg-[#F26722] disabled:opacity-60 text-xs font-medium text-white self-start"
          >
            <Save className="w-3.5 h-3.5" />
            {savingSettings ? t.common.loading : t.common.save}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'হাসপাতালের নাম (বাংলা)' : 'Hospital Name (Bengali)'} *
            </label>
            <input
              type="text"
              value={form.hospitalNameBn}
              onChange={(e) => setForm({ ...form, hospitalNameBn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'হাসপাতালের নাম (English)' : 'Hospital Name (English)'} *
            </label>
            <input
              type="text"
              value={form.hospitalNameEn}
              onChange={(e) => setForm({ ...form, hospitalNameEn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'সফটওয়্যার শিরোনাম (বাংলা)' : 'Software Title (Bengali)'} *
            </label>
            <input
              type="text"
              value={form.softwareTitleBn}
              onChange={(e) => setForm({ ...form, softwareTitleBn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'সফটওয়্যার শিরোনাম (English)' : 'Software Title (English)'} *
            </label>
            <input
              type="text"
              value={form.softwareTitleEn}
              onChange={(e) => setForm({ ...form, softwareTitleEn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'ঠিকানা (বাংলা)' : 'Address (Bengali)'}
            </label>
            <input
              type="text"
              value={form.addressBn}
              onChange={(e) => setForm({ ...form, addressBn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'ঠিকানা (English)' : 'Address (English)'}
            </label>
            <input
              type="text"
              value={form.addressEn}
              onChange={(e) => setForm({ ...form, addressEn: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'হেল্পলাইন / ফোন' : 'Hospital Contact Phone'}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'ডিফল্ট ইন-চার্জ নাম (মাসিক হিসাব প্রিন্ট)' : 'Default In-Charge Name (Monthly Print)'}
            </label>
            <input
              type="text"
              value={form.inChargeDefaultName}
              onChange={(e) => setForm({ ...form, inChargeDefaultName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'ডিফল্ট ভাষা' : 'Default Language'}
            </label>
            <select
              value={form.defaultLanguage}
              onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value as Language })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="bn">বাংলা (Bengali — Default)</option>
              <option value="en">English</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {lang === 'bn' ? 'হোয়াটসঅ্যাপ ডেলিভারি নোট' : 'WhatsApp Verification Policy Note'}
            </label>
            <input
              type="text"
              value={form.whatsappIntegrationNote}
              onChange={(e) => setForm({ ...form, whatsappIntegrationNote: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </form>

      {/* Baseline Setup & Backup Center */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Baseline Categories & Roles Setup */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#5C1F05]">
              <Users className="w-5 h-5" />
              <h3 className="text-sm font-bold">
                {lang === 'bn'
                  ? 'প্রাথমিক ৮টি টেস্ট ক্যাটাগরি ও রোল সেটআপ'
                  : 'Initial 8 Test Categories & Roles Setup'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'নতুন ডাটাবেসে ৮টি বিভাগীয় টেস্ট ক্যাটাগরি (ল্যাব, এক্সরে, ইসিজি, আল্ট্রাসনো, ইকো, সিটি স্ক্যান, ওপিজি, হাসপাতাল) এবং ডিফল্ট রোলসমূহ তৈরি করুন। আসল স্টাফ তথ্য স্টাফ ব্যবস্থাপনা পেজ থেকে যোগ করুন।'
                : 'Initializes the 8 diagnostic categories (Lab, X-Ray, ECG, Ultrasound, Echo, CT Scan, OPG, Hospital) and default roles when empty. Add real staff members from the Staff Management page.'}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {lang === 'bn'
                ? `বর্তমান স্টাফ রেকর্ড: ${staff.length} টি · টেস্ট তালিকা: ${tests.length} টি`
                : `Current Staff Records: ${staff.length} · Diagnostic Tests: ${tests.length}`}
            </p>
          </div>
          <button
            type="button"
            onClick={handleInitializeBaseline}
            disabled={initializingBase}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#F26722] text-[#F26722] hover:bg-[#FFF0E6] disabled:opacity-60 text-xs font-semibold"
          >
            <ServerCog className="w-4 h-4" />
            {initializingBase
              ? t.common.loading
              : lang === 'bn'
              ? 'টেস্ট ক্যাটাগরি ও রোল তৈরি করুন'
              : 'Initialize Test Categories & Roles'}
          </button>
        </div>

        {/* Full Database JSON Backup */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#5C1F05]">
              <Database className="w-5 h-5" />
              <h3 className="text-sm font-bold">
                {lang === 'bn' ? 'পূর্ণাঙ্গ ডাটাবেস ব্যাকআপ ও পুনরুদ্ধার' : 'Full Database Backup & Recovery'}
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {lang === 'bn'
                ? 'হাসপাতালের সকল কালেকশন (ব্যবহারকারী, ডাক্তার, স্টাফ, রোগী, সিরিয়াল, রিপোর্ট, রেফারেল, ওটি, হিসাব এবং সেটিংস) নিরাপদ JSON ফাইলে ডাউনলোড করুন।'
                : 'Downloads a complete JSON archive of all hospital database tables and records the export timestamp in audit logs.'}
            </p>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
              <p>
                <strong>{lang === 'bn' ? 'সর্বশেষ ব্যাকআপ:' : 'Last Exported:'}</strong>{' '}
                {settings?.lastBackupExportAt || (lang === 'bn' ? 'এখনও সম্পন্ন হয়নি' : 'Not exported yet')}
              </p>
              <p>
                <strong>{lang === 'bn' ? 'সম্পাদনাকারী:' : 'Exported By:'}</strong>{' '}
                {settings?.lastBackupExportBy || '—'}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={handleFullBackupExport}
              disabled={exportingBackup || restoringBackup}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <Download className="w-4 h-4" />
              {exportingBackup
                ? t.common.loading
                : lang === 'bn'
                ? 'সম্পূর্ণ ডাটাবেস JSON ব্যাকআপ ডাউনলোড করুন'
                : 'Export Full Database JSON Backup'}
            </button>

            <input
              ref={restoreInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              disabled={restoringBackup || exportingBackup}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-emerald-600 text-emerald-700 hover:bg-emerald-50 disabled:opacity-60 text-xs font-semibold cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              {restoringBackup
                ? lang === 'bn'
                  ? 'ব্যাকআপ রিস্টোর হচ্ছে...'
                  : 'Restoring backup...'
                : lang === 'bn'
                ? 'ব্যাকআপ JSON ফাইল আপলোড ও রিস্টোর করুন'
                : 'Restore Backup from JSON File'}
            </button>
          </div>
        </div>
      </div>

      {/* Production Cloud Backup & Restore Procedures */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-slate-900">
          <HardDriveUpload className="w-4 h-4 text-[#F26722]" />
          <h3 className="text-sm font-bold">
            {lang === 'bn'
              ? 'স্বয়ংক্রিয় সার্ভার ব্যাকআপ ও পুনরুদ্ধার নির্দেশিকা (Supabase Backups)'
              : 'Scheduled Server Backup & Restoration Procedure (Supabase Backups)'}
          </h3>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          {lang === 'bn'
            ? 'দৈনিক অফিসিয়াল JSON ব্যাকআপের পাশাপাশি Supabase Dashboard → Database → Backups থেকে স্বয়ংক্রিয় দৈনিক স্ন্যাপশট ও Point-in-Time Recovery (PITR) সক্রিয় রাখুন।'
            : 'In addition to downloadable JSON snapshots, review Supabase Dashboard → Database → Backups to enable automated daily backups or Point-in-Time Recovery (PITR).'}
        </p>
        <pre className="p-3 rounded-lg bg-slate-950 text-slate-100 text-[11.5px] font-mono overflow-x-auto">
{`# Supabase CLI optional manual backup
supabase db dump --db-url "$SUPABASE_DB_URL" -f lb-hospital-backup.sql`}
        </pre>
      </div>
    </div>
  );
}
