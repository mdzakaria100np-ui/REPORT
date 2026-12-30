import { Doctor } from '../types/hospital';
import { getWeekdayFromDateString, shiftDateString, WeekdayKey } from '../utils/timezone';

/**
 * Official LB Hospital & Diagnostic Center Chamber Doctors Directory
 * Updated from the latest printed chamber schedule & visiting fee sheet
 * (WhatsApp_Image_2026-12-27_at_7.48.25_PM_fb197379.jpeg), enriched with
 * degrees/designations from the official hospital poster (DOCTORS_LIST).
 * Hotline used as default booking serial number: 01776-500888
 *
 * 26 active unique doctors match the printed sheet 1-to-1 (ordered by day:
 * Sat → Sun → Mon → Tue → Wed → Thu → Fri → Sat–Thu → Fri/Sun/Tue/Thu),
 * plus 5 doctors retained as Inactive from the earlier poster so no profile
 * history is lost. Any edit saved in Firestore with the same doctorId
 * overrides the built-in entry automatically.
 */

export const HOSPITAL_SERIAL_PHONE = '01776-500888';

export const CHAMBER_DAY_ORDER: WeekdayKey[] = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

export const DAY_LABELS_BN: Record<string, string> = {
  Sat: 'শনিবার',
  Sun: 'রবিবার',
  Mon: 'সোমবার',
  Tue: 'মঙ্গলবার',
  Wed: 'বুধবার',
  Thu: 'বৃহস্পতিবার',
  Fri: 'শুক্রবার',
};

export const DAY_SHORT_LABELS_BN: Record<string, string> = {
  Sat: 'শনি',
  Sun: 'রবি',
  Mon: 'সোম',
  Tue: 'মঙ্গল',
  Wed: 'বুধ',
  Thu: 'বৃহঃ',
  Fri: 'শুক্র',
};

const ORDINAL_BN: Record<number, string> = {
  1: '১ম',
  2: '২য়',
  3: '৩য়',
  4: '৪র্থ',
  5: '৫ম',
};

export function getWeekdayOccurrenceInMonth(dateStr: string): number {
  const parts = (dateStr || '').split('-').map(Number);
  const day = parts[2];
  if (!day || Number.isNaN(day)) return 1;
  return Math.ceil(day / 7);
}

export function getWeekdayOccurrenceLabelBn(dateStr: string): string {
  const occ = getWeekdayOccurrenceInMonth(dateStr);
  return ORDINAL_BN[occ] || `${occ}তম`;
}

export function getDoctorMonthlyRule(doctor: Doctor): '1_3' | '2_4' | null {
  const notes = doctor.notes || '';
  if (notes.includes('১ম ও ৩য়')) return '1_3';
  if (notes.includes('২য় ও ৪র্থ')) return '2_4';
  return null;
}

export function hasSurgeryAvailable(doctor: Doctor): boolean {
  return (doctor.notes || '').includes('সার্জারি করা হয়');
}

export interface DoctorDateCheck {
  sits: boolean;
  reason: 'open' | 'extra_date' | 'unavailable_date' | 'wrong_day' | 'wrong_week' | 'unset';
  monthlyRule: '1_3' | '2_4' | null;
  ruleLabelBn?: string;
  occurrenceBn?: string;
}

