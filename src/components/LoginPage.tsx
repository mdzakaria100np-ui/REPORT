import { FormEvent, useState } from 'react';
import {
  Building2,
  Eye,
  EyeOff,
  Info,
  Languages,
  LogIn,
  Mail,
  MapPin,
  RefreshCw,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { TRANSLATIONS } from '../i18n/translations';
import { PWAInstallButton } from './PWAInstallButton';
import { isSupabaseConfigured, resendStaffVerificationEmail } from '../lib/supabase';

import enhancedPortraitUrl from '../assets/images/chairman_portrait_enhanced_1798604426130.jpg';

const PORTRAIT_URL = enhancedPortraitUrl;
const SIGNATURE_LOGO_URL = '/assets/login/zakaria_logo_alpha.png';
const BUILDING_FACADE_URL = '/assets/login/lb_tower_facade.png';

export function LoginPage() {
  const { lang, setLang, signInWithEmail, signInWithGoogle, authError, clearAuthError } = useAuth();
  const t = TRANSLATIONS[lang];

  const [authTab, setAuthTab] = useState<'email' | 'google'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);
  const [showProviderHelp, setShowProviderHelp] = useState(false);
  const [portraitFailed, setPortraitFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [facadeFailed, setFacadeFailed] = useState(false);

  const handleEmailLogin = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    clearAuthError();

    if (!email.trim() || !password) {
      setLocalError(t.common.requiredField);
      return;
    }

    setSubmitting(true);
    try {
      await signInWithEmail(email, password);
    } catch (err: unknown) {
      const msg = ((err as Error)?.message || '').toLowerCase();
      if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
        setLocalError(lang === 'bn' ? 'ইমেইল অথবা পাসওয়ার্ড সঠিক নয়।' : 'Invalid email or password.');
      } else if (msg.includes('email not confirmed')) {
        setLocalError(t.login.emailUnverified);
      } else {
        setLocalError((err as Error)?.message || t.common.errorOccurred);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setLocalError(null);
    setLocalSuccess(null);
    if (!email.trim() || !password) {
      setLocalError(t.common.requiredField);
      return;
    }
    setResending(true);
    try {
      await resendStaffVerificationEmail(email, password);
      clearAuthError();
      setLocalSuccess(t.login.verificationResent);
    } catch (err: unknown) {
      setLocalError((err as Error)?.message || t.common.errorOccurred);
    } finally {
      setResending(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLocalError(null);
    setLocalSuccess(null);
    clearAuthError();
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      if (!msg.includes('popup-closed-by-user')) {
        setLocalError(msg || t.common.errorOccurred);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const bannerError =
    authError === 'UNAUTHORIZED'
      ? t.login.unauthorizedAccount
      : authError === 'INACTIVE'
      ? t.login.inactiveAccount
      : authError === 'EMAIL_UNVERIFIED'
      ? t.login.emailUnverified
      : authError || localError;

  return (
    <div className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_top_right,#F8AC52_0%,#F47F20_42%,#F26722_100%)] flex flex-col items-center justify-center px-4 py-6 sm:px-6 sm:py-8">
      {/* Subtle architectural diagonal grid lines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20 bg-[linear-gradient(125deg,rgba(255,255,255,0.22)_1px,transparent_1px),linear-gradient(35deg,rgba(255,255,255,0.14)_1px,transparent_1px)] bg-[size:190px_190px]"
      />
      {/* Floating translucent rounded squares (matching reference corners) */}
      <div
        aria-hidden="true"
        className="pointer-events-none hidden md:block absolute top-10 left-8 w-16 h-24 rounded-2xl border border-white/45 bg-gradient-to-br from-white/28 to-white/5 rotate-12 shadow-lg"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none hidden md:block absolute bottom-14 right-8 w-20 h-28 rounded-2xl border border-white/45 bg-gradient-to-tr from-[#FFE484]/35 to-white/10 -rotate-12 shadow-lg"
      />

      {/* Centered Container */}
      <div className="relative z-10 w-full max-w-[1040px] flex flex-col gap-4 soft-enter">
        {/* Main Elevated Split Card */}
        <div className="w-full rounded-[22px] overflow-hidden border-[3px] border-white/90 bg-white shadow-[0_28px_72px_-16px_rgba(92,31,5,0.48)] grid grid-cols-1 lg:grid-cols-12">
          {/* Left Panel: Exact Warm Sunset Orange + Real L.B. TOWER + Portrait + Signature Logo */}
          <section className="relative lg:col-span-6 flex flex-col justify-between p-6 sm:p-8 text-white bg-[linear-gradient(160deg,#CE7B48_0%,#C85E1E_36%,#B1470E_72%,#8E3205_100%)] overflow-hidden min-h-[430px] lg:min-h-[505px]">
            {/* Warm Real L.B. TOWER Building Facade blended smoothly into bottom half */}
            {!facadeFailed && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%] overflow-hidden"
              >
                <img
                  src={BUILDING_FACADE_URL}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setFacadeFailed(true)}
                  className="w-full h-full object-cover object-bottom opacity-85"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#9A3406] via-[#9A3406]/30 to-[#7A2903]/55" />
              </div>
            )}

            {/* Subtle top warmth glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-16 -left-16 w-64 h-64 rounded-full bg-[#F7941D]/25 blur-3xl"
            />

            {/* Top Content Row: Left Copy + Right Framed Portrait */}
            <div className="relative z-10 flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2.5 pt-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/40 text-[11.5px] font-bold tracking-wide text-[#FFF6DE] max-w-full">
                  <Building2 className="w-3.5 h-3.5 text-[#FFE699] shrink-0" />
                  <span className="truncate">
                    {lang === 'bn' ? 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক' : 'LB HOSPITAL & DIAGNOSTIC'}
                  </span>
                </div>

                <p className="text-[13px] font-bold text-[#FFF0D4] leading-snug pt-0.5">
                  {lang === 'bn'
                    ? 'রিপোর্ট ডেলিভারি কাউন্টার ম্যানেজমেন্ট সিস্টেম'
                    : 'Report Delivery Counter Management System'}
                </p>

                <h1 className="text-[29px] sm:text-[34px] font-bold leading-[1.28] tracking-tight drop-shadow-[0_2px_8px_rgba(70,20,0,0.35)]">
                  <span className="text-[#FFE484]">
                    {lang === 'bn' ? 'এলবি ' : 'LB '}
                  </span>
                  <span className="text-white">
                    {lang === 'bn' ? 'হাসপাতাল এন্ড' : 'Hospital &'}
                  </span>
                  <br />
                  <span className="text-white">
                    {lang === 'bn' ? 'ডায়াগনস্টিক সেন্টার' : 'Diagnostic Center'}
                  </span>
                </h1>

                <p className="inline-flex items-center gap-1.5 text-[14.5px] font-bold text-[#FFF3D1] pt-0.5 leading-snug">
                  <MapPin className="w-4 h-4 shrink-0 text-[#FFE484]" />
                  <span>
                    {lang === 'bn'
                      ? 'FM টাওয়ার। নওয়াপাড়া। অভয়নগর। যশোর।'
                      : 'FM Tower, Noapara, Abhaynagar, Jashore.'}
                  </span>
                </p>
              </div>

              {/* Actual Framed Portrait Photo */}
              {!portraitFailed && (
                <div className="shrink-0 mt-1 rounded-[18px] p-[3px] bg-gradient-to-b from-[#FFF8E7] via-[#FFE1A8] to-[#F7941D] shadow-[0_14px_28px_-6px_rgba(55,15,0,0.5)]">
                  <div className="w-[100px] sm:w-[116px] h-[132px] sm:h-[154px] rounded-[15px] overflow-hidden bg-[#ECECEC]">
                    <img
                      src={PORTRAIT_URL}
                      alt="Md Zakaria"
                      referrerPolicy="no-referrer"
                      onError={() => setPortraitFailed(true)}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Clean 2-Line Description */}
            <p className="relative z-10 text-[13px] sm:text-[13.5px] font-medium text-white/95 leading-[1.68] max-w-[375px] mt-3 drop-shadow-[0_1px_4px_rgba(60,15,0,0.4)]">
              {lang === 'bn'
                ? 'ডাক্তার সিরিয়াল, ৮টি বিভাগের রিপোর্ট এন্ট্রি ও ডেলিভারি ট্র্যাকিং, রেফারেল ব্যবস্থাপনা, ওটি ও মাসিক হিসাবের পূর্ণাঙ্গ ডিজিটাল সমাধান।'
                : 'Complete digital counter solution for doctor serials, 8-department report entry & delivery, referrals, OT records, and monthly accounts.'}
            </p>

            {/* Spacer allowing glowing L.B. TOWER building sign to breathe */}
            <div className="relative z-10 flex-1 min-h-[76px]" />

            {/* Bottom Divider + Credit + Actual Zakaria Creative & Design Logo */}
            <div className="relative z-10 pt-4 border-t border-white/30 flex items-center justify-between gap-3">
              <div className="text-[11.5px] sm:text-xs font-bold text-white leading-snug drop-shadow-[0_1px_3px_rgba(0,0,0,0.35)]">
                <p>Creative &amp; Design: Md Zakaria. Mobile-</p>
                <p className="tabular-nums text-[#FFF1C2]">01958-562821</p>
              </div>

              {!logoFailed ? (
                <img
                  src={SIGNATURE_LOGO_URL}
                  alt="Zakaria Creative & Design"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoFailed(true)}
                  className="h-[62px] sm:h-[72px] w-auto object-contain shrink-0 drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
                />
              ) : (
                <span className="text-xl font-extrabold italic text-[#FFE484] shrink-0">Zakaria</span>
              )}
            </div>
          </section>

          {/* Right Panel: Pure, Airy, Exact Reference Proportions */}
          <section className="lg:col-span-6 bg-white p-7 sm:p-9 lg:p-10 flex flex-col justify-between min-h-[430px] lg:min-h-[505px]">
            <div>
              {/* Top Heading & Compact Language Icon Button */}
              <div className="flex items-center justify-between gap-3 mb-6">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-[14px] bg-gradient-to-b from-[#FBA325] to-[#F26722] border-b-[3px] border-[#C7490A] shadow-[0_8px_18px_-4px_rgba(242,103,34,0.5)] flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5 text-white" />
                  </div>
                  <h2 className="text-[23px] sm:text-[26px] font-bold text-[#B83E06] leading-snug truncate">
                    {lang === 'bn' ? 'সিস্টেমে লগইন করুন' : 'Sign In to System'}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
                  className="w-10 h-10 rounded-xl border border-orange-200/90 bg-white hover:bg-orange-50 text-[#C9480B] shadow-[0_2px_8px_-2px_rgba(242,103,34,0.2)] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  title={lang === 'bn' ? 'Switch to English' : 'বাংলায় পরিবর্তন করুন'}
                  aria-label={lang === 'bn' ? 'Switch to English' : 'বাংলায় পরিবর্তন করুন'}
                >
                  <Languages className="w-4 h-4" />
                </button>
              </div>

              {/* Rounded Pill Tab Switcher (Email Login / Google Login) */}
              <div className="mb-6 p-1.5 rounded-full bg-[#FFF4EB] border border-orange-100/90 shadow-inner grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('email');
                    setLocalError(null);
                  }}
                  className={`py-2.5 px-4 rounded-full text-[13px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                    authTab === 'email'
                      ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white shadow-[0_4px_12px_-2px_rgba(242,103,34,0.45)]'
                      : 'text-[#B83E06] hover:bg-white/75'
                  }`}
                >
                  {lang === 'bn' ? 'ইমেইল লগইন' : 'Email Login'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('google');
                    setLocalError(null);
                  }}
                  className={`py-2.5 px-4 rounded-full text-[13px] font-bold transition-all whitespace-nowrap cursor-pointer ${
                    authTab === 'google'
                      ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white shadow-[0_4px_12px_-2px_rgba(242,103,34,0.45)]'
                      : 'text-[#B83E06] hover:bg-white/75'
                  }`}
                >
                  {lang === 'bn' ? 'Google সাইন-ইন' : 'Google Sign-In'}
                </button>
              </div>

              {/* Error / Success / Help Banners */}
              {!isSupabaseConfigured && (
                <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-300 text-[#5C1F05] text-xs flex items-start gap-2.5">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#C9480B]" />
                  <div>
                    <p className="font-bold">
                      {lang === 'bn' ? 'Supabase সংযোগ বাকি আছে' : 'Supabase Configuration Pending'}
                    </p>
                    <p className="mt-0.5 leading-relaxed">
                      {lang === 'bn'
                        ? 'Netlify বা .env ফাইলে VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY যুক্ত করে supabase/schema.sql রান করলেই লগইন সক্রিয় হবে।'
                        : 'Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Netlify (or .env) and run supabase/schema.sql to activate sign-in.'}
                    </p>
                  </div>
                </div>
              )}

              {bannerError && (
                <div className="mb-4 p-3 rounded-xl bg-orange-50 border border-[#F26722]/45 text-[#5A1803] text-xs space-y-2">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#F26722]" />
                    <span>{bannerError}</span>
                  </div>
                  {authError === 'EMAIL_UNVERIFIED' && (
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={resending}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-white border border-orange-200 text-[#F26722] hover:bg-orange-100 text-[11.5px] font-medium disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${resending ? 'animate-spin' : ''}`} />
                      {t.login.resendVerificationBtn}
                    </button>
                  )}
                </div>
              )}

              {localSuccess && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
                  {localSuccess}
                </div>
              )}

              {showProviderHelp && (
                <div className="mb-4 p-3 rounded-xl bg-orange-50 border border-orange-200 text-slate-900 text-xs flex items-start gap-2.5">
                  <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#F26722]" />
                  <div>
                    <p className="font-semibold">{t.login.emailAuthSetupTitle}</p>
                    <p className="mt-0.5 leading-relaxed">{t.login.emailAuthSetupDesc}</p>
                  </div>
                </div>
              )}

              {authTab === 'email' ? (
                <form onSubmit={handleEmailLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      {t.login.emailLabel}
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-[#F26722] absolute left-4 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={lang === 'bn' ? 'আপনার ইমেইল লিখুন' : 'Enter your email'}
                        autoComplete="email"
                        className="w-full h-12 pl-11 pr-4 text-sm bg-[#FFFAF4] border border-orange-200/90 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F26722] focus:border-[#F26722] transition-colors"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1.5">
                      {t.login.passwordLabel}
                    </label>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={lang === 'bn' ? 'পাসওয়ার্ড লিখুন' : 'Enter your password'}
                        autoComplete="current-password"
                        className="w-full h-12 pl-4 pr-11 text-sm bg-[#FFFAF4] border border-orange-200/90 rounded-xl text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F7941D] focus:border-[#F7941D] transition-colors"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#C94D0E] hover:text-[#F26722] p-1 rounded cursor-pointer"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-13 px-6 rounded-2xl bg-gradient-to-r from-[#F26722] to-[#F7941D] hover:from-[#E55814] hover:to-[#F09112] border-b-[4px] border-[#C14608] active:border-b-0 active:translate-y-[2px] shadow-[0_12px_26px_-6px_rgba(242,103,34,0.58)] disabled:opacity-60 text-white text-[15.5px] font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <LogIn className="w-4 h-4" />
                      <span>
                        {submitting
                          ? t.login.signingIn
                          : lang === 'bn'
                          ? 'ড্যাশবোর্ডে প্রবেশ করুন'
                          : 'Enter Dashboard'}
                      </span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-5 py-3">
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed text-center">
                    {t.login.authorizedOnlyNote}
                  </p>
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={submitting}
                    className="w-full h-13 px-5 rounded-2xl bg-[#FFFAF4] hover:bg-orange-50 border border-orange-200 border-b-[3px] border-b-orange-300 text-slate-800 text-sm font-bold flex items-center justify-center gap-3 shadow-xs transition-all disabled:opacity-60 cursor-pointer"
                  >
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                    </svg>
                    <span>{t.login.googleSignInBtn}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Bottom Copyright Badge & Credit Row */}
            <div className="mt-8 pt-4 border-t border-orange-100 flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center gap-2.5">
                <span className="inline-block px-2 py-0.5 rounded bg-[#F26722] text-white font-extrabold tabular-nums tracking-tight">
                  © V2026.12.7
                </span>
                <PWAInstallButton variant="login" />
              </div>
              <span className="font-bold text-[#F26722]">
                Creative &amp; Design: Md Zakaria. Mobile- 01958-562821
              </span>
            </div>
          </section>
        </div>

        {/* Bottom Floating White Hadith Strip */}
        <footer className="w-full rounded-2xl bg-white border border-white shadow-[0_14px_34px_-10px_rgba(92,31,5,0.32)] px-6 py-3.5 text-center">
          {lang === 'bn' ? (
            <p className="text-[13px] sm:text-[14px] leading-[1.7] text-[#7A2B06]">
              <span className="font-bold text-[#C9480B]">রাসূলুল্লাহ (ﷺ) বলেছেন, </span>
              “যে ব্যক্তি কোনো মুসলিমের পার্থিব কষ্টগুলোর মধ্য হতে কোনো একটি কষ্ট দূর করে দেয়, আল্লাহ কিয়ামতের দিন তার কষ্টগুলোর মধ্য হতে একটি কষ্ট দূর করে দেবেন।”{' '}
              <span className="font-bold text-[#C9480B]">— সহীহ মুসলিম</span>
            </p>
          ) : (
            <p className="text-[13px] sm:text-[14px] leading-[1.7] text-[#7A2B06]">
              <span className="font-bold text-[#C9480B]">The Prophet (ﷺ) said, </span>
              “Whoever relieves a believer of a hardship of this world, Allah will relieve him of a hardship on the Day of Resurrection.”{' '}
              <span className="font-bold text-[#C9480B]">— Sahih Muslim</span>
            </p>
          )}
        </footer>
      </div>
    </div>
  );
}
