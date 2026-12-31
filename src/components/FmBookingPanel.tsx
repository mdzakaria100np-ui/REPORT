import { FormEvent, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, FileSpreadsheet, Plus, Search, Trash2, Edit2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { isSupabaseConfigured, sbGetDoc, sbSetDoc } from '../lib/supabase';
import { exportToExcel } from '../utils/exportUtils';
import { formatBDT, formatDisplayDate, getDhakaDateString } from '../utils/timezone';
import { DateInput } from './DateInput';

type BookingStatus = 'Booked' | 'Confirmed' | 'Completed' | 'Cancelled';

interface VenueBooking {
  id: string;
  date: string;
  guestName: string;
  phone: string;
  unitLabel: string;
  guests: string;
  advance: number;
  status: BookingStatus;
  notes: string;
}

interface FmBookingPanelProps {
  venueKey: 'fm_hotel' | 'fm_restaurant' | 'fm_convention';
  titleBn: string;
  titleEn: string;
  unitPlaceholderBn: string;
  unitLabelBn: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const STATUS_META: Record<BookingStatus, { bn: string; en: string; cls: string }> = {
  Booked: { bn: 'বুকড', en: 'Booked', cls: 'bg-amber-100 text-[#7A2B06] border-amber-300' },
  Confirmed: { bn: 'নিশ্চিত', en: 'Confirmed', cls: 'bg-sky-100 text-sky-900 border-sky-300' },
  Completed: { bn: 'সম্পন্ন', en: 'Completed', cls: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  Cancelled: { bn: 'বাতিল', en: 'Cancelled', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
};

export function FmBookingPanel({
  venueKey,
  titleBn,
  titleEn,
  unitPlaceholderBn,
  unitLabelBn,
  onToast,
}: FmBookingPanelProps) {
  const { lang, isSuperAdmin, demoMode, userAccount } = useAuth();
  const confirm = useConfirm();

  const settingsDocId = `${venueKey}_bookings`;
  const storageKey = `lb_hospital_${venueKey}_bookings_v1`;

  const [bookings, setBookings] = useState<VenueBooking[]>(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BookingStatus>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [form, setForm] = useState<Omit<VenueBooking, 'id'>>({
    date: getDhakaDateString(),
    guestName: '',
    phone: '',
    unitLabel: '',
    guests: '',
    advance: 0,
    status: 'Booked',
    notes: '',
  });

  useEffect(() => {
    if (demoMode || !isSupabaseConfigured) return;
    let active = true;
    setLoading(true);
    sbGetDoc<{ items?: VenueBooking[] }>('settings', settingsDocId)
      .then((doc) => {
        if (!active || !doc || !Array.isArray(doc.items)) return;
        setBookings(doc.items);
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(doc.items));
        } catch {
          // ignore
        }
      })
      .catch((err) => console.warn(`Could not load ${settingsDocId}:`, err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [demoMode, settingsDocId, storageKey]);

  const persistBookings = async (next: VenueBooking[]) => {
    setSaving(true);
    try {
      try {
        window.localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      if (!demoMode && isSupabaseConfigured && isSuperAdmin) {
        await sbSetDoc('settings', settingsDocId, { items: next }, userAccount?.uid);
      }
      setBookings(next);
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setForm({
      date: getDhakaDateString(),
      guestName: '',
      phone: '',
      unitLabel: '',
      guests: '',
      advance: 0,
      status: 'Booked',
      notes: '',
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.guestName.trim()) {
      onToast('error', lang === 'bn' ? 'অতিথির নাম লিখুন।' : 'Enter guest name.');
      return;
    }
    const clean: Omit<VenueBooking, 'id'> = {
      ...form,
      guestName: form.guestName.trim(),
      phone: form.phone.trim(),
      unitLabel: form.unitLabel.trim(),
      guests: form.guests.trim(),
      advance: Math.max(0, Number(form.advance) || 0),
      notes: form.notes.trim(),
    };
    try {
      if (editingId) {
        const next = bookings.map((b) => (b.id === editingId ? { ...clean, id: editingId } : b));
        await persistBookings(next);
        onToast('success', lang === 'bn' ? 'বুকিং আপডেট হয়েছে।' : 'Booking updated.');
      } else {
        const created: VenueBooking = {
          ...clean,
          id: `bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        };
        await persistBookings([created, ...bookings]);
        onToast('success', lang === 'bn' ? 'নতুন বুকিং সংরক্ষণ হয়েছে।' : 'Booking saved.');
      }
      resetForm();
      setShowForm(false);
    } catch (err) {
      onToast(
        'error',
        (err as Error).message || (lang === 'bn' ? 'সংরক্ষণে সমস্যা হয়েছে।' : 'Save failed.')
      );
    }
  };

  const handleDelete = async (b: VenueBooking) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'বুকিং মুছে ফেলবেন?' : 'Delete Booking?',
      message:
        lang === 'bn'
          ? `আপনি কি ${b.guestName} (${formatDisplayDate(b.date)})-এর বুকিংটি মুছে ফেলতে চান?`
          : `Remove booking for ${b.guestName}?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, মুছে ফেলুন' : 'Yes, Delete',
      cancelText: lang === 'bn' ? 'না, থাক' : 'Keep',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await persistBookings(bookings.filter((x) => x.id !== b.id));
      onToast('info', lang === 'bn' ? 'বুকিং মুছে ফেলা হয়েছে।' : 'Booking removed.');
    } catch (err) {
      onToast('error', (err as Error).message || 'Delete failed');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings
      .filter((b) => {
        if (statusFilter !== 'ALL' && b.status !== statusFilter) return false;
        if (!q) return true;
        return (
          b.guestName.toLowerCase().includes(q) ||
          b.phone.toLowerCase().includes(q) ||
          b.unitLabel.toLowerCase().includes(q) ||
          b.notes.toLowerCase().includes(q) ||
          formatDisplayDate(b.date).includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [bookings, search, statusFilter]);

  const stats = useMemo(() => {
    let confirmed = 0;
    let booked = 0;
    let totalAdvance = 0;
    for (const b of bookings) {
      if (b.status === 'Confirmed') confirmed += 1;
      if (b.status === 'Booked') booked += 1;
      if (b.status !== 'Cancelled') totalAdvance += Number(b.advance) || 0;
    }
    return { total: bookings.length, confirmed, booked, totalAdvance };
  }, [bookings]);

  const handleExport = () => {
    exportToExcel(`${venueKey}-bookings-${getDhakaDateString()}`, 'Bookings', filtered, [
      { header: 'Date', value: (r) => formatDisplayDate(r.date) },
      { header: 'Guest Name', value: (r) => r.guestName },
      { header: 'Phone', value: (r) => r.phone },
      { header: unitLabelBn, value: (r) => r.unitLabel },
      { header: 'Guests', value: (r) => r.guests },
      { header: 'Advance (BDT)', value: (r) => r.advance },
      { header: 'Status', value: (r) => r.status },
      { header: 'Notes', value: (r) => r.notes },
    ]);
  };

  return (
    <section className="no-print bg-white border border-orange-200 rounded-2xl overflow-hidden shadow-2xs">
      <div className="p-4 border-b border-orange-100 bg-orange-50/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#5C1F05] flex items-center gap-2">
            <CalendarCheck2 className="w-4 h-4 text-[#F26722]" />
            <span>{lang === 'bn' ? titleBn : titleEn}</span>
            {loading && <span className="text-xs font-normal text-slate-500">...</span>}
          </h3>
          <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
            {lang === 'bn'
              ? `মোট: ${stats.total} · বুকড: ${stats.booked} · নিশ্চিত: ${stats.confirmed} · মোট অগ্রিম: ${formatBDT(stats.totalAdvance)}`
              : `Total: ${stats.total} · Booked: ${stats.booked} · Confirmed: ${stats.confirmed} · Advance: ${formatBDT(stats.totalAdvance)}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'bn' ? 'নাম / ফোন / তারিখ...' : 'Search booking...'}
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white w-44"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BookingStatus)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-semibold"
          >
            <option value="ALL">{lang === 'bn' ? 'সব অবস্থা' : 'All Status'}</option>
            {(['Booked', 'Confirmed', 'Completed', 'Cancelled'] as BookingStatus[]).map((st) => (
              <option key={st} value={st}>
                {lang === 'bn' ? STATUS_META[st].bn : STATUS_META[st].en}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            {lang === 'bn' ? 'এক্সেল' : 'Excel'}
          </button>
          {(isSuperAdmin || demoMode) && (
            <button
              type="button"
              onClick={() => {
                if (showForm) {
                  setShowForm(false);
                  resetForm();
                } else {
                  resetForm();
                  setShowForm(true);
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold cursor-pointer"
            >
              {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              {showForm
                ? lang === 'bn'
                  ? 'বন্ধ করুন'
                  : 'Close'
                : lang === 'bn'
                ? 'নতুন বুকিং'
                : 'New Booking'}
            </button>
          )}
        </div>
      </div>

      {showForm && (isSuperAdmin || demoMode) && (
        <form
          onSubmit={handleSubmit}
          className="p-4 border-b border-orange-100 bg-amber-50/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs"
        >
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'তারিখ (দিন/মাস/বছর)' : 'Date'}
            </label>
            <DateInput
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
              className="w-full"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'অতিথির নাম *' : 'Guest Name *'}
            </label>
            <input
              type="text"
              required
              value={form.guestName}
              onChange={(e) => setForm({ ...form, guestName: e.target.value })}
              placeholder={lang === 'bn' ? 'নাম লিখুন' : 'Full name'}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'মোবাইল নম্বর (ঐচ্ছিক)' : 'Phone (Optional)'}
            </label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="01XXXXXXXXX"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">{unitLabelBn}</label>
            <input
              type="text"
              value={form.unitLabel}
              onChange={(e) => setForm({ ...form, unitLabel: e.target.value })}
              placeholder={unitPlaceholderBn}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'লোক / অতিথি সংখ্যা' : 'Guests'}
            </label>
            <input
              type="text"
              value={form.guests}
              onChange={(e) => setForm({ ...form, guests: e.target.value })}
              placeholder={lang === 'bn' ? 'যেমন: ২ জন' : 'e.g. 2'}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'অগ্রিম / ভাড়া (টাকা)' : 'Advance (BDT)'}
            </label>
            <input
              type="number"
              min="0"
              value={form.advance}
              onChange={(e) => setForm({ ...form, advance: Number(e.target.value) })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white tabular-nums"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'অবস্থা' : 'Status'}
            </label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as BookingStatus })}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-semibold"
            >
              {(['Booked', 'Confirmed', 'Completed', 'Cancelled'] as BookingStatus[]).map((st) => (
                <option key={st} value={st}>
                  {lang === 'bn' ? STATUS_META[st].bn : STATUS_META[st].en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? 'নোট / বিশেষ চাহিদা' : 'Notes'}
            </label>
            <input
              type="text"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder={lang === 'bn' ? 'ঐচ্ছিক নোট' : 'Optional note'}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
            >
              {lang === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white font-bold cursor-pointer disabled:opacity-60"
            >
              {saving
                ? lang === 'bn'
                  ? 'সংরক্ষণ হচ্ছে...'
                  : 'Saving...'
                : editingId
                ? lang === 'bn'
                  ? 'আপডেট করুন'
                  : 'Update'
                : lang === 'bn'
                ? 'বুকিং সেভ করুন'
                : 'Save Booking'}
            </button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <th className="py-2.5 px-3 font-bold">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
              <th className="py-2.5 px-3 font-bold">{lang === 'bn' ? 'অতিথির নাম' : 'Guest'}</th>
              <th className="py-2.5 px-3 font-bold">{lang === 'bn' ? 'মোবাইল' : 'Phone'}</th>
              <th className="py-2.5 px-3 font-bold">{unitLabelBn}</th>
              <th className="py-2.5 px-3 font-bold">{lang === 'bn' ? 'লোক' : 'Guests'}</th>
              <th className="py-2.5 px-3 font-bold text-right">{lang === 'bn' ? 'অগ্রিম (৳)' : 'Advance'}</th>
              <th className="py-2.5 px-3 font-bold text-center">{lang === 'bn' ? 'অবস্থা' : 'Status'}</th>
              {(isSuperAdmin || demoMode) && (
                <th className="py-2.5 px-3 font-bold text-center w-20">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td
                  colSpan={isSuperAdmin || demoMode ? 8 : 7}
                  className="py-6 text-center text-slate-500"
                >
                  {lang === 'bn' ? 'এখনো কোনো বুকিং এন্ট্রি নেই।' : 'No bookings recorded yet.'}
                </td>
              </tr>
            ) : (
              filtered.map((b) => (
                <tr key={b.id} className="hover:bg-orange-50/30">
                  <td className="py-2 px-3 font-semibold tabular-nums whitespace-nowrap">
                    {formatDisplayDate(b.date)}
                  </td>
                  <td className="py-2 px-3">
                    <p className="font-bold text-[#5C1F05]">{b.guestName}</p>
                    {b.notes && <p className="text-[11px] text-slate-500">{b.notes}</p>}
                  </td>
                  <td className="py-2 px-3 tabular-nums">{b.phone || '—'}</td>
                  <td className="py-2 px-3 font-medium">{b.unitLabel || '—'}</td>
                  <td className="py-2 px-3">{b.guests || '—'}</td>
                  <td className="py-2 px-3 text-right font-bold text-[#C9480B] tabular-nums">
                    {formatBDT(b.advance)}
                  </td>
                  <td className="py-2 px-3 text-center">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold ${STATUS_META[b.status].cls}`}
                    >
                      {lang === 'bn' ? STATUS_META[b.status].bn : STATUS_META[b.status].en}
                    </span>
                  </td>
                  {(isSuperAdmin || demoMode) && (
                    <td className="py-2 px-3 text-center">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(b.id);
                            setForm({
                              date: b.date,
                              guestName: b.guestName,
                              phone: b.phone,
                              unitLabel: b.unitLabel,
                              guests: b.guests,
                              advance: b.advance,
                              status: b.status,
                              notes: b.notes,
                            });
                            setShowForm(true);
                          }}
                          className="p-1 text-[#C9480B] hover:bg-orange-100 rounded cursor-pointer"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(b)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
