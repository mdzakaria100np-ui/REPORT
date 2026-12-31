import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Edit2,
  Info,
  KeyRound,
  MailCheck,
  Plus,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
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
import { provisionStaffEmailPasswordUser } from '../lib/supabase';
import { recordAuditLog } from '../services/auditHelper';
import { fetchCollectionRecords } from '../services/firestoreService';
import {
  ActiveStatus,
  AuthorizedEmail,
  BLUEPRINT_LIMITS,
  ROLE_PERMISSION_PRESETS,
  UserAccount,
  UserRole,
} from '../types/hospital';
import { clampStr, emailToInviteId, sanitizeId } from '../utils/timezone';

interface UsersPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const ROLE_PRESET_META: {
  role: UserRole;
  labelEn: string;
  labelBn: string;
  descEn: string;
  descBn: string;
  defaultUsername: string;
}[] = [
  {
    role: 'user_1',
    labelEn: 'User 1 — Full Operations',
    labelBn: 'ইউজার ১ — সম্পূর্ণ কার্যক্রম',
    descEn: 'Full access to all hospital modules (except Super Admin user/settings controls)',
    descBn: 'হাসপাতালের সব কার্যক্রম সম্পাদনের পূর্ণ অনুমতি (ইউজার ও সিস্টেম সেটিংস সুপার অ্যাডমিনের কাছে সংরক্ষিত)',
    defaultUsername: 'staff_user1',
  },
  {
    role: 'user_2',
    labelEn: 'User 2 — Full Operations',
    labelBn: 'ইউজার ২ — সম্পূর্ণ কার্যক্রম',
    descEn: 'Full access to all hospital modules (except Super Admin user/settings controls)',
    descBn: 'হাসপাতালের সব কার্যক্রম সম্পাদনের পূর্ণ অনুমতি (ইউজার ও সিস্টেম সেটিংস সুপার অ্যাডমিনের কাছে সংরক্ষিত)',
    defaultUsername: 'staff_user2',
  },
  {
    role: 'user_3',
    labelEn: 'User 3 — Full Operations',
    labelBn: 'ইউজার ৩ — সম্পূর্ণ কার্যক্রম',
    descEn: 'Full access to all hospital modules (except Super Admin user/settings controls)',
    descBn: 'হাসপাতালের সব কার্যক্রম সম্পাদনের পূর্ণ অনুমতি (ইউজার ও সিস্টেম সেটিংস সুপার অ্যাডমিনের কাছে সংরক্ষিত)',
    defaultUsername: 'staff_user3',
  },
  {
    role: 'custom',
    labelEn: 'Custom Staff Account',
    labelBn: 'কাস্টম স্টাফ অ্যাকাউন্ট',
    descEn: 'Minimal dashboard access; customize exact modules in Permissions page',
    descBn: 'সর্বনিম্ন ড্যাশবোর্ড অ্যাক্সেস; অনুমতি পেজ থেকে মডিউল নির্ধারণ করুন',
    defaultUsername: 'staff_custom',
  },
  {
    role: 'super_admin',
    labelEn: 'Super Admin',
    labelBn: 'সুপার অ্যাডমিন',
    descEn: 'Full access to all modules, monthly lock overrides, users & backups',
    descBn: 'সকল মডিউল, মাসিক হিসাব অনুমোদন/লক, ব্যবহারকারী ও ব্যাকআপ পূর্ণ নিয়ন্ত্রণ',
    defaultUsername: 'super_admin',
  },
];

const DEMO_USERS_SEED: UserAccount[] = [];