export function doesDoctorSitOnDate(doctor: Doctor, dateStr: string): DoctorDateCheck {
  const monthlyRule = getDoctorMonthlyRule(doctor);
  const ruleLabelBn =
    monthlyRule === '1_3'
      ? '১ম ও ৩য় শুক্রবার'
      : monthlyRule === '2_4'
      ? '২য় ও ৪র্থ শুক্রবার'
      : undefined;

  if (Array.isArray(doctor.unavailableDates) && doctor.unavailableDates.includes(dateStr)) {
    return { sits: false, reason: 'unavailable_date', monthlyRule, ruleLabelBn };
  }

  if (Array.isArray(doctor.extraChamberDates) && doctor.extraChamberDates.includes(dateStr)) {
    return { sits: true, reason: 'extra_date', monthlyRule, ruleLabelBn };
  }

  if (!doctor.chamberDays || doctor.chamberDays.length === 0) {
    return { sits: false, reason: 'unset', monthlyRule, ruleLabelBn };
  }

  const weekday = getWeekdayFromDateString(dateStr);
  if (!doctor.chamberDays.includes(weekday.key)) {
    return { sits: false, reason: 'wrong_day', monthlyRule, ruleLabelBn };
  }

  if (weekday.key === 'Fri' && monthlyRule) {
    const occ = getWeekdayOccurrenceInMonth(dateStr);
    const occurrenceBn = ORDINAL_BN[occ] || `${occ}তম`;
    const matches = monthlyRule === '1_3' ? occ === 1 || occ === 3 : occ === 2 || occ === 4;
    if (!matches) {
      return { sits: false, reason: 'wrong_week', monthlyRule, ruleLabelBn, occurrenceBn };
    }
    return { sits: true, reason: 'open', monthlyRule, ruleLabelBn, occurrenceBn };
  }

  return { sits: true, reason: 'open', monthlyRule, ruleLabelBn };
}

export function getNextDatesForWeekday(
  weekdayKey: WeekdayKey,
  fromDateStr: string,
  count = 4
): string[] {
  const results: string[] = [];
  let cursor = fromDateStr;
  for (let i = 0; i < 60 && results.length < count; i++) {
    if (getWeekdayFromDateString(cursor).key === weekdayKey) {
      results.push(cursor);
    }
    cursor = shiftDateString(cursor, 1);
  }
  return results;
}

export function getNextAvailableDatesForDoctor(
  doctor: Doctor,
  fromDateStr: string,
  count = 3
): string[] {
  const hasRegular = Array.isArray(doctor.chamberDays) && doctor.chamberDays.length > 0;
  const hasExtra = Array.isArray(doctor.extraChamberDates) && doctor.extraChamberDates.length > 0;
  if (!hasRegular && !hasExtra) return [];
  const results: string[] = [];
  let cursor = fromDateStr;
  for (let i = 0; i < 90 && results.length < count; i++) {
    if (doesDoctorSitOnDate(doctor, cursor).sits) {
      results.push(cursor);
    }
    cursor = shiftDateString(cursor, 1);
  }
  return results;
}

export function formatChamberDaysLabel(days: string[], lang: 'bn' | 'en'): string {
  if (!days || days.length === 0) return '-';
  if (days.length === 7) return lang === 'bn' ? 'প্রতিদিন' : 'Daily';
  if (days.length === 6 && !days.includes('Fri')) {
    return lang === 'bn' ? 'শুক্রবার ছাড়া প্রতিদিন' : 'Daily (except Fri)';
  }
  const sorted = [...days].sort(
    (a, b) => CHAMBER_DAY_ORDER.indexOf(a as WeekdayKey) - CHAMBER_DAY_ORDER.indexOf(b as WeekdayKey)
  );
  if (lang === 'bn') {
    return sorted.map((d) => DAY_SHORT_LABELS_BN[d] || d).join(', ');
  }
  return sorted.join(', ');
}

