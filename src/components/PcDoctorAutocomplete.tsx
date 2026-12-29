import { useMemo, useRef, useState } from 'react';
import { MapPin, Phone, Search } from 'lucide-react';
import { getAllPcDoctors, matchesPcDoctor, PcDoctorEntry } from '../data/pcDoctors';

interface PcDoctorAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  extraNames?: string[];
  placeholder?: string;
  required?: boolean;
  className?: string;
}

export function PcDoctorAutocomplete({
  value,
  onChange,
  extraNames = [],
  placeholder = 'ডাক্তারের নাম, এলাকা বা মোবাইল লিখুন...',
  required = false,
  className = 'w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]',
}: PcDoctorAutocompleteProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const allEntries = useMemo<PcDoctorEntry[]>(() => {
    const base = getAllPcDoctors();
    if (!extraNames.length) return base;
    const seen = new Set(base.map((d) => d.name.trim().toLowerCase()));
    const extras: PcDoctorEntry[] = [];
    extraNames.forEach((n, idx) => {
      const clean = n.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        extras.push({ id: `EXTRA-${idx}`, name: clean, address: '', zone: '', mobile: '' });
      }
    });
    return [...base, ...extras];
  }, [extraNames]);

  const suggestions = useMemo(() => {
    const q = value.trim();
    if (!q) return allEntries.slice(0, 12);
    return allEntries.filter((d) => matchesPcDoctor(d, q)).slice(0, 18);
  }, [allEntries, value]);

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Slight delay so click on suggestion registers before menu closes
          window.setTimeout(() => setOpen(false), 160);
        }}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        placeholder={placeholder}
        required={required}
        className={className}
        autoComplete="off"
      />
      {open && suggestions.length > 0 && (
        <div className="absolute z-40 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl divide-y divide-slate-100">
          {suggestions.map((doc) => (
            <button
              key={doc.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(doc.name);
                setOpen(false);
              }}
              className="w-full px-3 py-2 text-left hover:bg-orange-50 transition-colors flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{doc.name}</p>
                {(doc.address || doc.zone) && (
                  <p className="text-[11.5px] text-slate-500 flex items-center gap-1 truncate">
                    <MapPin className="w-3 h-3 text-[#F26722] shrink-0" />
                    <span className="truncate">
                      {doc.address}
                      {doc.zone && doc.zone !== doc.address ? ` (${doc.zone})` : ''}
                    </span>
                  </p>
                )}
              </div>
              {doc.mobile && (
                <span className="text-[11.5px] font-mono text-[#F26722] shrink-0 inline-flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {doc.mobile}
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {open && value.trim() && suggestions.length === 0 && (
        <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg px-3 py-2.5 text-xs text-slate-500 flex items-center gap-2">
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <span>কোনো সাজেশন পাওয়া যায়নি (নতুন নাম হিসেবে সংরক্ষণ হবে)</span>
        </div>
      )}
    </div>
  );
}
