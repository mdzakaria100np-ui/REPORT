import { BLUEPRINT_LIMITS, Language } from '../types/hospital';

export const DHAKA_TZ = 'Asia/Dhaka';

export function getDhakaDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: DHAKA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function getDhakaTimeString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: DHAKA_TZ,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return formatter.format(date);
}

export function getDhakaDisplayDate(date: Date = new Date()): string {
  const iso = getDhakaDateString(date);
  return formatDisplayDate(iso);
}

export function getDhakaDisplayTime(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: DHAKA_TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return formatter.format(date).replace(/\u202f/g, ' ').replace(/\s+/g, ' ').trim();
}

export function getDhakaDisplayDateTime(date: Date = new Date()): string {
  return `${getDhakaDisplayDate(date)} · ${getDhakaDisplayTime(date)}`;
}

/**
 * Formats an ISO date string (YYYY-MM-DD or YYYY-MM-DDTHH:mm...) into DD/MM/YYYY for UI/print/export.
 * Preserves non-date strings as-is; returns fallback for empty values.
 */
export function formatDisplayDate(value?: string | null, fallback = '-'): string {
  const raw = (value ?? '').trim();
  if (!raw) return fallback;
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }
  const dmyDashMatch = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (dmyDashMatch) {
    return `${dmyDashMatch[1]}/${dmyDashMatch[2]}/${dmyDashMatch[3]}`;
  }
  return raw;
}

/**
 * Formats a 24-hour (HH:mm or HH:mm:ss) or 12-hour (h:mm AM/PM) time string into consistent hh:mm AM/PM.
 */
export function formatDisplayTime12h(value?: string | null, fallback = '-'): string {
  const raw = (value ?? '').trim().replace(/\u202f/g, ' ').replace(/\s+/g, ' ');
  if (!raw) return fallback;

  const match12 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([aApP]\.?[mM]\.?)$/);
  if (match12) {
    let h = Number(match12[1]);
    const m = match12[2];
    const period = match12[3].replace(/\./g, '').toUpperCase();
    if (h === 0) h = 12;
    else if (h > 12) h = h % 12;
    return `${String(h).padStart(2, '0')}:${m} ${period}`;
  }

  const match24 = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (match24) {
    let h = Number(match24[1]);
    const m = match24[2];
    if (Number.isFinite(h) && h >= 0 && h <= 23) {
      const period = h >= 12 ? 'PM' : 'AM';
      h = h % 12;
      if (h === 0) h = 12;
      return `${String(h).padStart(2, '0')}:${m} ${period}`;
    }
  }

  return raw;
}

/**
 * Formats a date + optional time pair into "DD/MM/YYYY · hh:mm AM/PM".
 */
export function formatDisplayDateTime(
  dateStr?: string | null,
  timeStr?: string | null,
  separator = ' · ',
  fallback = '-'
): string {
  const d = formatDisplayDate(dateStr, '');
  const t = formatDisplayTime12h(timeStr, '');
  if (d && t) return `${d}${separator}${t}`;
  if (d) return d;
  if (t) return t;
  return fallback;
}

export function getDhakaYearMonth(date: Date = new Date()): { year: number; month: number } {
  const str = getDhakaDateString(date);
  const [y, m] = str.split('-').map(Number);
  return { year: y, month: m };
}

export function getMonthName(month: number, lang: Language): string {
  const monthsEn = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  const monthsBn = [
    'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
    'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
  ];
  const idx = Math.max(0, Math.min(11, month - 1));
  return lang === 'bn' ? monthsBn[idx] : monthsEn[idx];
}

export type WeekdayKey = 'Sat' | 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri';

const WEEKDAY_MAP: Record<number, { key: WeekdayKey; en: string; bn: string }> = {
  0: { key: 'Sun', en: 'Sunday', bn: 'রবিবার' },
  1: { key: 'Mon', en: 'Monday', bn: 'সোমবার' },
  2: { key: 'Tue', en: 'Tuesday', bn: 'মঙ্গলবার' },
  3: { key: 'Wed', en: 'Wednesday', bn: 'বুধবার' },
  4: { key: 'Thu', en: 'Thursday', bn: 'বৃহস্পতিবার' },
  5: { key: 'Fri', en: 'Friday', bn: 'শুক্রবার' },
  6: { key: 'Sat', en: 'Saturday', bn: 'শনিবার' },
};

export function getWeekdayFromDateString(dateStr: string): { key: WeekdayKey; labelEn: string; labelBn: string } {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    const entry = WEEKDAY_MAP[now.getDay()];
    return { key: entry.key, labelEn: entry.en, labelBn: entry.bn };
  }
  // Use UTC noon to avoid any local timezone day-shift when parsing YYYY-MM-DD
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const entry = WEEKDAY_MAP[utcDate.getUTCDay()];
  return { key: entry.key, labelEn: entry.en, labelBn: entry.bn };
}

export function formatFullDateWithDay(dateStr: string, lang: Language): string {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const weekday = getWeekdayFromDateString(dateStr);
  const monthName = getMonthName(m, lang);
  if (lang === 'bn') {
    const bnDigits = (n: string) => n.replace(/\d/g, (ch) => '০১২৩৪৫৬৭৮৯'[Number(ch)]);
    return `${weekday.labelBn}, ${bnDigits(String(d))} ${monthName} ${bnDigits(String(y))}`;
  }
  return `${weekday.labelEn}, ${d} ${monthName} ${y}`;
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return getDhakaDateString();
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function formatBDT(amount: number, lang: Language = 'en'): string {
  const safe = roundMoney(amount);
  const formatted = safe.toLocaleString('en-IN', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return lang === 'bn' ? `৳${formatted}` : `BDT ${formatted}`;
}

export function sanitizeId(raw: string): string {
  return raw.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, BLUEPRINT_LIMITS.SHORT_ID_MAX);
}

export function generateRecordId(prefix: string): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function emailToInviteId(email: string): string {
  return email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

export function isValidBdPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-()]/g, '');
  return /^(\+?880|0)?1[3-9]\d{8}$/.test(cleaned) || /^[0-9+]{6,18}$/.test(cleaned);
}

export function clampStr(val: string, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function getClosureDocId(accountType: 'ultrasound' | 'ecg', year: number, month: number): string {
  const mm = String(month).padStart(2, '0');
  return `${accountType}_${year}_${mm}`;
}
