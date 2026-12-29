import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckSquare, Lock, RefreshCw, Save, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TRANSLATIONS } from '../i18n/translations';
import {
  db,
  doc,
  getDoc,
  handleFirestoreError,
  OperationType,
  serverTimestamp,
  setDoc,
  updateDoc,
} from '../lib/supabaseCompat';
import { recordAuditLog } from '../services/auditHelper';
import { fetchCollectionRecords } from '../services/firestoreService';
import {
  ALL_MODULES,
  ModuleKey,
  ModulePermissionsMap,
  ROLE_PERMISSION_PRESETS,
  UserAccount,
  UserPermission,
  UserRole,
} from '../types/hospital';

interface PermissionsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const MODULE_GROUPS: {
  titleEn: string;
  titleBn: string;
  keys: ModuleKey[];
}[] = [
  {
    titleEn: 'Operations & Reception',
    titleBn: 'অপারেশন ও রিসেপশন',
    keys: ['dashboard', 'appointments', 'patients', 'doctors', 'staff', 'marketing'],
  },
  {
    titleEn: 'Diagnostics & Counter',
    titleBn: 'রিপোর্ট ও কল কাউন্টার',
    keys: ['report_entry', 'report_delivery', 'phone_calls'],
  },
  {
    titleEn: 'Referrals, OT & Accounts',
    titleBn: 'রেফারেল, ওটি ও হিসাব',
    keys: [
      'referrals',
      'rp_register',
      'test_prices',
      'ot_management',
      'ultrasound_accounts',
      'ecg_accounts',
      'reports_center',
    ],
  },
  {
    titleEn: 'Security & Administration',
    titleBn: 'নিরাপত্তা ও প্রশাসন',
    keys: ['users', 'permissions', 'audit_logs', 'settings'],
  },
];

