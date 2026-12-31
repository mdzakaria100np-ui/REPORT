import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  db,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from '../lib/supabaseCompat';
import {
  AuthorizedEmail,
  HospitalSettings,
  Language,
  ModulePermissionsMap,
  PageKey,
  ROLE_PERMISSION_PRESETS,
  UserAccount,
  UserPermission,
} from '../types/hospital';
import {
  emailToInviteId,
  generateRecordId,
  getDhakaDateString,
  getDhakaDisplayTime,
  getDhakaTimeString,
} from '../utils/timezone';
import { recordAuditLog } from '../services/auditHelper';
import { seedDefaultRoleDefinitions } from '../services/firestoreService';

export const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'mdzakaria100np@gmail.com';

export const DEFAULT_SETTINGS: Omit<
  HospitalSettings,
  'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'
> = {
  hospitalNameEn: 'LB HOSPITAL & DIAGNOSTIC CENTER',
  hospitalNameBn: 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সেন্টার',
  softwareTitleEn: 'LB Hospital Report Delivery & Counter Management System',
  softwareTitleBn: 'এলবি হাসপাতাল রিপোর্ট ডেলিভারি ও কাউন্টার ম্যানেজমেন্ট সিস্টেম',
  addressEn: 'FM Tower, Noapara, Abhaynagar, Jashore.',
  addressBn: 'FM টাওয়ার। নওয়াপাড়া। অভয়নগর। যশোর।',
  phone: '01711-488344',
  defaultLanguage: 'bn',
  inChargeDefaultName: 'Department In-Charge',
  whatsappIntegrationNote:
    'Manual staff confirmation required until authorized WhatsApp Business API webhook is connected.',
  lastBackupExportAt: '',
  lastBackupExportBy: '',
};

