import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  Hotel,
  MapPin,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { isSupabaseConfigured, sbGetDoc, sbSetDoc } from '../lib/supabase';
import { exportToExcel } from '../utils/exportUtils';
import { formatBDT, getDhakaDateString } from '../utils/timezone';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { FmBookingPanel } from '../components/FmBookingPanel';

type RoomCategory = 'VIP' | 'AC Twin Bed' | 'AC' | 'Non AC';

interface HotelRoom {
  id: string;
  category: RoomCategory;
  roomNo: string;
  condition: string;
  bedCount: 'Single' | 'Double' | string;
  rate: number;
  notes?: string;
}

interface SuitableForItem {
  id: string;
  title: string;
  description: string;
}

interface FmHotelProfile {
  menuTitle: string;
  hotelName: string;
  restaurantSubtitle: string;
  tagline: string;
  welcomeTitle: string;
  welcomeSubtitle: string;
  welcomeDescription: string;
  addressBn: string;
  addressEn: string;
  phones: string[];
  mapsLabel: string;
  mapsUrl: string;
  bookingCtaTitle: string;
  bookingCtaText: string;
  footerClosing: string;
  footerCredit: string;
  facilities: string[];
  whyChooseUs: string[];
  suitableFor: SuitableForItem[];
  rooms: HotelRoom[];
  updatedAtLabel?: string;
}

const SETTINGS_DOC_ID = 'fm_hotel_profile';
const LOCAL_STORAGE_KEY = 'lb_hospital_fm_hotel_profile_v1';

const CATEGORY_ORDER: RoomCategory[] = ['VIP', 'AC Twin Bed', 'AC', 'Non AC'];

const CATEGORY_STYLE: Record<RoomCategory, { badge: string; header: string; printBg: string }> = {
  VIP: {
    badge: 'bg-amber-100 text-[#7A2B06] border-amber-300',
    header: 'bg-gradient-to-r from-[#FFF0D4] to-[#FFF8EB] border-amber-300 text-[#5C1F05]',
    printBg: 'bg-slate-200',
  },
  'AC Twin Bed': {
    badge: 'bg-orange-100 text-[#9A3406] border-orange-300',
    header: 'bg-orange-50 border-orange-200 text-[#5C1F05]',
    printBg: 'bg-slate-100',
  },
  AC: {
    badge: 'bg-sky-100 text-sky-900 border-sky-200',
    header: 'bg-sky-50 border-sky-200 text-sky-950',
    printBg: 'bg-slate-100',
  },
  'Non AC': {
    badge: 'bg-rose-50 text-rose-900 border-rose-200',
    header: 'bg-rose-50/70 border-rose-200 text-rose-950',
    printBg: 'bg-slate-100',
  },
};