export const OFFICIAL_CHAMBER_DOCTORS: Doctor[] = [
  // ===== শনিবার (ও বৃহস্পতি / শুক্র) =====
  {
    doctorId: 'DOC-CH-17',
    name: 'ডা. মো. আশরাফুজ্জামান রিপন',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস, এফসিপিএস (মেডিসিন), এমডি (এন্ডোক্রাইনোলজি এন্ড মেটাবলিজম)',
    designation: 'কনসালটেন্ট (মেডিসিন), মেডিসিন স্পেশালিস্ট এন্ড এন্ডোক্রাইনোলজিস্ট',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sat', 'Thu', 'Fri'],
    chamberStartTime: '17:00',
    chamberEndTime: '23:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'বৃহস্পতিবার বিকাল ৫টা–রাত ১১টা, শুক্রবার সন্ধ্যা ৭টা–রাত ১১টা ও শনিবার চেম্বার করেন (মেডিসিন বিশেষজ্ঞ ও ডায়াবেটিস/হরমোন)।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-08',
    name: 'ডা. মো. মেহেদী হাসান মুন্না',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস (মেডিসিন কোর্স), পিজিটি (মেডিসিন)',
    designation: 'মেডিকেল অফিসার, উপজেলা স্বাস্থ্য কমপ্লেক্স, অভয়নগর, যশোর',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sat', 'Sun'],
    chamberStartTime: '16:00',
    chamberEndTime: '20:00',
    appointmentFee: 300,
    status: 'Active',
    notes: 'রোগী দেখার সময়: শনি ও রবিবার বিকাল ৪টা থেকে। (মেডিসিন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-07',
    name: 'প্র. ডা. জওহর লাল সিংহ',
    specialty: 'গ্যাস্ট্রোএন্টারোলজি (Gastroenterology)',
    degree: 'MBBS, MS, FRCS, FACS, FASCRS, Colorectal Fellow (USA), Robotic (UK)',
    designation: 'Ex. Asso. Prof. of G.I Surgery, Dhaka Medical College & Hospital',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sat'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'সার্জারি করা হয়। জেনারেল, কলোরেক্টাল লেজার, ল্যাপারোস্কোপি-এন্ডোস্কোপিক ও রোবটিক সার্জন। Academic Ambassador (USA)। শনিবার বিকাল ৩টা থেকে।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== রবিবার (ও সোমবার) =====
  {
    doctorId: 'DOC-CH-09',
    name: 'ডা. সাজ্জাদ-উর-রহমান',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস (মেডিসিন) শেষ পর্ব, এমআরসিপি (যুক্তরাজ্য) শেষ পর্ব',
    designation: 'রেজিস্ট্রার (মেডিসিন), খুলনা মেডিকেল কলেজ ও হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sun', 'Mon'],
    chamberStartTime: '17:00',
    chamberEndTime: '20:00',
    appointmentFee: 500,
    status: 'Active',
    notes: 'রোগী দেখার সময়: রবি ও সোমবার বিকাল ৫টা থেকে ৮টা পর্যন্ত। (মেডিসিন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== সোমবার =====
  {
    doctorId: 'DOC-CH-29',
    name: 'ডা. শাহরিয়ার হোসেন',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: '',
    designation: 'মেডিসিন চিকিৎসক',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Mon'],
    chamberStartTime: '16:00',
    chamberEndTime: '20:00',
    appointmentFee: 300,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি সোমবার। (মেডিসিন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-06',
    name: 'ডা. জি.এম গালিব হোসেন',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস (ঢাকা), পিজিটি (মেডিসিন), সিএমইউ (আল্ট্রা), সিসিডি (বারডেম)',
    designation: 'মেডিসিন চিকিৎসক',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Mon'],
    chamberStartTime: '08:00',
    chamberEndTime: '14:00',
    appointmentFee: 300,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি সোমবার সকাল ৮টা থেকে দুপুর ২টা পর্যন্ত। (মেডিসিন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-05',
    name: 'ডা. অনন্যা লস্কর মিতু',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস (আরইউ), ডিএমইউ (আল্ট্রা), এমসিজিপি (গাইনী এন্ড অবস)',
    designation: 'মেডিসিন, গাইনী ও অবস চিকিৎসক',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Mon'],
    chamberStartTime: '14:00',
    chamberEndTime: '20:00',
    appointmentFee: 300,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি সোমবার দুপুর ২টা থেকে রাত ৮টা। (মেডিসিন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== মঙ্গলবার =====
  {
    doctorId: 'DOC-CH-10',
    name: 'প্র. ডা. আব্দুল্লাহ আল মাহবুব',
    specialty: 'শিশু বিভাগ (Pediatrics / Child Specialist)',
    degree: 'এমবিবিএস, এফসিপিএস (শিশু)',
    designation: 'প্রাক্তন অধ্যাপক শিশু বিভাগ, খুলনা মেডিকেল কলেজ, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '13:00',
    chamberEndTime: '18:00',
    appointmentFee: 800,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি মঙ্গলবার দুপুর ১টা থেকে। (শিশু বিশেষজ্ঞ)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-11',
    name: 'ডা. মো. শওকত হায়দার',
    specialty: 'চর্ম ও যৌনরোগ বিভাগ (Dermatology & VD)',
    degree: 'এমবিবিএস (ঢাকা), ডিটিএম এন্ড এইচ, ডিডি ফেলো, লেজার কসমেটিক সার্জারী (ব্যাংকক)',
    designation: 'চর্ম, এলার্জি, যৌন রোগ বিশেষজ্ঞ এবং লেজার ও কসমেটিক সার্জন',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '15:00',
    chamberEndTime: '17:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'ফেলো ইন্ডিয়ান ডারমোটলজী (দিল্লী, ব্যাঙ্গালোর)। প্রতি মঙ্গলবার দুপুর ৩টা থেকে ৫টা পর্যন্ত। (চর্ম ও যৌন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-12',
    name: 'ডা. বাপ্পারাজ দত্ত',
    specialty: 'অর্থোপেডিকস / হাড় ও জোড়া (Orthopedics)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), ডি. অর্থো (বিএমইউ)',
    designation: 'অর্থোপেডিক্স বিশেষজ্ঞ ও সার্জন; এক্স কনসালটেন্ট, খুলনা মেডিকেল কলেজ হাসপাতাল',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি মঙ্গলবার দুপুর ৩টা থেকে। (অর্থোপেডিক)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-30',
    name: 'ডা. বিপ্লব কুমার দে',
    specialty: 'সার্জারি / জেনারেল সার্জারি (General Surgery)',
    degree: '',
    designation: 'জেনারেল সার্জারি চিকিৎসক',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 500,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি মঙ্গলবার। (জেনারেল সার্জারি)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-31',
    name: 'ডা. নিপা ঘোষ',
    specialty: 'গাইনী ও প্রসূতি বিভাগ (Gynecology & Obstetrics)',
    degree: '',
    designation: 'গাইনি চিকিৎসক',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 500,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি মঙ্গলবার। (গাইনি)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-14',
    name: 'ডা. তানভীর আহমেদ তূর্য্য',
    specialty: 'গ্যাস্ট্রোএন্টারোলজি (Gastroenterology)',
    degree: 'এমবিবিএস (আরএমইউ), এফসিপিএস পার্ট-২ (গ্যাস্ট্রোএন্ট্রোলজি), মেডিসিন পিজিটি',
    designation: 'খুলনা মেডিকেল কলেজ ও হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 500,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি মঙ্গলবার বিকাল ৩টা থেকে। (গ্যাস্ট্রোলজি)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== বুধবার =====
  {
    doctorId: 'DOC-CH-16',
    name: 'ডা. এস. এম জাভেদ মাহমুদ',
    specialty: 'শিশু বিভাগ (Pediatrics / Child Specialist)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমডি (বিএমইউ), এমএসসিপি (আমেরিকা)',
    designation: 'সহকারী অধ্যাপক (শিশু বিভাগ ও হেমাটোলজিস্ট), খুলনা মেডিকেল কলেজ হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Wed'],
    chamberStartTime: '16:00',
    chamberEndTime: '20:30',
    appointmentFee: 600,
    status: 'Active',
    notes: 'শিশু বিশেষজ্ঞ ও হেমাটোলজিস্ট। খুলনা বিভাগের প্রথম ও একমাত্র শিশু রক্তরোগ (ক্যান্সার ও থ্যালাসেমিয়া) বিশেষজ্ঞ। প্রতি বুধবার বিকাল ৪টা–রাত ৮:৩০ পর্যন্ত।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== বৃহস্পতিবার =====
  {
    doctorId: 'DOC-CH-20',
    name: 'ডা. মো. খলিল মোড়ল',
    specialty: 'অর্থোপেডিকস / হাড় ও জোড়া (Orthopedics)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এমএস (নিটোর) পঙ্গু হাসপাতাল',
    designation: 'অর্থোপেডিক বিশেষজ্ঞ ও সার্জন, শহীদ সোহরাওয়ার্দী মেডিকেল কলেজ ও হাসপাতাল, ঢাকা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Thu'],
    chamberStartTime: '17:00',
    chamberEndTime: '21:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'সার্জারি করা হয়। রোগী দেখার সময়: প্রতি বৃহস্পতিবার বিকাল ৫টা থেকে। (অর্থোপেডিক)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-18',
    name: 'ডা. মো. মাগফুর রহমান',
    specialty: 'হৃদরোগ বিভাগ (Cardiology)',
    degree: 'এমবিবিএস (ঢাকা), সিকার্ড কার্ডিওলজি, সিসিডি (বারডেম), এমআরসিএস ক্লিনিকাল',
    designation: 'সহকারি রেজিস্ট্রার (কার্ডিয়াক সার্জারী), বাংলাদেশ মেডিকেল বিশ্ববিদ্যালয়, ঢাকা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Thu'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'রোগী দেখার সময়: প্রতি বৃহস্পতিবার বিকাল ৩টা থেকে। (কার্ডিয়াক)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-19',
    name: 'ডা. মাহমুদুল ইসলাম',
    specialty: 'নাক-কান-গলা বিভাগ (ENT)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), ডিএলও (বিএমইউ), এফসিপিএস (ইএনটি)-এফপি',
    designation: 'কনসালটেন্ট (ইএনটি), খুলনা মেডিকেল কলেজ হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Thu'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'সার্জারি করা হয়। নাক-কান-গলা, থাইরয়েড বিশেষজ্ঞ ও হেড-নেক সার্জন। প্রতি বৃহস্পতিবার বিকাল ৩টা থেকে।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== শুক্রবার =====
  {
    doctorId: 'DOC-CH-22',
    name: 'ডা. কৃষ্ণপদ সাহা',
    specialty: 'সার্জারি / জেনারেল সার্জারি (General Surgery)',
    degree: 'এমবিবিএস, এফসিপিএস (সার্জারী), এমএস (কলোরেক্টাল সার্জারী), FACS (আমেরিকা)',
    designation: 'সহকারী অধ্যাপক, কলোরেক্টাল সার্জারী, বাংলাদেশ মেডিকেল বিশ্ববিদ্যালয়, ঢাকা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '17:00',
    chamberEndTime: '21:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'সার্জারি করা হয়। কলোরেক্টাল, ল্যাপারোস্কপি সার্জন (ফেলো, দিল্লী)। প্রতি শুক্রবার বিকাল ৫টা থেকে রোগী দেখেন ও অপারেশন করেন।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-25',
    name: 'ডা. বিষ্ণুপদ সাহা',
    specialty: 'হৃদরোগ বিভাগ (Cardiology)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস (মেডিসিন), সিসিডি (বারডেম), এমডি (কার্ডিওলজি)',
    designation: 'সহকারী অধ্যাপক (কার্ডিওলজি), খুলনা বিশেষায়িত হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '16:30',
    chamberEndTime: '21:00',
    appointmentFee: 700,
    status: 'Active',
    notes: '(২য় ও ৪র্থ শুক্রবার) বিকাল ৪:৩০ মিঃ থেকে। কনসালট্যান্ট, কার্ডিয়াক। উচ্চতর প্রশিক্ষণ (ইন্ডিয়া, সিঙ্গাপুর); এক্স সিনিয়র কনসালটেন্ট, জাতীয় হৃদরোগ ইন্সটিটিউট, ঢাকা।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-26',
    name: 'ডা. উচ্ছ্বাস আহম্মদ আবীর',
    specialty: 'হৃদরোগ বিভাগ (Cardiology)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস (মেডিসিন-শেষ পর্ব), এমডি (কার্ডিওলজি-ফেজ এ)',
    designation: 'জাতীয় হৃদরোগ ইন্সটিটিউট, ঢাকা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '09:00',
    chamberEndTime: '18:00',
    appointmentFee: 600,
    status: 'Active',
    notes: '(১ম ও ৩য় শুক্রবার) সকাল ৯টা থেকে সন্ধ্যা ৬টা পর্যন্ত। (কার্ডিয়াক)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-27',
    name: 'ডা. মো. শহিদুল ইসলাম তরফদার',
    specialty: 'শিশু বিভাগ (Pediatrics / Child Specialist)',
    degree: 'এমবিবিএস, ডিসিএইচ (বিএমইউ), এমডি-শিশু',
    designation: 'প্রাক্তন, শিশু বিভাগ, রাজশাহী মেডিকেল কলেজ হাসপাতাল ও বিএমইউ, ঢাকা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '10:00',
    chamberEndTime: '17:00',
    appointmentFee: 500,
    status: 'Active',
    notes: 'নবজাতক, শিশু ও কিশোর রোগ বিশেষজ্ঞ। প্রতি শুক্রবার সকাল ১০টা থেকে বিকাল ৫টা পর্যন্ত।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-24',
    name: 'স.অ. ডা. মুক্তি কানিজ ফাতেমা পাপড়ি',
    specialty: 'গাইনী ও প্রসূতি বিভাগ (Gynecology & Obstetrics)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), এফসিপিএস (গাইনী এন্ড অবস)',
    designation: 'সহকারী অধ্যাপক (গাইনী), খুলনা মেডিকেল কলেজ ও হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '10:30',
    chamberEndTime: '15:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'সার্জারি করা হয়। স্ত্রী রোগ ও প্রসূতি বিদ্যা বিশেষজ্ঞ ও সার্জন। ল্যাপারোস্কোপি ও বন্ধ্যাত্ব বিষয়ে বিশেষ প্রশিক্ষণপ্রাপ্ত। প্রতি শুক্রবার সকাল ১০:৩০ মিঃ থেকে।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-21',
    name: 'ডা. মো. মুফতি মাহমুদ',
    specialty: 'নিউরোলজি ও নিউরোসার্জারি (Neurology / Neurosurgery)',
    degree: 'এমবিবিএস, বিসিএস (স্বাস্থ্য), পিজিটি (মেডিসিন), এমডি (নিউরো) পার্ট-২',
    designation: 'মেডিকেল অফিসার (নিউরোলজি), খুলনা বিশেষায়িত হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '15:30',
    chamberEndTime: '20:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'নিউরো মেডিসিন, ব্রেইন ও স্নায়ু রোগ বিশেষজ্ঞ। প্রতি শুক্রবার বিকাল ৩:৩০টা থেকে।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-23',
    name: 'প্র. ডা. মো. জাহিদ হোসেন',
    specialty: 'ইউরোলজি (Urology)',
    degree: 'এমবিবিএস, এমএস (ইউরোলজী)',
    designation: 'বিভাগীয় প্রধান (ইউরোলজি), আবু নাসের (খুলনা বিশেষায়িত হাসপাতাল, খুলনা)',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '15:00',
    chamberEndTime: '20:00',
    appointmentFee: 700,
    status: 'Active',
    notes: 'সার্জারি করা হয়। (১ম ও ৩য় শুক্রবার) বিকাল ৩টা থেকে। কিডনি, প্রস্টেট, মূত্রনালী ও পুরুষ যৌনতন্ত্র বিশেষজ্ঞ সার্জন।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== শুক্রবার ছাড়া প্রতিদিন =====
  {
    doctorId: 'DOC-CH-02',
    name: 'ডা. মো. আতাহার হোসেন',
    specialty: 'বক্ষব্যাধি / রেসপিরেটরি মেডিসিন (Pulmonology)',
    degree: 'এমবিবিএস (ঢামেক), ডিটিসিডি (পিজি), সিপিজি (বারডেম), সিইউএসজি (পিজি)',
    designation: 'অধ্যাপক, মেডিসিন- আকিজ মেডিকেল কলেজ। প্রাক্তন সিনিয়র কনসালটেন্ট, বক্ষব্যাধি হাসপাতাল',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu'],
    chamberStartTime: '10:00',
    chamberEndTime: '19:00',
    appointmentFee: 600,
    status: 'Active',
    notes: 'শুক্রবার ছাড়া প্রতিদিন (সকাল ১০টা–১২টা ও বিকাল ৫টা–সন্ধ্যা ৭টা)। বক্ষব্যাধি, ডায়াবেটিস, কাশি, শ্বাসকষ্ট, এলার্জি ও মেডিসিন বিশেষজ্ঞ।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== শুক্র (৯–১২), রবি, মঙ্গল, বৃহস্পতি (৪–৭) =====
  {
    doctorId: 'DOC-CH-03',
    name: 'ডা. এস. এম. মাহমুদুর রহমান রিজভী',
    specialty: 'চক্ষু বিভাগ (Ophthalmology / Eye)',
    degree: 'এম.বি.বি.এস, বি.সি.এস (স্বাস্থ্য)',
    designation: 'মেডিকেল অফিসার, উপজেলা স্বাস্থ্য কমপ্লেক্স, অভয়নগর, যশোর। মেডিসিন ও চক্ষু রোগে অভিজ্ঞ',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sun', 'Tue', 'Thu', 'Fri'],
    chamberStartTime: '16:00',
    chamberEndTime: '19:00',
    appointmentFee: 500,
    status: 'Active',
    notes: 'রোগী দেখার সময়: শুক্র (সকাল ৯টা–১২টা), রবি, মঙ্গল ও বৃহস্পতিবার (বিকাল ৪টা–৭টা)। (চক্ষু ও মেডিসিন)',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },

  // ===== পূর্ববর্তী পোস্টার থেকে সংরক্ষিত (নতুন শিটে তালিকাভুক্ত নয়) =====
  {
    doctorId: 'DOC-CH-01',
    name: 'ডাঃ মোঃ ইকবাল হোসেন',
    specialty: 'গাইনী ও প্রসূতি বিভাগ (Gynecology & Obstetrics)',
    degree: 'এমবিবিএস, বিসিএস (এফপি), ডিজিও (বিএমবি), এফসিপিএস (শেষ পর্ব)',
    designation: 'মেডিকেল অফিসার (এমসিএইচ-এফপি), অভয়নগর, যশোর। স্ত্রী রোগ বিশেষজ্ঞ ও ল্যাপারোস্কোপিক সার্জন',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sat', 'Tue'],
    chamberStartTime: '16:00',
    chamberEndTime: '20:00',
    appointmentFee: 0,
    status: 'Inactive',
    notes: 'পূর্ববর্তী পোস্টার থেকে সংরক্ষিত — সর্বশেষ শিডিউল শিটে তালিকাভুক্ত নেই।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-04',
    name: 'ডাঃ জহির রায়হান',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস (আরইউ), সিএমইউ (আল্ট্রা), সিসিডি (ডায়াবেটিস, বারডেম)',
    designation: 'আরএমও এন্ড সনোলজিস্ট',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Sat', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    chamberStartTime: '10:00',
    chamberEndTime: '20:00',
    appointmentFee: 0,
    status: 'Inactive',
    notes: 'পূর্ববর্তী পোস্টার থেকে সংরক্ষিত — সর্বশেষ শিডিউল শিটে তালিকাভুক্ত নেই।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-13',
    name: 'ডাঃ তহিদুল ইসলাম শান্ত',
    specialty: 'নিউরোলজি ও নিউরোসার্জারি (Neurology / Neurosurgery)',
    degree: 'এমবিবিএস (এফএমসি), বিসিএস (স্বাস্থ্য), এফসিপিএস পার্ট-২ ট্রেইনি (নিউরোসার্জারী)',
    designation: 'সহকারী সার্জন, উপজেলা স্বাস্থ্য কমপ্লেক্স, অভয়নগর, যশোর',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Tue'],
    chamberStartTime: '16:00',
    chamberEndTime: '20:00',
    appointmentFee: 0,
    status: 'Inactive',
    notes: 'পূর্ববর্তী পোস্টার থেকে সংরক্ষিত — সর্বশেষ শিডিউল শিটে তালিকাভুক্ত নেই।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-15',
    name: 'ডাঃ জোবাইদা খাতুন',
    specialty: 'মেডিসিন বিভাগ (Medicine)',
    degree: 'এমবিবিএস (সিএমসি), এফসিপিএস পার্ট-টু (মেডিসিন)',
    designation: 'এইচএমও, খুলনা মেডিকেল কলেজ ও হাসপাতাল, খুলনা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Mon', 'Tue'],
    chamberStartTime: '16:00',
    chamberEndTime: '20:00',
    appointmentFee: 0,
    status: 'Inactive',
    notes: 'পূর্ববর্তী পোস্টার থেকে সংরক্ষিত — সর্বশেষ শিডিউল শিটে তালিকাভুক্ত নেই।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
  {
    doctorId: 'DOC-CH-28',
    name: 'ডাঃ ফিরোজ হাসান',
    specialty: 'নাক-কান-গলা বিভাগ (ENT)',
    degree: 'এমবিবিএস (ঢাকা), ডিএলও, বিএমইউ',
    designation: 'প্রাক্তন সিনিয়র কনসালটেন্ট (ইএনটি), ২৫০ শয্যা বিশিষ্ট হাসপাতাল ও মেডিকেল কলেজ, মাগুরা',
    mobile: HOSPITAL_SERIAL_PHONE,
    chamberDays: ['Fri'],
    chamberStartTime: '17:00',
    chamberEndTime: '21:00',
    appointmentFee: 0,
    status: 'Inactive',
    notes: 'পূর্ববর্তী পোস্টার থেকে সংরক্ষিত — সর্বশেষ শিডিউল শিটে তালিকাভুক্ত নেই।',
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  },
];

/**
 * Merges Firestore doctors with the official built-in chamber doctor list.
 * Any Firestore record sharing the same doctorId overrides the built-in entry
 * (including edits, fee updates, status toggles, or soft-deletes).
 */
export function mergeOfficialChamberDoctors(remoteDoctors: Doctor[]): Doctor[] {
  const remoteMap = new Map<string, Doctor>();
  for (const doc of remoteDoctors) {
    remoteMap.set(doc.doctorId, doc);
  }

  const merged: Doctor[] = [];
  const usedIds = new Set<string>();

  // Keep any newly-added custom Firestore doctors at the top first
  for (const doc of remoteDoctors) {
    if (!OFFICIAL_CHAMBER_DOCTORS.some((o) => o.doctorId === doc.doctorId)) {
      if (!doc.isDeleted) merged.push(doc);
      usedIds.add(doc.doctorId);
    }
  }

  // Then all official doctors (with Firestore overrides applied if present)
  for (const builtin of OFFICIAL_CHAMBER_DOCTORS) {
    const override = remoteMap.get(builtin.doctorId);
    if (override) {
      if (!override.isDeleted) merged.push(override);
    } else {
      merged.push(builtin);
    }
    usedIds.add(builtin.doctorId);
  }

  return merged;
}