export function PermissionsPage({ onToast }: PermissionsPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin } = useAuth();
  const t = TRANSLATIONS[lang];

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [permMap, setPermMap] = useState<Record<string, UserPermission>>({});
  const [selectedUid, setSelectedUid] = useState<string>('');
  const [draftRole, setDraftRole] = useState<UserRole>('user_1');
  const [draftModules, setDraftModules] = useState<ModulePermissionsMap>({
    ...ROLE_PERMISSION_PRESETS.user_1,
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (demoMode) {
      setUsers([]);
      setPermMap({});
      return;
    }

    if (!isSuperAdmin) return;
    setLoading(true);
    try {
      const [uList, pList] = await Promise.all([
        fetchCollectionRecords<UserAccount>('users', 200),
        fetchCollectionRecords<UserPermission>('permissions', 200),
      ]);
      setUsers(uList);
      const nextMap: Record<string, UserPermission> = {};
      for (const p of pList) {
        nextMap[p.uid] = p;
      }
      setPermMap(nextMap);

      if (uList.length > 0) {
        const target = uList.find((u) => u.uid === selectedUid) || uList.find((u) => u.role !== 'super_admin') || uList[0];
        setSelectedUid(target.uid);
        const existingPerm = nextMap[target.uid];
        setDraftRole(existingPerm?.role || target.role);
        setDraftModules({
          ...ROLE_PERMISSION_PRESETS.custom,
          ...(existingPerm?.modules || ROLE_PERMISSION_PRESETS[target.role]),
        });
      }
    } catch (err) {
      onToast('error', (err as Error)?.message || t.common.errorOccurred);
    } finally {
      setLoading(false);
    }
  }, [demoMode, isSuperAdmin, onToast, selectedUid, t.common.errorOccurred]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoMode, isSuperAdmin]);

  const selectedUser = useMemo(
    () => users.find((u) => u.uid === selectedUid) || null,
    [users, selectedUid]
  );

  const handleSelectUser = (uid: string) => {
    setSelectedUid(uid);
    const u = users.find((x) => x.uid === uid);
    if (!u) return;
    const p = permMap[uid];
    setDraftRole(p?.role || u.role);
    setDraftModules({
      ...ROLE_PERMISSION_PRESETS.custom,
      ...(p?.modules || ROLE_PERMISSION_PRESETS[u.role]),
    });
  };

  const toggleModule = (mod: ModuleKey) => {
    if (selectedUser?.role === 'super_admin') return;
    setDraftModules((prev) => ({
      ...prev,
      [mod]: !prev[mod],
    }));
  };

  const applyPreset = (preset: UserRole) => {
    if (selectedUser?.role === 'super_admin') return;
    setDraftRole(preset);
    setDraftModules({ ...ROLE_PERMISSION_PRESETS[preset] });
  };

  const handleSave = async () => {
    if (!userAccount || !selectedUser) return;
    if (selectedUser.role === 'super_admin') {
      onToast(
        'info',
        lang === 'bn'
          ? 'সুপার অ্যাডমিনের সকল মডিউলের পূর্ণ অনুমতি সর্বদা সক্রিয় থাকে।'
          : 'Super Admin always retains full access to all modules.'
      );
      return;
    }

    if (demoMode) {
      setPermMap((prev) => ({
        ...prev,
        [selectedUser.uid]: {
          uid: selectedUser.uid,
          role: draftRole,
          inviteId: '',
          modules: { ...draftModules },
          createdBy: 'demo',
          updatedBy: 'demo',
        },
      }));
      onToast('success', t.common.updatedSuccess);
      return;
    }

    setSaving(true);
    try {
      const permRef = doc(db, 'permissions', selectedUser.uid);
      const existingSnap = await getDoc(permRef);
      const previousModules = existingSnap.exists() ? (existingSnap.data() as UserPermission).modules : null;

      // Ensure all 20 module keys are explicit booleans
      const normalizedModules = {} as ModulePermissionsMap;
      for (const m of ALL_MODULES) {
        normalizedModules[m] = Boolean(draftModules[m]);
      }

      if (existingSnap.exists()) {
        await updateDoc(permRef, {
          role: draftRole,
          modules: normalizedModules,
          updatedBy: userAccount.uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(permRef, {
          uid: selectedUser.uid,
          role: draftRole,
          inviteId: selectedUser.inviteId || '',
          modules: normalizedModules,
          createdBy: userAccount.uid,
          updatedBy: userAccount.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (draftRole !== selectedUser.role) {
        const roleLabels: Record<UserRole, string> = {
          super_admin: 'Super Admin',
          user_1: 'User 1 — Reception & Appointments',
          user_2: 'User 2 — Report Entry & Delivery',
          user_3: 'User 3 — Referral, RP & Accounting',
          custom: 'Custom Role',
        };
        await updateDoc(doc(db, 'users', selectedUser.uid), {
          role: draftRole,
          roleLabel: roleLabels[draftRole],
          updatedBy: userAccount.uid,
          updatedAt: serverTimestamp(),
        });
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === selectedUser.uid ? { ...u, role: draftRole, roleLabel: roleLabels[draftRole] } : u
          )
        );
      }

      await recordAuditLog({
        actorUid: userAccount.uid,
        username: userAccount.fullName,
        actionType: 'Edit',
        moduleName: 'permissions',
        recordId: selectedUser.uid,
        previousValue: previousModules,
        newValue: { role: draftRole, modules: normalizedModules },
      });

      setPermMap((prev) => ({
        ...prev,
        [selectedUser.uid]: {
          uid: selectedUser.uid,
          role: draftRole,
          inviteId: selectedUser.inviteId || '',
          modules: normalizedModules,
          createdBy: userAccount.uid,
          updatedBy: userAccount.uid,
        },
      }));

      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `permissions/${selectedUser.uid}`);
      } catch (wrapped) {
        onToast('error', (wrapped as Error).message);
      }
    } finally {
      setSaving(false);
    }
  };

  if (!isSuperAdmin && !demoMode) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
        <ShieldAlert className="w-8 h-8 text-[#F26722] mx-auto mb-2" />
        <h3 className="text-base font-semibold text-slate-900">
          {lang === 'bn' ? 'অনুমতি নেই' : 'Restricted Module'}
        </h3>
        <p className="text-sm text-slate-500 mt-1">
          {lang === 'bn'
            ? 'মডিউল-ভিত্তিক অনুমতি শুধুমাত্র সুপার অ্যাডমিন পরিবর্তন করতে পারবেন।'
            : 'Module-level permissions can only be modified by Super Admin.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {lang === 'bn' ? 'মডিউল-ভিত্তিক অনুমতি নিয়ন্ত্রণ' : 'Module-Level Permission Matrix'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {lang === 'bn'
              ? 'প্রতিটি ব্যবহারকারীর জন্য মডিউল অনুযায়ী প্রবেশাধিকার নির্ধারণ করুন অথবা ডিফল্ট রোল প্রিসেট প্রয়োগ করুন।'
              : 'Customize module-level access per staff account or apply one of the 3 counter role presets.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {lang === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* User Selector List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
              {lang === 'bn' ? 'ব্যবহারকারী নির্বাচন করুন' : 'Select Staff Account'}
            </h3>
          </div>
          <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
            {users.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                {loading ? t.common.loading : t.common.noRecords}
              </p>
            ) : (
              users.map((u) => {
                const active = u.uid === selectedUid;
                const enabledCount = ALL_MODULES.filter((m) =>
                  u.role === 'super_admin' ? true : Boolean(permMap[u.uid]?.modules?.[m])
                ).length;
                return (
                  <button
                    key={u.uid}
                    type="button"
                    onClick={() => handleSelectUser(u.uid)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                      active ? 'bg-[#FFF0E6]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className={`text-xs font-bold truncate ${active ? 'text-[#5C1F05]' : 'text-slate-900'}`}>
                        {u.fullName}
                      </p>
                      <p className="text-[11.5px] text-slate-500 truncate">
                        {u.roleLabel || u.role} · {u.email}
                      </p>
                    </div>
                    <span className="text-[11.5px] font-semibold text-[#F26722] shrink-0 tabular-nums">
                      {enabledCount}/20
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Permission Matrix */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {!selectedUser ? (
            <div className="py-12 text-center text-sm text-slate-500">{t.common.noRecords}</div>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#F26722]" />
                    <h3 className="text-sm font-bold text-slate-900">{selectedUser.fullName}</h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {selectedUser.email} · @{selectedUser.username}
                  </p>
                </div>

                {selectedUser.role === 'super_admin' ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F26722]">
                    <Lock className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'পূর্ণ সুপার অ্যাডমিন অনুমতি' : 'Full Super Admin Access'}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F26722] hover:bg-[#F26722] disabled:opacity-60 text-xs font-medium text-white self-start"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {saving ? t.common.loading : t.common.save}
                  </button>
                )}
              </div>

              {selectedUser.role !== 'super_admin' && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 mr-1">
                    {lang === 'bn' ? 'দ্রুত প্রিসেট:' : 'Quick Preset:'}
                  </span>
                  {(['user_1', 'user_2', 'user_3', 'custom'] as UserRole[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className={`px-3 py-1 rounded-lg border text-xs font-medium transition-colors ${
                        draftRole === preset
                          ? 'bg-[#F26722] text-white border-[#F26722]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {preset === 'user_1'
                        ? lang === 'bn' ? 'ইউজার ১ (রিসেপশন)' : 'User 1 (Reception)'
                        : preset === 'user_2'
                        ? lang === 'bn' ? 'ইউজার ২ (রিপোর্ট)' : 'User 2 (Reports)'
                        : preset === 'user_3'
                        ? lang === 'bn' ? 'ইউজার ৩ (রেফারেল ও হিসাব)' : 'User 3 (Accounts/RP)'
                        : lang === 'bn' ? 'কাস্টম' : 'Custom'}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {MODULE_GROUPS.map((group) => (
                  <div key={group.titleEn} className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/50">
                    <h4 className="text-xs font-bold text-slate-800 mb-2.5 flex items-center gap-1.5">
                      <CheckSquare className="w-3.5 h-3.5 text-[#F26722]" />
                      {lang === 'bn' ? group.titleBn : group.titleEn}
                    </h4>
                    <div className="space-y-2">
                      {group.keys.map((modKey) => {
                        const checked =
                          selectedUser.role === 'super_admin' ? true : Boolean(draftModules[modKey]);
                        return (
                          <label
                            key={modKey}
                            className={`flex items-center justify-between gap-2 p-2 rounded-md border text-xs ${
                              selectedUser.role === 'super_admin'
                                ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed'
                                : checked
                                ? 'bg-white border-[#F26722]/50 text-slate-900 cursor-pointer'
                                : 'bg-white border-slate-200 text-slate-600 cursor-pointer hover:bg-slate-50'
                            }`}
                          >
                            <span>{t.nav[modKey]}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={selectedUser.role === 'super_admin'}
                              onChange={() => toggleModule(modKey)}
                              className="w-4 h-4 accent-[#F26722] rounded"
                            />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