const DEFAULT_HOTEL_PROFILE: FmHotelProfile = {
  menuTitle: 'FM আবাসিক হোটেল',
  hotelName: 'F.M. Imperial Hotel',
  restaurantSubtitle: 'F.M. Imperial Hotel & Restaurant',
  tagline: 'Comfort • Privacy • Peace — All in One Place',
  welcomeTitle: 'স্বাগতম F.M. Imperial Hotel-এ',
  welcomeSubtitle: 'নওয়াপাড়ার প্রাণকেন্দ্রে প্রিমিয়াম থাকার নতুন ঠিকানা!',
  welcomeDescription:
    'আপনার প্রতিটি stay হোক আরামদায়ক, নিরাপদ ও নিশ্চিন্ত। F.M. Imperial Hotel— যেখানে আধুনিক comfort-এর সাথে পাবেন শান্ত পরিবেশ ও নির্ভরযোগ্য সেবা।',
  addressBn: 'FM টাওয়ার | মেইন রোড | নওয়াপাড়া | অভয়নগর | যশোর',
  addressEn: 'F.M. Tower, Noapara Bazar, Main Road, Abhaynagar, Jessore',
  phones: ['+880 1711-488340', '+880 1908-839380', '01729-253888'],
  mapsLabel: 'F.M. Imperial Hotel-এর লোকেশন দেখুন',
  mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Noapara+Bazar+Main+Road+Abhaynagar+Jessore',
  bookingCtaTitle: 'আজই আপনার রুম বুক করুন!',
  bookingCtaText:
    'উপভোগ করুন নিরাপদ, আরামদায়ক ও স্মরণীয় থাকার অভিজ্ঞতা। আমরা অপেক্ষায় আছি আপনাকে স্বাগত জানানোর।',
  footerClosing: 'F.M. Imperial Hotel — যেখানে Comfort, Privacy & Peace — All in One Place',
  footerCredit: '© F.M. Tower | Creative & Design: Md Zakaria',
  facilities: [
    'আরামদায়ক ও পরিচ্ছন্ন রুম',
    'শীতাতপ নিয়ন্ত্রিত (AC) রুম',
    'কমপ্লিমেন্টারি বুফে ব্রেকফাস্ট',
    'ফ্রি হাই-স্পিড Wi-Fi',
    '২৪/৭ রুম সার্ভিস',
    '২৪ ঘণ্টা লিফট সুবিধা',
    '১০০% নিরাপত্তা ও প্রাইভেসি',
    'সার্বক্ষণিক সিসি ক্যামেরা পর্যবেক্ষণ',
    'নিজস্ব পার্কিং স্পেস',
    'জেনারেটর ব্যাকআপ',
    '২৪/৭ হাসপাতাল ও ডায়াগনস্টিক সেবা',
    'নিরাপদ ও পারিবারিক পরিবেশ',
  ],
  whyChooseUs: [
    'লাক্সারিয়াস বড় এপার্টমেন্ট',
    'পরিচ্ছন্ন ও শান্ত পরিবেশ',
    'পরিবার ও কর্পোরেট অতিথিদের জন্য উপযোগী',
    'ব্যবসায়িক ও পারিবারিক ভ্রমণের জন্য উপযুক্ত',
    'চিকিৎসার জন্য আসা রোগী ও স্বজনদের জন্য সুবিধাজনক',
    'সাশ্রয়ী ভাড়া',
  ],
  suitableFor: [
    {
      id: 'sf-medical',
      title: 'চিকিৎসা',
      description: 'রোগী ও স্বজনদের জন্য আরামদায়ক ও নিরাপদ থাকার ঠিকানা।',
    },
    {
      id: 'sf-business',
      title: 'ব্যবসা',
      description: 'কর্পোরেট ও ব্যবসায়িক অতিথিদের জন্য শান্ত ও উপযুক্ত পরিবেশ।',
    },
    {
      id: 'sf-family',
      title: 'পারিবারিক ভ্রমণ',
      description: 'ফ্যামিলির সবাইকে নিয়ে ডিলাক্স রুমে নিরাপদ ও আরামদায়ক থাকার অভিজ্ঞতা।',
    },
  ],
  rooms: [
    // VIP
    { id: 'rm-1', category: 'VIP', roomNo: '601', condition: 'VIP AC', bedCount: 'Double', rate: 3500, notes: '' },
    { id: 'rm-2', category: 'VIP', roomNo: '701', condition: 'VIP AC', bedCount: 'Double', rate: 2200, notes: '' },
    // AC Twin Bed
    { id: 'rm-3', category: 'AC Twin Bed', roomNo: '707', condition: 'Twin', bedCount: 'Double', rate: 2200, notes: '' },
    { id: 'rm-4', category: 'AC Twin Bed', roomNo: '705', condition: 'Twin', bedCount: 'Double', rate: 1700, notes: '' },
    { id: 'rm-5', category: 'AC Twin Bed', roomNo: '803', condition: 'Twin', bedCount: 'Double', rate: 1600, notes: '' },
    { id: 'rm-6', category: 'AC Twin Bed', roomNo: '806', condition: 'Twin', bedCount: 'Double', rate: 2500, notes: '' },
    // AC
    { id: 'rm-7', category: 'AC', roomNo: '602', condition: 'AC', bedCount: 'Single', rate: 1600, notes: '' },
    { id: 'rm-8', category: 'AC', roomNo: '702', condition: 'AC', bedCount: 'Double', rate: 1600, notes: '' },
    { id: 'rm-9', category: 'AC', roomNo: '703', condition: 'AC', bedCount: 'Double', rate: 1600, notes: '' },
    { id: 'rm-10', category: 'AC', roomNo: '704', condition: 'AC', bedCount: 'Double', rate: 1400, notes: '' },
    { id: 'rm-11', category: 'AC', roomNo: '705', condition: 'AC', bedCount: 'Double', rate: 1800, notes: '' },
    { id: 'rm-12', category: 'AC', roomNo: '801', condition: 'AC', bedCount: 'Double', rate: 2000, notes: '' },
    { id: 'rm-13', category: 'AC', roomNo: '802', condition: 'AC', bedCount: 'Double', rate: 2000, notes: '' },
    { id: 'rm-14', category: 'AC', roomNo: '808', condition: 'AC', bedCount: 'Double', rate: 2000, notes: '' },
    { id: 'rm-15', category: 'AC', roomNo: '804', condition: 'AC', bedCount: 'Double', rate: 1800, notes: '' },
    { id: 'rm-16', category: 'AC', roomNo: '805', condition: 'AC', bedCount: 'Double', rate: 1800, notes: '' },
    // Non AC
    { id: 'rm-17', category: 'Non AC', roomNo: '603', condition: 'Non AC', bedCount: 'Single', rate: 1000, notes: '' },
    { id: 'rm-18', category: 'Non AC', roomNo: '604', condition: 'Non AC', bedCount: 'Single', rate: 1000, notes: '' },
    { id: 'rm-19', category: 'Non AC', roomNo: '605', condition: 'Non AC', bedCount: 'Single', rate: 1000, notes: '' },
    { id: 'rm-20', category: 'Non AC', roomNo: '706', condition: 'Non AC', bedCount: 'Single', rate: 1000, notes: '' },
    { id: 'rm-21', category: 'Non AC', roomNo: '807', condition: 'Non AC', bedCount: 'Single', rate: 1000, notes: '' },
    { id: 'rm-22', category: 'Non AC', roomNo: '809', condition: 'Non AC', bedCount: 'Single', rate: 1000, notes: '' },
  ],
};

function sanitizeProfile(raw: Partial<FmHotelProfile> | null | undefined): FmHotelProfile {
  if (!raw || typeof raw !== 'object') return DEFAULT_HOTEL_PROFILE;
  return {
    ...DEFAULT_HOTEL_PROFILE,
    ...raw,
    phones:
      Array.isArray(raw.phones) && raw.phones.length > 0
        ? raw.phones.map((p) => String(p))
        : DEFAULT_HOTEL_PROFILE.phones,
    facilities: Array.isArray(raw.facilities)
      ? raw.facilities.map((f) => String(f))
      : DEFAULT_HOTEL_PROFILE.facilities,
    whyChooseUs: Array.isArray(raw.whyChooseUs)
      ? raw.whyChooseUs.map((w) => String(w))
      : DEFAULT_HOTEL_PROFILE.whyChooseUs,
    suitableFor: Array.isArray(raw.suitableFor)
      ? raw.suitableFor
      : DEFAULT_HOTEL_PROFILE.suitableFor,
    rooms: Array.isArray(raw.rooms)
      ? raw.rooms.map((r, idx) => ({
          id: r.id || `rm-${idx + 1}`,
          category: CATEGORY_ORDER.includes(r.category as RoomCategory)
            ? (r.category as RoomCategory)
            : 'AC',
          roomNo: String(r.roomNo || ''),
          condition: String(r.condition || ''),
          bedCount: String(r.bedCount || 'Single'),
          rate: Number(r.rate) || 0,
          notes: r.notes ? String(r.notes) : '',
        }))
      : DEFAULT_HOTEL_PROFILE.rooms,
  };
}

