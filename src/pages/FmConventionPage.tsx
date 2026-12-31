import { useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  GraduationCap,
  Heart,
  Landmark,
  MapPin,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Theater,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { isSupabaseConfigured, sbGetDoc, sbSetDoc } from '../lib/supabase';
import { exportToExcel } from '../utils/exportUtils';
import { getDhakaDateString } from '../utils/timezone';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { FmBookingPanel } from '../components/FmBookingPanel';

interface EventCategory {
  id: string;
  title: string;
  iconKey: 'wedding' | 'social' | 'education' | 'culture' | 'corporate' | 'religious';
  items: string[];
}

interface FmConventionProfile {
  name: string;
  nameBn: string;
  tagline: string;
  intro: string;
  oneRoofTitle: string;
  oneRoofText: string;
  motto: string;
  addressBn: string;
  addressEn: string;
  phones: string[];
  mapsLabel: string;
  mapsUrl: string;
  footerCredit: string;
  eventCategories: EventCategory[];
  facilities: string[];
  updatedAtLabel?: string;
}

const SETTINGS_DOC_ID = 'fm_convention_profile';
const LOCAL_STORAGE_KEY = 'lb_hospital_fm_convention_profile_v1';

const CATEGORY_ICON_META: Record<
  EventCategory['iconKey'],
  { icon: typeof Heart; cardTone: string; badgeTone: string }
> = {
  wedding: {
    icon: Heart,
    cardTone: 'border-rose-200 bg-rose-50/40',
    badgeTone: 'bg-rose-100 text-rose-800 border-rose-200',
  },
  social: {
    icon: Users,
    cardTone: 'border-amber-200 bg-amber-50/40',
    badgeTone: 'bg-amber-100 text-[#7A2B06] border-amber-200',
  },
  education: {
    icon: GraduationCap,
    cardTone: 'border-sky-200 bg-sky-50/40',
    badgeTone: 'bg-sky-100 text-sky-900 border-sky-200',
  },
  culture: {
    icon: Theater,
    cardTone: 'border-purple-200 bg-purple-50/40',
    badgeTone: 'bg-purple-100 text-purple-900 border-purple-200',
  },
  corporate: {
    icon: Briefcase,
    cardTone: 'border-orange-200 bg-orange-50/40',
    badgeTone: 'bg-orange-100 text-[#9A3406] border-orange-200',
  },
  religious: {
    icon: Landmark,
    cardTone: 'border-emerald-200 bg-emerald-50/40',
    badgeTone: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  },
};

const DEFAULT_CONVENTION_PROFILE: FmConventionProfile = {
  name: 'F.M. Community & Convention Center',
  nameBn: 'F.M. কমিউনিটি ও কনভেনশন সেন্টার',
  tagline: 'সব আয়োজনের এক অনন্য ঠিকানা',
  intro:
    'আপনার জীবনের বিশেষ মুহূর্ত, সামাজিক আয়োজন, শিক্ষা, সংস্কৃতি কিংবা ব্যবসায়িক অনুষ্ঠান—সবকিছুর জন্য একটি সুন্দর, আধুনিক ও সুবিধাজনক আয়োজনের স্থান হতে পারে F.M. Community & Convention Center।',
  oneRoofTitle: 'এক ছাদের নিচে, নানা আয়োজন',
  oneRoofText:
    'বিয়ে থেকে সেমিনার, মিটিং থেকে সাংস্কৃতিক অনুষ্ঠান—আপনার প্রয়োজন অনুযায়ী বিভিন্ন আয়োজনের জন্য F.M. Community & Convention Center হতে পারে একটি সুন্দর আয়োজনের ঠিকানা।',
  motto: 'আপনার আয়োজন, আমাদের দায়িত্ব।',
  addressBn: 'F.M. Tower (৬ষ্ঠ তলা), মেইন রোড, নওয়াপাড়া, অভয়নগর, যশোর',
  addressEn: 'F.M. Tower (6th Floor), Main Road, Noapara, Abhaynagar, Jessore',
  phones: ['01711-488340', '01908-839380', '01729-253888'],
  mapsLabel: 'F.M. Community & Convention Center-এর লোকেশন দেখুন',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Noapara+Main+Road+Abhaynagar+Jessore',
  footerCredit: '© F.M. Tower | Creative & Design: Md Zakaria',
  eventCategories: [
    {
      id: 'evt-wedding',
      title: '১. বিয়ে ও পারিবারিক আয়োজন',
      iconKey: 'wedding',
      items: [
        'বিয়ে ও বৌভাত',
        'গায়ে হলুদ',
        'আকদ/নিকাহ',
        'জন্মদিন ও আকিকা',
        'বিবাহবার্ষিকী',
        'পারিবারিক মিলনমেলা',
        'মেজবান ও দাওয়াত',
      ],
    },
    {
      id: 'evt-social',
      title: '২. সামাজিক আয়োজন',
      iconKey: 'social',
      items: [
        'সভা ও সমাবেশ',
        'পুরস্কার বিতরণী',
        'সংবর্ধনা অনুষ্ঠান',
        'মতবিনিময় সভা',
        'সামাজিক সচেতনতামূলক অনুষ্ঠান',
        'স্বেচ্ছাসেবী ও সামাজিক কার্যক্রম',
      ],
    },
    {
      id: 'evt-education',
      title: '৩. শিক্ষা ও প্রশিক্ষণ',
      iconKey: 'education',
      items: [
        'সেমিনার ও কর্মশালা',
        'চাকরির প্রস্তুতি ক্লাস',
        'কম্পিউটার প্রশিক্ষণ',
        'ভাষা শিক্ষা',
        'ক্যারিয়ার বিষয়ক সেমিনার',
        'পরীক্ষা ও মক টেস্ট',
        'শিক্ষক-অভিভাবক সভা',
      ],
    },
    {
      id: 'evt-culture',
      title: '৪. সাংস্কৃতিক আয়োজন',
      iconKey: 'culture',
      items: [
        'সাংস্কৃতিক অনুষ্ঠান',
        'নাটক',
        'সংগীত অনুষ্ঠান',
        'কবিতা আবৃত্তি',
        'চিত্রাঙ্কন প্রতিযোগিতা',
        'শিশুদের বিভিন্ন প্রতিযোগিতা',
        'জাতীয় ও ধর্মীয় দিবসের আয়োজন',
      ],
    },
    {
      id: 'evt-corporate',
      title: '৫. কর্পোরেট ও ব্যবসায়িক আয়োজন',
      iconKey: 'corporate',
      items: [
        'অফিস মিটিং',
        'ব্যবসায়িক সম্মেলন',
        'পণ্য প্রদর্শনী',
        'কোম্পানির প্রশিক্ষণ',
        'প্রেস মিট',
        'কর্মী সমাবেশ',
        'সেলস ও মার্কেটিং ইভেন্ট',
      ],
    },
    {
      id: 'evt-religious',
      title: '৬. ধর্মীয় ও মানবিক আয়োজন',
      iconKey: 'religious',
      items: [
        'দোয়া ও মাহফিল',
        'ইফতার আয়োজন',
        'কোরআন তেলাওয়াত ও আলোচনা',
        'এতিম ও দুস্থদের নিয়ে অনুষ্ঠান',
        'বিনামূল্যে স্বাস্থ্য ক্যাম্প',
        'রক্তদান কর্মসূচি',
      ],
    },
  ],
  facilities: [
    'শীতাতপ নিয়ন্ত্রিত হল',
    'স্টেজ ও আধুনিক লাইটিং',
    'উন্নত সাউন্ড সিস্টেম',
    'LED স্ক্রিন ও প্রজেক্টর',
    'কনফারেন্স রুম',
    'ব্রাইডাল/চেঞ্জিং রুম',
    'খাবারের ব্যবস্থা ও কিচেন',
    'পর্যাপ্ত টয়লেট সুবিধা',
    'নামাজের ব্যবস্থা',
    'শিশুদের জন্য কর্নার',
    'Wi-Fi সুবিধা',
    'CCTV নিরাপত্তা',
    'জেনারেটর/বিদ্যুৎ ব্যাকআপ',
    'পর্যাপ্ত পার্কিং',
    'লিফট সুবিধা',
    'ফটোশুট ও ফটো বুথের ব্যবস্থা',
  ],
};

function sanitizeProfile(raw: Partial<FmConventionProfile> | null | undefined): FmConventionProfile {
  if (!raw || typeof raw !== 'object') return DEFAULT_CONVENTION_PROFILE;
  const allowedIcons: EventCategory['iconKey'][] = [
    'wedding',
    'social',
    'education',
    'culture',
    'corporate',
    'religious',
  ];
  return {
    ...DEFAULT_CONVENTION_PROFILE,
    ...raw,
    phones:
      Array.isArray(raw.phones) && raw.phones.length > 0
        ? raw.phones.map((p) => String(p))
        : DEFAULT_CONVENTION_PROFILE.phones,
    facilities: Array.isArray(raw.facilities)
      ? raw.facilities.map((f) => String(f))
      : DEFAULT_CONVENTION_PROFILE.facilities,
    eventCategories: Array.isArray(raw.eventCategories)
      ? raw.eventCategories.map((cat, idx) => ({
          id: cat.id || `evt-${idx + 1}`,
          title: String(cat.title || ''),
          iconKey: allowedIcons.includes(cat.iconKey) ? cat.iconKey : 'social',
          items: Array.isArray(cat.items) ? cat.items.map((x) => String(x)) : [],
        }))
      : DEFAULT_CONVENTION_PROFILE.eventCategories,
  };
}

function normalizeTel(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  return digits.replace(/^০/, '0');
}

interface FmConventionPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function FmConventionPage({ onToast }: FmConventionPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();

  const [profile, setProfile] = useState<FmConventionProfile>(() => {
    try {
      const cached = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) return sanitizeProfile(JSON.parse(cached));
    } catch {
      // ignore storage errors
    }
    return DEFAULT_CONVENTION_PROFILE;
  });

  const [loadingRemote, setLoadingRemote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editTab, setEditTab] = useState<'general' | 'events' | 'facilities'>('general');
  const [draft, setDraft] = useState<FmConventionProfile>(profile);
  const [printPreview, setPrintPreview] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Quick add controls in editor
  const [newPhone, setNewPhone] = useState('');
  const [newFacility, setNewFacility] = useState('');
  const [newEventItemMap, setNewEventItemMap] = useState<Record<string, string>>({});
  const [newCategoryTitle, setNewCategoryTitle] = useState('');

  // Load saved profile from Supabase settings table
  useEffect(() => {
    if (demoMode || !isSupabaseConfigured) return;
    let active = true;
    const load = async () => {
      setLoadingRemote(true);
      try {
        const doc = await sbGetDoc<FmConventionProfile>('settings', SETTINGS_DOC_ID);
        if (active && doc) {
          const merged = sanitizeProfile(doc);
          setProfile(merged);
          setDraft(merged);
          try {
            window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
          } catch {
            // ignore
          }
        }
      } catch (err) {
        console.warn('Could not load remote FM Convention profile:', err);
      } finally {
        if (active) setLoadingRemote(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [demoMode]);

  const startEdit = (initialTab: 'general' | 'events' | 'facilities' = 'general') => {
    if (!isSuperAdmin && !demoMode) return;
    setDraft(JSON.parse(JSON.stringify(profile)) as FmConventionProfile);
    setEditTab(initialTab);
    setPrintPreview(false);
    setEditMode(true);
  };

  const handleSave = async () => {
    const cleaned: FmConventionProfile = {
      ...draft,
      phones: draft.phones.map((p) => p.trim()).filter(Boolean),
      facilities: draft.facilities.map((f) => f.trim()).filter(Boolean),
      eventCategories: draft.eventCategories
        .filter((cat) => cat.title.trim())
        .map((cat) => ({
          ...cat,
          title: cat.title.trim(),
          items: cat.items.map((x) => x.trim()).filter(Boolean),
        })),
      updatedAtLabel: new Date().toLocaleDateString('en-GB'),
    };

    setSaving(true);
    try {
      try {
        window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(cleaned));
      } catch {
        // ignore storage errors
      }

      if (!demoMode && isSupabaseConfigured && isSuperAdmin) {
        await sbSetDoc(
          'settings',
          SETTINGS_DOC_ID,
          cleaned as unknown as Record<string, unknown>,
          userAccount?.uid
        );
        onToast(
          'success',
          lang === 'bn'
            ? 'F.M. কমিউনিটি ও কনভেনশন সেন্টারের সব তথ্য সার্ভারে সংরক্ষণ হয়েছে।'
            : 'Convention Center info saved to cloud for all users.'
        );
      } else if (!demoMode && isSupabaseConfigured && !isSuperAdmin) {
        onToast(
          'info',
          lang === 'bn'
            ? 'এই ডিভাইসে সংরক্ষণ হয়েছে। সকল কম্পিউটারে আপডেট করতে সুপার অ্যাডমিন অ্যাকাউন্ট দিয়ে সেভ করুন।'
            : 'Saved locally on this device. Super Admin is needed for global sync.'
        );
      } else {
        onToast(
          'success',
          lang === 'bn' ? 'তথ্য সফলভাবে সংরক্ষণ হয়েছে।' : 'Convention Center info saved.'
        );
      }
      setProfile(cleaned);
      setEditMode(false);
    } catch (err) {
      onToast(
        'error',
        (err as Error).message ||
          (lang === 'bn' ? 'সংরক্ষণ করতে সমস্যা হয়েছে।' : 'Failed to save.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    const ok = await confirm({
      title: lang === 'bn' ? 'সতর্কতা! ডিফল্ট তথ্যে ফিরবেন?' : 'Reset to Default Info?',
      message:
        lang === 'bn'
          ? 'সব এডিট করা তথ্য মুছে মূল ডিফল্ট ৬টি আয়োজনের বিভাগ ও ১৬টি সুবিধা ফিরিয়ে আনা হবে। আপনি কি নিশ্চিত?'
          : 'This will restore all original event categories and facilities.',
      confirmText: lang === 'bn' ? 'হ্যাঁ, রিসেট করুন' : 'Yes, Reset',
      cancelText: lang === 'bn' ? 'না, বাতিল' : 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    setDraft(JSON.parse(JSON.stringify(DEFAULT_CONVENTION_PROFILE)) as FmConventionProfile);
    onToast(
      'info',
      lang === 'bn'
        ? 'ডিফল্ট তথ্য লোড হয়েছে। স্থায়ী করতে “সংরক্ষণ করুন” চাপুন।'
        : 'Default data loaded. Click Save to apply.'
    );
  };

  const handleDeleteCategory = async (cat: EventCategory) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'বিভাগ মুছে ফেলবেন?' : 'Delete Category?',
      message:
        lang === 'bn'
          ? `আপনি কি “${cat.title}” বিভাগটি (${cat.items.length}টি আইটেমসহ) মুছে ফেলতে চান?`
          : `Remove "${cat.title}" (${cat.items.length} items)?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete',
      cancelText: lang === 'bn' ? 'না, থাক' : 'Keep',
      variant: 'danger',
    });
    if (!ok) return;
    setDraft((prev) => ({
      ...prev,
      eventCategories: prev.eventCategories.filter((c) => c.id !== cat.id),
    }));
  };

  const totalEventTypes = useMemo(
    () => profile.eventCategories.reduce((sum, c) => sum + c.items.length, 0),
    [profile.eventCategories]
  );

  const filteredCategories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return profile.eventCategories;
    return profile.eventCategories
      .map((cat) => {
        const titleMatches = cat.title.toLowerCase().includes(q);
        const matchingItems = cat.items.filter((item) => item.toLowerCase().includes(q));
        if (titleMatches) return cat;
        if (matchingItems.length > 0) return { ...cat, items: matchingItems };
        return null;
      })
      .filter((x): x is EventCategory => x !== null);
  }, [profile.eventCategories, searchTerm]);

  const filteredFacilities = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return profile.facilities;
    return profile.facilities.filter((f) => f.toLowerCase().includes(q));
  }, [profile.facilities, searchTerm]);

  const copyText = async (text: string, key: string, message: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast('success', message);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onToast('error', lang === 'bn' ? 'কপি করা যায়নি।' : 'Copy failed.');
    }
  };

  const handleCopyFullDetails = () => {
    const lines: string[] = [
      `🏢 ${profile.name}`,
      `✨ ${profile.tagline} ✨`,
      profile.intro,
      '',
    ];
    profile.eventCategories.forEach((cat) => {
      lines.push(cat.title);
      cat.items.forEach((item) => lines.push(`• ${item}`));
      lines.push('');
    });
    lines.push('⭐ আধুনিক সুবিধাসমূহ:');
    profile.facilities.forEach((f) => lines.push(`✅ ${f}`));
    lines.push(
      '',
      `🌟 ${profile.oneRoofTitle}`,
      profile.oneRoofText,
      '',
      `📍 ${profile.addressBn}`,
      `📞 যোগাযোগ: ${profile.phones.join(' | ')}`,
      `💙 ${profile.motto} 💙`,
      profile.footerCredit
    );
    copyText(
      lines.join('\n'),
      'full',
      lang === 'bn' ? 'কনভেনশন সেন্টারের সম্পূর্ণ তথ্য কপি হয়েছে।' : 'Full details copied.'
    );
  };

  const handleExportExcel = () => {
    const rows: { sl: number; type: string; category: string; detail: string }[] = [];
    let sl = 0;
    profile.eventCategories.forEach((cat) => {
      cat.items.forEach((item) => {
        sl += 1;
        rows.push({ sl, type: 'Event Type', category: cat.title, detail: item });
      });
    });
    profile.facilities.forEach((f) => {
      sl += 1;
      rows.push({ sl, type: 'Facility', category: 'আধুনিক সুবিধাসমূহ', detail: f });
    });
    exportToExcel(`fm-convention-center-${getDhakaDateString()}`, 'Convention Info', rows, [
      { header: 'Sl', value: (r) => r.sl },
      { header: 'Type', value: (r) => r.type },
      { header: 'Category', value: (r) => r.category },
      { header: 'Item / Facility', value: (r) => r.detail },
    ]);
  };

  // Dedicated A4 Print View
  if (printPreview) {
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-orange-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-[#5C1F05]">
            {lang === 'bn'
              ? 'A4 প্রিন্ট প্রিভিউ — F.M. Community & Convention Center'
              : 'A4 Print Preview — Convention Center'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPrintPreview(false)}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {lang === 'bn' ? 'পেছনে যান' : 'Back'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#F26722] hover:bg-[#C9480B] text-white cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}
            </button>
          </div>
        </div>

        <PrintReportLayout
          title={profile.name}
          subtitle={`${profile.tagline} · ${profile.addressBn}`}
          lang={lang}
          hospitalName={profile.nameBn}
          hospitalAddress={profile.addressBn}
          hospitalPhone={profile.phones[0] || settings?.phone || '01711-488340'}
          preparedBy={userAccount?.fullName}
          statementDate={getDhakaDateString()}
        >
          <div className="space-y-3 text-xs">
            <p className="text-slate-700 leading-relaxed">{profile.intro}</p>

            <div className="grid grid-cols-2 gap-3">
              {profile.eventCategories.map((cat) => (
                <div key={cat.id} className="border border-slate-400 rounded p-2.5 break-inside-avoid">
                  <h4 className="font-bold text-slate-900 border-b border-slate-300 pb-1 mb-1.5">
                    {cat.title}
                  </h4>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px]">
                    {cat.items.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="border border-slate-400 rounded p-2.5 break-inside-avoid">
              <h4 className="font-bold text-slate-900 border-b border-slate-300 pb-1 mb-1.5">
                আধুনিক সুবিধাসমূহ ({profile.facilities.length}টি)
              </h4>
              <div className="grid grid-cols-4 gap-1 text-[11px]">
                {profile.facilities.map((f, i) => (
                  <p key={i}>• {f}</p>
                ))}
              </div>
            </div>

            <div className="border border-slate-400 rounded p-2.5 flex items-center justify-between gap-4 text-[11px]">
              <div>
                <p className="font-bold text-slate-900">{profile.oneRoofTitle}</p>
                <p className="text-slate-700">{profile.oneRoofText}</p>
                <p className="font-semibold mt-1">
                  ঠিকানা: {profile.addressBn} · যোগাযোগ: {profile.phones.join(' | ')}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-bold text-slate-900">{profile.motto}</p>
                <p className="text-[10px] text-slate-600">{profile.footerCredit}</p>
              </div>
            </div>
          </div>
        </PrintReportLayout>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hero Banner */}
      <section className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#3B1807] via-[#7A2B06] to-[#C9480B] text-white shadow-md">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/30 text-xs font-bold text-[#FFF6DE]">
                <Building2 className="w-3.5 h-3.5 text-[#FFE484]" />
                <span>{profile.tagline}</span>
                {loadingRemote && <span className="opacity-75">· ...</span>}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">
                {profile.name}
              </h1>
              <p className="text-xs sm:text-sm text-orange-50/95 leading-relaxed">
                {profile.intro}
              </p>
            </div>

            {/* Action Toolbar */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCopyFullDetails}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-[#7A2B06] hover:bg-orange-50 text-xs font-bold shadow-xs cursor-pointer"
              >
                {copiedKey === 'full' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#F26722]" />
                )}
                {lang === 'bn' ? 'সব তথ্য কপি' : 'Copy Details'}
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#FFE484]" />
                {lang === 'bn' ? 'এক্সেল' : 'Excel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPrintPreview(true);
                  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#FFE484]" />
                {lang === 'bn' ? 'প্রিন্ট (A4)' : 'Print (A4)'}
              </button>
              {(isSuperAdmin || demoMode) && (
                <button
                  type="button"
                  onClick={() => (editMode ? setEditMode(false) : startEdit('general'))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F7941D] hover:brightness-105 text-[#1F0A03] text-xs font-extrabold shadow-xs cursor-pointer"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  {editMode
                    ? lang === 'bn'
                      ? 'এডিট বন্ধ করুন'
                      : 'Close Editor'
                    : lang === 'bn'
                    ? 'সব তথ্য এডিট করুন'
                    : 'Edit Info'}
                </button>
              )}
            </div>
          </div>

          {/* Contact Bar */}
          <div className="pt-3 border-t border-white/20 flex flex-wrap items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[#FFE484] font-semibold">
              <MapPin className="w-3.5 h-3.5 shrink-0" />
              {profile.addressBn}
            </span>
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              {profile.phones.map((ph, idx) => (
                <a
                  key={`${ph}-${idx}`}
                  href={`tel:${normalizeTel(ph)}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/25 hover:bg-black/35 border border-white/25 text-white font-bold tabular-nums"
                >
                  <Phone className="w-3 h-3 text-[#FFE484]" />
                  {ph}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FULL EDITOR PANEL */}
      {editMode && (
        <section className="bg-white border-2 border-[#F26722]/60 rounded-2xl p-4 sm:p-5 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 pb-3">
            <div>
              <h2 className="text-base font-bold text-[#5C1F05]">
                {lang === 'bn'
                  ? 'F.M. কমিউনিটি ও কনভেনশন সেন্টার — বিস্তারিত এডিটর'
                  : 'Edit Convention Center Info'}
              </h2>
              <p className="text-xs text-slate-500">
                {isSuperAdmin
                  ? lang === 'bn'
                    ? 'সেভ করলে সকল কম্পিউটার ও মোবাইলে সাথে সাথে আপডেট হয়ে যাবে।'
                    : 'Saving updates records globally for all users.'
                  : lang === 'bn'
                  ? 'বিঃদ্রঃ: আপনি সুপার অ্যাডমিন নন—পরিবর্তনগুলো শুধুমাত্র এই ডিভাইসে সংরক্ষিত হবে।'
                  : 'Note: Changes save locally on this device unless saved by a Super Admin.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleResetDefault}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'ডিফল্টে ফিরুন' : 'Reset Default'}
              </button>
              <button
                type="button"
                onClick={() => setEditMode(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                {lang === 'bn' ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {saving
                  ? lang === 'bn'
                    ? 'সংরক্ষণ হচ্ছে...'
                    : 'Saving...'
                  : lang === 'bn'
                  ? 'সংরক্ষণ করুন'
                  : 'Save All Changes'}
              </button>
            </div>
          </div>

          <div className="inline-flex flex-wrap gap-1 p-1 bg-orange-50 rounded-xl border border-orange-200/70">
            {(
              [
                { key: 'general', label: lang === 'bn' ? 'সাধারণ তথ্য ও যোগাযোগ' : 'General & Contact' },
                {
                  key: 'events',
                  label:
                    lang === 'bn'
                      ? `আয়োজনের বিভাগসমূহ (${draft.eventCategories.length})`
                      : `Event Categories (${draft.eventCategories.length})`,
                },
                {
                  key: 'facilities',
                  label:
                    lang === 'bn'
                      ? `আধুনিক সুবিধাসমূহ (${draft.facilities.length})`
                      : `Facilities (${draft.facilities.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setEditTab(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  editTab === tab.key
                    ? 'bg-[#F26722] text-white shadow-2xs'
                    : 'text-[#5C1F05] hover:bg-orange-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {editTab === 'general' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  সেন্টারের নাম (ইংরেজি)
                </label>
                <input
                  type="text"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  সেন্টারের নাম (বাংলা)
                </label>
                <input
                  type="text"
                  value={draft.nameBn}
                  onChange={(e) => setDraft({ ...draft, nameBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ট্যাগলাইন</label>
                <input
                  type="text"
                  value={draft.tagline}
                  onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">মূল স্লোগান</label>
                <input
                  type="text"
                  value={draft.motto}
                  onChange={(e) => setDraft({ ...draft, motto: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">পরিচিতি</label>
                <textarea
                  rows={2}
                  value={draft.intro}
                  onChange={(e) => setDraft({ ...draft, intro: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  সমাপনী শিরোনাম
                </label>
                <input
                  type="text"
                  value={draft.oneRoofTitle}
                  onChange={(e) => setDraft({ ...draft, oneRoofTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ফুটার ক্রেডিট
                </label>
                <input
                  type="text"
                  value={draft.footerCredit}
                  onChange={(e) => setDraft({ ...draft, footerCredit: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  সমাপনী বিবরণ
                </label>
                <textarea
                  rows={2}
                  value={draft.oneRoofText}
                  onChange={(e) => setDraft({ ...draft, oneRoofText: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ঠিকানা (বাংলা)
                </label>
                <input
                  type="text"
                  value={draft.addressBn}
                  onChange={(e) => setDraft({ ...draft, addressBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ঠিকানা (ইংরেজি)
                </label>
                <input
                  type="text"
                  value={draft.addressEn}
                  onChange={(e) => setDraft({ ...draft, addressEn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {/* Editable Phones */}
              <div className="md:col-span-2 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  যোগাযোগ ও বুকিং ফোন নম্বরসমূহ
                </label>
                <div className="flex flex-wrap gap-2">
                  {draft.phones.map((ph, idx) => (
                    <div
                      key={idx}
                      className="inline-flex items-center gap-1 border border-slate-300 rounded-lg px-2 py-1 bg-slate-50"
                    >
                      <input
                        type="text"
                        value={ph}
                        onChange={(e) => {
                          const next = [...draft.phones];
                          next[idx] = e.target.value;
                          setDraft({ ...draft, phones: next });
                        }}
                        className="w-36 bg-transparent text-xs font-semibold tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({ ...draft, phones: draft.phones.filter((_, i) => i !== idx) })
                        }
                        className="text-rose-600 hover:text-rose-800 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="inline-flex items-center gap-1">
                    <input
                      type="text"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="নতুন নম্বর যোগ করুন"
                      className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg w-40"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newPhone.trim()) return;
                        setDraft({ ...draft, phones: [...draft.phones, newPhone.trim()] });
                        setNewPhone('');
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Google Maps লেবেল
                </label>
                <input
                  type="text"
                  value={draft.mapsLabel}
                  onChange={(e) => setDraft({ ...draft, mapsLabel: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Google Maps লিংক (URL)
                </label>
                <input
                  type="url"
                  value={draft.mapsUrl}
                  onChange={(e) => setDraft({ ...draft, mapsUrl: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {editTab === 'events' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-orange-50 border border-orange-200">
                <input
                  type="text"
                  value={newCategoryTitle}
                  onChange={(e) => setNewCategoryTitle(e.target.value)}
                  placeholder="নতুন আয়োজনের বিভাগ যোগ করুন (যেমন: ৭. বিশেষ প্রদর্শনী)"
                  className="flex-1 min-w-[220px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newCategoryTitle.trim()) return;
                    const created: EventCategory = {
                      id: `evt-${Date.now()}`,
                      title: newCategoryTitle.trim(),
                      iconKey: 'social',
                      items: [],
                    };
                    setDraft((prev) => ({
                      ...prev,
                      eventCategories: [...prev.eventCategories, created],
                    }));
                    setNewCategoryTitle('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  বিভাগ যোগ করুন
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {draft.eventCategories.map((cat, catIdx) => (
                  <div
                    key={cat.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={cat.title}
                        onChange={(e) => {
                          const next = [...draft.eventCategories];
                          next[catIdx] = { ...cat, title: e.target.value };
                          setDraft({ ...draft, eventCategories: next });
                        }}
                        className="flex-1 px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        title="Delete category"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {cat.items.map((item, itemIdx) => (
                        <div key={itemIdx} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={item}
                            onChange={(e) => {
                              const nextCats = [...draft.eventCategories];
                              const nextItems = [...cat.items];
                              nextItems[itemIdx] = e.target.value;
                              nextCats[catIdx] = { ...cat, items: nextItems };
                              setDraft({ ...draft, eventCategories: nextCats });
                            }}
                            className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextCats = [...draft.eventCategories];
                              nextCats[catIdx] = {
                                ...cat,
                                items: cat.items.filter((_, i) => i !== itemIdx),
                              };
                              setDraft({ ...draft, eventCategories: nextCats });
                            }}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      <input
                        type="text"
                        value={newEventItemMap[cat.id] || ''}
                        onChange={(e) =>
                          setNewEventItemMap({ ...newEventItemMap, [cat.id]: e.target.value })
                        }
                        placeholder="নতুন আয়োজন যোগ করুন..."
                        className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = (newEventItemMap[cat.id] || '').trim();
                          if (!val) return;
                          const nextCats = [...draft.eventCategories];
                          nextCats[catIdx] = { ...cat, items: [...cat.items, val] };
                          setDraft({ ...draft, eventCategories: nextCats });
                          setNewEventItemMap({ ...newEventItemMap, [cat.id]: '' });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                      >
                        + যোগ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {editTab === 'facilities' && (
            <div className="space-y-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {draft.facilities.map((fac, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={fac}
                      onChange={(e) => {
                        const next = [...draft.facilities];
                        next[idx] = e.target.value;
                        setDraft({ ...draft, facilities: next });
                      }}
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          facilities: draft.facilities.filter((_, i) => i !== idx),
                        })
                      }
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1 max-w-md">
                <input
                  type="text"
                  value={newFacility}
                  onChange={(e) => setNewFacility(e.target.value)}
                  placeholder="নতুন সুবিধা যোগ করুন..."
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newFacility.trim()) return;
                    setDraft({ ...draft, facilities: [...draft.facilities, newFacility.trim()] });
                    setNewFacility('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                >
                  + যোগ
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* KPI Strip & Search */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 gap-3 flex-1">
          <div className="bg-white border border-orange-200 rounded-xl p-3">
            <p className="text-[11px] font-medium text-slate-500">
              {lang === 'bn' ? 'আয়োজনের বিভাগ' : 'Categories'}
            </p>
            <p className="text-xl font-extrabold text-[#5C1F05] tabular-nums">
              {profile.eventCategories.length}
            </p>
          </div>
          <div className="bg-white border border-amber-200 rounded-xl p-3">
            <p className="text-[11px] font-medium text-slate-500">
              {lang === 'bn' ? 'মোট অনুষ্ঠানের ধরন' : 'Event Types'}
            </p>
            <p className="text-xl font-extrabold text-[#9A3406] tabular-nums">{totalEventTypes}</p>
          </div>
          <div className="bg-white border border-emerald-200 rounded-xl p-3">
            <p className="text-[11px] font-medium text-slate-500">
              {lang === 'bn' ? 'আধুনিক সুবিধা' : 'Facilities'}
            </p>
            <p className="text-xl font-extrabold text-emerald-800 tabular-nums">
              {profile.facilities.length}
            </p>
          </div>
        </div>
        <div className="relative sm:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              lang === 'bn' ? 'অনুষ্ঠান বা সুবিধা খুঁজুন...' : 'Search events or facilities...'
            }
            className="w-full pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-xl bg-white"
          />
        </div>
      </section>

      {/* 6 Event Categories Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredCategories.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
            {lang === 'bn' ? 'কোনো আয়োজনের বিভাগ পাওয়া যায়নি।' : 'No matching event categories found.'}
          </div>
        ) : (
          filteredCategories.map((cat) => {
            const meta = CATEGORY_ICON_META[cat.iconKey] || CATEGORY_ICON_META.social;
            const Icon = meta.icon;
            return (
              <div
                key={cat.id}
                className={`rounded-2xl border p-4 shadow-2xs space-y-3 ${meta.cardTone}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#5C1F05] flex items-center gap-2">
                    <span
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${meta.badgeTone}`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </span>
                    <span>{cat.title}</span>
                  </h3>
                  {(isSuperAdmin || demoMode) && (
                    <button
                      type="button"
                      onClick={() => startEdit('events')}
                      className="text-[11px] font-semibold text-[#C9480B] hover:underline shrink-0 cursor-pointer"
                    >
                      {lang === 'bn' ? 'এডিট' : 'Edit'}
                    </button>
                  )}
                </div>
                <ul className="space-y-1.5">
                  {cat.items.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white/90 border border-white text-xs sm:text-sm font-medium text-slate-800"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#F26722] shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        )}
      </section>

      {/* Modern Facilities */}
      <section className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#5C1F05] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#F26722]" />
            {lang === 'bn'
              ? `আধুনিক সুবিধাসমূহ (${filteredFacilities.length}টি)`
              : `Modern Facilities (${filteredFacilities.length})`}
          </h3>
          {(isSuperAdmin || demoMode) && (
            <button
              type="button"
              onClick={() => startEdit('facilities')}
              className="text-xs font-semibold text-[#C9480B] hover:underline cursor-pointer"
            >
              {lang === 'bn' ? 'সুবিধা এডিট' : 'Edit Facilities'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {filteredFacilities.map((fac, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-orange-50/60 border border-orange-100 text-xs sm:text-sm font-medium text-slate-800"
            >
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{fac}</span>
            </div>
          ))}
        </div>
      </section>

      {/* One Roof Closing, Address & Booking */}
      <section className="bg-white border border-orange-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-7 space-y-2">
          <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F26722]" />
            {lang === 'bn' ? 'ঠিকানা ও যোগাযোগ' : 'Address & Booking'}
          </h3>
          <p className="text-sm font-semibold text-slate-900">{profile.addressBn}</p>
          <p className="text-xs text-slate-600">{profile.addressEn}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {profile.phones.map((ph, idx) => (
              <div
                key={idx}
                className="inline-flex items-center rounded-xl border border-orange-200 bg-orange-50/60 overflow-hidden"
              >
                <a
                  href={`tel:${normalizeTel(ph)}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#7A2B06] tabular-nums hover:bg-orange-100"
                >
                  <Phone className="w-3.5 h-3.5 text-[#F26722]" />
                  {ph}
                </a>
                <button
                  type="button"
                  onClick={() =>
                    copyText(ph, `ph-${idx}`, lang === 'bn' ? `${ph} কপি হয়েছে` : `Copied ${ph}`)
                  }
                  className="px-2 py-1.5 border-l border-orange-200 text-slate-500 hover:text-[#C9480B] cursor-pointer"
                  title="Copy number"
                >
                  {copiedKey === `ph-${idx}` ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
          {profile.mapsUrl && (
            <div className="pt-1">
              <a
                href={profile.mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold"
              >
                <MapPin className="w-3.5 h-3.5" />
                {profile.mapsLabel}
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl bg-gradient-to-br from-[#FFF4E5] to-[#FFF0E6] border border-orange-200 p-4 space-y-1.5 text-center">
          <h4 className="text-base font-extrabold text-[#5C1F05]">{profile.oneRoofTitle}</h4>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{profile.oneRoofText}</p>
          <p className="text-sm font-extrabold text-[#9A3406] pt-1">{profile.motto}</p>
          <p className="text-[11px] font-semibold text-slate-500">{profile.footerCredit}</p>
        </div>
      </section>

      {/* Hall & Event Booking Register */}
      <FmBookingPanel
        venueKey="fm_convention"
        titleBn="হল ও অনুষ্ঠান বুকিং রেজিস্টার"
        titleEn="Hall & Event Booking Register"
        unitLabelBn="হল / অনুষ্ঠানের ধরন"
        unitPlaceholderBn="যেমন: মেইন হল / বিয়ে"
        onToast={onToast}
      />
    </div>
  );
}
