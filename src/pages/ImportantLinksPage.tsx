import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  Edit2,
  ExternalLink,
  Globe,
  Link2,
  MessageSquare,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { isSupabaseConfigured, sbGetDoc, sbSetDoc } from '../lib/supabase';

const LINKS_SETTINGS_DOC_ID = 'important_links_config';

interface ImportantLinksConfig {
  customLinks: PortalLink[];
  overrides: Record<string, { titleBn?: string; titleEn?: string; descBn?: string; url?: string }>;
}

interface ImportantLinksPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

type LinkCategoryKey = 'ours' | 'health_gov' | 'counter_tools' | 'medical_ref' | 'custom';

interface PortalLink {
  id: string;
  category: LinkCategoryKey;
  titleBn: string;
  titleEn: string;
  descBn: string;
  descEn: string;
  url: string;
  badgeBn?: string;
  badgeEn?: string;
  isBuiltin?: boolean;
}

const STORAGE_KEY_CUSTOM = 'lb_hospital_custom_links_v1';
const STORAGE_KEY_OVERRIDES = 'lb_hospital_link_overrides_v1';

const BUILTIN_LINKS: PortalLink[] = [
  // 1. Pinned Top & Our Official Hospital Links (user-specified exact URLs)
  {
    id: 'our-whatsapp',
    category: 'ours',
    titleBn: 'WhatsApp Web (লগইন)',
    titleEn: 'WhatsApp Web (Login)',
    descBn: 'রোগীদের রিপোর্ট, আপডেট ও মেসেজ পাঠাতে সরাসরি WhatsApp Web খুলুন।',
    descEn: 'Open WhatsApp Web directly to send reports and patient updates.',
    url: 'https://web.whatsapp.com/login/',
    badgeBn: 'WhatsApp',
    badgeEn: 'WhatsApp',
    isBuiltin: true,
  },
  {
    id: 'our-1',
    category: 'ours',
    titleBn: 'এলবি হাসপাতাল ওয়েবসাইট',
    titleEn: 'LB Hospital Official Website',
    descBn: 'হাসপাতালের মূল ওয়েবসাইট ও অনলাইন তথ্য পোর্টাল।',
    descEn: 'Official hospital website and online information portal.',
    url: 'https://hospital.lbtowerbd.com/',
    badgeBn: 'আমাদের ওয়েবসাইট',
    badgeEn: 'Official Site',
    isBuiltin: true,
  },
  {
    id: 'our-2',
    category: 'ours',
    titleBn: 'FM Tower ফেসবুক পেজ',
    titleEn: 'FM Tower Facebook Page',
    descBn: 'এফএম টাওয়ার, নওয়াপাড়া এর অফিসিয়াল ফেসবুক পেজ।',
    descEn: 'Official Facebook page of FM Tower, Noapara.',
    url: 'https://www.facebook.com/fmtowernp',
    badgeBn: 'ফেসবুক পেজ',
    badgeEn: 'Facebook',
    isBuiltin: true,
  },
  {
    id: 'our-3',
    category: 'ours',
    titleBn: 'আমাদের ফেসবুক পেজ / প্রোফাইল ১',
    titleEn: 'Our Facebook Page / Profile 1',
    descBn: 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সংশ্লিষ্ট ফেসবুক পেজ।',
    descEn: 'LB Hospital & Diagnostic associated Facebook page.',
    url: 'https://www.facebook.com/profile.php?id=61578536930069',
    badgeBn: 'ফেসবুক',
    badgeEn: 'Facebook',
    isBuiltin: true,
  },
  {
    id: 'our-4',
    category: 'ours',
    titleBn: 'আমাদের ফেসবুক পেজ / প্রোফাইল ২',
    titleEn: 'Our Facebook Page / Profile 2',
    descBn: 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সংশ্লিষ্ট ফেসবুক পেজ।',
    descEn: 'LB Hospital & Diagnostic associated Facebook page.',
    url: 'https://www.facebook.com/profile.php?id=61596053832260',
    badgeBn: 'ফেসবুক',
    badgeEn: 'Facebook',
    isBuiltin: true,
  },
  {
    id: 'our-5',
    category: 'ours',
    titleBn: 'আমাদের ফেসবুক পেজ / প্রোফাইল ৩',
    titleEn: 'Our Facebook Page / Profile 3',
    descBn: 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সংশ্লিষ্ট ফেসবুক পেজ।',
    descEn: 'LB Hospital & Diagnostic associated Facebook page.',
    url: 'https://www.facebook.com/profile.php?id=61590725022012',
    badgeBn: 'ফেসবুক',
    badgeEn: 'Facebook',
    isBuiltin: true,
  },

  // 2. Bangladesh Health & Government Portals
  {
    id: 'gov-dghs',
    category: 'health_gov',
    titleBn: 'স্বাস্থ্য অধিদপ্তর (DGHS)',
    titleEn: 'Directorate General of Health Services (DGHS)',
    descBn: 'বাংলাদেশের স্বাস্থ্য সেবা ও সরকারি প্রজ্ঞাপন পোর্টাল।',
    descEn: 'Official national health services and directives portal.',
    url: 'https://dghs.gov.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-mohfw',
    category: 'health_gov',
    titleBn: 'স্বাস্থ্য ও পরিবার কল্যাণ মন্ত্রণালয়',
    titleEn: 'Ministry of Health & Family Welfare',
    descBn: 'স্বাস্থ্য নীতিমালা, নোটিশ ও মন্ত্রণালয়ের তথ্য।',
    descEn: 'Health policies, notices, and ministry announcements.',
    url: 'https://mohfw.gov.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-bmdc',
    category: 'health_gov',
    titleBn: 'বিএমডিসি (BMDC) — ডাক্তার যাচাই',
    titleEn: 'BMDC — Doctor Registration Check',
    descBn: 'বাংলাদেশ মেডিকেল অ্যান্ড ডেন্টাল কাউন্সিল নিবন্ধন যাচাই।',
    descEn: 'Verify registered physicians and dentists in Bangladesh.',
    url: 'https://www.bmdc.org.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-dgda',
    category: 'health_gov',
    titleBn: 'ঔষধ প্রশাসন অধিদপ্তর (DGDA)',
    titleEn: 'Drug Administration (DGDA)',
    descBn: 'ওষুধের অনুমোদন, মূল্য ও নিরাপত্তা সংক্রান্ত তথ্য।',
    descEn: 'Drug licensing, pricing, and regulatory updates.',
    url: 'https://dgda.gov.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-portal',
    category: 'health_gov',
    titleBn: 'বাংলাদেশ জাতীয় তথ্য বাতায়ন',
    titleEn: 'Bangladesh National Portal',
    descBn: 'সকল সরকারি অফিস, ফর্ম ও সেবার কেন্দ্রীয় পোর্টাল।',
    descEn: 'Central directory of government services and offices.',
    url: 'https://bangladesh.gov.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-nid',
    category: 'health_gov',
    titleBn: 'জাতীয় পরিচয়পত্র (NID) সেবা',
    titleEn: 'NID Card Services',
    descBn: 'এনআইডি কার্ড ডাউনলোড, সংশোধন ও তথ্য যাচাই।',
    descEn: 'Bangladesh National ID card verification and services.',
    url: 'https://services.nidw.gov.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-bdris',
    category: 'health_gov',
    titleBn: 'জন্ম ও মৃত্যু নিবন্ধন যাচাই (BDRIS)',
    titleEn: 'Birth & Death Registration Verify',
    descBn: 'জন্ম ও মৃত্যু সনদ অনলাইন যাচাই ও আবেদন।',
    descEn: 'Online verification for birth and death certificates.',
    url: 'https://everify.bdris.gov.bd/',
    isBuiltin: true,
  },
  {
    id: 'gov-surokkha',
    category: 'health_gov',
    titleBn: 'সুরক্ষা ভ্যাকসিন পোর্টাল',
    titleEn: 'Surokkha Vaccine Portal',
    descBn: 'ভ্যাকসিন নিবন্ধন ও সনদ ডাউনলোড পোর্টাল।',
    descEn: 'National vaccination registration and certificate download.',
    url: 'https://surokkha.gov.bd/',
    isBuiltin: true,
  },

  // 3. Daily Counter & Communication Tools
  {
    id: 'tool-gmail',
    category: 'counter_tools',
    titleBn: 'Gmail (ইমেইল)',
    titleEn: 'Gmail',
    descBn: 'হাসপাতালের অফিসিয়াল ইমেইল ও রিপোর্ট আদান-প্রদান।',
    descEn: 'Official hospital emails and report sharing.',
    url: 'https://mail.google.com/',
    isBuiltin: true,
  },
  {
    id: 'tool-drive',
    category: 'counter_tools',
    titleBn: 'Google Drive (ফাইল সংরক্ষণ)',
    titleEn: 'Google Drive',
    descBn: 'স্ক্যান করা রিপোর্ট, ব্যাকআপ ও অফিসিয়াল ডকুমেন্ট।',
    descEn: 'Store backups, scanned reports, and office documents.',
    url: 'https://drive.google.com/',
    isBuiltin: true,
  },
  {
    id: 'tool-sheets',
    category: 'counter_tools',
    titleBn: 'Google Sheets',
    titleEn: 'Google Sheets',
    descBn: 'এক্সপোর্ট করা এক্সেল হিসাব ও তালিকা দেখতে বা শেয়ার করতে।',
    descEn: 'Open, review, and share exported spreadsheets.',
    url: 'https://docs.google.com/spreadsheets/',
    isBuiltin: true,
  },
  {
    id: 'tool-maps',
    category: 'counter_tools',
    titleBn: 'Google Maps',
    titleEn: 'Google Maps',
    descBn: 'হাসপাতালের লোকেশন ও রোগীদের ঠিকানা খুঁজে পেতে।',
    descEn: 'Find directions and patient or clinic locations.',
    url: 'https://maps.google.com/',
    isBuiltin: true,
  },
  {
    id: 'tool-translate',
    category: 'counter_tools',
    titleBn: 'Google Translate',
    titleEn: 'Google Translate',
    descBn: 'মেডিকেল টার্ম বা ইংরেজি/বাংলা দ্রুত অনুবাদ করতে।',
    descEn: 'Quickly translate Bangla and English terms.',
    url: 'https://translate.google.com/',
    isBuiltin: true,
  },
  {
    id: 'tool-bb',
    category: 'counter_tools',
    titleBn: 'বাংলাদেশ ব্যাংক',
    titleEn: 'Bangladesh Bank',
    descBn: 'কেন্দ্রীয় ব্যাংকের সার্কুলার ও ব্যাংকিং তথ্য।',
    descEn: 'Central bank circulars and banking notices.',
    url: 'https://www.bb.org.bd/',
    isBuiltin: true,
  },
  {
    id: 'tool-facebook',
    category: 'counter_tools',
    titleBn: 'Facebook',
    titleEn: 'Facebook',
    descBn: 'ফেসবুক হোম পেজ ও মেসেঞ্জার পরিচালনা।',
    descEn: 'Open Facebook feed and page management.',
    url: 'https://www.facebook.com/',
    isBuiltin: true,
  },

  // 4. Medical Reference & Useful Info
  {
    id: 'med-medex',
    category: 'medical_ref',
    titleBn: 'MedEx Bangladesh (ওষুধের তথ্য)',
    titleEn: 'MedEx Bangladesh (Medicine Index)',
    descBn: 'বাংলাদেশের ওষুধের ব্র্যান্ড, জেনেরিক, ডোজ ও দাম দেখুন।',
    descEn: 'Search Bangladesh medicine brands, generics, and prices.',
    url: 'https://medex.com.bd/',
    isBuiltin: true,
  },
  {
    id: 'med-who',
    category: 'medical_ref',
    titleBn: 'বিশ্ব স্বাস্থ্য সংস্থা (WHO)',
    titleEn: 'World Health Organization (WHO)',
    descBn: 'আন্তর্জাতিক স্বাস্থ্য নির্দেশিকা ও রোগ প্রতিরোধ তথ্য।',
    descEn: 'Global health guidelines and public health updates.',
    url: 'https://www.who.int/',
    isBuiltin: true,
  },
  {
    id: 'med-pubmed',
    category: 'medical_ref',
    titleBn: 'PubMed (মেডিকেল গবেষণা)',
    titleEn: 'PubMed Medical Library',
    descBn: 'মেডিকেল জার্নাল ও গবেষণা প্রবন্ধ অনুসন্ধান।',
    descEn: 'Search peer-reviewed medical literature and journals.',
    url: 'https://pubmed.ncbi.nlm.nih.gov/',
    isBuiltin: true,
  },
  {
    id: 'med-webmd',
    category: 'medical_ref',
    titleBn: 'WebMD (স্বাস্থ্য তথ্য)',
    titleEn: 'WebMD Health Information',
    descBn: 'রোগের লক্ষণ, পরীক্ষা ও সাধারণ স্বাস্থ্য নির্দেশিকা।',
    descEn: 'General symptom guides and diagnostic overviews.',
    url: 'https://www.webmd.com/',
    isBuiltin: true,
  },
  {
    id: 'med-prothomalo',
    category: 'medical_ref',
    titleBn: 'প্রথম আলো (সংবাদ)',
    titleEn: 'Prothom Alo News',
    descBn: 'দেশ-বিদেশের সর্বশেষ সংবাদ ও স্বাস্থ্য আপডেট।',
    descEn: 'Latest national and health news in Bangladesh.',
    url: 'https://www.prothomalo.com/',
    isBuiltin: true,
  },
  {
    id: 'med-youtube',
    category: 'medical_ref',
    titleBn: 'YouTube',
    titleEn: 'YouTube',
    descBn: 'সফটওয়্যার টিউটোরিয়াল ও স্বাস্থ্য সচেতনতামূলক ভিডিও।',
    descEn: 'Training tutorials and health awareness videos.',
    url: 'https://www.youtube.com/',
    isBuiltin: true,
  },
];

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\/.+/i.test(url.trim());
}