export function UsersPage({ onToast }: UsersPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const { staff } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [users, setUsers] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<AuthorizedEmail[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [provisionMode, setProvisionMode] = useState<'google_invite' | 'email_password'>('google_invite');
  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const [providerHelp, setProviderHelp] = useState(false);

  const [form, setForm] = useState({
    email: '',
    password: '',
    fullName: '',
    username: '',
    role: 'user_1' as UserRole,
    roleLabel: 'User 1 — Reception & Appointments',
    staffId: '',
    status: 'Active' as ActiveStatus,
  });

  const loadDirectory = useCallback(async () => {
    if (demoMode) {
      setUsers((prev) => (prev.length > 0 ? prev : DEMO_USERS_SEED));
      return;
    }
    if (!isSuperAdmin) return;

    setLoadingList(true);
    try {
      const [uList, iList] = await Promise.all([
        fetchCollectionRecords<UserAccount>('users', 200),
        fetchCollectionRecords<AuthorizedEmail>('authorized_emails', 200),
      ]);
      setUsers(uList);
      setInvites(iList);
    } catch (err) {
      onToast('error', (err as Error)?.message || t.common.errorOccurred);
    } finally {
      setLoadingList(false);
    }
  }, [demoMode, isSuperAdmin, onToast, t.common.errorOccurred]);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.roleLabel.toLowerCase().includes(q)
      );
    });
  }, [users, searchTerm]);

  const openProvisionModal = (presetRole: UserRole = 'user_1') => {
    const meta = ROLE_PRESET_META.find((r) => r.role === presetRole) || ROLE_PRESET_META[0];
    setEditingUser(null);
    setProviderHelp(false);
    setProvisionMode('google_invite');
    setForm({
      email: '',
      password: '',
      fullName: '',
      username: meta.defaultUsername,
      role: presetRole,
      roleLabel: meta.labelEn,
      staffId: '',
      status: 'Active',
    });
    setShowModal(true);
  };

  const openEditModal = (u: UserAccount) => {
    setEditingUser(u);
    setProviderHelp(false);
    setForm({
      email: u.email,
      password: '',
      fullName: u.fullName,
      username: u.username,
      role: u.role,
      roleLabel: u.roleLabel,
      staffId: u.staffId,
      status: u.status,
    });
    setShowModal(true);
  };

  const handleRoleSelect = (role: UserRole) => {
    const meta = ROLE_PRESET_META.find((r) => r.role === role);
    setForm((prev) => ({
      ...prev,
      role,
      roleLabel: meta ? meta.labelEn : prev.roleLabel,
      username: !editingUser && (!prev.username || ROLE_PRESET_META.some((m) => m.defaultUsername === prev.username))
        ? meta?.defaultUsername || prev.username
        : prev.username,
    }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!userAccount) return;

    const cleanEmail = form.email.trim().toLowerCase();
    const cleanFullName = clampStr(form.fullName, BLUEPRINT_LIMITS.NAME_MAX);
    const cleanUsername = clampStr(form.username, BLUEPRINT_LIMITS.USERNAME_MAX);
    const cleanRoleLabel = clampStr(form.roleLabel, 80);
    const cleanStaffId = clampStr(form.staffId, 64);

    if (cleanFullName.length < 2 || cleanUsername.length < 2 || (!editingUser && !cleanEmail.includes('@'))) {
      onToast('error', t.common.requiredField);
      return;
    }

    if (!editingUser && provisionMode === 'email_password' && form.password.length < 6) {
      onToast(
        'error',
        lang === 'bn'
          ? 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
          : 'Password must be at least 6 characters.'
      );
      return;
    }

    if (demoMode) {
      if (editingUser) {
        setUsers((prev) =>
          prev.map((u) =>
            u.uid === editingUser.uid
              ? {
                  ...u,
                  fullName: cleanFullName,
                  username: cleanUsername,
                  role: form.role,
                  roleLabel: cleanRoleLabel,
                  staffId: cleanStaffId,
                  status: form.status,
                }
              : u
          )
        );
        onToast('success', t.common.updatedSuccess);
      } else {
        const newUid = `demo-${Date.now()}`;
        setUsers((prev) => [
          {
            uid: newUid,
            email: cleanEmail,
            fullName: cleanFullName,
            username: cleanUsername,
            role: form.role,
            roleLabel: cleanRoleLabel,
            staffId: cleanStaffId,
            inviteId: '',
            status: 'Active',
            createdBy: userAccount.uid,
            updatedBy: userAccount.uid,
          },
          ...prev,
        ]);
        onToast('success', t.common.savedSuccess);
      }
      setShowModal(false);
      return;
    }

    setSaving(true);
    setProviderHelp(false);

    try {
      if (editingUser) {
        const updatePayload = {
          username: cleanUsername,
          fullName: cleanFullName,
          email: editingUser.email,
          role: form.role,
          roleLabel: cleanRoleLabel,
          staffId: cleanStaffId,
          status: form.status,
          updatedBy: userAccount.uid,
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, 'users', editingUser.uid), updatePayload);

        // If role changed, sync permissions preset
        if (editingUser.role !== form.role) {
          const permRef = doc(db, 'permissions', editingUser.uid);
          const permSnap = await getDoc(permRef);
          const presetModules = ROLE_PERMISSION_PRESETS[form.role] || ROLE_PERMISSION_PRESETS.custom;
          if (permSnap.exists()) {
            await updateDoc(permRef, {
              role: form.role,
              modules: presetModules,
              updatedBy: userAccount.uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(permRef, {
              uid: editingUser.uid,
              role: form.role,
              inviteId: editingUser.inviteId || '',
              modules: presetModules,
              createdBy: userAccount.uid,
              updatedBy: userAccount.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        await recordAuditLog({
          actorUid: userAccount.uid,
          username: userAccount.fullName,
          actionType: 'Edit',
          moduleName: 'users',
          recordId: editingUser.uid,
          previousValue: {
            role: editingUser.role,
            status: editingUser.status,
            staffId: editingUser.staffId,
          },
          newValue: {
            role: form.role,
            status: form.status,
            staffId: cleanStaffId,
            fullName: cleanFullName,
          },
        });

        onToast('success', t.common.updatedSuccess);
        setShowModal(false);
        await loadDirectory();
      } else if (provisionMode === 'google_invite') {
        const inviteId = emailToInviteId(cleanEmail);
        const inviteRef = doc(db, 'authorized_emails', inviteId);
        const existingInvite = await getDoc(inviteRef);
        const presetModules = ROLE_PERMISSION_PRESETS[form.role] || ROLE_PERMISSION_PRESETS.custom;

        if (existingInvite.exists()) {
          await updateDoc(inviteRef, {
            fullName: cleanFullName,
            username: cleanUsername,
            role: form.role,
            roleLabel: cleanRoleLabel,
            staffId: cleanStaffId,
            modules: presetModules,
            status: 'Pending',
            updatedBy: userAccount.uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(inviteRef, {
            email: clampStr(cleanEmail, BLUEPRINT_LIMITS.EMAIL_MAX),
            fullName: cleanFullName,
            username: cleanUsername,
            role: form.role,
            roleLabel: cleanRoleLabel,
            staffId: cleanStaffId,
            modules: presetModules,
            status: 'Pending',
            createdBy: userAccount.uid,
            updatedBy: userAccount.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await recordAuditLog({
          actorUid: userAccount.uid,
          username: userAccount.fullName,
          actionType: 'Create',
          moduleName: 'authorized_emails',
          recordId: inviteId,
          previousValue: null,
          newValue: { email: cleanEmail, role: form.role, roleLabel: cleanRoleLabel },
        });

        onToast(
          'success',
          lang === 'bn'
            ? 'অনুমোদিত Google ইমেইল আমন্ত্রণ সফলভাবে সংরক্ষিত হয়েছে।'
            : 'Pre-authorized Google email invite saved.'
        );
        setShowModal(false);
        await loadDirectory();
      } else {
        // Email + Password creation via secondary Firebase Auth instance
        const createdUid = sanitizeId(await provisionStaffEmailPasswordUser(cleanEmail, form.password));
        const presetModules = ROLE_PERMISSION_PRESETS[form.role] || ROLE_PERMISSION_PRESETS.custom;

        await setDoc(doc(db, 'users', createdUid), {
          uid: createdUid,
          username: cleanUsername,
          fullName: cleanFullName,
          email: clampStr(cleanEmail, BLUEPRINT_LIMITS.EMAIL_MAX),
          role: form.role,
          roleLabel: cleanRoleLabel,
          staffId: cleanStaffId,
          inviteId: '',
          status: 'Active',
          createdBy: userAccount.uid,
          updatedBy: userAccount.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(doc(db, 'permissions', createdUid), {
          uid: createdUid,
          role: form.role,
          inviteId: '',
          modules: presetModules,
          createdBy: userAccount.uid,
          updatedBy: userAccount.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await recordAuditLog({
          actorUid: userAccount.uid,
          username: userAccount.fullName,
          actionType: 'Create',
          moduleName: 'users',
          recordId: createdUid,
          previousValue: null,
          newValue: { email: cleanEmail, role: form.role, authMethod: 'email_password' },
        });

        onToast(
          'success',
          lang === 'bn'
            ? 'নতুন স্টাফ অ্যাকাউন্ট তৈরি হয়েছে এবং ভেরিফিকেশন ইমেইল পাঠানো হয়েছে।'
            : 'Staff account created and verification email dispatched.'
        );
        setShowModal(false);
        await loadDirectory();
      }
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : String(err || '');
      if (rawMsg.toLowerCase().includes('already registered') || rawMsg.toLowerCase().includes('already exists')) {
        onToast(
          'error',
          lang === 'bn'
            ? 'এই ইমেইল দিয়ে আগেই একটি অ্যাকাউন্ট তৈরি আছে।'
            : 'This email is already registered in Supabase Auth.'
        );
      } else if (rawMsg.toLowerCase().includes('signups not allowed') || rawMsg.toLowerCase().includes('disabled')) {
        setProviderHelp(true);
        onToast(
          'error',
          lang === 'bn'
            ? 'Supabase Dashboard-এ Email/Password পদ্ধতি চালু করা নেই।'
            : 'Email/Password sign-in is disabled in Supabase Dashboard.'
        );
      } else {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'users/authorized_emails');
        } catch (wrappedErr) {
          onToast('error', (wrappedErr as Error).message);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const toggleUserStatus = async (u: UserAccount) => {
    if (!userAccount) return;
    if (u.uid === userAccount.uid) {
      onToast(
        'error',
        lang === 'bn'
          ? 'নিজের সক্রিয় সুপার অ্যাডমিন অ্যাকাউন্ট নিষ্ক্রিয় করা যাবে না।'
          : 'You cannot deactivate your own active Super Admin account.'
      );
      return;
    }

    const nextStatus: ActiveStatus = u.status === 'Active' ? 'Inactive' : 'Active';

    if (demoMode) {
      setUsers((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, status: nextStatus } : x)));
      onToast('success', t.common.updatedSuccess);
      return;
    }

    try {
      await updateDoc(doc(db, 'users', u.uid), {
        status: nextStatus,
        updatedBy: userAccount.uid,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorUid: userAccount.uid,
        username: userAccount.fullName,
        actionType: 'Edit',
        moduleName: 'users',
        recordId: u.uid,
        previousValue: { status: u.status },
        newValue: { status: nextStatus },
      });
      onToast('success', t.common.updatedSuccess);
      await loadDirectory();
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const updateInviteStatus = async (inv: AuthorizedEmail, nextStatus: 'Pending' | 'Revoked') => {
    if (!userAccount || demoMode) return;
    if (nextStatus === 'Revoked') {
      const ok = await confirm({
        title: lang === 'bn' ? 'আমন্ত্রণ বাতিলের সতর্কতা' : 'Confirm Revoke Invite',
        message:
          lang === 'bn'
            ? `আপনি কি "${inv.email}"-এর আমন্ত্রণ বাতিল করতে চান?`
            : `Are you sure you want to revoke the invite for "${inv.email}"?`,
        confirmText: lang === 'bn' ? 'হ্যাঁ, বাতিল করুন' : 'Yes, Revoke',
        cancelText: lang === 'bn' ? 'না, থাকুক' : 'No, Keep',
        variant: 'danger',
      });
      if (!ok) return;
    }
    const key = inv.id || emailToInviteId(inv.email);
    try {
      await updateDoc(doc(db, 'authorized_emails', key), {
        status: nextStatus,
        updatedBy: userAccount.uid,
        updatedAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorUid: userAccount.uid,
        username: userAccount.fullName,
        actionType: 'Edit',
        moduleName: 'authorized_emails',
        recordId: key,
        previousValue: { status: inv.status },
        newValue: { status: nextStatus },
      });
      onToast('success', t.common.updatedSuccess);
      await loadDirectory();
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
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
            ? 'ব্যবহারকারী অ্যাকাউন্ট পরিচালনা শুধুমাত্র সুপার অ্যাডমিনের জন্য সংরক্ষিত।'
            : 'Managing user accounts and role assignments is restricted to Super Admin.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Quick Provision Templates */}
      <div className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {lang === 'bn'
                ? 'সুপার অ্যাডমিন ও ৩ জন স্টাফ অ্যাকাউন্ট ব্যবস্থাপনা'
                : 'Super Admin & Staff Account Management'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {lang === 'bn'
                ? 'নতুন কর্মী যুক্ত করুন, ৩টি কাউন্টার রোল (User 1, User 2, User 3) সেট করুন অথবা অ্যাকাউন্ট সক্রিয়/নিষ্ক্রিয় করুন।'
                : 'Provision staff accounts using the 3 initial counter roles (User 1, User 2, User 3) or custom permissions.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadDirectory}
              disabled={loadingList}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
              {lang === 'bn' ? 'তালিকা রিফ্রেশ' : 'Refresh'}
            </button>
            <button
              type="button"
              onClick={() => openProvisionModal('user_1')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F26722] hover:bg-[#F26722] text-xs font-medium text-white"
            >
              <Plus className="w-4 h-4" />
              {lang === 'bn' ? 'নতুন ইউজার যোগ করুন' : 'Provision User'}
            </button>
          </div>
        </div>

        {/* 3 Core Initial Staff Role Quick-Start Cards */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          {ROLE_PRESET_META.slice(0, 3).map((meta) => {
            const countForRole = users.filter((u) => u.role === meta.role && u.status === 'Active').length;
            return (
              <div
                key={meta.role}
                className="border border-slate-200 rounded-lg p-3.5 bg-slate-50/70 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#5C1F05]">
                      {lang === 'bn' ? meta.labelBn : meta.labelEn}
                    </span>
                    <span className="text-xs font-semibold text-slate-600 tabular-nums">
                      {countForRole} {lang === 'bn' ? 'সক্রিয়' : 'active'}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed">
                    {lang === 'bn' ? meta.descBn : meta.descEn}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openProvisionModal(meta.role)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F26722]/30 bg-white hover:bg-[#FFF0E6] text-xs font-medium text-[#F26722]"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'এই রোলে ইউজার তৈরি করুন' : 'Add Account for Role'}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Active & Inactive User Accounts Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900">
            {lang === 'bn' ? 'নিবন্ধিত ব্যবহারকারী তালিকা' : 'Registered System Users'} ({filteredUsers.length})
          </h3>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.common.search}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                <th className="py-3 px-4">{lang === 'bn' ? 'নাম ও ইউজারনেম' : 'Full Name & Username'}</th>
                <th className="py-3 px-4">{lang === 'bn' ? 'ইমেইল' : 'Email'}</th>
                <th className="py-3 px-4">{lang === 'bn' ? 'রোল ও দায়িত্ব' : 'Role & Label'}</th>
                <th className="py-3 px-4">{lang === 'bn' ? 'স্টাফ সংযোগ' : 'Staff Link'}</th>
                <th className="py-3 px-4">{t.common.status}</th>
                <th className="py-3 px-4 text-right">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    {loadingList ? t.common.loading : t.common.noRecords}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const linkedStaff = staff.find((s) => s.staffId === u.staffId);
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{u.fullName}</p>
                        <p className="text-[11.5px] text-slate-500 font-mono">@{u.username}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{u.email}</td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#F26722]">{u.roleLabel || u.role}</p>
                        <p className="text-[11.5px] text-slate-500 font-mono">{u.role}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {linkedStaff ? `#${linkedStaff.staffNumber} · ${linkedStaff.name}` : u.staffId || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            u.status === 'Active' ? 'text-[#047857]' : 'text-[#F26722]'
                          }`}
                        >
                          {u.status === 'Active' ? t.common.active : t.common.inactive}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(u)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100"
                            title={t.common.edit}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {u.uid !== userAccount?.uid && (
                            <button
                              type="button"
                              onClick={() => toggleUserStatus(u)}
                              className={`p-1.5 rounded-lg border ${
                                u.status === 'Active'
                                  ? 'border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6]'
                                  : 'border-[#F7941D]/35 text-[#047857] hover:bg-[#FFF8EB]'
                              }`}
                              title={u.status === 'Active' ? t.common.deactivate : t.common.activate}
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pre-Authorized Google Email Invites Table */}
      {!demoMode && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">
              {lang === 'bn'
                ? 'পূর্ব-অনুমোদিত Google ইমেইল আমন্ত্রণ তালিকা'
                : 'Pre-Authorized Google Email Invites'}{' '}
              ({invites.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'এই তালিকায় থাকা স্টাফগণ তাদের Google অ্যাকাউন্ট দিয়ে প্রথমবার লগইন করলেই স্বয়ংক্রিয়ভাবে নির্ধারিত রোল পাবেন।'
                : 'Staff listed here automatically receive their assigned role & module permissions on first Google Sign-In.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                  <th className="py-3 px-4">{lang === 'bn' ? 'ইমেইল' : 'Authorized Email'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'নাম' : 'Full Name'}</th>
                  <th className="py-3 px-4">{lang === 'bn' ? 'রোল' : 'Assigned Role'}</th>
                  <th className="py-3 px-4">{t.common.status}</th>
                  <th className="py-3 px-4 text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {invites.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                ) : (
                  invites.map((inv) => {
                    const key = inv.id || emailToInviteId(inv.email);
                    return (
                      <tr key={key} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 font-medium text-slate-900">{inv.email}</td>
                        <td className="py-3 px-4 text-slate-700">
                          {inv.fullName} <span className="text-slate-400">(@{inv.username})</span>
                        </td>
                        <td className="py-3 px-4 text-[#F26722] font-medium">{inv.roleLabel}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              inv.status === 'Claimed'
                                ? 'text-[#047857]'
                                : inv.status === 'Revoked'
                                ? 'text-[#F26722]'
                                : 'text-amber-700'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {inv.status === 'Pending' && (
                            <button
                              type="button"
                              onClick={() => updateInviteStatus(inv, 'Revoked')}
                              className="px-2.5 py-1 rounded border border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6] text-xs font-medium"
                            >
                              {lang === 'bn' ? 'বাতিল করুন' : 'Revoke'}
                            </button>
                          )}
                          {inv.status === 'Revoked' && (
                            <button
                              type="button"
                              onClick={() => updateInviteStatus(inv, 'Pending')}
                              className="px-2.5 py-1 rounded border border-[#F26722]/30 text-[#F26722] hover:bg-[#FFF0E6] text-xs font-medium"
                            >
                              {lang === 'bn' ? 'পুনরায় সক্রিয় করুন' : 'Re-enable'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal for Create / Edit User */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {editingUser
                  ? lang === 'bn'
                    ? 'ব্যবহারকারীর তথ্য সম্পাদনা'
                    : 'Edit User Account'
                  : lang === 'bn'
                  ? 'নতুন অনুমোদিত ব্যবহারকারী যোগ করুন'
                  : 'Provision Authorized Staff Account'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              {!editingUser && (
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setProvisionMode('google_invite')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                      provisionMode === 'google_invite'
                        ? 'bg-white text-[#F26722] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <MailCheck className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'Google ইমেইল আমন্ত্রণ' : 'Google Email Invite'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setProvisionMode('email_password')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                      provisionMode === 'email_password'
                        ? 'bg-white text-[#F26722] shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'ইমেইল + পাসওয়ার্ড' : 'Email + Password'}
                  </button>
                </div>
              )}

              {providerHelp && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                  <div className="flex items-start gap-2">
                    <Info className="w-4 h-4 shrink-0 mt-0.5" />
                    <p>
                      {lang === 'bn'
                        ? 'Supabase Dashboard > Authentication > Providers থেকে Email চালু করুন, অথবা সাথে সাথে Google ইমেইল আমন্ত্রণ হিসেবে সংরক্ষণ করুন।'
                        : 'Enable Email in Supabase Dashboard > Authentication > Providers, or switch immediately to Google Email Invite.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProvisionMode('google_invite');
                      setProviderHelp(false);
                    }}
                    className="px-3 py-1 rounded bg-amber-900 text-white text-xs font-medium"
                  >
                    {lang === 'bn' ? 'Google ইমেইল আমন্ত্রণে পরিবর্তন করুন' : 'Switch to Google Email Invite'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.login.emailLabel} *
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    disabled={Boolean(editingUser)}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="counter1@gmail.com"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                    required
                  />
                </div>

                {!editingUser && provisionMode === 'email_password' && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.login.passwordLabel} * (min 6)
                    </label>
                    <input
                      type="password"
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="••••••••"
                      minLength={6}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'পূর্ণ নাম' : 'Full Name'} *
                  </label>
                  <input
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'ইউজারনেম' : 'Username'} *
                  </label>
                  <input
                    type="text"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'ব্যবহারকারীর রোল' : 'System Role'} *
                  </label>
                  <select
                    value={form.role}
                    onChange={(e) => handleRoleSelect(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {ROLE_PRESET_META.map((m) => (
                      <option key={m.role} value={m.role}>
                        {lang === 'bn' ? m.labelBn : m.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'রোলের প্রদর্শিত নাম' : 'Role Display Label'}
                  </label>
                  <input
                    type="text"
                    value={form.roleLabel}
                    onChange={(e) => setForm({ ...form, roleLabel: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'স্টাফ প্রোফাইলের সাথে সংযোগ' : 'Link Staff Profile'}
                  </label>
                  <select
                    value={form.staffId}
                    onChange={(e) => setForm({ ...form, staffId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{lang === 'bn' ? 'নির্বাচন করুন (ঐচ্ছিক)' : 'None (Optional)'}</option>
                    {staff.map((s) => (
                      <option key={s.staffId} value={s.staffId}>
                        #{s.staffNumber} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                {editingUser && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.common.status}
                    </label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as ActiveStatus })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Active">{t.common.active}</option>
                      <option value="Inactive">{t.common.inactive}</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#F26722] hover:bg-[#F26722] disabled:opacity-60 text-xs font-medium text-white"
                >
                  {saving ? t.common.loading : editingUser ? t.common.update : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
