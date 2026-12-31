import { useAuth } from '../context/AuthContext';

const MONTHS_BN = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

interface MonthInputProps {
  value: string; // YYYY-MM
  onChange: (value: string) => void;
  className?: string;
}

export function formatMonthLabel(ym: string, lang: 'bn' | 'en' = 'bn'): string {
  const m = /^(\d{4})-(\d{2})$/.exec((ym || '').trim());
  if (!m) return ym || '';
  const year = m[1];
  const monthIdx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  const names = lang === 'bn' ? MONTHS_BN : MONTHS_EN;
  return `${names[monthIdx]} ${year}`;
}

export function MonthInput({ value, onChange, className = '' }: MonthInputProps) {
  const { lang } = useAuth();
  const nowYear = new Date().getFullYear();
  const match = /^(\d{4})-(\d{2})$/.exec((value || '').trim());
  const selectedYear = match ? Number(match[1]) : nowYear;
  const selectedMonth = match ? match[2] : String(new Date().getMonth() + 1).padStart(2, '0');

  const minYear = Math.min(2022, selectedYear);
  const maxYear = Math.max(nowYear + 3, selectedYear);
  const years: number[] = [];
  for (let y = maxYear; y >= minYear; y--) years.push(y);

  const monthNames = lang === 'bn' ? MONTHS_BN : MONTHS_EN;

  return (
    <div className={`inline-flex items-center gap-1 ${className}`}>
      <select
        value={selectedMonth}
        onChange={(e) => onChange(`${selectedYear}-${e.target.value}`)}
        aria-label={lang === 'bn' ? 'মাস নির্বাচন' : 'Select month'}
        className="px-2 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#F26722]"
      >
        {monthNames.map((label, idx) => {
          const val = String(idx + 1).padStart(2, '0');
          return (
            <option key={val} value={val}>
              {label}
            </option>
          );
        })}
      </select>
      <select
        value={String(selectedYear)}
        onChange={(e) => onChange(`${e.target.value}-${selectedMonth}`)}
        aria-label={lang === 'bn' ? 'বছর নির্বাচন' : 'Select year'}
        className="px-2 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#F26722]"
      >
        {years.map((y) => (
          <option key={y} value={String(y)}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}
