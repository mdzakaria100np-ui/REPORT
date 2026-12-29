import { FormEvent, useMemo, useState } from 'react';
import {
  Edit2,
  FileSpreadsheet,
  MapPin,
  Phone,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  getAllPcDoctors,
  matchesPcDoctor,
  PC_DOCTOR_ZONES,
  PC_DOCTORS_CUSTOM_KEY,
  PC_DOCTORS_OVERRIDE_KEY,
  PcDoctorEntry,
  PDF_PC_DOCTORS,
} from '../data/pcDoctors';
import { exportToExcel } from '../utils/exportUtils';
import { getDhakaDateString } from '../utils/timezone';
import { PrintReportLayout } from './PrintReportLayout';

interface PcDoctorsDirectoryTabProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  externalSearchTerm?: string;
  showSectionHeader?: boolean;
  onCountChange?: (count: number) => void;
}

export function PcDoctorsDirectoryTab({
  onToast,
  externalSearchTerm,
  showSectionHeader = false,
  onCountChange,
}: PcDoctorsDirectoryTabProps) {
  const { lang, isSuperAdmin, userAccount, settings } = useAuth();
  const [doctors, setDoctors] = useState<PcDoctorEntry[]>(() => getAllPcDoctors());
  const [searchTerm, setSearchTerm] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [printPreview, setPrintPreview] = useState(false);

  const activeQuery = externalSearchTerm !== undefined && !searchTerm.trim() ? externalSearchTerm : searchTerm;

  const [showModal, setShowModal] = useState(false);
  const [editingDoc, setEditingDoc] = useState<PcDoctorEntry | null>(null);
  const [formName, setFormName] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formZone, setFormZone] = useState(PC_DOCTOR_ZONES[0]);
  const [formMobile, setFormMobile] = useState('');

  const allZones = useMemo(() => {
    const set = new Set<string>(PC_DOCTOR_ZONES);
    doctors.forEach((d) => {
      if (d.zone) set.add(d.zone);
    });
    return Array.from(set);
  }, [doctors]);

  const filteredDoctors = useMemo(() => {
    return doctors.filter((doc) => {
      if (zoneFilter !== 'ALL' && doc.zone !== zoneFilter) return false;
      return matchesPcDoctor(doc, activeQuery);
    });
  }, [doctors, zoneFilter, activeQuery]);

  const suggestionItems = useMemo(() => {
    const q = searchTerm.trim();
    if (!q) return [];
    return doctors.filter((d) => matchesPcDoctor(d, q)).slice(0, 10);
  }, [doctors, searchTerm]);

  const persistState = (next: PcDoctorEntry[]) => {
    setDoctors(next);
    onCountChange?.(next.length);
    const builtinIds = new Set(PDF_PC_DOCTORS.map((d) => d.id));
    const overrides: Record<string, Partial<PcDoctorEntry>> = {};
    const custom: PcDoctorEntry[] = [];
    for (const d of next) {
      if (builtinIds.has(d.id)) {
        const orig = PDF_PC_DOCTORS.find((x) => x.id === d.id);
        if (
          orig &&
          (orig.name !== d.name || orig.address !== d.address || orig.zone !== d.zone || orig.mobile !== d.mobile)
        ) {
          overrides[d.id] = { name: d.name, address: d.address, zone: d.zone, mobile: d.mobile };
        }
      } else {
        custom.push(d);
      }
    }
    window.localStorage.setItem(PC_DOCTORS_OVERRIDE_KEY, JSON.stringify(overrides));
    window.localStorage.setItem(PC_DOCTORS_CUSTOM_KEY, JSON.stringify(custom));
  };

  const openAdd = () => {
    setEditingDoc(null);
    setFormName('');
    setFormAddress('');
    setFormZone(zoneFilter !== 'ALL' ? zoneFilter : PC_DOCTOR_ZONES[0]);
    setFormMobile('');
    setShowModal(true);
  };

  const openEdit = (doc: PcDoctorEntry) => {
    setEditingDoc(doc);
    setFormName(doc.name);
    setFormAddress(doc.address);
    setFormZone(doc.zone || PC_DOCTOR_ZONES[0]);
    setFormMobile(doc.mobile);
    setShowModal(true);
  };

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    if (editingDoc) {
      const next = doctors.map((d) =>
        d.id === editingDoc.id
          ? {
              ...d,
              name: formName.trim(),
              address: formAddress.trim(),
              zone: formZone.trim(),
              mobile: formMobile.trim(),
            }
          : d
      );
      persistState(next);
      onToast('success', lang === 'bn' ? 'পিসি ডাক্তারের তথ্য আপডেট হয়েছে।' : 'PC Doctor updated.');
    } else {
      const newEntry: PcDoctorEntry = {
        id: `PC-C-${Date.now()}`,
        name: formName.trim(),
        address: formAddress.trim(),
        zone: formZone.trim(),
        mobile: formMobile.trim(),
        isCustom: true,
      };
      persistState([newEntry, ...doctors]);
      onToast('success', lang === 'bn' ? 'নতুন পিসি ডাক্তার যুক্ত হয়েছে।' : 'PC Doctor added.');
    }
    setShowModal(false);
  };

  const handleDeleteCustom = (id: string) => {
    persistState(doctors.filter((d) => d.id !== id));
    onToast('info', lang === 'bn' ? 'পিসি ডাক্তার সরানো হয়েছে।' : 'PC Doctor removed.');
  };

  const handleExport = () => {
    exportToExcel(
      `LB-Hospital-PC-Doctors-${getDhakaDateString()}.xlsx`,
      'PC Doctors',
      filteredDoctors,
      [
        { header: 'ID', value: (r) => r.id },
        { header: 'Doctor Name', value: (r) => r.name },
        { header: 'Address / Area', value: (r) => r.address },
        { header: 'Marketing Location', value: (r) => r.zone },
        { header: 'Mobile', value: (r) => r.mobile || '—' },
      ]
    );
  };

  const zoneCounts = useMemo(() => {
    const map = new Map<string, number>();
    doctors.forEach((d) => map.set(d.zone, (map.get(d.zone) || 0) + 1));
    return map;
  }, [doctors]);

  return (
    <div className="space-y-4">
      {showSectionHeader && (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2">
          <div>
            <h3 className="text-base font-extrabold text-[#5C1F05]">
              {lang === 'bn'
                ? `পিসি (PC) ডাক্তারদের তালিকা (${doctors.length} জন)`
                : `PC Doctors Directory (${doctors.length})`}
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              {lang === 'bn'
                ? '১৬টি মার্কেটিং লোকেশনের সকল পিসি ডাক্তার — নাম, এলাকা, লোকেশন বা মোবাইল দিয়ে সার্চ করলে সাথে সাথে সাজেশন দেখাবে।'
                : 'All PC doctors across 16 marketing locations with instant search suggestions by name, area, zone, or mobile.'}
            </p>
          </div>
        </div>
      )}

      {/* Search & Zone Filter Toolbar */}
      <div className="no-print bg-white border border-orange-200/80 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          {/* Live Search Input with Instant Autocomplete Suggestions */}
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-[#F26722] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => window.setTimeout(() => setShowSuggestions(false), 160)}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder={
                lang === 'bn'
                  ? 'যেকোনো পিসি ডাক্তারের নাম, এলাকা বা মোবাইল লিখুন...'
                  : 'Search PC doctor name, area, or mobile...'
              }
              className="w-full pl-9 pr-8 py-2 text-sm bg-orange-50/35 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F26722]"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Instant Search Suggestions Dropdown */}
            {showSuggestions && suggestionItems.length > 0 && (
              <div className="absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl divide-y divide-slate-100">
                {suggestionItems.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setSearchTerm(doc.name);
                      setShowSuggestions(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-orange-50 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{doc.name}</p>
                      <p className="text-[11.5px] text-slate-500 truncate">
                        {doc.address} · {doc.zone}
                      </p>
                    </div>
                    {doc.mobile && (
                      <span className="text-[11.5px] font-mono text-[#F26722] shrink-0">
                        {doc.mobile}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-white text-slate-800 max-w-[260px]"
          >
            <option value="ALL">
              {lang === 'bn' ? `সকল লোকেশন (${doctors.length})` : `All Locations (${doctors.length})`}
            </option>
            {allZones.map((z) => (
              <option key={z} value={z}>
                {z} ({zoneCounts.get(z) || 0})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'এক্সেল' : 'Excel'}
          </button>
          <button
            type="button"
            onClick={() => setPrintPreview((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
            {printPreview ? (lang === 'bn' ? 'বাতিল' : 'Close') : (lang === 'bn' ? 'প্রিন্ট' : 'Print')}
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-semibold rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'নতুন পিসি ডাক্তার' : 'Add PC Doctor'}
            </button>
          )}
        </div>
      </div>

      {/* Print View OR Interactive Table */}
      {printPreview ? (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] text-white text-xs font-bold rounded-lg"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট / PDF সংরক্ষণ' : 'Print / Save A4 PDF'}
            </button>
          </div>
          <PrintReportLayout
            title={lang === 'bn' ? 'পিসি ডাক্তারদের তালিকা' : 'PC Doctors Directory'}
            subtitle={zoneFilter === 'ALL' ? (lang === 'bn' ? 'সকল মার্কেটিং লোকেশন' : 'All Locations') : zoneFilter}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName || ''}
          >
            <table className="w-full border-collapse border border-slate-300 text-xs text-left">
              <thead>
                <tr className="bg-slate-100">
                  <th className="border border-slate-300 p-1.5 w-12 text-center">#</th>
                  <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'ডাক্তারের নাম' : 'Name'}</th>
                  <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'ঠিকানা / এলাকা' : 'Area'}</th>
                  <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'মার্কেটিং লোকেশন' : 'Zone'}</th>
                  <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'মোবাইল' : 'Mobile'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredDoctors.map((doc, idx) => (
                  <tr key={doc.id}>
                    <td className="border border-slate-300 p-1.5 text-center tabular-nums">{idx + 1}</td>
                    <td className="border border-slate-300 p-1.5 font-semibold">{doc.name}</td>
                    <td className="border border-slate-300 p-1.5">{doc.address}</td>
                    <td className="border border-slate-300 p-1.5">{doc.zone}</td>
                    <td className="border border-slate-300 p-1.5 font-mono">{doc.mobile || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </PrintReportLayout>
        </div>
      ) : (
        <div className="bg-white border border-orange-200/80 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-orange-100 bg-orange-50/40 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              {lang === 'bn' ? 'মোট পিসি ডাক্তার:' : 'Matching PC Doctors:'}{' '}
              <strong className="text-[#5C1F05] tabular-nums">{filteredDoctors.length}</strong>
              {zoneFilter !== 'ALL' && ` · ${zoneFilter}`}
            </span>
            <span className="text-[11.5px] text-slate-500">
              {lang === 'bn'
                ? 'রেফারেল ও অ্যাপয়েন্টমেন্ট পেজেও নাম লিখলে এই তালিকা থেকে সাজেশন দেখাবে।'
                : 'Autocomplete suggestions also appear in Referrals & Appointments.'}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11.5px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4 w-14 text-center">{lang === 'bn' ? 'ক্রমিক' : '#'}</th>
                  <th className="py-2.5 px-4">{lang === 'bn' ? 'ডাক্তারের নাম' : 'PC Doctor Name'}</th>
                  <th className="py-2.5 px-4">{lang === 'bn' ? 'ঠিকানা / এলাকা' : 'Area'}</th>
                  <th className="py-2.5 px-4">{lang === 'bn' ? 'মার্কেটিং লোকেশন' : 'Marketing Location'}</th>
                  <th className="py-2.5 px-4">{lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile'}</th>
                  {isSuperAdmin && (
                    <th className="py-2.5 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Action'}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredDoctors.map((doc, idx) => (
                  <tr key={doc.id} className="hover:bg-orange-50/40">
                    <td className="py-2.5 px-4 text-center tabular-nums text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-4 font-bold text-slate-900">{doc.name}</td>
                    <td className="py-2.5 px-4 text-slate-700">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-[#F26722] shrink-0" />
                        {doc.address || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">{doc.zone || '—'}</td>
                    <td className="py-2.5 px-4 font-mono">
                      {doc.mobile ? (
                        <a
                          href={`tel:${doc.mobile.replace(/[^0-9+]/g, '')}`}
                          className="inline-flex items-center gap-1 text-[#F26722] hover:text-[#F26722] font-semibold hover:underline"
                        >
                          <Phone className="w-3 h-3 shrink-0" />
                          {doc.mobile}
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    {isSuperAdmin && (
                      <td className="py-2.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(doc)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-orange-100 hover:text-[#F26722]"
                            title={lang === 'bn' ? 'সম্পাদনা' : 'Edit'}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {doc.isCustom && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustom(doc.id)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-red-50 hover:text-red-600"
                              title={lang === 'bn' ? 'মুছে ফেলুন' : 'Delete'}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {filteredDoctors.length === 0 && (
                  <tr>
                    <td colSpan={isSuperAdmin ? 6 : 5} className="py-10 text-center text-sm text-slate-500">
                      {lang === 'bn' ? 'কোনো পিসি ডাক্তার পাওয়া যায়নি।' : 'No matching PC doctors found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Super Admin Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-orange-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-[#5C1F05]">
                {editingDoc
                  ? lang === 'bn'
                    ? 'পিসি ডাক্তার সম্পাদনা'
                    : 'Edit PC Doctor'
                  : lang === 'bn'
                  ? 'নতুন পিসি ডাক্তার যোগ করুন'
                  : 'Add New PC Doctor'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-500 hover:bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'ডাক্তারের নাম *' : 'Doctor Name *'}
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'ঠিকানা / এলাকা' : 'Area / Address'}
                </label>
                <input
                  type="text"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'মার্কেটিং লোকেশন' : 'Marketing Zone'}
                </label>
                <input
                  type="text"
                  list="pc-zone-options"
                  value={formZone}
                  onChange={(e) => setFormZone(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                />
                <datalist id="pc-zone-options">
                  {allZones.map((z) => (
                    <option key={z} value={z} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'}
                </label>
                <input
                  type="text"
                  value={formMobile}
                  onChange={(e) => setFormMobile(e.target.value)}
                  placeholder="017XX-XXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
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
                  {lang === 'bn' ? 'সংরক্ষণ করুন' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