function loadCustomLinks(): PortalLink[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_CUSTOM);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item) => item && typeof item.url === 'string' && isSafeHttpUrl(item.url));
  } catch {
    return [];
  }
}

function loadOverrides(): Record<string, { titleBn?: string; titleEn?: string; descBn?: string; url?: string }> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_OVERRIDES);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function ImportantLinksPage({ onToast }: ImportantLinksPageProps) {
  const { lang, isSuperAdmin, demoMode, userAccount } = useAuth();
  const confirm = useConfirm();
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customLinks, setCustomLinks] = useState<PortalLink[]>(() => loadCustomLinks());
  const [overrides, setOverrides] = useState<
    Record<string, { titleBn?: string; titleEn?: string; descBn?: string; url?: string }>
  >(() => loadOverrides());

  // Load synced links from Supabase settings table
  useEffect(() => {
    if (demoMode || !isSupabaseConfigured) return;
    let active = true;
    sbGetDoc<ImportantLinksConfig>('settings', LINKS_SETTINGS_DOC_ID)
      .then((doc) => {
        if (!active || !doc) return;
        if (Array.isArray(doc.customLinks)) {
          const safe = doc.customLinks.filter(
            (item) => item && typeof item.url === 'string' && isSafeHttpUrl(item.url)
          );
          setCustomLinks(safe);
          try {
            window.localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify(safe));
          } catch {
            // ignore
          }
        }
        if (doc.overrides && typeof doc.overrides === 'object') {
          setOverrides(doc.overrides);
          try {
            window.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(doc.overrides));
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => console.warn('Could not load synced links:', err));
    return () => {
      active = false;
    };
  }, [demoMode]);

  const persistLinksConfig = async (
    nextCustom: PortalLink[],
    nextOverrides: Record<string, { titleBn?: string; titleEn?: string; descBn?: string; url?: string }>
  ) => {
    try {
      window.localStorage.setItem(STORAGE_KEY_CUSTOM, JSON.stringify(nextCustom));
      window.localStorage.setItem(STORAGE_KEY_OVERRIDES, JSON.stringify(nextOverrides));
    } catch {
      // ignore storage errors
    }
    if (!demoMode && isSupabaseConfigured && isSuperAdmin) {
      await sbSetDoc(
        'settings',
        LINKS_SETTINGS_DOC_ID,
        { customLinks: nextCustom, overrides: nextOverrides },
        userAccount?.uid
      );
    }
  };

  const [showModal, setShowModal] = useState(false);
  const [editingLink, setEditingLink] = useState<PortalLink | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formCategory, setFormCategory] = useState<LinkCategoryKey>('ours');

  const mergedLinks = useMemo<PortalLink[]>(() => {
    const builtins = BUILTIN_LINKS.map((l) => {
      const ov = overrides[l.id];
      if (!ov) return l;
      return {
        ...l,
        titleBn: ov.titleBn || l.titleBn,
        titleEn: ov.titleEn || l.titleEn,
        descBn: ov.descBn !== undefined ? ov.descBn : l.descBn,
        url: ov.url && isSafeHttpUrl(ov.url) ? ov.url : l.url,
      };
    });
    return [...builtins, ...customLinks];
  }, [overrides, customLinks]);

  const filteredLinks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return mergedLinks;
    return mergedLinks.filter(
      (l) =>
        l.titleBn.toLowerCase().includes(q) ||
        l.titleEn.toLowerCase().includes(q) ||
        l.descBn.toLowerCase().includes(q) ||
        l.descEn.toLowerCase().includes(q) ||
        l.url.toLowerCase().includes(q)
    );
  }, [mergedLinks, searchTerm]);

  const categories: {
    key: LinkCategoryKey;
    titleBn: string;
    titleEn: string;
    descBn: string;
    descEn: string;
    icon: typeof Globe;
  }[] = [
    {
      key: 'ours',
      titleBn: 'আমাদের নিজস্ব ওয়েবসাইট ও ফেসবুক পেজ',
      titleEn: 'Our Official Website & Facebook Pages',
      descBn: 'হাসপাতাল ও FM টাওয়ারের সকল অফিসিয়াল লিংক — ক্লিক করলেই সরাসরি খুলে যাবে।',
      descEn: 'All official LB Hospital & FM Tower links — click to open directly.',
      icon: Building2,
    },
    {
      key: 'health_gov',
      titleBn: 'স্বাস্থ্য ও সরকারি গুরুত্বপূর্ণ পোর্টাল',
      titleEn: 'Bangladesh Health & Government Portals',
      descBn: 'ডাক্তার নিবন্ধন যাচাই, স্বাস্থ্য অধিদপ্তর, NID ও জন্ম-মৃত্যু নিবন্ধন সেবা।',
      descEn: 'BMDC verification, DGHS, NID, and birth/death registration portals.',
      icon: ShieldCheck,
    },
    {
      key: 'counter_tools',
      titleBn: 'কাউন্টার কাজ ও যোগাযোগ টুলস',
      titleEn: 'Daily Counter & Communication Tools',
      descBn: 'WhatsApp, Gmail, Google Drive, Maps ও প্রতিদিনের দরকারি ওয়েব টুলস।',
      descEn: 'WhatsApp, Gmail, Google Drive, Maps, and daily productivity tools.',
      icon: MessageSquare,
    },
    {
      key: 'medical_ref',
      titleBn: 'মেডিকেল রেফারেন্স ও অন্যান্য তথ্য',
      titleEn: 'Medical Reference & News',
      descBn: 'ওষুধের তথ্য, বিশ্ব স্বাস্থ্য সংস্থা, মেডিকেল জার্নাল ও সংবাদ।',
      descEn: 'Medicine directory, WHO, PubMed, and useful references.',
      icon: Stethoscope,
    },
    {
      key: 'custom',
      titleBn: 'অতিরিক্ত যুক্ত করা লিংক',
      titleEn: 'Custom Added Links',
      descBn: 'সুপার এডমিনের যুক্ত করা অতিরিক্ত দরকারি লিংকসমূহ।',
      descEn: 'Additional links added by the Super Admin.',
      icon: Link2,
    },
  ];

  const handleCopy = async (link: PortalLink) => {
    try {
      await navigator.clipboard.writeText(link.url);
      setCopiedId(link.id);
      onToast('success', lang === 'bn' ? 'লিংক কপি হয়েছে।' : 'Link copied.');
      window.setTimeout(() => setCopiedId((prev) => (prev === link.id ? null : prev)), 2000);
    } catch {
      onToast('error', lang === 'bn' ? 'কপি করা যায়নি।' : 'Could not copy link.');
    }
  };

  const openAddModal = () => {
    setEditingLink(null);
    setFormTitle('');
    setFormDesc('');
    setFormUrl('https://');
    setFormCategory('ours');
    setShowModal(true);
  };

  const openEditModal = (link: PortalLink) => {
    setEditingLink(link);
    setFormTitle(lang === 'bn' ? link.titleBn : link.titleEn);
    setFormDesc(lang === 'bn' ? link.descBn : link.descEn);
    setFormUrl(link.url);
    setFormCategory(link.category);
    setShowModal(true);
  };

  const handleSaveLink = async (e: FormEvent) => {
    e.preventDefault();
    const cleanUrl = formUrl.trim();
    if (!formTitle.trim() || !isSafeHttpUrl(cleanUrl)) {
      onToast(
        'error',
        lang === 'bn'
          ? 'সঠিক নাম এবং https:// বা http:// দিয়ে শুরু লিংক লিখুন।'
          : 'Enter a title and a valid https:// or http:// URL.'
      );
      return;
    }

    try {
      if (editingLink?.isBuiltin) {
        const next = {
          ...overrides,
          [editingLink.id]: {
            titleBn: formTitle.trim(),
            titleEn: formTitle.trim(),
            descBn: formDesc.trim(),
            url: cleanUrl,
          },
        };
        setOverrides(next);
        await persistLinksConfig(customLinks, next);
        onToast(
          'success',
          lang === 'bn'
            ? 'লিংকের তথ্য আপডেট ও সকল ডিভাইসে সিঙ্ক হয়েছে।'
            : 'Link updated and synced across all devices.'
        );
      } else if (editingLink) {
        const next = customLinks.map((c) =>
          c.id === editingLink.id
            ? {
                ...c,
                category: formCategory,
                titleBn: formTitle.trim(),
                titleEn: formTitle.trim(),
                descBn: formDesc.trim(),
                descEn: formDesc.trim(),
                url: cleanUrl,
              }
            : c
        );
        setCustomLinks(next);
        await persistLinksConfig(next, overrides);
        onToast(
          'success',
          lang === 'bn'
            ? 'লিংক আপডেট ও সকল ডিভাইসে সিঙ্ক হয়েছে।'
            : 'Link updated and synced across all devices.'
        );
      } else {
        const added: PortalLink = {
          id: `custom-${Date.now()}`,
          category: formCategory,
          titleBn: formTitle.trim(),
          titleEn: formTitle.trim(),
          descBn: formDesc.trim(),
          descEn: formDesc.trim(),
          url: cleanUrl,
          badgeBn: formCategory === 'ours' ? 'আমাদের লিংক' : 'যুক্ত লিংক',
          badgeEn: formCategory === 'ours' ? 'Our Link' : 'Custom',
        };
        const next = [...customLinks, added];
        setCustomLinks(next);
        await persistLinksConfig(next, overrides);
        onToast(
          'success',
          lang === 'bn'
            ? 'নতুন লিংক যোগ ও সকল ডিভাইসে সিঙ্ক হয়েছে।'
            : 'New link added and synced across all devices.'
        );
      }
      setShowModal(false);
    } catch (err) {
      onToast(
        'error',
        (err as Error).message ||
          (lang === 'bn' ? 'সার্ভারে সিঙ্ক করতে সমস্যা হয়েছে।' : 'Failed to sync link.')
      );
    }
  };

  const handleDeleteCustom = async (id: string) => {
    const target = customLinks.find((c) => c.id === id);
    const ok = await confirm({
      title: lang === 'bn' ? 'লিংক মুছে ফেলার সতর্কতা' : 'Confirm Delete Link',
      message:
        lang === 'bn'
          ? `আপনি কি "${target?.titleBn || target?.titleEn || 'এই লিংকটি'}" মুছে ফেলতে চান?`
          : `Are you sure you want to delete "${target?.titleEn || target?.titleBn || 'this link'}"?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete',
      cancelText: lang === 'bn' ? 'না, থাকুক' : 'No, Keep',
      variant: 'danger',
    });
    if (!ok) return;
    const next = customLinks.filter((c) => c.id !== id);
    setCustomLinks(next);
    try {
      await persistLinksConfig(next, overrides);
      onToast(
        'info',
        lang === 'bn' ? 'লিংকটি সকল ডিভাইস থেকে সরানো হয়েছে।' : 'Link removed and synced.'
      );
    } catch (err) {
      onToast(
        'error',
        (err as Error).message ||
          (lang === 'bn' ? 'সার্ভার থেকে সরাতে সমস্যা হয়েছে।' : 'Failed to sync removal.')
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Search & Action Banner */}
      <div className="bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-extrabold text-[#5C1F05] flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#F26722] shrink-0" />
            <span>
              {lang === 'bn'
                ? 'আমাদের ও সকল দরকারি ওয়েবসাইটের লিংক'
                : 'Our Official & Essential Website Links'}
            </span>
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            {lang === 'bn'
              ? 'যেকোনো লিংকে ক্লিক করলেই নতুন ট্যাবে স্বয়ংক্রিয়ভাবে খুলে যাবে।'
              : 'Click any link card to open it automatically in a new browser tab.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#F26722] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'bn' ? 'লিংক খুঁজুন...' : 'Search links...'}
              className="w-full pl-9 pr-3 py-2 text-xs bg-orange-50/40 border border-slate-200 rounded-xl focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F26722]"
            />
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="btn-3d-brand inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'নতুন লিংক যোগ করুন' : 'Add Link'}
            </button>
          )}
        </div>
      </div>

      {/* Category Sections */}
      {categories.map((cat) => {
        const items = filteredLinks.filter((l) => l.category === cat.key);
        if (items.length === 0) return null;
        const CatIcon = cat.icon;
        const isOurSection = cat.key === 'ours';

        return (
          <section key={cat.key} className="space-y-3">
            <div className="flex items-center gap-2.5 px-1">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isOurSection
                    ? 'bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white shadow-xs'
                    : 'bg-orange-100 text-[#F26722]'
                }`}
              >
                <CatIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-[#5C1F05] truncate">
                  {lang === 'bn' ? cat.titleBn : cat.titleEn}
                </h3>
                <p className="text-[11.5px] text-slate-500">
                  {lang === 'bn' ? cat.descBn : cat.descEn}
                </p>
              </div>
            </div>

            <div
              className={`grid gap-3.5 ${
                isOurSection
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {items.map((link) => {
                const isFb = link.url.includes('facebook.com');
                const isWhatsapp = link.url.includes('whatsapp.com');
                return (
                  <div
                    key={link.id}
                    className={`group rounded-2xl border transition-all flex flex-col justify-between p-4 ${
                      isOurSection
                        ? 'bg-gradient-to-br from-white via-[#FFF0E6] to-[#FFF8EB] border-[#F26722]/35 hover:border-[#F26722] shadow-xs hover:shadow-md'
                        : 'bg-white border-orange-200/75 hover:border-[#F7941D] shadow-2xs hover:shadow-sm'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              isWhatsapp
                                ? 'bg-emerald-600 text-white'
                                : isFb
                                ? 'bg-[#FFF0E6] text-[#F26722] border border-[#F26722]/30'
                                : isOurSection
                                ? 'bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white'
                                : 'bg-orange-50 text-[#C9480B]'
                            }`}
                          >
                            {isWhatsapp ? (
                              <MessageSquare className="w-4 h-4" />
                            ) : isFb ? (
                              <Share2 className="w-4 h-4" />
                            ) : (
                              <Globe className="w-4 h-4" />
                            )}
                          </span>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm font-bold text-[#5C1F05] group-hover:text-[#C9480B] leading-snug line-clamp-2 hover:underline"
                          >
                            {lang === 'bn' ? link.titleBn : link.titleEn}
                          </a>
                        </div>

                        {isSuperAdmin && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditModal(link)}
                              title={lang === 'bn' ? 'নাম বা লিংক সম্পাদনা' : 'Edit link'}
                              className="p-1 rounded-lg text-slate-400 hover:text-[#F26722] hover:bg-orange-100"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            {!link.isBuiltin && (
                              <button
                                type="button"
                                onClick={() => handleDeleteCustom(link.id)}
                                title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete link'}
                                className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                        {lang === 'bn' ? link.descBn : link.descEn}
                      </p>
                      <p className="text-[11.5px] font-mono text-slate-400 truncate mt-2">{link.url}</p>
                    </div>

                    <div className="mt-3.5 pt-2.5 border-t border-orange-100 flex items-center justify-between gap-2">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                          isOurSection
                            ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] hover:from-[#DC5312] hover:to-[#E58310] text-white shadow-2xs'
                            : 'bg-orange-50 hover:bg-orange-100 text-[#F26722] border border-slate-200'
                        }`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        {lang === 'bn' ? 'ওপেন করুন' : 'Open Link'}
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopy(link)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold text-slate-600 hover:text-[#F26722] hover:bg-orange-50 transition-colors"
                      >
                        {copiedId === link.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{lang === 'bn' ? 'কপিড' : 'Copied'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'কপি' : 'Copy'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      {filteredLinks.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          {lang === 'bn' ? 'খুঁজে পাওয়ার মতো কোনো লিংক নেই।' : 'No matching links found.'}
        </div>
      )}

      {/* Super Admin Add / Edit Link Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#FFF0E6] to-[#FFF3EC] border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#5C1F05]">
                {editingLink
                  ? lang === 'bn'
                    ? 'লিংক সম্পাদনা করুন'
                    : 'Edit Link'
                  : lang === 'bn'
                  ? 'নতুন লিংক যোগ করুন'
                  : 'Add New Link'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLink} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'লিংকের নাম' : 'Link Title'}
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={lang === 'bn' ? 'যেমন: আমাদের প্রধান ফেসবুক পেজ' : 'e.g., Main Facebook Page'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'ওয়েবসাইট লিংক (URL)' : 'Website URL'}
                </label>
                <input
                  type="url"
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  required
                />
              </div>

              {!editingLink?.isBuiltin && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {lang === 'bn' ? 'বিভাগ' : 'Category'}
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as LinkCategoryKey)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="ours">{lang === 'bn' ? 'আমাদের নিজস্ব লিংক' : 'Our Official Links'}</option>
                    <option value="health_gov">{lang === 'bn' ? 'স্বাস্থ্য ও সরকারি' : 'Health & Gov'}</option>
                    <option value="counter_tools">{lang === 'bn' ? 'কাউন্টার টুলস' : 'Counter Tools'}</option>
                    <option value="medical_ref">{lang === 'bn' ? 'মেডিকেল রেফারেন্স' : 'Medical Reference'}</option>
                    <option value="custom">{lang === 'bn' ? 'অতিরিক্ত লিংক' : 'Custom Links'}</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'সংক্ষিপ্ত বিবরণ' : 'Short Description'}
                </label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder={lang === 'bn' ? 'ঐচ্ছিক নোট' : 'Optional note'}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-3d-brand px-4 py-2 rounded-xl text-xs font-bold text-white"
                >
                  {lang === 'bn' ? 'সংরক্ষণ করুন' : 'Save Link'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