function normalizeTel(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+')) return digits;
  return digits.replace(/^০/, '0');
}

interface FmHotelPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function FmHotelPage({ onToast }: FmHotelPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();

  const [profile, setProfile] = useState<FmHotelProfile>(() => {
    try {
      const cached = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      if (cached) return sanitizeProfile(JSON.parse(cached));
    } catch {
      // ignore storage errors
    }
    return DEFAULT_HOTEL_PROFILE;
  });

  const [loadingRemote, setLoadingRemote] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editTab, setEditTab] = useState<'general' | 'rooms' | 'features'>('general');
  const [draft, setDraft] = useState<FmHotelProfile>(profile);
  const [printPreview, setPrintPreview] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | RoomCategory>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  // Quick add-room state inside editor
  const [newRoom, setNewRoom] = useState<Omit<HotelRoom, 'id'>>({
    category: 'AC',
    roomNo: '',
    condition: 'AC',
    bedCount: 'Double',
    rate: 1600,
    notes: '',
  });
  const [newFacility, setNewFacility] = useState('');
  const [newWhy, setNewWhy] = useState('');
  const [newPhone, setNewPhone] = useState('');

  // Load saved profile from Supabase settings table (accessible to all active staff for SELECT)
  useEffect(() => {
    if (demoMode || !isSupabaseConfigured) return;
    let active = true;
    const load = async () => {
      setLoadingRemote(true);
      try {
        const doc = await sbGetDoc<FmHotelProfile>('settings', SETTINGS_DOC_ID);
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
        console.warn('Could not load remote FM Hotel profile:', err);
      } finally {
        if (active) setLoadingRemote(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [demoMode]);

  const startEdit = (initialTab: 'general' | 'rooms' | 'features' = 'general') => {
    if (!isSuperAdmin && !demoMode) return;
    setDraft(JSON.parse(JSON.stringify(profile)) as FmHotelProfile);
    setEditTab(initialTab);
    setPrintPreview(false);
    setEditMode(true);
  };

  const handleSave = async () => {
    const cleaned: FmHotelProfile = {
      ...draft,
      phones: draft.phones.map((p) => p.trim()).filter(Boolean),
      facilities: draft.facilities.map((f) => f.trim()).filter(Boolean),
      whyChooseUs: draft.whyChooseUs.map((w) => w.trim()).filter(Boolean),
      suitableFor: draft.suitableFor.filter((s) => s.title.trim()),
      rooms: draft.rooms.map((r) => ({
        ...r,
        roomNo: r.roomNo.trim(),
        condition: r.condition.trim(),
        bedCount: r.bedCount.trim(),
        rate: Math.max(0, Number(r.rate) || 0),
        notes: (r.notes || '').trim(),
      })),
      updatedAtLabel: new Date().toLocaleDateString('en-GB'),
    };

    setSaving(true);
    try {
      // Always cache locally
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
            ? 'FM আবাসিক হোটেলের সব তথ্য সফলভাবে সার্ভারে সংরক্ষণ হয়েছে।'
            : 'Hotel information saved to cloud for all users.'
        );
      } else if (!demoMode && isSupabaseConfigured && !isSuperAdmin) {
        onToast(
          'info',
          lang === 'bn'
            ? 'এই ডিভাইসে সংরক্ষণ হয়েছে। সকল কম্পিউটারে আপডেট করতে সুপার অ্যাডমিন অ্যাকাউন্ট দিয়ে সেভ করুন।'
            : 'Saved locally on this device. Super Admin approval is needed to sync globally.'
        );
      } else {
        onToast(
          'success',
          lang === 'bn' ? 'তথ্য সফলভাবে সংরক্ষণ হয়েছে।' : 'Hotel information saved.'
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
          ? 'সব এডিট করা তথ্য ও রুম তালিকা মুছে মূল ডিফল্ট তথ্য (২২টি রুমসহ) ফিরিয়ে আনা হবে। আপনি কি নিশ্চিত?'
          : 'This will restore all original hotel text and the 22 rooms from the uploaded chart.',
      confirmText: lang === 'bn' ? 'হ্যাঁ, রিসেট করুন' : 'Yes, Reset',
      cancelText: lang === 'bn' ? 'না, বাতিল' : 'Cancel',
      variant: 'danger',
    });
    if (!ok) return;
    setDraft(JSON.parse(JSON.stringify(DEFAULT_HOTEL_PROFILE)) as FmHotelProfile);
    onToast(
      'info',
      lang === 'bn'
        ? 'ডিফল্ট তথ্য লোড হয়েছে। স্থায়ী করতে “সংরক্ষণ করুন” চাপুন।'
        : 'Default data loaded. Click Save to apply.'
    );
  };

  const handleAddRoom = () => {
    if (!newRoom.roomNo.trim()) {
      onToast('error', lang === 'bn' ? 'রুম নম্বর লিখুন।' : 'Enter room number.');
      return;
    }
    const created: HotelRoom = {
      ...newRoom,
      id: `rm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      roomNo: newRoom.roomNo.trim(),
      condition: newRoom.condition.trim() || newRoom.category,
      bedCount: newRoom.bedCount.trim() || 'Double',
      rate: Math.max(0, Number(newRoom.rate) || 0),
      notes: (newRoom.notes || '').trim(),
    };
    setDraft((prev) => ({ ...prev, rooms: [...prev.rooms, created] }));
    setNewRoom({
      category: newRoom.category,
      roomNo: '',
      condition: newRoom.category === 'VIP' ? 'VIP AC' : newRoom.category === 'AC Twin Bed' ? 'Twin' : newRoom.category,
      bedCount: newRoom.category === 'Non AC' ? 'Single' : 'Double',
      rate: newRoom.rate,
      notes: '',
    });
  };

  const handleDeleteRoom = async (room: HotelRoom) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'রুম মুছে ফেলবেন?' : 'Delete Room?',
      message:
        lang === 'bn'
          ? `আপনি কি রুম নং ${room.roomNo} (${room.category}, ৳${room.rate}) তালিকা থেকে মুছে ফেলতে চান?`
          : `Remove room ${room.roomNo} (${room.category}) from the list?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete',
      cancelText: lang === 'bn' ? 'না, থাক' : 'Keep',
      variant: 'danger',
    });
    if (!ok) return;
    setDraft((prev) => ({ ...prev, rooms: prev.rooms.filter((r) => r.id !== room.id) }));
  };

  const filteredRooms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return profile.rooms.filter((r) => {
      if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.roomNo.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.condition.toLowerCase().includes(q) ||
        r.bedCount.toLowerCase().includes(q) ||
        String(r.rate).includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
      );
    });
  }, [profile.rooms, categoryFilter, searchTerm]);

  const groupedRooms = useMemo(() => {
    return CATEGORY_ORDER.map((cat) => ({
      category: cat,
      rooms: filteredRooms.filter((r) => r.category === cat),
    })).filter((g) => g.rooms.length > 0);
  }, [filteredRooms]);

  const stats = useMemo(() => {
    const counts: Record<RoomCategory, number> = { VIP: 0, 'AC Twin Bed': 0, AC: 0, 'Non AC': 0 };
    let min = Infinity;
    let max = 0;
    for (const r of profile.rooms) {
      counts[r.category] = (counts[r.category] || 0) + 1;
      if (r.rate > 0 && r.rate < min) min = r.rate;
      if (r.rate > max) max = r.rate;
    }
    return {
      total: profile.rooms.length,
      counts,
      minRate: min === Infinity ? 0 : min,
      maxRate: max,
    };
  }, [profile.rooms]);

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
      `✨ ${profile.hotelName} (${profile.menuTitle}) ✨`,
      `🏨 ${profile.tagline}`,
      '',
      `🌟 ${profile.welcomeTitle} 🌟`,
      profile.welcomeSubtitle,
      profile.welcomeDescription,
      '',
      '🛏️ আমাদের বিশেষ সুবিধাসমূহ:',
      ...profile.facilities.map((f) => `• ${f}`),
      '',
      '💎 কেন আমাদের বেছে নেবেন?',
      ...profile.whyChooseUs.map((w) => `✅ ${w}`),
      '',
      '💰 রুম ও ভাড়ার তালিকা:',
    ];
    for (const cat of CATEGORY_ORDER) {
      const catRooms = profile.rooms.filter((r) => r.category === cat);
      if (catRooms.length === 0) continue;
      lines.push(`\n[${cat}]`);
      catRooms.forEach((r) => {
        lines.push(`• রুম ${r.roomNo} — ${r.condition} (${r.bedCount}): ৳${r.rate}${r.notes ? ` (${r.notes})` : ''}`);
      });
    }
    lines.push(
      '',
      '📍 ঠিকানা ও যোগাযোগ:',
      profile.addressBn,
      profile.addressEn,
      '',
      '📲 রিজার্ভেশন:',
      ...profile.phones,
      '',
      `🗺️ গুগল ম্যাপস: ${profile.mapsUrl}`,
      '',
      `🌹 ${profile.bookingCtaTitle}`,
      profile.bookingCtaText,
      '',
      profile.footerClosing,
      profile.footerCredit
    );
    copyText(
      lines.join('\n'),
      'full',
      lang === 'bn' ? 'হোটেলের সম্পূর্ণ তথ্য কপি হয়েছে।' : 'Full hotel details copied.'
    );
  };

  const handleExportExcel = () => {
    const rows = profile.rooms.map((r, i) => ({ sl: i + 1, ...r }));
    exportToExcel(`fm-imperial-hotel-rooms-${getDhakaDateString()}`, 'Room Rates', rows, [
      { header: 'Sl', value: (r) => r.sl },
      { header: 'Category', value: (r) => r.category },
      { header: 'Room No', value: (r) => r.roomNo },
      { header: 'Room Condition', value: (r) => r.condition },
      { header: 'Bed Count', value: (r) => r.bedCount },
      { header: 'Rate (BDT)', value: (r) => r.rate },
      { header: 'Notes', value: (r) => r.notes || '' },
    ]);
  };

  // Dedicated A4 Print View
  if (printPreview) {
    let runningSl = 0;
    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-orange-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-bold text-[#5C1F05]">
            {lang === 'bn' ? 'A4 প্রিন্ট প্রিভিউ — রুম ও ভাড়ার তালিকা' : 'A4 Print Preview — Room Tariff'}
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
          title={profile.restaurantSubtitle}
          subtitle={`${profile.addressEn} · ${profile.phones.join(', ')}`}
          lang={lang}
          hospitalName={profile.hotelName}
          hospitalAddress={profile.addressBn}
          hospitalPhone={profile.phones[0] || settings?.phone || '01711-488340'}
          preparedBy={userAccount?.fullName}
          statementDate={getDhakaDateString()}
        >
          <div className="space-y-4 text-xs">
            <table className="w-full text-left border-collapse border border-slate-500">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-slate-900">
                  <th className="py-1.5 px-2.5 w-14 text-center border-r border-slate-400">Sl</th>
                  <th className="py-1.5 px-2.5 w-24 text-center border-r border-slate-400">Room</th>
                  <th className="py-1.5 px-2.5 border-r border-slate-400">Room Condition</th>
                  <th className="py-1.5 px-2.5 w-28 border-r border-slate-400">Bed Count</th>
                  <th className="py-1.5 px-2.5 w-28 text-right">Rate (BDT)</th>
                </tr>
              </thead>
              <tbody>
                {CATEGORY_ORDER.map((cat) => {
                  const catRooms = profile.rooms.filter((r) => r.category === cat);
                  if (catRooms.length === 0) return null;
                  return (
                    <Fragment key={`print-cat-${cat}`}>
                      <tr className="bg-slate-200 border-y border-slate-500">
                        <td colSpan={5} className="py-1.5 px-2.5 font-bold text-center text-slate-900">
                          {cat}
                        </td>
                      </tr>
                      {catRooms.map((r) => {
                        runningSl += 1;
                        return (
                          <tr key={r.id} className="border-b border-slate-300">
                            <td className="py-1.5 px-2.5 text-center tabular-nums border-r border-slate-300">
                              {runningSl}
                            </td>
                            <td className="py-1.5 px-2.5 text-center font-bold tabular-nums border-r border-slate-300">
                              {r.roomNo}
                            </td>
                            <td className="py-1.5 px-2.5 border-r border-slate-300">
                              {r.condition}
                              {r.notes ? ` — ${r.notes}` : ''}
                            </td>
                            <td className="py-1.5 px-2.5 border-r border-slate-300">{r.bedCount}</td>
                            <td className="py-1.5 px-2.5 text-right font-bold tabular-nums">
                              {r.rate}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="border border-slate-400 rounded p-2.5">
                <h4 className="font-bold text-slate-900 mb-1.5">বিশেষ সুবিধাসমূহ</h4>
                <ul className="space-y-0.5 text-[11px] list-disc list-inside">
                  {profile.facilities.map((f, i) => (
                    <li key={i}>{f}</li>
                  ))}
                </ul>
              </div>
              <div className="border border-slate-400 rounded p-2.5 space-y-2">
                <div>
                  <h4 className="font-bold text-slate-900 mb-1">কেন আমাদের বেছে নেবেন?</h4>
                  <ul className="space-y-0.5 text-[11px] list-disc list-inside">
                    {profile.whyChooseUs.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
                <div className="border-t border-slate-300 pt-1.5 text-[11px]">
                  <p className="font-bold">ঠিকানা: {profile.addressBn}</p>
                  <p className="font-semibold tabular-nums">রিজার্ভেশন: {profile.phones.join(' | ')}</p>
                </div>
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
      <section className="rounded-2xl overflow-hidden bg-gradient-to-br from-[#5C1F05] via-[#9A3406] to-[#D95616] text-white shadow-md">
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 border border-white/30 text-xs font-bold text-[#FFF6DE]">
                <Hotel className="w-3.5 h-3.5 text-[#FFE484]" />
                <span>{profile.menuTitle}</span>
                {loadingRemote && <span className="opacity-75">· ...</span>}
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight leading-snug">
                {profile.hotelName}
              </h1>
              <p className="text-xs sm:text-sm font-semibold text-[#FFE484]">{profile.tagline}</p>
              <p className="text-sm sm:text-[15px] font-bold text-white pt-1">
                {profile.welcomeTitle} — {profile.welcomeSubtitle}
              </p>
              <p className="text-xs sm:text-sm text-orange-50/95 leading-relaxed">
                {profile.welcomeDescription}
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

          {/* Quick Contact Bar */}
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
                {lang === 'bn' ? 'FM আবাসিক হোটেল — বিস্তারিত এডিটর' : 'Edit Hotel Information & Rooms'}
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

          {/* Editor Tabs */}
          <div className="inline-flex flex-wrap gap-1 p-1 bg-orange-50 rounded-xl border border-orange-200/70">
            {(
              [
                { key: 'general', label: lang === 'bn' ? 'সাধারণ তথ্য ও যোগাযোগ' : 'General & Contact' },
                {
                  key: 'rooms',
                  label: lang === 'bn' ? `রুম ও ভাড়া (${draft.rooms.length})` : `Rooms & Rates (${draft.rooms.length})`,
                },
                { key: 'features', label: lang === 'bn' ? 'সুবিধাসমূহ ও বৈশিষ্ট্য' : 'Facilities & Highlights' },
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">হোটেলের নাম</label>
                <input
                  type="text"
                  value={draft.hotelName}
                  onChange={(e) => setDraft({ ...draft, hotelName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">সাবটাইটেল / রেস্টুরেন্টসহ নাম</label>
                <input
                  type="text"
                  value={draft.restaurantSubtitle}
                  onChange={(e) => setDraft({ ...draft, restaurantSubtitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">মেনু / ব্যাজ টাইটেল</label>
                <input
                  type="text"
                  value={draft.menuTitle}
                  onChange={(e) => setDraft({ ...draft, menuTitle: e.target.value })}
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">স্বাগতম শিরোনাম</label>
                <input
                  type="text"
                  value={draft.welcomeTitle}
                  onChange={(e) => setDraft({ ...draft, welcomeTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">স্বাগতম সাবটাইটেল</label>
                <input
                  type="text"
                  value={draft.welcomeSubtitle}
                  onChange={(e) => setDraft({ ...draft, welcomeSubtitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">বিস্তারিত পরিচিতি</label>
                <textarea
                  rows={2}
                  value={draft.welcomeDescription}
                  onChange={(e) => setDraft({ ...draft, welcomeDescription: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ঠিকানা (বাংলা)</label>
                <input
                  type="text"
                  value={draft.addressBn}
                  onChange={(e) => setDraft({ ...draft, addressBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ঠিকানা (ইংরেজি)</label>
                <input
                  type="text"
                  value={draft.addressEn}
                  onChange={(e) => setDraft({ ...draft, addressEn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              {/* Editable Phones List */}
              <div className="md:col-span-2 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">রিজার্ভেশন ফোন নম্বরসমূহ</label>
                <div className="flex flex-wrap gap-2">
                  {draft.phones.map((ph, idx) => (
                    <div key={idx} className="inline-flex items-center gap-1 border border-slate-300 rounded-lg px-2 py-1 bg-slate-50">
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
                        title="Remove phone"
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
                <label className="block text-xs font-semibold text-slate-700 mb-1">Google Maps লেবেল</label>
                <input
                  type="text"
                  value={draft.mapsLabel}
                  onChange={(e) => setDraft({ ...draft, mapsLabel: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Google Maps লিংক (URL)</label>
                <input
                  type="url"
                  value={draft.mapsUrl}
                  onChange={(e) => setDraft({ ...draft, mapsUrl: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">বুকিং আহ্বান শিরোনাম</label>
                <input
                  type="text"
                  value={draft.bookingCtaTitle}
                  onChange={(e) => setDraft({ ...draft, bookingCtaTitle: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">ফুটার ক্রেডিট</label>
                <input
                  type="text"
                  value={draft.footerCredit}
                  onChange={(e) => setDraft({ ...draft, footerCredit: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">বুকিং আহ্বান বার্তা</label>
                <textarea
                  rows={2}
                  value={draft.bookingCtaText}
                  onChange={(e) => setDraft({ ...draft, bookingCtaText: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">সমাপনী বার্তা</label>
                <input
                  type="text"
                  value={draft.footerClosing}
                  onChange={(e) => setDraft({ ...draft, footerClosing: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {editTab === 'rooms' && (
            <div className="space-y-4">
              {/* Add New Room Box */}
              <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">ক্যাটাগরি</label>
                  <select
                    value={newRoom.category}
                    onChange={(e) => setNewRoom({ ...newRoom, category: e.target.value as RoomCategory })}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORY_ORDER.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">রুম নং *</label>
                  <input
                    type="text"
                    value={newRoom.roomNo}
                    onChange={(e) => setNewRoom({ ...newRoom, roomNo: e.target.value })}
                    placeholder="যেমন: 901"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">কন্ডিশন</label>
                  <input
                    type="text"
                    value={newRoom.condition}
                    onChange={(e) => setNewRoom({ ...newRoom, condition: e.target.value })}
                    placeholder="AC / Twin / VIP"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">বেড</label>
                  <select
                    value={newRoom.bedCount}
                    onChange={(e) => setNewRoom({ ...newRoom, bedCount: e.target.value })}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Single">Single</option>
                    <option value="Double">Double</option>
                    <option value="Family">Family</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">ভাড়া (টাকা)</label>
                  <input
                    type="number"
                    min="0"
                    value={newRoom.rate}
                    onChange={(e) => setNewRoom({ ...newRoom, rate: Number(e.target.value) })}
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleAddRoom}
                  className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  রুম যোগ করুন
                </button>
              </div>

              {/* Editable Rooms Table */}
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                      <th className="py-2 px-2 w-10 text-center">Sl</th>
                      <th className="py-2 px-2 w-32">ক্যাটাগরি</th>
                      <th className="py-2 px-2 w-20">রুম নং</th>
                      <th className="py-2 px-2 w-28">কন্ডিশন</th>
                      <th className="py-2 px-2 w-24">বেড</th>
                      <th className="py-2 px-2 w-24">ভাড়া (৳)</th>
                      <th className="py-2 px-2">নোট</th>
                      <th className="py-2 px-2 w-12 text-center">মুছুন</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {draft.rooms.map((room, idx) => (
                      <tr key={room.id} className="hover:bg-orange-50/30">
                        <td className="py-1.5 px-2 text-center text-slate-500 tabular-nums">{idx + 1}</td>
                        <td className="py-1.5 px-1.5">
                          <select
                            value={room.category}
                            onChange={(e) => {
                              const next = [...draft.rooms];
                              next[idx] = { ...room, category: e.target.value as RoomCategory };
                              setDraft({ ...draft, rooms: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white"
                          >
                            {CATEGORY_ORDER.map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            value={room.roomNo}
                            onChange={(e) => {
                              const next = [...draft.rooms];
                              next[idx] = { ...room, roomNo: e.target.value };
                              setDraft({ ...draft, rooms: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded font-semibold tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            value={room.condition}
                            onChange={(e) => {
                              const next = [...draft.rooms];
                              next[idx] = { ...room, condition: e.target.value };
                              setDraft({ ...draft, rooms: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            value={room.bedCount}
                            onChange={(e) => {
                              const next = [...draft.rooms];
                              next[idx] = { ...room, bedCount: e.target.value };
                              setDraft({ ...draft, rooms: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="number"
                            min="0"
                            value={room.rate}
                            onChange={(e) => {
                              const next = [...draft.rooms];
                              next[idx] = { ...room, rate: Number(e.target.value) };
                              setDraft({ ...draft, rooms: next });
                            }}
                            className="w-full px-1.5 py-1 border border-slate-300 rounded font-bold tabular-nums"
                          />
                        </td>
                        <td className="py-1.5 px-1.5">
                          <input
                            type="text"
                            value={room.notes || ''}
                            onChange={(e) => {
                              const next = [...draft.rooms];
                              next[idx] = { ...room, notes: e.target.value };
                              setDraft({ ...draft, rooms: next });
                            }}
                            placeholder="ঐচ্ছিক নোট"
                            className="w-full px-1.5 py-1 border border-slate-300 rounded"
                          />
                        </td>
                        <td className="py-1.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleDeleteRoom(room)}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="Delete room"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {editTab === 'features' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Facilities editor */}
              <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <h4 className="text-xs font-bold text-[#5C1F05]">আমাদের বিশেষ সুবিধাসমূহ</h4>
                <div className="space-y-1.5">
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
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={newFacility}
                    onChange={(e) => setNewFacility(e.target.value)}
                    placeholder="নতুন সুবিধা যোগ করুন..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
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

              {/* Why Choose Us & Suitable For editor */}
              <div className="space-y-4">
                <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <h4 className="text-xs font-bold text-[#5C1F05]">কেন আমাদের বেছে নেবেন?</h4>
                  <div className="space-y-1.5">
                    {draft.whyChooseUs.map((item, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={item}
                          onChange={(e) => {
                            const next = [...draft.whyChooseUs];
                            next[idx] = e.target.value;
                            setDraft({ ...draft, whyChooseUs: next });
                          }}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              whyChooseUs: draft.whyChooseUs.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={newWhy}
                      onChange={(e) => setNewWhy(e.target.value)}
                      placeholder="নতুন কারণ যোগ করুন..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newWhy.trim()) return;
                        setDraft({ ...draft, whyChooseUs: [...draft.whyChooseUs, newWhy.trim()] });
                        setNewWhy('');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#F26722] text-white text-xs font-bold cursor-pointer"
                    >
                      + যোগ
                    </button>
                  </div>
                </div>

                <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <h4 className="text-xs font-bold text-[#5C1F05]">বিশেষভাবে উপযোগী</h4>
                  {draft.suitableFor.map((sf, idx) => (
                    <div key={sf.id} className="space-y-1 p-2 rounded-lg bg-white border border-slate-200">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={sf.title}
                          onChange={(e) => {
                            const next = [...draft.suitableFor];
                            next[idx] = { ...sf, title: e.target.value };
                            setDraft({ ...draft, suitableFor: next });
                          }}
                          className="flex-1 px-2 py-1 text-xs font-bold border border-slate-300 rounded"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              suitableFor: draft.suitableFor.filter((_, i) => i !== idx),
                            })
                          }
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={sf.description}
                        onChange={(e) => {
                          const next = [...draft.suitableFor];
                          next[idx] = { ...sf, description: e.target.value };
                          setDraft({ ...draft, suitableFor: next });
                        }}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded"
                      />
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        suitableFor: [
                          ...draft.suitableFor,
                          { id: `sf-${Date.now()}`, title: 'নতুন ধরন', description: '' },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#C9480B] hover:underline cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> আরেকটি যোগ করুন
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Room KPI Strip */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-orange-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">{lang === 'bn' ? 'মোট রুম' : 'Total Rooms'}</p>
          <p className="text-xl font-extrabold text-[#5C1F05] tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-amber-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">VIP</p>
          <p className="text-xl font-extrabold text-[#9A3406] tabular-nums">{stats.counts.VIP}</p>
        </div>
        <div className="bg-white border border-orange-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">AC Twin Bed</p>
          <p className="text-xl font-extrabold text-[#F26722] tabular-nums">{stats.counts['AC Twin Bed']}</p>
        </div>
        <div className="bg-white border border-sky-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">AC</p>
          <p className="text-xl font-extrabold text-sky-800 tabular-nums">{stats.counts.AC}</p>
        </div>
        <div className="bg-white border border-rose-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">Non AC</p>
          <p className="text-xl font-extrabold text-rose-800 tabular-nums">{stats.counts['Non AC']}</p>
        </div>
        <div className="bg-white border border-emerald-200 rounded-xl p-3">
          <p className="text-[11px] font-medium text-slate-500">{lang === 'bn' ? 'ভাড়ার সীমা' : 'Rate Range'}</p>
          <p className="text-sm font-extrabold text-emerald-800 tabular-nums mt-0.5">
            ৳{stats.minRate} – ৳{stats.maxRate}
          </p>
        </div>
      </section>

      {/* ROOM TARIFF TABLE */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="p-4 border-b border-orange-100 bg-orange-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#5C1F05] flex items-center gap-2">
              <BedDouble className="w-4 h-4 text-[#F26722]" />
              {profile.restaurantSubtitle} — {lang === 'bn' ? 'রুম ও ভাড়ার তালিকা' : 'Room Rate Chart'}
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              {profile.addressEn} · {profile.phones.join(' · ')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex flex-wrap gap-1 p-1 bg-white border border-slate-200 rounded-lg">
              {(['ALL', ...CATEGORY_ORDER] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-[#F26722] text-white'
                      : 'text-slate-600 hover:bg-orange-50'
                  }`}
                >
                  {cat === 'ALL' ? (lang === 'bn' ? 'সব' : 'All') : cat}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={lang === 'bn' ? 'রুম নং / ভাড়া খুঁজুন...' : 'Search room / rate...'}
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44"
              />
            </div>
            {(isSuperAdmin || demoMode) && (
              <button
                type="button"
                onClick={() => startEdit('rooms')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-200 bg-orange-50 hover:bg-orange-100 text-[#9A3406] text-xs font-bold cursor-pointer"
              >
                <Edit2 className="w-3 h-3" />
                {lang === 'bn' ? 'রুম এডিট' : 'Edit Rooms'}
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="py-2.5 px-4 w-16 text-center font-bold">{lang === 'bn' ? 'ক্রমিক' : 'Sl'}</th>
                <th className="py-2.5 px-4 w-28 text-center font-bold">{lang === 'bn' ? 'রুম নং' : 'Room'}</th>
                <th className="py-2.5 px-4 font-bold">{lang === 'bn' ? 'রুম কন্ডিশন' : 'Room Condition'}</th>
                <th className="py-2.5 px-4 w-32 font-bold">{lang === 'bn' ? 'বেড' : 'Bed Count'}</th>
                <th className="py-2.5 px-4 w-32 text-right font-bold">{lang === 'bn' ? 'ভাড়া (টাকা)' : 'Rate'}</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                let serial = 0;
                if (groupedRooms.length === 0) {
                  return (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                        {lang === 'bn' ? 'কোনো রুম পাওয়া যায়নি।' : 'No rooms matched your filter.'}
                      </td>
                    </tr>
                  );
                }
                return groupedRooms.map((group) => (
                  <Fragment key={`grp-${group.category}`}>
                    <tr className={`border-y ${CATEGORY_STYLE[group.category].header}`}>
                      <td colSpan={5} className="py-2 px-4 text-xs font-extrabold tracking-wide text-center">
                        {group.category} ({group.rooms.length})
                      </td>
                    </tr>
                    {group.rooms.map((room) => {
                      serial += 1;
                      return (
                        <tr key={room.id} className="border-b border-slate-100 hover:bg-orange-50/35">
                          <td className="py-2.5 px-4 text-center text-xs text-slate-500 tabular-nums">
                            {serial}
                          </td>
                          <td className="py-2.5 px-4 text-center font-extrabold text-[#5C1F05] tabular-nums">
                            {room.roomNo}
                          </td>
                          <td className="py-2.5 px-4">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-xs font-semibold ${CATEGORY_STYLE[room.category].badge}`}
                            >
                              {room.condition}
                            </span>
                            {room.notes && (
                              <span className="ml-2 text-xs text-slate-500">{room.notes}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-slate-700 font-medium">{room.bedCount}</td>
                          <td className="py-2.5 px-4 text-right font-extrabold text-[#C9480B] tabular-nums">
                            {formatBDT(room.rate)}
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ));
              })()}
            </tbody>
          </table>
        </div>
      </section>

      {/* FACILITIES & WHY CHOOSE US */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Facilities */}
        <div className="lg:col-span-7 bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F26722]" />
              {lang === 'bn' ? 'আমাদের বিশেষ সুবিধাসমূহ' : 'Our Special Facilities'}
            </h3>
            {(isSuperAdmin || demoMode) && (
              <button
                type="button"
                onClick={() => startEdit('features')}
                className="text-xs font-semibold text-[#C9480B] hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'এডিট' : 'Edit'}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {profile.facilities.map((fac, idx) => (
              <div
                key={idx}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-orange-50/60 border border-orange-100 text-xs sm:text-sm font-medium text-slate-800"
              >
                <CheckCircle2 className="w-4 h-4 text-[#F26722] shrink-0" />
                <span>{fac}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Why Choose Us */}
        <div className="lg:col-span-5 bg-white border border-orange-200/80 rounded-2xl p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#F26722]" />
              {lang === 'bn' ? 'কেন আমাদের বেছে নেবেন?' : 'Why Choose Us?'}
            </h3>
            {(isSuperAdmin || demoMode) && (
              <button
                type="button"
                onClick={() => startEdit('features')}
                className="text-xs font-semibold text-[#C9480B] hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'এডিট' : 'Edit'}
              </button>
            )}
          </div>
          <ul className="space-y-2">
            {profile.whyChooseUs.map((item, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs sm:text-sm font-medium text-slate-800"
              >
                <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ESPECIALLY SUITABLE FOR */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {profile.suitableFor.map((item) => (
          <div
            key={item.id}
            className="bg-white border border-orange-200/80 rounded-2xl p-4 shadow-2xs space-y-1.5"
          >
            <h4 className="text-sm font-bold text-[#5C1F05]">{item.title}</h4>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{item.description}</p>
          </div>
        ))}
      </section>

      {/* ADDRESS, RESERVATION & GOOGLE MAPS */}
      <section className="bg-white border border-orange-200 rounded-2xl p-5 shadow-2xs grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
        <div className="lg:col-span-7 space-y-2">
          <h3 className="text-sm font-bold text-[#5C1F05] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#F26722]" />
            {lang === 'bn' ? 'ঠিকানা ও যোগাযোগ' : 'Address & Reservation'}
          </h3>
          <p className="text-sm font-semibold text-slate-900">{profile.addressBn}</p>
          <p className="text-xs text-slate-600">{profile.addressEn}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            {profile.phones.map((ph, idx) => (
              <div key={idx} className="inline-flex items-center rounded-xl border border-orange-200 bg-orange-50/60 overflow-hidden">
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
          <h4 className="text-base font-extrabold text-[#5C1F05]">{profile.bookingCtaTitle}</h4>
          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{profile.bookingCtaText}</p>
          <p className="text-xs font-bold text-[#9A3406] pt-1">{profile.footerClosing}</p>
          <p className="text-[11px] font-semibold text-slate-500">{profile.footerCredit}</p>
        </div>
      </section>

      {/* Room Booking & Inquiry Register */}
      <FmBookingPanel
        venueKey="fm_hotel"
        titleBn="রুম বুকিং ও ইনকোয়ারি রেজিস্টার"
        titleEn="Room Booking & Inquiry Register"
        unitLabelBn="রুম নং / ধরন"
        unitPlaceholderBn="যেমন: 601 (VIP)"
        onToast={onToast}
      />
    </div>
  );
}