export interface ActiveSessionInfo {
  sessionId: string;
  loginDate: string;
  loginTime: string;
  loginDisplayTime: string;
  startedAtMs: number;
}

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  userAccount: UserAccount | null;
  permissions: ModulePermissionsMap | null;
  settings: HospitalSettings | null;
  sessionInfo: ActiveSessionInfo | null;
  lang: Language;
  setLang: (l: Language) => void;
  demoMode: boolean;
  enterDemoMode: () => void;
  exitDemoMode: () => void;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  hasPermission: (mod: PageKey) => boolean;
  isSuperAdmin: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [permissions, setPermissions] = useState<ModulePermissionsMap | null>(null);
  const [settings, setSettings] = useState<HospitalSettings | null>(null);
  const [sessionInfo, setSessionInfo] = useState<ActiveSessionInfo | null>(null);
  const [lang, setLangState] = useState<Language>('bn');
  const [demoMode, setDemoMode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const userToggledLangRef = useRef(false);
  const appliedDefaultLangRef = useRef(false);
  const loggedInSessionUidRef = useRef<string | null>(null);
  const sessionInfoRef = useRef<ActiveSessionInfo | null>(null);
  const loadingProfilePromiseRef = useRef<{ uid: string; promise: Promise<void> } | null>(null);

  const updateSessionInfo = (next: ActiveSessionInfo | null) => {
    sessionInfoRef.current = next;
    setSessionInfo(next);
  };

  const setLang = (next: Language) => {
    userToggledLangRef.current = true;
    setLangState(next);
  };

  const isEmailConfirmed = (user: User): boolean => {
    return Boolean(user.email_confirmed_at || user.confirmed_at);
  };

  const loadUserProfile = async (user: User) => {
    try {
      if (!isEmailConfirmed(user)) {
        await supabase.auth.signOut();
        setUserAccount(null);
        setPermissions(null);
        setAuthError('EMAIL_UNVERIFIED');
        return;
      }

      const uid = user.id;
      const email = (user.email || '').toLowerCase();
      const userRef = doc(db, 'users', uid);
      const permRef = doc(db, 'permissions', uid);

      let userSnap = await getDoc(userRef);
      let permSnap = await getDoc(permRef);

      if (!userSnap.exists()) {
        if (email === BOOTSTRAP_SUPER_ADMIN_EMAIL.toLowerCase()) {
          const displayName =
            (user.user_metadata?.full_name as string | undefined) ||
            (user.user_metadata?.name as string | undefined) ||
            'Super Admin';
          const newAdmin: UserAccount = {
            uid,
            username: 'superadmin',
            fullName: displayName,
            email,
            role: 'super_admin',
            roleLabel: 'Super Admin',
            staffId: '',
            inviteId: '',
            status: 'Active',
            createdBy: uid,
            updatedBy: uid,
          };
          const adminPerm: UserPermission = {
            uid,
            role: 'super_admin',
            inviteId: '',
            modules: ROLE_PERMISSION_PRESETS.super_admin,
            createdBy: uid,
            updatedBy: uid,
          };
          await setDoc(userRef, {
            ...newAdmin,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(permRef, {
            ...adminPerm,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          try {
            const settingsRef = doc(db, 'settings', 'hospital_config');
            const settingsSnap = await getDoc(settingsRef);
            if (!settingsSnap.exists()) {
              await setDoc(settingsRef, {
                ...DEFAULT_SETTINGS,
                createdBy: uid,
                updatedBy: uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Non-blocking initial settings seed
          }

          try {
            await seedDefaultRoleDefinitions({ uid, username: newAdmin.fullName });
          } catch {
            // Non-blocking default role seed
          }

          try {
            await recordAuditLog({
              actorUid: uid,
              username: newAdmin.fullName,
              actionType: 'Create',
              moduleName: 'users',
              recordId: uid,
              previousValue: null,
              newValue: { email, role: 'super_admin', bootstrap: true },
            });
          } catch {
            // Non-blocking bootstrap audit log
          }

          userSnap = await getDoc(userRef);
          permSnap = await getDoc(permRef);
        } else {
          const inviteId = emailToInviteId(email);
          const inviteRef = doc(db, 'authorized_emails', inviteId);
          let inviteSnap = null;
          try {
            inviteSnap = await getDoc(inviteRef);
          } catch {
            inviteSnap = null;
          }

          if (inviteSnap && inviteSnap.exists() && inviteSnap.data().status === 'Pending') {
            const invite = inviteSnap.data() as AuthorizedEmail;
            await setDoc(userRef, {
              uid,
              username: invite.username,
              fullName: invite.fullName,
              email,
              role: invite.role,
              roleLabel: invite.roleLabel,
              staffId: invite.staffId,
              inviteId,
              status: 'Active',
              createdBy: uid,
              updatedBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(permRef, {
              uid,
              role: invite.role,
              inviteId,
              modules: invite.modules,
              createdBy: uid,
              updatedBy: uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await updateDoc(inviteRef, {
              status: 'Claimed',
              updatedBy: uid,
              updatedAt: serverTimestamp(),
            });
            userSnap = await getDoc(userRef);
            permSnap = await getDoc(permRef);
          } else {
            await supabase.auth.signOut();
            setUserAccount(null);
            setPermissions(null);
            setAuthError('UNAUTHORIZED');
            return;
          }
        }
      }

      const accountData = userSnap.data() as UserAccount;
      if (accountData.status !== 'Active') {
        await supabase.auth.signOut();
        setUserAccount(null);
        setPermissions(null);
        setAuthError('INACTIVE');
        return;
      }

      setUserAccount(accountData);
      if (permSnap.exists()) {
        setPermissions((permSnap.data() as UserPermission).modules);
      } else {
        setPermissions(
          ROLE_PERMISSION_PRESETS[accountData.role] || ROLE_PERMISSION_PRESETS.custom
        );
      }

      try {
        const sSnap = await getDoc(doc(db, 'settings', 'hospital_config'));
        if (sSnap.exists()) {
          const rawLoaded = sSnap.data() as HospitalSettings;
          const normalizedPhone =
            !rawLoaded.phone ||
            rawLoaded.phone.includes('01776') ||
            rawLoaded.phone.includes('500888')
              ? '01711-488344'
              : rawLoaded.phone;
          const normalizedNameBn = rawLoaded.hospitalNameBn
            ? rawLoaded.hospitalNameBn
                .replace(/এলবি হাসপাতাল ও ডায়াগনস্টিক/g, 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক')
                .replace(/এলবি হাসপাতাল ও ডায়াগনস্টিক/g, 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক')
            : DEFAULT_SETTINGS.hospitalNameBn;
          const loaded: HospitalSettings = {
            ...rawLoaded,
            hospitalNameBn: normalizedNameBn,
            phone: normalizedPhone,
          };
          setSettings(loaded);
          if (
            !userToggledLangRef.current &&
            !appliedDefaultLangRef.current &&
            (loaded.defaultLanguage === 'bn' || loaded.defaultLanguage === 'en')
          ) {
            appliedDefaultLangRef.current = true;
            setLangState(loaded.defaultLanguage);
          }
        }
      } catch {
        // ignore if settings not initialized yet
      }

      if (loggedInSessionUidRef.current !== uid) {
        loggedInSessionUidRef.current = uid;
        const nextSession: ActiveSessionInfo = {
          sessionId: generateRecordId('SES'),
          loginDate: getDhakaDateString(),
          loginTime: getDhakaTimeString(),
          loginDisplayTime: getDhakaDisplayTime(),
          startedAtMs: Date.now(),
        };
        updateSessionInfo(nextSession);
        try {
          await recordAuditLog({
            actorUid: uid,
            username: accountData.fullName || accountData.username || email,
            actionType: 'Login',
            moduleName: 'auth',
            recordId: nextSession.sessionId,
            previousValue: null,
            newValue: {
              event: 'Login',
              fullName: accountData.fullName,
              username: accountData.username,
              roleLabel: accountData.roleLabel,
              email: accountData.email,
              staffId: accountData.staffId || '',
              loginDate: nextSession.loginDate,
              loginTime: nextSession.loginTime,
            },
          });
        } catch {
          // Non-blocking audit log
        }
      }

      setAuthError(null);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : typeof error === 'object' && error !== null && 'message' in error
          ? String((error as { message: unknown }).message)
          : String(error);
      console.error('Auth profile load error:', msg);
      setAuthError(msg || 'Failed to load user profile from Supabase.');
    }
  };

  const runLoadUserProfile = (user: User): Promise<void> => {
    if (loadingProfilePromiseRef.current?.uid === user.id) {
      return loadingProfilePromiseRef.current.promise;
    }
    const promise = loadUserProfile(user).finally(() => {
      if (loadingProfilePromiseRef.current?.uid === user.id) {
        loadingProfilePromiseRef.current = null;
      }
    });
    loadingProfilePromiseRef.current = { uid: user.id, promise };
    return promise;
  };

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (!mounted) return;
        if (error) {
          setAuthError(error.message);
          setAuthReady(true);
          return;
        }
        const user = data.session?.user ?? null;
        setAuthUser(user);
        if (user) {
          setDemoMode(false);
          await runLoadUserProfile(user);
        }
        if (mounted) setAuthReady(true);
      })
      .catch((err) => {
        if (!mounted) return;
        setAuthError((err as Error)?.message || 'Session initialization error');
        setAuthReady(true);
      });

    // IMPORTANT: Never call supabase.from(...) directly inside onAuthStateChange callback
    // because @supabase/supabase-js v2 holds an internal auth lock during the callback.
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const user = session?.user ?? null;
      setAuthUser(user);
      if (user) {
        setDemoMode(false);
        setTimeout(() => {
          if (!mounted) return;
          void runLoadUserProfile(user).finally(() => {
            if (mounted) setAuthReady(true);
          });
        }, 0);
      } else {
        loggedInSessionUidRef.current = null;
        updateSessionInfo(null);
        setUserAccount(null);
        setPermissions(null);
        setAuthReady(true);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signInWithGoogle = async () => {
    if (!isSupabaseConfigured) {
      throw new Error(
        lang === 'bn'
          ? 'Supabase এখনো কনফিগার করা হয়নি। Netlify বা .env ফাইলে VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY যুক্ত করুন।'
          : 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify or .env.'
      );
    }
    setAuthError(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/`,
        queryParams: { prompt: 'select_account' },
      },
    });
    if (error) throw error;
  };

  const signInWithEmail = async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      throw new Error(
        lang === 'bn'
          ? 'Supabase এখনো কনফিগার করা হয়নি। Netlify বা .env ফাইলে VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY যুক্ত করুন।'
          : 'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify or .env.'
      );
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw error;
    if (data.user) {
      setAuthUser(data.user);
      await runLoadUserProfile(data.user);
    }
  };

  const signOut = async () => {
    if (demoMode) {
      setDemoMode(false);
      loggedInSessionUidRef.current = null;
      updateSessionInfo(null);
      setUserAccount(null);
      setPermissions(null);
      return;
    }

    const activeAccount = userAccount;
    const activeSession = sessionInfoRef.current;
    if (activeAccount && authUser) {
      try {
        const logoutDate = getDhakaDateString();
        const logoutTime = getDhakaTimeString();
        const durationMinutes = activeSession
          ? Math.max(0, Math.round((Date.now() - activeSession.startedAtMs) / 60000))
          : 0;
        await recordAuditLog({
          actorUid: authUser.id,
          username: activeAccount.fullName || activeAccount.username || activeAccount.email,
          actionType: 'Logout',
          moduleName: 'auth',
          recordId: activeSession?.sessionId || generateRecordId('SES'),
          previousValue: activeSession
            ? { loginDate: activeSession.loginDate, loginTime: activeSession.loginTime }
            : null,
          newValue: {
            event: 'Logout',
            fullName: activeAccount.fullName,
            username: activeAccount.username,
            roleLabel: activeAccount.roleLabel,
            email: activeAccount.email,
            staffId: activeAccount.staffId || '',
            logoutDate,
            logoutTime,
            durationMinutes,
          },
        });
      } catch {
        // Non-blocking audit log
      }
    }

    loggedInSessionUidRef.current = null;
    updateSessionInfo(null);
    if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    setUserAccount(null);
    setPermissions(null);
  };

  const enterDemoMode = () => {
    // Disabled for live production deployment
  };

  const exitDemoMode = () => {
    setDemoMode(false);
    loggedInSessionUidRef.current = null;
    updateSessionInfo(null);
    setUserAccount(null);
    setPermissions(null);
  };

  const isSuperAdmin = userAccount?.role === 'super_admin';

  const hasPermission = (mod: PageKey): boolean => {
    if (
      mod === 'important_links' ||
      mod === 'serial_summary' ||
      mod === 'fm_hotel' ||
      mod === 'fm_restaurant' ||
      mod === 'fm_convention'
    ) {
      return Boolean(userAccount);
    }
    if (isSuperAdmin) return true;
    if (!permissions) return false;
    return Boolean(permissions[mod]);
  };

  const refreshProfile = async () => {
    if (authUser) {
      await loadUserProfile(authUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser: authUser,
        authReady,
        userAccount,
        permissions,
        settings,
        sessionInfo,
        lang,
        setLang,
        demoMode,
        enterDemoMode,
        exitDemoMode,
        authError,
        clearAuthError: () => setAuthError(null),
        signInWithGoogle,
        signInWithEmail,
        signOut,
        hasPermission,
        isSuperAdmin,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
