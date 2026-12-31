import { FormEvent, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Edit2,
  FileCheck2,
  FileImage,
  FlaskConical,
  HeartPulse,
  MessageCircle,
  Phone,
  PhoneCall,
  Plus,
  Printer,
  Scan,
  Scissors,
  Search,
  Share2,
  Smile,
  Stethoscope,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import {
  DailyNotice,
  DailyNoticePriority,
  DailyNoticeShift,
  HOSPITAL_DEPARTMENTS,
  HospitalDepartmentKey,
  PageKey,
  PhoneCall as PhoneCallRecord,
  Referral,
  ReferralSource,
  ReportDelivery,
  ReportEntry,
  RpStatus,
  formatSerialCode,
  getSerialTypeLabel,
  normalizeSerialType,
  normalizeToDepartment,
} from '../types/hospital';
import {
  formatBDT,
  formatDisplayDate,
  formatDisplayTime12h,
  formatFullDateWithDay,
  generateRecordId,
  getDhakaDateString,
  getDhakaYearMonth,
  getWeekdayFromDateString,
  roundMoney,
  shiftDateString,
} from '../utils/timezone';
import {
  archiveDailyNotice,
  saveDailyNotice,
  savePhoneCall,
  toggleDailyNoticeActive,
  updateWhatsappConfirmation,
} from '../services/firestoreService';
import { HospitalLogo } from '../components/HospitalLogo';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { AnimatedNumber } from '../components/AnimatedNumber';
import {
  CHAMBER_DAY_ORDER,
  DAY_LABELS_BN,
  DAY_SHORT_LABELS_BN,
  doesDoctorSitOnDate,
  formatChamberDaysLabel,
  getNextDatesForWeekday,
  getWeekdayOccurrenceLabelBn,
  hasSurgeryAvailable,
} from '../data/chamberDoctors';

const CINEMATIC_HERO_URL = '/src/assets/images/hospital_cinematic_hero_1797343949776.jpg';

const DEPT_ICON_MAP: Record<HospitalDepartmentKey | 'Other', typeof Activity> = {
  Lab: FlaskConical,
  'X-Ray': FileImage,
  ECG: HeartPulse,
  Ultrasound: Activity,
  Echo: Stethoscope,
  'CT Scan': Scan,
  OPG: Smile,
  Hospital: Building2,
  Other: ClipboardList,
};

const SOURCE_LABEL_BN: Record<ReferralSource, string> = {
  'PC Doctor': 'পিসি ডাক্তার',
  'Internal Staff': 'অভ্যন্তরীণ স্টাফ',
  'Marketing Personnel': 'মার্কেটিং প্রতিনিধি',
  'General/Direct': 'সাধারণ / সরাসরি',
};

const RP_STATUS_LABEL_BN: Record<RpStatus, string> = {
  'Not Submitted': 'জমা হয়নি',
  Submitted: 'জমা হয়েছে',
  Verified: 'যাচাইকৃত',
  Cancelled: 'বাতিল',
};

const ENTRY_STATUS_LABEL_BN: Record<string, string> = {
  Received: 'গৃহীত',
  Pending: 'অপেক্ষমাণ',
  Delivered: 'ডেলিভারি সম্পন্ন',
  Cancelled: 'বাতিল',
};

const SHIFT_LABEL_BN: Record<DailyNoticeShift, string> = {
  Morning: 'সকালের শিফট',
  Evening: 'বিকালের শিফট',
  'All Day': 'সারা দিন',
};

function formatTelHref(phone: string): string | null {
  const cleaned = (phone || '').replace(/[^\d+]/g, '');
  if (cleaned.replace(/\D/g, '').length < 6) return null;
  return `tel:${cleaned}`;
}

function formatWhatsappHref(phone: string, text?: string): string | null {
  let digits = (phone || '').replace(/\D/g, '');
  if (digits.length < 6) return null;
  if (digits.length === 11 && digits.startsWith('01')) {
    digits = `88${digits}`;
  } else if (digits.length === 10 && digits.startsWith('1')) {
    digits = `880${digits}`;
  }
  const base = `https://wa.me/${digits}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

function diffDaysBetween(olderDateStr: string, newerDateStr: string): number {
  const [y1, m1, d1] = (olderDateStr || '').split('-').map(Number);
  const [y2, m2, d2] = (newerDateStr || '').split('-').map(Number);
  if (!y1 || !m1 || !d1 || !y2 || !m2 || !d2) return 0;
  const t1 = Date.UTC(y1, m1 - 1, d1, 12, 0, 0);
  const t2 = Date.UTC(y2, m2 - 1, d2, 12, 0, 0);
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

function toBnDigits(val: number | string): string {
  return String(val).replace(/\d/g, (ch) => '০১২৩৪৫৬৭৮৯'[Number(ch)]);
}

interface DashboardPageProps {
  onNavigate: (page: PageKey) => void;
  onToast?: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function DashboardPage({ onNavigate, onToast }: DashboardPageProps) {
  const { lang, hasPermission, userAccount, demoMode, settings } = useAuth();
  const confirm = useConfirm();
  const {
    appointments,
    reportEntries,
    reportDeliveries,
    referrals,
    rpRecords,
    phoneCalls,
    ultrasoundAccounts,
    ecgAccounts,
    otRecords,
    patients,
    doctors,
    dailyNotices,
    auditLogs,
    setPreselectedReportId,
    setPreselectedBooking,
    refreshAll,
    setDemoStore,
    loading,
  } = useHospitalData();

  const t = TRANSLATIONS[lang];
  const todayStr = getDhakaDateString();
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [quickSearch, setQuickSearch] = useState('');
  const [heroError, setHeroError] = useState(false);

  // Notice composer state
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticePriority, setNoticePriority] = useState<DailyNoticePriority>('Urgent');
  const [noticeShift, setNoticeShift] = useState<DailyNoticeShift>('All Day');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const selectedWeekday = useMemo(() => getWeekdayFromDateString(selectedDate), [selectedDate]);
  const formattedSelectedDate = useMemo(
    () => formatFullDateWithDay(selectedDate, lang),
    [selectedDate, lang]
  );

  const { year: curYear, month: curMonth } = getDhakaYearMonth();
  const monthPrefix = `${curYear}-${String(curMonth).padStart(2, '0')}`;

  const hospitalTitle =
    lang === 'bn'
      ? settings?.hospitalNameBn || t.hospitalName
      : settings?.hospitalNameEn || t.hospitalName;

  const actor = useMemo(
    () => ({
      uid: userAccount?.uid || 'unknown',
      username: userAccount?.fullName || userAccount?.username || 'Staff',
    }),
    [userAccount]
  );

  const notify = (type: 'success' | 'error' | 'info', text: string) => {
    if (onToast) onToast(type, text);
  };

  // Active Notices / Shift Handover Board
  const activeNotices = useMemo(() => {
    return dailyNotices
      .filter((n) => !n.isDeleted && n.isActive && (n.date === selectedDate || (n.priority === 'Urgent' && n.date <= selectedDate)))
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority === 'Urgent' ? -1 : 1;
        return b.date.localeCompare(a.date);
      });
  }, [dailyNotices, selectedDate]);

  // Overdue pending reports (entered strictly before selectedDate & still Pending)
  const overdueData = useMemo(() => {
    const entryByKey = new Map<string, ReportEntry>();
    reportEntries.forEach((e) => {
      if (e.reportId) entryByKey.set(e.reportId, e);
      if (e.docId) entryByKey.set(e.docId, e);
    });

    const overdue: { delivery: ReportDelivery; entryDate: string; daysPending: number }[] = [];
    const todayPending: ReportDelivery[] = [];

    reportDeliveries
      .filter((d) => !d.isDeleted && d.deliveryStatus === 'Pending')
      .forEach((delivery) => {
        const matchedEntry =
          entryByKey.get(delivery.reportId) || (delivery.docId ? entryByKey.get(delivery.docId) : undefined);
        const entryDate = matchedEntry?.date || '';
        if (entryDate && entryDate < selectedDate) {
          overdue.push({
            delivery,
            entryDate,
            daysPending: diffDaysBetween(entryDate, selectedDate),
          });
        } else {
          todayPending.push(delivery);
        }
      });

    overdue.sort((a, b) => b.daysPending - a.daysPending);
    return { overdue, todayPending };
  }, [reportDeliveries, reportEntries, selectedDate]);

  // WhatsApp deliveries awaiting staff confirmation
  const pendingWhatsappList = useMemo(() => {
    return reportDeliveries
      .filter(
        (d) =>
          !d.isDeleted &&
          d.deliveryStatus !== 'Cancelled' &&
          d.deliveryMethod === 'WhatsApp Delivery' &&
          d.whatsappConfirmationStatus === 'Pending External Confirmation'
      )
      .sort((a, b) => (b.deliveryDate || '').localeCompare(a.deliveryDate || ''));
  }, [reportDeliveries]);

  // Open / Pending Follow-Up phone calls
  const openFollowUpCalls = useMemo(() => {
    return phoneCalls
      .filter((c) => !c.isDeleted && (c.callStatus === 'Open' || c.callStatus === 'Pending Follow-Up'))
      .sort((a, b) => (a.followUpDate || a.date || '').localeCompare(b.followUpDate || b.date || ''));
  }, [phoneCalls]);

  // Daily financial summary (Ultrasound, ECG, OT) for selectedDate
  const dailyFinance = useMemo(() => {
    const dayUs = ultrasoundAccounts.filter((u) => !u.isDeleted && u.date === selectedDate);
    const dayEcg = ecgAccounts.filter((e) => !e.isDeleted && e.date === selectedDate);
    const dayOt = otRecords.filter((o) => !o.isDeleted && o.date === selectedDate);

    const usQty = dayUs.reduce((s, x) => s + x.quantity, 0);
    const usGross = roundMoney(dayUs.reduce((s, x) => s + x.originalAmount, 0));
    const usDiscount = roundMoney(dayUs.reduce((s, x) => s + x.discount, 0));
    const usNet = roundMoney(dayUs.reduce((s, x) => s + x.netTotal, 0));

    const ecgQty = dayEcg.reduce((s, x) => s + x.quantity, 0);
    const ecgGross = roundMoney(dayEcg.reduce((s, x) => s + x.originalAmount, 0));
    const ecgDiscount = roundMoney(dayEcg.reduce((s, x) => s + x.discount, 0));
    const ecgNet = roundMoney(dayEcg.reduce((s, x) => s + x.netTotal, 0));

    const otCount = dayOt.length;
    const otGross = roundMoney(dayOt.reduce((s, x) => s + x.originalPrice, 0));
    const otDiscount = roundMoney(dayOt.reduce((s, x) => s + x.discount, 0));
    const otNet = roundMoney(dayOt.reduce((s, x) => s + x.netAmount, 0));

    const grandGross = roundMoney(
      (hasPermission('ultrasound_accounts') ? usGross : 0) +
        (hasPermission('ecg_accounts') ? ecgGross : 0) +
        (hasPermission('ot_management') ? otGross : 0)
    );
    const grandDiscount = roundMoney(
      (hasPermission('ultrasound_accounts') ? usDiscount : 0) +
        (hasPermission('ecg_accounts') ? ecgDiscount : 0) +
        (hasPermission('ot_management') ? otDiscount : 0)
    );
    const grandNet = roundMoney(
      (hasPermission('ultrasound_accounts') ? usNet : 0) +
        (hasPermission('ecg_accounts') ? ecgNet : 0) +
        (hasPermission('ot_management') ? otNet : 0)
    );

    return {
      usQty, usGross, usDiscount, usNet,
      ecgQty, ecgGross, ecgDiscount, ecgNet,
      dayOt, otCount, otGross, otDiscount, otNet,
      grandGross, grandDiscount, grandNet,
    };
  }, [ultrasoundAccounts, ecgAccounts, otRecords, selectedDate, hasPermission]);

  const stats = useMemo(() => {
    const dayAppointments = appointments.filter((a) => a.date === selectedDate && a.appointmentStatus !== 'Cancelled');
    const actualPresent = dayAppointments.filter(
      (a) => a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed'
    ).length;
    const absentCount = dayAppointments.filter((a) => a.attendanceStatus === 'Absent').length;

    const pendingDeliveries = reportDeliveries.filter((d) => d.deliveryStatus === 'Pending').length;
    const completedDeliveriesDay = reportDeliveries.filter(
      (d) => d.deliveryStatus === 'Delivered' && d.deliveryDate === selectedDate
    ).length;
    const dayReportEntries = reportEntries.filter((e) => e.date === selectedDate && e.currentStatus !== 'Cancelled').length;

    const dayReferrals = referrals.filter((r) => r.date === selectedDate && r.submissionStatus !== 'Cancelled').length;
    const dayCalls = phoneCalls.filter((c) => c.date === selectedDate).length;

    const dayUsCount = ultrasoundAccounts
      .filter((u) => u.date === selectedDate)
      .reduce((sum, u) => sum + u.quantity, 0);
    const dayEcgCount = ecgAccounts
      .filter((e) => e.date === selectedDate)
      .reduce((sum, e) => sum + e.quantity, 0);
    const dayOtCount = otRecords.filter((o) => o.date === selectedDate).length;

    const monthAppointments = appointments.filter(
      (a) => a.date.startsWith(monthPrefix) && a.appointmentStatus !== 'Cancelled'
    );
    const monthAttendance = monthAppointments.filter(
      (a) => a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed'
    ).length;
    const monthDeliveries = reportDeliveries.filter(
      (d) => d.deliveryStatus === 'Delivered' && d.deliveryDate.startsWith(monthPrefix)
    ).length;
    const totalDeliveriesAll = reportDeliveries.filter((d) => d.deliveryStatus !== 'Cancelled').length;
    const totalDeliveredAll = reportDeliveries.filter((d) => d.deliveryStatus === 'Delivered').length;

    const monthUsNet = ultrasoundAccounts
      .filter((u) => u.year === curYear && u.month === curMonth)
      .reduce((sum, u) => sum + u.netTotal, 0);
    const monthEcgNet = ecgAccounts
      .filter((e) => e.year === curYear && e.month === curMonth)
      .reduce((sum, e) => sum + e.netTotal, 0);
    const monthOtNet = otRecords
      .filter((o) => o.date.startsWith(monthPrefix))
      .reduce((sum, o) => sum + o.netAmount, 0);

    return {
      totalAppointments: dayAppointments.length,
      actualPresent,
      absentCount,
      pendingDeliveries,
      completedDeliveriesDay,
      dayReportEntries,
      dayReferrals,
      dayCalls,
      dayUsCount,
      dayEcgCount,
      dayOtCount,
      monthAppointments: monthAppointments.length,
      monthAttendance,
      monthDeliveries,
      totalDeliveriesAll,
      totalDeliveredAll,
      monthUsNet,
      monthEcgNet,
      monthOtNet,
    };
  }, [
    appointments,
    reportDeliveries,
    reportEntries,
    referrals,
    phoneCalls,
    ultrasoundAccounts,
    ecgAccounts,
    otRecords,
    selectedDate,
    monthPrefix,
    curYear,
    curMonth,
  ]);

  // 1. Day-wise Doctors, Serials & Arrival Schedule (by weekday + monthly-week rule + date appointments)
  const weekdayDoctorCounts = useMemo(() => {
    const map: Record<string, number> = {};
    CHAMBER_DAY_ORDER.forEach((day) => {
      map[day] = doctors.filter(
        (d) => d.status === 'Active' && Array.isArray(d.chamberDays) && d.chamberDays.includes(day)
      ).length;
    });
    return map;
  }, [doctors]);

  const { dailyDoctors, otherWeekFridayDoctors, unavailableDoctors } = useMemo(() => {
    const dayAppointments = appointments.filter(
      (a) => a.date === selectedDate && a.appointmentStatus !== 'Cancelled'
    );
    const apptsByDoc = new Map<string, typeof dayAppointments>();
    dayAppointments.forEach((a) => {
      const list = apptsByDoc.get(a.doctorId) || [];
      list.push(a);
      apptsByDoc.set(a.doctorId, list);
    });

    const routineDocs: { doctor: (typeof doctors)[number]; ruleLabelBn?: string; isExtraDate?: boolean }[] = [];
    const altWeekDocs: { doctor: (typeof doctors)[number]; ruleLabelBn?: string }[] = [];
    const offDocs: { doctor: (typeof doctors)[number] }[] = [];

    doctors
      .filter((d) => d.status === 'Active')
      .forEach((d) => {
        const check = doesDoctorSitOnDate(d, selectedDate);
        if (check.sits) {
          routineDocs.push({
            doctor: d,
            ruleLabelBn: check.ruleLabelBn,
            isExtraDate: check.reason === 'extra_date',
          });
        } else if (check.reason === 'wrong_week') {
          altWeekDocs.push({ doctor: d, ruleLabelBn: check.ruleLabelBn });
        } else if (check.reason === 'unavailable_date') {
          offDocs.push({ doctor: d });
        }
      });

    const routineIds = new Set(routineDocs.map((x) => x.doctor.doctorId));
    const extraDocs = doctors.filter(
      (d) => !routineIds.has(d.doctorId) && apptsByDoc.has(d.doctorId)
    );

    const combined = [
      ...routineDocs.map(({ doctor, ruleLabelBn, isExtraDate }) => ({
        doctor,
        isRoutine: true,
        isExtraDate: Boolean(isExtraDate),
        ruleLabelBn,
      })),
      ...extraDocs.map((doctor) => ({
        doctor,
        isRoutine: false,
        isExtraDate: false,
        ruleLabelBn: doesDoctorSitOnDate(doctor, selectedDate).ruleLabelBn,
      })),
    ];

    const enriched = combined.map(({ doctor, isRoutine, isExtraDate, ruleLabelBn }) => {
      const docAppts = (apptsByDoc.get(doctor.doctorId) || []).sort((a, b) => {
        const typeA = normalizeSerialType(a.serialType) === 'Consultation' ? 0 : 1;
        const typeB = normalizeSerialType(b.serialType) === 'Consultation' ? 0 : 1;
        if (typeA !== typeB) return typeA - typeB;
        return a.serialNumber - b.serialNumber;
      });
      const presentCount = docAppts.filter(
        (a) => a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed'
      ).length;
      const waitingAppts = docAppts.filter(
        (a) => a.attendanceStatus === 'Waiting' && a.appointmentStatus !== 'Completed'
      );
      const absentCount = docAppts.filter((a) => a.attendanceStatus === 'Absent').length;
      const consultationAppts = docAppts.filter(
        (a) => normalizeSerialType(a.serialType) === 'Consultation'
      );
      const reportShowAppts = docAppts.filter(
        (a) => normalizeSerialType(a.serialType) === 'ReportShow'
      );
      const maxSerial = consultationAppts.reduce((m, a) => Math.max(m, a.serialNumber), 0);
      const maxReportSerial = reportShowAppts.reduce((m, a) => Math.max(m, a.serialNumber), 0);
      const currentWaiting = waitingAppts[0] || null;
      const nextNewSerial = maxSerial + 1;
      const nextReportSerial = maxReportSerial + 1;

      return {
        doctor,
        isRoutine,
        isExtraDate,
        ruleLabelBn,
        totalSerials: docAppts.length,
        consultationCount: consultationAppts.length,
        reportShowCount: reportShowAppts.length,
        presentCount,
        waitingCount: waitingAppts.length,
        absentCount,
        currentWaiting,
        nextNewSerial,
        nextReportSerial,
      };
    });

    return {
      dailyDoctors: enriched,
      otherWeekFridayDoctors: altWeekDocs,
      unavailableDoctors: offDocs,
    };
  }, [doctors, appointments, selectedDate]);

  const handleBookFromDashboard = (doctorId: string, date: string) => {
    setPreselectedBooking({ doctorId, date });
    onNavigate('appointments');
  };

  // 2. Department-wise Report Entries for selectedDate (all 8 departments + optional Other)
  const departmentEntries = useMemo(() => {
    const dayEntries = reportEntries.filter(
      (e) => e.date === selectedDate && e.currentStatus !== 'Cancelled'
    );
    const buckets: Record<string, ReportEntry[]> = {};
    HOSPITAL_DEPARTMENTS.forEach((d) => {
      buckets[d.key] = [];
    });
    const otherBucket: ReportEntry[] = [];

    dayEntries.forEach((e) => {
      const key = normalizeToDepartment(e.reportCategory);
      if (key === 'Other') {
        otherBucket.push(e);
      } else {
        buckets[key].push(e);
      }
    });

    const groups = HOSPITAL_DEPARTMENTS.map((dept) => ({
      key: dept.key as HospitalDepartmentKey | 'Other',
      label: lang === 'bn' ? dept.nameBn : dept.nameEn,
      entries: buckets[dept.key],
    }));

    if (otherBucket.length > 0) {
      groups.push({
        key: 'Other',
        label: lang === 'bn' ? 'অন্যান্য' : 'Other',
        entries: otherBucket,
      });
    }

    return { total: dayEntries.length, groups };
  }, [reportEntries, selectedDate, lang]);

  // 3. Department-wise Report Deliveries for selectedDate (all 8 departments + optional Other)
  const departmentDeliveries = useMemo(() => {
    const dayDelivered = reportDeliveries.filter(
      (d) => d.deliveryStatus === 'Delivered' && d.deliveryDate === selectedDate
    );
    const allPending = reportDeliveries.filter((d) => d.deliveryStatus === 'Pending');

    const deliveredBuckets: Record<string, ReportDelivery[]> = {};
    const pendingCounts: Record<string, number> = {};
    HOSPITAL_DEPARTMENTS.forEach((d) => {
      deliveredBuckets[d.key] = [];
      pendingCounts[d.key] = 0;
    });
    const otherDelivered: ReportDelivery[] = [];
    let otherPendingCount = 0;

    dayDelivered.forEach((d) => {
      const key = normalizeToDepartment(d.reportCategory);
      if (key === 'Other') {
        otherDelivered.push(d);
      } else {
        deliveredBuckets[key].push(d);
      }
    });

    allPending.forEach((d) => {
      const key = normalizeToDepartment(d.reportCategory);
      if (key === 'Other') {
        otherPendingCount += 1;
      } else {
        pendingCounts[key] += 1;
      }
    });

    const groups = HOSPITAL_DEPARTMENTS.map((dept) => ({
      key: dept.key as HospitalDepartmentKey | 'Other',
      label: lang === 'bn' ? dept.nameBn : dept.nameEn,
      deliveries: deliveredBuckets[dept.key],
      pendingCount: pendingCounts[dept.key],
    }));

    if (otherDelivered.length > 0 || otherPendingCount > 0) {
      groups.push({
        key: 'Other',
        label: lang === 'bn' ? 'অন্যান্য' : 'Other',
        deliveries: otherDelivered,
        pendingCount: otherPendingCount,
      });
    }

    return { totalDelivered: dayDelivered.length, totalPending: allPending.length, groups };
  }, [reportDeliveries, selectedDate, lang]);

  // 4. Daily Referral Management for selectedDate
  const dailyReferrals = useMemo(() => {
    const dayRefs = referrals.filter(
      (r) => r.date === selectedDate && r.submissionStatus !== 'Cancelled'
    );
    const rpByRefId = new Map<string, RpStatus>();
    rpRecords.forEach((rp) => {
      if (rp.referralId) {
        rpByRefId.set(rp.referralId, rp.rpStatus);
      }
    });

    const sourceCounts: Record<ReferralSource, number> = {
      'PC Doctor': 0,
      'Internal Staff': 0,
      'Marketing Personnel': 0,
      'General/Direct': 0,
    };
    const statusCounts: Record<Exclude<RpStatus, 'Cancelled'>, number> = {
      'Not Submitted': 0,
      Submitted: 0,
      Verified: 0,
    };

    const getSourcePerson = (r: Referral) => {
      if (r.referralSourceType === 'PC Doctor') return r.pcDoctorName || r.doctorName || '-';
      if (r.referralSourceType === 'Internal Staff') return r.staffName || '-';
      if (r.referralSourceType === 'Marketing Personnel') return r.marketingPersonName || '-';
      return r.doctorName || (lang === 'bn' ? 'সরাসরি' : 'Direct');
    };

    const rows = dayRefs.map((r) => {
      sourceCounts[r.referralSourceType] = (sourceCounts[r.referralSourceType] || 0) + 1;
      const effectiveStatus = rpByRefId.get(r.referralId) || r.submissionStatus;
      if (effectiveStatus !== 'Cancelled') {
        statusCounts[effectiveStatus] = (statusCounts[effectiveStatus] || 0) + 1;
      }
      return {
        referral: r,
        sourcePerson: getSourcePerson(r),
        effectiveStatus,
      };
    });

    return { total: dayRefs.length, sourceCounts, statusCounts, rows };
  }, [referrals, rpRecords, selectedDate, lang]);

  const handleOpenReport = (reportId: string, preferredPage: 'report_delivery' | 'report_entry') => {
    setPreselectedReportId(reportId);
    if (hasPermission(preferredPage)) {
      onNavigate(preferredPage);
    } else if (hasPermission('report_delivery')) {
      onNavigate('report_delivery');
    } else if (hasPermission('report_entry')) {
      onNavigate('report_entry');
    }
  };

  // --- Quick Action Handlers ---
  const openEditNotice = (notice: DailyNotice) => {
    setEditingNoticeId(notice.noticeId);
    setNoticeTitle(notice.title);
    setNoticeMessage(notice.message);
    setNoticePriority(notice.priority);
    setNoticeShift(notice.shift);
    setShowNoticeForm(true);
  };

  const handleSaveNotice = async (e: FormEvent) => {
    e.preventDefault();
    const title = noticeTitle.trim();
    if (!title) {
      notify('error', lang === 'bn' ? 'নোটিশের শিরোনাম লিখুন।' : 'Please enter a notice title.');
      return;
    }
    setBusyAction('save_notice');
    try {
      const isEdit = Boolean(editingNoticeId);
      const existingNotice = editingNoticeId
        ? dailyNotices.find((n) => n.noticeId === editingNoticeId) || null
        : null;
      const noticeId = editingNoticeId || generateRecordId('NTC');
      if (demoMode) {
        const nextNotice: DailyNotice = {
          docId: noticeId,
          noticeId,
          date: existingNotice?.date || selectedDate,
          priority: noticePriority,
          title,
          message: noticeMessage.trim(),
          shift: noticeShift,
          authorName: existingNotice?.authorName || actor.username,
          isActive: existingNotice ? existingNotice.isActive : true,
          isDeleted: false,
          createdBy: existingNotice?.createdBy || actor.uid,
          updatedBy: actor.uid,
        };
        setDemoStore((prev) => ({
          ...prev,
          dailyNotices: isEdit
            ? prev.dailyNotices.map((n) => (n.noticeId === noticeId ? nextNotice : n))
            : [nextNotice, ...prev.dailyNotices],
        }));
      } else {
        await saveDailyNotice(
          actor,
          {
            noticeId,
            date: existingNotice?.date || selectedDate,
            priority: noticePriority,
            title,
            message: noticeMessage.trim(),
            shift: noticeShift,
            authorName: existingNotice?.authorName || actor.username,
            isActive: existingNotice ? existingNotice.isActive : true,
          },
          isEdit,
          existingNotice
        );
        await refreshAll();
      }
      setEditingNoticeId(null);
      setNoticeTitle('');
      setNoticeMessage('');
      setNoticePriority('Urgent');
      setNoticeShift('All Day');
      setShowNoticeForm(false);
      notify(
        'success',
        isEdit
          ? lang === 'bn'
            ? 'নোটিশ আপডেট হয়েছে।'
            : 'Notice updated.'
          : lang === 'bn'
          ? 'জরুরি নোটিশ সংরক্ষিত হয়েছে।'
          : 'Counter notice posted.'
      );
    } catch {
      notify('error', lang === 'bn' ? 'নোটিশ সংরক্ষণ করা যায়নি।' : 'Failed to save notice.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveNotice = async (notice: DailyNotice) => {
    setBusyAction(`ntc_res_${notice.noticeId}`);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          dailyNotices: prev.dailyNotices.map((n) =>
            n.noticeId === notice.noticeId ? { ...n, isActive: false } : n
          ),
        }));
      } else {
        await toggleDailyNoticeActive(actor, notice.noticeId, false);
        await refreshAll();
      }
      notify('success', lang === 'bn' ? 'নোটিশ সমাধান হিসেবে বন্ধ করা হয়েছে।' : 'Notice marked as resolved.');
    } catch {
      notify('error', lang === 'bn' ? 'নোটিশ আপডেট করা যায়নি।' : 'Failed to update notice.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleArchiveNotice = async (notice: DailyNotice) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'নোটিশ সরানোর সতর্কতা' : 'Confirm Archive Notice',
      message:
        lang === 'bn'
          ? `আপনি কি "${notice.title}" নোটিশটি মুছে/আর্কাইভ করে দিতে চান?`
          : `Are you sure you want to archive the notice "${notice.title}"?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, সরান' : 'Yes, Archive',
      cancelText: lang === 'bn' ? 'না, থাকুক' : 'No, Keep',
      variant: 'danger',
    });
    if (!ok) return;
    setBusyAction(`ntc_arc_${notice.noticeId}`);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          dailyNotices: prev.dailyNotices.filter((n) => n.noticeId !== notice.noticeId),
        }));
      } else {
        await archiveDailyNotice(actor, notice.noticeId);
        await refreshAll();
      }
      notify('info', lang === 'bn' ? 'নোটিশ সরানো হয়েছে।' : 'Notice archived.');
    } catch {
      notify('error', lang === 'bn' ? 'নোটিশ সরানো যায়নি।' : 'Failed to archive notice.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmWhatsapp = async (delivery: ReportDelivery) => {
    const key = delivery.docId || delivery.reportId;
    setBusyAction(`wa_${key}`);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          reportDeliveries: prev.reportDeliveries.map((d) =>
            (d.docId || d.reportId) === key
              ? { ...d, whatsappConfirmationStatus: 'Confirmed by Staff' }
              : d
          ),
        }));
      } else {
        await updateWhatsappConfirmation(
          actor,
          key,
          'Confirmed by Staff',
          delivery.notes || ''
        );
        await refreshAll();
      }
      notify(
        'success',
        lang === 'bn'
          ? `${delivery.reportId} এর WhatsApp ডেলিভারি নিশ্চিত করা হয়েছে।`
          : `WhatsApp delivery confirmed for ${delivery.reportId}.`
      );
    } catch {
      notify('error', lang === 'bn' ? 'WhatsApp কনফার্ম করা যায়নি।' : 'Failed to confirm WhatsApp delivery.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResolveCall = async (call: PhoneCallRecord) => {
    setBusyAction(`call_${call.callId}`);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          phoneCalls: prev.phoneCalls.map((c) =>
            c.callId === call.callId
              ? { ...c, callStatus: 'Resolved', followUpRequired: false }
              : c
          ),
        }));
      } else {
        await savePhoneCall(
          actor,
          {
            callId: call.callId,
            date: call.date,
            time: call.time,
            callerName: call.callerName,
            mobile: call.mobile,
            subject: call.subject,
            doctorName: call.doctorName,
            reportId: call.reportId,
            handledBy: call.handledBy || actor.username,
            details: call.details,
            followUpRequired: false,
            followUpDate: call.followUpDate,
            callStatus: 'Resolved',
          },
          true,
          call
        );
        await refreshAll();
      }
      notify(
        'success',
        lang === 'bn' ? `${call.callerName} এর কল সমাধান হয়েছে।` : `Call from ${call.callerName} marked resolved.`
      );
    } catch {
      notify('error', lang === 'bn' ? 'কল স্ট্যাটাস আপডেট করা যায়নি।' : 'Failed to update call status.');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePrintDailySummary = () => {
    window.print();
  };

  const searchResults = useMemo(() => {
    const q = quickSearch.trim().toLowerCase();
    if (!q) return [];
    const items: { type: string; title: string; sub: string; page: PageKey; reportId?: string; accent: string }[] = [];

    patients
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.mobile.includes(q) ||
          p.patientId.toLowerCase().includes(q)
      )
      .slice(0, 4)
      .forEach((p) =>
        items.push({
          type: t.nav.patients,
          title: `${p.name} (${p.patientId})`,
          sub: `${p.mobile} · ${p.age} / ${p.gender}`,
          page: 'patients',
          accent: 'text-[#C9480B]',
        })
      );

    doctors
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.specialty.toLowerCase().includes(q) ||
          d.mobile.includes(q)
      )
      .slice(0, 4)
      .forEach((d) =>
        items.push({
          type: t.nav.doctors,
          title: d.name,
          sub: `${d.specialty} · ${formatDisplayTime12h(d.chamberStartTime)}–${formatDisplayTime12h(d.chamberEndTime)}`,
          page: 'doctors',
          accent: 'text-[#F26722]',
        })
      );

    appointments
      .filter(
        (a) =>
          a.patientName.toLowerCase().includes(q) ||
          a.patientMobile.includes(q) ||
          a.doctorName.toLowerCase().includes(q) ||
          a.appointmentId.toLowerCase().includes(q)
      )
      .slice(0, 5)
      .forEach((a) =>
        items.push({
          type: t.nav.appointments,
          title: `${a.patientName} · ${formatSerialCode(a.serialNumber, a.serialType)} (${getSerialTypeLabel(a.serialType, lang)})`,
          sub: `${a.doctorName} · ${formatDisplayDate(a.date)}`,
          page: 'appointments',
          accent: 'text-[#F26722]',
        })
      );

    reportDeliveries
      .filter(
        (r) =>
          r.reportId.toLowerCase().includes(q) ||
          r.patientName.toLowerCase().includes(q) ||
          r.patientMobile.includes(q)
      )
      .slice(0, 5)
      .forEach((r) =>
        items.push({
          type: t.nav.report_delivery,
          title: `${r.reportId} — ${r.patientName}`,
          sub: `${r.reportType} · ${r.deliveryStatus}`,
          page: 'report_delivery',
          reportId: r.reportId,
          accent: 'text-[#F26722]',
        })
      );

    return items;
  }, [quickSearch, patients, doctors, appointments, reportDeliveries, t]);

  const kpiCards = [
    {
      label: t.dashboard.totalAppointments,
      value: stats.totalAppointments,
      page: 'appointments' as PageKey,
      icon: CalendarCheck2,
      topBar: 'from-[#F26722] to-[#F7941D]',
      iconBox: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.actualAttendance,
      value: stats.actualPresent,
      page: 'appointments' as PageKey,
      icon: UserCheck,
      topBar: 'from-[#F7941D] to-[#F26722]',
      iconBox: 'bg-gradient-to-br from-[#F7941D] to-[#C9480B] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.absentPatients,
      value: stats.absentCount,
      page: 'appointments' as PageKey,
      icon: UserX,
      topBar: 'from-[#F7941D] to-[#F26722]',
      iconBox: 'bg-gradient-to-br from-[#F7941D] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#B45309]',
    },
    {
      label: t.dashboard.pendingDeliveries,
      value: stats.pendingDeliveries,
      page: 'report_delivery' as PageKey,
      icon: Clock,
      topBar: 'from-[#9A3406] to-[#F26722]',
      iconBox: 'bg-gradient-to-br from-[#F26722] to-[#F26722] text-white shadow-sm',
      valueTone: 'text-[#F26722]',
    },
    {
      label: t.dashboard.completedDeliveries,
      value: stats.completedDeliveriesDay,
      page: 'report_delivery' as PageKey,
      icon: FileCheck2,
      topBar: 'from-[#F26722] to-[#F7941D]',
      iconBox: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.reportEntries,
      value: stats.dayReportEntries,
      page: 'report_entry' as PageKey,
      icon: BookOpen,
      topBar: 'from-[#F7941D] to-[#F26722]',
      iconBox: 'bg-gradient-to-br from-[#F26722] to-[#F26722] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.todayReferrals,
      value: stats.dayReferrals,
      page: 'referrals' as PageKey,
      icon: Share2,
      topBar: 'from-[#F26722] to-[#F7941D]',
      iconBox: 'bg-gradient-to-br from-[#C9480B] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.todayCalls,
      value: stats.dayCalls,
      page: 'phone_calls' as PageKey,
      icon: PhoneCall,
      topBar: 'from-[#F7941D] to-[#F26722]',
      iconBox: 'bg-gradient-to-br from-[#F7941D] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.ultrasoundCount,
      value: stats.dayUsCount,
      page: 'ultrasound_accounts' as PageKey,
      icon: Activity,
      topBar: 'from-[#F26722] to-[#F7941D]',
      iconBox: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.ecgCount,
      value: stats.dayEcgCount,
      page: 'ecg_accounts' as PageKey,
      icon: HeartPulse,
      topBar: 'from-[#F7941D] to-[#F26722]',
      iconBox: 'bg-gradient-to-br from-[#9A3406] to-[#F26722] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
    {
      label: t.dashboard.otRecords,
      value: stats.dayOtCount,
      page: 'ot_management' as PageKey,
      icon: Scissors,
      topBar: 'from-[#F26722] to-[#F7941D]',
      iconBox: 'bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white shadow-sm',
      valueTone: 'text-[#7A2B06]',
    },
  ];

  const attendancePct =
    stats.monthAppointments > 0
      ? Math.round((stats.monthAttendance / stats.monthAppointments) * 100)
      : 0;
  const deliveryPct =
    stats.totalDeliveriesAll > 0
      ? Math.round((stats.totalDeliveredAll / stats.totalDeliveriesAll) * 100)
      : 0;

  const actionTone = (actionType: string) => {
    if (actionType === 'Create') return 'text-[#F26722]';
    if (actionType === 'Archive') return 'text-[#F26722]';
    if (actionType === 'Approve' || actionType === 'Finalize') return 'text-[#C9480B]';
    if (actionType === 'Export') return 'text-[#D97B0C]';
    return 'text-[#F26722]';
  };

  const canSeeFinance =
    hasPermission('ultrasound_accounts') ||
    hasPermission('ecg_accounts') ||
    hasPermission('ot_management');

  return (
    <>
      {/* INTERACTIVE SCREEN DASHBOARD (Hidden during A4 Print) */}
      <div className="no-print space-y-5">
        {/* 1. Hero Command Banner with Quick Actions + A4 Print */}
        <section className="relative rounded-2xl overflow-hidden bg-gradient-to-r from-[#2A0C02] via-[#7A2B06] to-[#9A3406] text-white shadow-lg border border-amber-300/30">
          {!heroError && (
            <img
              src={CINEMATIC_HERO_URL}
              alt={hospitalTitle}
              referrerPolicy="no-referrer"
              onError={() => setHeroError(true)}
              className="absolute inset-0 w-full h-full object-cover object-center opacity-22 mix-blend-luminosity"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#1F0A03]/95 via-[#7A2B06]/88 to-[#9A3406]/80" />
          <div className="relative z-10 p-5 sm:p-6 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <HospitalLogo size="md" className="hidden sm:block" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#FDE68A] tracking-wide">
                  {userAccount?.fullName} · {userAccount?.roleLabel}
                </p>
                <h1 className="text-[19px] sm:text-[22px] font-bold text-white leading-[1.35] text-balance mt-0.5">
                  {t.dashboard.subtitle}
                </h1>
                <p className="text-xs font-medium text-orange-50/95 mt-0.5 tracking-wide">
                  Creative &amp; Design: Md Zakaria. Mobile- 01958-562821
                </p>
                <p className="text-xs text-[#FDE68A]/95 mt-1 font-medium tabular-nums inline-flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-[#FDE68A]" />
                  {formattedSelectedDate}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {hasPermission('appointments') && (
                <button
                  type="button"
                  onClick={() => onNavigate('appointments')}
                  className="btn-3d-brand inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-white text-xs font-bold whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  {t.dashboard.newAppointment}
                </button>
              )}
              {hasPermission('report_delivery') && (
                <button
                  type="button"
                  onClick={() => onNavigate('report_delivery')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-b from-[#F7941D] to-[#D97B0C] hover:brightness-105 border-t border-[#FFE484]/70 border-b-2 border-[#9E4E04] text-[#1F0A03] text-xs font-bold transition-all whitespace-nowrap shadow-md"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  {t.dashboard.deliverReport}
                </button>
              )}
              {hasPermission('phone_calls') && (
                <button
                  type="button"
                  onClick={() => onNavigate('phone_calls')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/30 hover:bg-[#F26722]/35 border border-orange-200/30 border-b-2 border-b-black/50 text-white text-xs font-semibold transition-all whitespace-nowrap shadow-sm"
                >
                  <PhoneCall className="w-3.5 h-3.5 text-[#FDE68A]" />
                  {t.dashboard.logCall}
                </button>
              )}
              {hasPermission('patients') && (
                <button
                  type="button"
                  onClick={() => onNavigate('patients')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/35 hover:bg-[#F7941D]/30 border border-[#F26722]/35 border-b-2 border-b-black/60 text-white text-xs font-semibold transition-all whitespace-nowrap shadow-sm"
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#FDE68A]" />
                  {t.dashboard.registerPatient}
                </button>
              )}
              <button
                type="button"
                onClick={handlePrintDailySummary}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/95 hover:bg-white text-[#7A2B06] border border-[#F7941D]/60 border-b-2 border-b-[#F26722] text-xs font-bold transition-all whitespace-nowrap shadow-sm"
              >
                <Printer className="w-3.5 h-3.5 text-[#F26722]" />
                {lang === 'bn' ? 'দৈনিক প্রিন্ট (A4)' : 'Print Daily (A4)'}
              </button>
            </div>
          </div>
          <div className="relative z-10 h-[3px] w-full spectrum-bar" />
        </section>

        {/* 2. Date / Weekday & Quick Search Toolbar */}
        <div className="bg-white border border-orange-200/80 rounded-2xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3 flex-1">
            <div>
              <label className="block text-[11.5px] font-semibold text-slate-600 mb-1">
                {lang === 'bn' ? 'তারিখ ও বার নির্বাচন' : 'Date & Weekday'}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedDate((prev) => shiftDateString(prev, -1))}
                  aria-label={lang === 'bn' ? 'আগের দিন' : 'Previous day'}
                  className="p-2 rounded-xl border border-slate-200 bg-orange-50/50 hover:bg-orange-100 text-[#7A2B06] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <DateInput
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-orange-50/35 focus:bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDate((prev) => shiftDateString(prev, 1))}
                  aria-label={lang === 'bn' ? 'পরের দিন' : 'Next day'}
                  className="p-2 rounded-xl border border-slate-200 bg-orange-50/50 hover:bg-orange-100 text-[#7A2B06] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(getDhakaDateString())}
                  className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap ${
                    selectedDate === todayStr
                      ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white shadow-xs'
                      : 'border border-orange-200 bg-white text-[#F26722] hover:bg-orange-50'
                  }`}
                >
                  {lang === 'bn' ? 'আজ' : 'Today'}
                </button>
              </div>
            </div>

            <div className="flex-1 min-w-[220px] max-w-md">
              <label className="block text-[11.5px] font-semibold text-slate-600 mb-1">{t.common.search}</label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#F26722] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quickSearch}
                  onChange={(e) => setQuickSearch(e.target.value)}
                  placeholder={lang === 'bn' ? 'রোগীর নাম, মোবাইল, রিপোর্ট আইডি...' : 'Patient name, mobile, Report ID...'}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-xl bg-orange-50/35 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F7941D]"
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-[11.5px] font-semibold text-slate-500">
                {lang === 'bn' ? 'নির্বাচিত দিন' : 'Selected Day'}
              </p>
              <p className="text-sm font-bold text-[#F26722]">{formattedSelectedDate}</p>
            </div>
            {loading && (
              <span className="text-xs font-semibold text-[#C9480B] shrink-0">{t.common.loading}</span>
            )}
          </div>
        </div>

        {/* Counter Quick Action Bar (Top Daily Workflow Shortcuts) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {hasPermission('appointments') && (
            <button
              type="button"
              onClick={() => onNavigate('appointments')}
              className="group flex items-center gap-3 p-3.5 rounded-2xl bg-white border border-orange-200/90 hover:border-[#F26722] hover:bg-orange-50/50 shadow-2xs text-left transition-colors cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shrink-0">
                <CalendarPlus className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#5C1F05] truncate">
                  {lang === 'bn' ? 'নতুন সিরিয়াল দিন' : 'New Serial'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {lang === 'bn' ? 'রোগী ও রিপোর্ট বুকিং' : 'Book patient or report'}
                </p>
              </div>
            </button>
          )}
          {hasPermission('report_entry') && (
            <button
              type="button"
              onClick={() => onNavigate('report_entry')}
              className="group flex items-center gap-3 p-3.5 rounded-2xl bg-white border border-orange-200/90 hover:border-[#F26722] hover:bg-orange-50/50 shadow-2xs text-left transition-colors cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#C9480B] to-[#F7941D] text-white flex items-center justify-center shrink-0">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#5C1F05] truncate">
                  {lang === 'bn' ? 'রিপোর্ট এন্ট্রি' : 'Report Entry'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {lang === 'bn' ? 'দৈনিক রিপোর্ট রেজিস্টার' : 'Daily entry register'}
                </p>
              </div>
            </button>
          )}
          {hasPermission('report_delivery') && (
            <button
              type="button"
              onClick={() => onNavigate('report_delivery')}
              className="group relative flex items-center gap-3 p-3.5 rounded-2xl bg-white border border-amber-300/90 hover:border-[#F26722] hover:bg-amber-50/50 shadow-2xs text-left transition-colors cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F7941D] to-[#D97B0C] text-[#1F0A03] flex items-center justify-center shrink-0">
                <FileCheck2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#5C1F05] truncate">
                  {lang === 'bn' ? 'রিপোর্ট ডেলিভারি' : 'Report Delivery'}
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {lang === 'bn' ? 'কাউন্টার ডেলিভারি' : 'Delivery counter'}
                </p>
              </div>
              {stats.pendingDeliveries > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-xs font-extrabold tabular-nums shrink-0">
                  {stats.pendingDeliveries}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('serial_summary')}
            className="group flex items-center gap-3 p-3.5 rounded-2xl bg-white border border-orange-200/90 hover:border-[#F26722] hover:bg-orange-50/50 shadow-2xs text-left transition-colors cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9A3406] to-[#F26722] text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#5C1F05] truncate">
                {lang === 'bn' ? 'সিরিয়াল সামারি' : 'Serial Summary'}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {lang === 'bn' ? 'ডাক্তার ও রেফারেল হিসাব' : 'Doctor & source report'}
              </p>
            </div>
          </button>
        </div>

        {/* Pending Report Deliveries Alert Banner */}
        {stats.pendingDeliveries > 0 && hasPermission('report_delivery') && (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 text-[#7A2B06]">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <p className="text-xs sm:text-sm font-semibold">
                {lang === 'bn'
                  ? `সতর্কতা: বর্তমানে ${stats.pendingDeliveries}টি রিপোর্ট ডেলিভারি বাকি আছে।`
                  : `Reminder: ${stats.pendingDeliveries} report delivery item(s) are currently pending.`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('report_delivery')}
              className="px-3.5 py-1.5 rounded-lg bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'এখনই দেখুন →' : 'Open Counter →'}
            </button>
          </div>
        )}

        {/* Live Quick Search Results */}
        {quickSearch.trim() && (
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
            <p className="text-xs font-bold text-slate-800 mb-2">
              {lang === 'bn' ? 'তাৎক্ষণিক অনুসন্ধান ফলাফল' : 'Quick Search Matches'} ({searchResults.length})
            </p>
            {searchResults.length === 0 ? (
              <p className="text-sm text-slate-500">{t.common.noRecords}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {searchResults.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      if (item.reportId) setPreselectedReportId(item.reportId);
                      onNavigate(item.page);
                    }}
                    className="w-full py-2.5 flex items-center justify-between text-left hover:bg-orange-50/60 px-2 rounded-xl transition-colors"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                      <p className="text-xs text-slate-500">
                        <span className={`font-semibold ${item.accent}`}>{item.type}</span> · {item.sub}
                      </p>
                    </div>
                    <span className="text-xs font-bold text-[#F26722]">→</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 3. TOP PRIORITY: জরুরি কাউন্টার নোটিশ / শিফট হ্যান্ডওভার বোর্ড */}
        <section className="bg-white border border-[#F26722]/45 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#F26722] via-[#F26722] to-[#F7941D]" />
          <div className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F26722] to-[#F26722] text-white flex items-center justify-center shadow-xs shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-[#5C1F05]">
                    {lang === 'bn'
                      ? 'জরুরি কাউন্টার নোটিশ ও শিফট হ্যান্ডওভার'
                      : 'Urgent Counter Notices & Shift Handover'}
                  </h2>
                  <p className="text-[11.5px] text-slate-500">
                    {lang === 'bn'
                      ? `সক্রিয় নোটিশ: ${toBnDigits(activeNotices.length)}টি (সকল স্টাফ একসাথে দেখতে পাবেন)`
                      : `Active notices: ${activeNotices.length} (visible to all staff)`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (showNoticeForm) {
                    setEditingNoticeId(null);
                    setNoticeTitle('');
                    setNoticeMessage('');
                    setNoticePriority('Urgent');
                    setNoticeShift('All Day');
                    setShowNoticeForm(false);
                  } else {
                    setEditingNoticeId(null);
                    setShowNoticeForm(true);
                  }
                }}
                className={
                  showNoticeForm
                    ? 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-orange-200 bg-orange-50 text-xs font-bold text-[#7A2B06] whitespace-nowrap'
                    : 'btn-3d-brand inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-bold whitespace-nowrap'
                }
              >
                {showNoticeForm ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'বন্ধ করুন' : 'Cancel'}
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    {lang === 'bn' ? 'নতুন নোটিশ' : 'New Notice'}
                  </>
                )}
              </button>
            </div>

            {showNoticeForm && (
              <form
                onSubmit={handleSaveNotice}
                className="mt-4 p-4 rounded-xl bg-orange-50/60 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3"
              >
                <div className="md:col-span-6">
                  <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'নোটিশের শিরোনাম *' : 'Notice Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={noticeTitle}
                    onChange={(e) => setNoticeTitle(e.target.value)}
                    placeholder={lang === 'bn' ? 'নোটিশের শিরোনাম লিখুন...' : 'Enter notice title...'}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'গুরুত্ব' : 'Priority'}
                  </label>
                  <select
                    value={noticePriority}
                    onChange={(e) => setNoticePriority(e.target.value as DailyNoticePriority)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  >
                    <option value="Urgent">{lang === 'bn' ? 'জরুরি (পিন থাকবে)' : 'Urgent (Pinned)'}</option>
                    <option value="Normal">{lang === 'bn' ? 'সাধারণ' : 'Normal'}</option>
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'শিফট' : 'Shift'}
                  </label>
                  <select
                    value={noticeShift}
                    onChange={(e) => setNoticeShift(e.target.value as DailyNoticeShift)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  >
                    <option value="All Day">{lang === 'bn' ? 'সারা দিন' : 'All Day'}</option>
                    <option value="Morning">{lang === 'bn' ? 'সকালের শিফট' : 'Morning'}</option>
                    <option value="Evening">{lang === 'bn' ? 'বিকালের শিফট' : 'Evening'}</option>
                  </select>
                </div>
                <div className="md:col-span-9">
                  <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
                    {lang === 'bn' ? 'বিস্তারিত নির্দেশনা (ঐচ্ছিক)' : 'Details (Optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={500}
                    value={noticeMessage}
                    onChange={(e) => setNoticeMessage(e.target.value)}
                    placeholder={lang === 'bn' ? 'পরবর্তী শিফটের স্টাফদের জন্য প্রয়োজনীয় নির্দেশনা...' : 'Handover instructions for staff...'}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]"
                  />
                </div>
                <div className="md:col-span-3 flex items-end">
                  <button
                    type="submit"
                    disabled={busyAction === 'save_notice'}
                    className="btn-3d-brand w-full py-2 px-4 rounded-xl text-white text-sm font-bold disabled:opacity-60"
                  >
                    {busyAction === 'save_notice'
                      ? lang === 'bn'
                        ? 'সংরক্ষণ হচ্ছে...'
                        : 'Saving...'
                      : editingNoticeId
                      ? lang === 'bn'
                        ? 'নোটিশ আপডেট করুন'
                        : 'Update Notice'
                      : lang === 'bn'
                      ? 'নোটিশ প্রকাশ করুন'
                      : 'Post Notice'}
                  </button>
                </div>
              </form>
            )}

            {activeNotices.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">
                {lang === 'bn'
                  ? 'এই মুহূর্তে কোনো জরুরি নোটিশ নেই। কোনো ডাক্তার দেরিতে এলে বা শিফট নির্দেশনা থাকলে “নতুন নোটিশ” বাটনে যোগ করুন।'
                  : 'No active counter notices. Post doctor updates or shift instructions with "New Notice".'}
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
                {activeNotices.map((notice) => {
                  const isUrgent = notice.priority === 'Urgent';
                  return (
                    <div
                      key={notice.noticeId}
                      className={`rounded-xl border p-3.5 flex items-start justify-between gap-3 ${
                        isUrgent
                          ? 'bg-gradient-to-r from-[#5C1F05]/8 via-orange-50 to-amber-50/70 border-[#F26722]/60'
                          : 'bg-orange-50/35 border-slate-200'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[11.5px] font-bold px-2 py-0.5 rounded-md ${
                              isUrgent
                                ? 'bg-gradient-to-r from-[#F26722] to-[#F26722] text-white'
                                : 'bg-orange-100 text-[#F26722]'
                            }`}
                          >
                            {isUrgent
                              ? lang === 'bn'
                                ? 'জরুরি'
                                : 'Urgent'
                              : lang === 'bn'
                                ? 'সাধারণ'
                                : 'Normal'}
                          </span>
                          <span className="text-[11.5px] font-semibold text-[#7A2B06]">
                            {lang === 'bn' ? SHIFT_LABEL_BN[notice.shift] : notice.shift}
                          </span>
                          <span className="text-[11.5px] text-slate-500 tabular-nums">{formatDisplayDate(notice.date)}</span>
                        </div>
                        <p className="text-sm font-bold text-[#5C1F05] mt-1.5">{notice.title}</p>
                        {notice.message && (
                          <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">{notice.message}</p>
                        )}
                        <p className="text-[11.5px] text-slate-500 mt-1.5">
                          {lang === 'bn' ? `প্রকাশক: ${notice.authorName}` : `By: ${notice.authorName}`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditNotice(notice)}
                          title={lang === 'bn' ? 'সম্পাদনা করুন' : 'Edit Notice'}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#F26722] transition-colors"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `ntc_res_${notice.noticeId}`}
                          onClick={() => handleResolveNotice(notice)}
                          title={lang === 'bn' ? 'সমাধান হয়েছে / বন্ধ করুন' : 'Mark Resolved'}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#F26722] transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyAction === `ntc_arc_${notice.noticeId}`}
                          onClick={() => handleArchiveNotice(notice)}
                          title={lang === 'bn' ? 'মুছে ফেলুন (আর্কাইভ)' : 'Archive Notice'}
                          className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#7A2B06] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 4. TOP PRIORITY ACTION STRIP: Overdue Reports | WhatsApp Confirmations | Open Follow-Up Calls */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card A: Overdue Pending Reports */}
          <div className="bg-white border border-[#F26722]/50 rounded-2xl overflow-hidden shadow-xs flex flex-col">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#5A1803] to-[#F26722]" />
            <div className="p-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-orange-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F26722] to-[#F26722] text-white flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#5C1F05] truncate">
                      {lang === 'bn' ? 'পুরনো পেন্ডিং রিপোর্ট' : 'Overdue Reports'}
                    </h3>
                    <p className="text-[11.5px] text-slate-500">
                      {lang === 'bn'
                        ? `আজকের পেন্ডিং: ${toBnDigits(overdueData.todayPending.length)}টি`
                        : `Today pending: ${overdueData.todayPending.length}`}
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold tabular-nums text-[#F26722] shrink-0">
                  <AnimatedNumber value={overdueData.overdue.length} />
                </span>
              </div>

              <div className="mt-3 flex-1 space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {overdueData.overdue.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    {lang === 'bn'
                      ? 'কোনো বিলম্বিত (পুরনো) পেন্ডিং রিপোর্ট নেই।'
                      : 'No overdue pending reports.'}
                  </p>
                ) : (
                  overdueData.overdue.map(({ delivery, entryDate, daysPending }) => {
                    const tel = formatTelHref(delivery.patientMobile);
                    const wa = formatWhatsappHref(
                      delivery.patientMobile,
                      lang === 'bn'
                        ? `সম্মানিত ${delivery.patientName}, এলবি হসপিটাল থেকে জানানো যাচ্ছে যে আপনার রিপোর্ট (${delivery.reportId}) ডেলিভারির জন্য প্রস্তুত আছে।`
                        : `Dear ${delivery.patientName}, your report (${delivery.reportId}) at LB Hospital is ready for pickup.`
                    );
                    return (
                      <div
                        key={delivery.docId || delivery.reportId}
                        className="rounded-xl border border-slate-200 bg-orange-50/45 p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenReport(delivery.reportId, 'report_delivery')}
                            className="text-left min-w-0 flex-1"
                          >
                            <p className="font-mono text-xs font-bold text-[#F26722] truncate">
                              {delivery.reportId}
                            </p>
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {delivery.patientName}
                            </p>
                            <p className="text-[11.5px] text-slate-600 tabular-nums">
                              {lang === 'bn'
                                ? `${toBnDigits(daysPending)} দিন বাকি (জমা: ${entryDate})`
                                : `${daysPending}d overdue (since ${entryDate})`}
                            </p>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {tel && (
                              <a
                                href={tel}
                                title={lang === 'bn' ? 'কল করুন' : 'Call'}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#F26722]"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {wa && (
                              <a
                                href={wa}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp"
                                className="p-1.5 rounded-lg bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white hover:brightness-105"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {hasPermission('report_delivery') && (
                <button
                  type="button"
                  onClick={() => onNavigate('report_delivery')}
                  className="mt-3 pt-2.5 border-t border-orange-100 text-xs font-bold text-[#F26722] hover:text-[#F7941D] text-right"
                >
                  {lang === 'bn' ? 'ডেলিভারি কাউন্টার খুলুন →' : 'Open Delivery Counter →'}
                </button>
              )}
            </div>
          </div>

          {/* Card B: Pending WhatsApp Confirmations */}
          <div className="bg-white border border-[#F7941D]/65 rounded-2xl overflow-hidden shadow-xs flex flex-col">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#F26722] to-[#F7941D]" />
            <div className="p-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-orange-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#5C1F05] truncate">
                      {lang === 'bn' ? 'WhatsApp কনফার্মেশন বাকি' : 'WhatsApp Confirmation Due'}
                    </h3>
                    <p className="text-[11.5px] text-slate-500">
                      {lang === 'bn' ? 'এক ক্লিকে নিশ্চিত করুন' : 'One-click staff verification'}
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold tabular-nums text-[#F26722] shrink-0">
                  <AnimatedNumber value={pendingWhatsappList.length} />
                </span>
              </div>

              <div className="mt-3 flex-1 space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {pendingWhatsappList.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    {lang === 'bn'
                      ? 'সব WhatsApp ডেলিভারি নিশ্চিত করা আছে।'
                      : 'All WhatsApp deliveries are confirmed.'}
                  </p>
                ) : (
                  pendingWhatsappList.map((del) => {
                    const key = del.docId || del.reportId;
                    const phone = del.whatsappRecipient || del.patientMobile;
                    const tel = formatTelHref(phone);
                    const wa = formatWhatsappHref(phone);
                    return (
                      <div key={key} className="rounded-xl border border-amber-200 bg-amber-50/40 p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenReport(del.reportId, 'report_delivery')}
                            className="text-left min-w-0 flex-1"
                          >
                            <p className="font-mono text-xs font-bold text-[#F26722] truncate">
                              {del.reportId}
                            </p>
                            <p className="text-xs font-semibold text-slate-900 truncate">
                              {del.patientName}
                            </p>
                            <p className="text-[11.5px] text-slate-600 tabular-nums">
                              {phone} · {formatDisplayDate(del.deliveryDate)}
                            </p>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            {tel && (
                              <a
                                href={tel}
                                title={lang === 'bn' ? 'কল করুন' : 'Call'}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#F26722]"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {wa && (
                              <a
                                href={wa}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp"
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#C9480B]"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                        {hasPermission('report_delivery') && (
                          <button
                            type="button"
                            disabled={busyAction === `wa_${key}`}
                            onClick={() => handleConfirmWhatsapp(del)}
                            className="mt-2 w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-gradient-to-r from-[#F26722] to-[#F7941D] hover:brightness-105 text-white text-[11.5px] font-bold disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {busyAction === `wa_${key}`
                              ? lang === 'bn'
                                ? 'আপডেট হচ্ছে...'
                                : 'Updating...'
                              : lang === 'bn'
                                ? 'পাঠানো নিশ্চিত করুন'
                                : 'Confirm Sent'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {hasPermission('report_delivery') && (
                <button
                  type="button"
                  onClick={() => onNavigate('report_delivery')}
                  className="mt-3 pt-2.5 border-t border-orange-100 text-xs font-bold text-[#F26722] hover:text-[#F7941D] text-right"
                >
                  {lang === 'bn' ? 'সব রিপোর্ট দেখুন →' : 'View All Reports →'}
                </button>
              )}
            </div>
          </div>

          {/* Card C: Open / Pending Follow-Up Phone Calls */}
          <div className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs flex flex-col">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#F7941D] to-[#F26722]" />
            <div className="p-4 flex-1 flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-orange-100">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#C9480B] to-[#F7941D] text-white flex items-center justify-center shrink-0">
                    <PhoneCall className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[#5C1F05] truncate">
                      {lang === 'bn' ? 'অসমাপ্ত কল ও ফলো-আপ' : 'Open Follow-Up Calls'}
                    </h3>
                    <p className="text-[11.5px] text-slate-500">
                      {lang === 'bn' ? 'সরাসরি কল ও সমাধান করুন' : 'Call back & mark resolved'}
                    </p>
                  </div>
                </div>
                <span className="text-xl font-bold tabular-nums text-[#F26722] shrink-0">
                  <AnimatedNumber value={openFollowUpCalls.length} />
                </span>
              </div>

              <div className="mt-3 flex-1 space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {openFollowUpCalls.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">
                    {lang === 'bn'
                      ? 'কোনো অসমাপ্ত ফলো-আপ কল নেই।'
                      : 'No open follow-up calls.'}
                  </p>
                ) : (
                  openFollowUpCalls.map((call) => {
                    const tel = formatTelHref(call.mobile);
                    const wa = formatWhatsappHref(call.mobile);
                    return (
                      <div key={call.callId} className="rounded-xl border border-slate-200 bg-orange-50/40 p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {call.callerName}
                            </p>
                            <p className="text-[11.5px] text-slate-700 truncate">{call.subject}</p>
                            <p className="text-[11.5px] text-slate-500 tabular-nums mt-0.5">
                              {call.mobile} · {formatDisplayDate(call.followUpDate || call.date)}
                              {call.reportId ? ` · ${call.reportId}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {tel && (
                              <a
                                href={tel}
                                title={lang === 'bn' ? 'কল করুন' : 'Call'}
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#F26722]"
                              >
                                <Phone className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {wa && (
                              <a
                                href={wa}
                                target="_blank"
                                rel="noreferrer"
                                title="WhatsApp"
                                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-orange-100 text-[#C9480B]"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                        {hasPermission('phone_calls') && (
                          <button
                            type="button"
                            disabled={busyAction === `call_${call.callId}`}
                            onClick={() => handleResolveCall(call)}
                            className="mt-2 w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg border border-orange-200 bg-white hover:bg-orange-100 text-[#7A2B06] text-[11.5px] font-bold disabled:opacity-60"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#F26722]" />
                            {busyAction === `call_${call.callId}`
                              ? lang === 'bn'
                                ? 'আপডেট হচ্ছে...'
                                : 'Updating...'
                              : lang === 'bn'
                                ? 'সমাধান হয়েছে'
                                : 'Mark Resolved'}
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {hasPermission('phone_calls') && (
                <button
                  type="button"
                  onClick={() => onNavigate('phone_calls')}
                  className="mt-3 pt-2.5 border-t border-orange-100 text-xs font-bold text-[#F26722] hover:text-[#F7941D] text-right"
                >
                  {lang === 'bn' ? 'ফোন কল রেজিস্টার →' : 'Phone Call Log →'}
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 5. 11 Compact KPI Cards */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {t.dashboard.dailySummary} · <span className="text-[#C9480B] font-semibold">{formattedSelectedDate}</span>
            </h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
            {kpiCards.map((card, i) => {
              const Icon = card.icon;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => hasPermission(card.page) && onNavigate(card.page)}
                  className="group bg-white border border-orange-200/80 border-b-2 border-b-[#F7941D]/65 rounded-2xl overflow-hidden text-left hover:border-[#F26722] hover:shadow-md transition-shadow flex flex-col justify-between"
                >
                  <div className={`h-1.5 w-full bg-gradient-to-r ${card.topBar}`} />
                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11.5px] font-semibold text-slate-600 leading-snug">{card.label}</p>
                      <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${card.iconBox}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                    </div>
                    <p className={`text-2xl font-bold tabular-nums mt-2.5 ${card.valueTone}`}>
                      <AnimatedNumber value={card.value} />
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 6. PANEL 1: আজ বার/তারিখ অনুযায়ী ডাক্তার তালিকা, সিরিয়াল ও আগমনের সময় */}
        <section className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 w-full two-tone-bar" />
          <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shadow-sm shrink-0">
                  <Stethoscope className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">
                    {lang === 'bn'
                      ? `${selectedWeekday.labelBn}ের ডাক্তার তালিকা, বিস্তারিত ও সিরিয়াল`
                      : `${selectedWeekday.labelEn}'s Doctors, Details & Serials`}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formattedSelectedDate}
                    {selectedWeekday.key === 'Fri' && (
                      <span className="ml-1 font-semibold text-indigo-700">
                        ({getWeekdayOccurrenceLabelBn(selectedDate)} {lang === 'bn' ? 'শুক্রবার' : 'Friday'})
                      </span>
                    )}{' '}
                    ·{' '}
                    <span className="font-bold text-[#F26722] tabular-nums">
                      {lang === 'bn'
                        ? `মোট ${toBnDigits(dailyDoctors.length)} জন ডাক্তার`
                        : `${dailyDoctors.length} doctors scheduled`}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasPermission('doctors') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('doctors')}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-orange-50/60 hover:bg-orange-100 text-xs font-semibold text-[#F26722] transition-colors whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'ডাক্তার তালিকা' : 'Doctors'}
                  </button>
                )}
                {hasPermission('appointments') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('appointments')}
                    className="btn-3d-brand px-3 py-1.5 rounded-xl text-white text-xs font-bold whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'সিরিয়াল ও অ্যাপয়েন্টমেন্ট →' : 'Appointments →'}
                  </button>
                )}
              </div>
            </div>

            {/* Day-of-Week Quick Selector */}
            <div className="flex flex-wrap items-center gap-1.5 pb-4 mb-4 border-b border-orange-100">
              <button
                type="button"
                onClick={() => setSelectedDate(todayStr)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  selectedDate === todayStr
                    ? 'bg-[#F26722] text-white border-[#F26722]'
                    : 'bg-white text-[#7A2B06] border-slate-200 hover:bg-orange-50'
                }`}
              >
                {lang === 'bn' ? 'আজ' : 'Today'}
              </button>
              {CHAMBER_DAY_ORDER.map((dayKey) => {
                const isActive = selectedWeekday.key === dayKey;
                const nextMatch = getNextDatesForWeekday(dayKey, todayStr, 1)[0];
                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => {
                      if (selectedWeekday.key !== dayKey && nextMatch) {
                        setSelectedDate(nextMatch);
                      }
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B] shadow-xs'
                        : 'bg-orange-50/50 text-slate-700 border-orange-200/80 hover:bg-orange-100'
                    }`}
                  >
                    {lang === 'bn'
                      ? `${DAY_LABELS_BN[dayKey]} (${toBnDigits(weekdayDoctorCounts[dayKey] || 0)})`
                      : `${dayKey} (${weekdayDoctorCounts[dayKey] || 0})`}
                  </button>
                );
              })}
            </div>

            {dailyDoctors.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-orange-50/30">
                <Stethoscope className="w-7 h-7 text-[#F26722]/60 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  {lang === 'bn'
                    ? `${selectedWeekday.labelBn} (${formatDisplayDate(selectedDate)}) তারিখে কোনো ডাক্তারের চেম্বার শিডিউল নেই`
                    : `No doctors scheduled on ${selectedWeekday.labelEn} (${formatDisplayDate(selectedDate)})`}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {dailyDoctors.map(({ doctor, isRoutine, isExtraDate, ruleLabelBn, totalSerials, consultationCount, reportShowCount, presentCount, waitingCount, absentCount, currentWaiting, nextNewSerial, nextReportSerial }) => {
                  const waitingTel = currentWaiting ? formatTelHref(currentWaiting.patientMobile) : null;
                  const waitingWa = currentWaiting
                    ? formatWhatsappHref(
                        currentWaiting.patientMobile,
                        lang === 'bn'
                          ? `সম্মানিত ${currentWaiting.patientName}, এলবি হসপিটালে ${doctor.name} এর ${getSerialTypeLabel(currentWaiting.serialType, 'bn')} ${formatSerialCode(currentWaiting.serialNumber, currentWaiting.serialType)} এর জন্য প্রস্তুত থাকুন।`
                          : `Dear ${currentWaiting.patientName}, please be ready for ${getSerialTypeLabel(currentWaiting.serialType, 'en')} ${formatSerialCode(currentWaiting.serialNumber, currentWaiting.serialType)} with ${doctor.name}.`
                      )
                    : null;
                  const doctorTel = formatTelHref(doctor.mobile);
                  const hasSurgery = hasSurgeryAvailable(doctor);

                  return (
                    <div
                      key={doctor.doctorId}
                      className="rounded-2xl border border-orange-200/80 bg-gradient-to-b from-white to-amber-50/35 p-4 flex flex-col justify-between gap-3 hover:border-[#F26722] hover:shadow-sm transition-all"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-[#7A2B06] leading-snug">{doctor.name}</h3>
                            <p className="text-xs font-semibold text-[#F26722]/90 mt-0.5 leading-snug">
                              {doctor.specialty}
                            </p>
                            {doctor.degree && (
                              <p className="text-[11.5px] text-slate-600 mt-0.5 leading-snug">
                                {doctor.degree}
                              </p>
                            )}
                            {doctor.designation && (
                              <p className="text-[11.5px] text-slate-500 mt-0.5 leading-snug">
                                {doctor.designation}
                              </p>
                            )}
                          </div>
                          <span
                            className={`text-[11.5px] font-bold px-2 py-0.5 rounded-md shrink-0 whitespace-nowrap ${
                              isExtraDate
                                ? 'bg-emerald-100 text-emerald-800'
                                : isRoutine
                                ? 'bg-orange-100 text-[#F26722]'
                                : 'bg-amber-100 text-[#7A2B06]'
                            }`}
                          >
                            {isExtraDate
                              ? lang === 'bn'
                                ? 'অতিরিক্ত দিন'
                                : 'Extra Date'
                              : isRoutine
                              ? lang === 'bn'
                                ? DAY_SHORT_LABELS_BN[selectedWeekday.key] || selectedWeekday.labelBn
                                : selectedWeekday.labelEn
                              : lang === 'bn'
                                ? 'অতিরিক্ত'
                                : 'Extra'}
                          </span>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-orange-100 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 inline-flex items-center gap-1.5">
                              <Clock className="w-3.5 h-3.5 text-[#F26722]" />
                              {lang === 'bn' ? 'চেম্বার সময়' : 'Chamber Time'}
                            </span>
                            <span className="font-bold text-slate-900 tabular-nums">
                              {formatDisplayTime12h(doctor.chamberStartTime)} – {formatDisplayTime12h(doctor.chamberEndTime)}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500">{lang === 'bn' ? 'চেম্বারের বার' : 'Chamber Days'}</span>
                            <span className="font-semibold text-[#7A2B06] text-right">
                              {formatChamberDaysLabel(doctor.chamberDays, lang)}
                              {ruleLabelBn ? ` (${ruleLabelBn})` : ''}
                            </span>
                          </div>

                          {hasSurgery && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">{lang === 'bn' ? 'সার্জারি' : 'Surgery'}</span>
                              <span className="font-bold text-emerald-700">
                                {lang === 'bn' ? '✓ সার্জারি করা হয়' : '✓ Available'}
                              </span>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500">{lang === 'bn' ? 'পরামর্শ ফি' : 'Visiting Fee'}</span>
                            <span className="font-bold text-[#F26722] tabular-nums">
                              {doctor.appointmentFee > 0
                                ? formatBDT(doctor.appointmentFee, lang)
                                : lang === 'bn'
                                ? 'সেট নেই'
                                : 'Not set'}
                            </span>
                          </div>

                          {doctor.mobile && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500">{lang === 'bn' ? 'সিরিয়াল মোবাইল' : 'Serial Phone'}</span>
                              {doctorTel ? (
                                <a
                                  href={doctorTel}
                                  className="font-semibold text-[#7A2B06] hover:underline tabular-nums inline-flex items-center gap-1"
                                >
                                  <Phone className="w-3 h-3 text-[#F26722]" />
                                  {doctor.mobile}
                                </a>
                              ) : (
                                <span className="font-semibold text-slate-700 tabular-nums">{doctor.mobile}</span>
                              )}
                            </div>
                          )}

                          {doctor.notes && (
                            <p className="text-[11.5px] text-slate-500 pt-1 leading-snug">
                              {doctor.notes}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl bg-white border border-orange-200/70 p-3 space-y-2.5">
                        <div className="grid grid-cols-4 gap-2 text-center divide-x divide-slate-100">
                          <div>
                            <p className="text-[11.5px] font-semibold text-slate-500">{lang === 'bn' ? 'মোট' : 'Total'}</p>
                            <p className="text-base font-bold text-[#7A2B06] tabular-nums">{totalSerials}</p>
                          </div>
                          <div>
                            <p className="text-[11.5px] font-semibold text-slate-500">{lang === 'bn' ? 'উপস্থিত' : 'Present'}</p>
                            <p className="text-base font-bold text-[#F26722] tabular-nums">{presentCount}</p>
                          </div>
                          <div>
                            <p className="text-[11.5px] font-semibold text-slate-500">{lang === 'bn' ? 'অপেক্ষায়' : 'Waiting'}</p>
                            <p className="text-base font-bold text-[#F7941D] tabular-nums">{waitingCount}</p>
                          </div>
                          <div>
                            <p className="text-[11.5px] font-semibold text-slate-500">{lang === 'bn' ? 'অনুপস্থিত' : 'Absent'}</p>
                            <p className="text-base font-bold text-slate-500 tabular-nums">{absentCount}</p>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-orange-100 flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-600 truncate">
                            {currentWaiting ? (
                              <>
                                {lang === 'bn' ? 'চলমান:' : 'Next:'}{' '}
                                <strong className={`${normalizeSerialType(currentWaiting.serialType) === 'ReportShow' ? 'text-[#047857]' : 'text-[#F26722]'} font-mono tabular-nums`}>
                                  {formatSerialCode(currentWaiting.serialNumber, currentWaiting.serialType)}
                                </strong>{' '}
                                <span className="text-slate-500">({currentWaiting.patientName})</span>
                              </>
                            ) : (
                              <>
                                {lang === 'bn' ? 'পরবর্তী:' : 'Next:'}{' '}
                                <strong className="text-[#F26722] font-mono tabular-nums">#{nextNewSerial}</strong>
                                {' · '}
                                <strong className="text-[#047857] font-mono tabular-nums">R-{nextReportSerial}</strong>
                              </>
                            )}
                          </span>

                          {currentWaiting && (waitingTel || waitingWa) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {waitingTel && (
                                <a
                                  href={waitingTel}
                                  title={lang === 'bn' ? 'রোগীকে কল করুন' : 'Call patient'}
                                  className="p-1 rounded-md bg-orange-50 border border-slate-200 hover:bg-orange-100 text-[#F26722]"
                                >
                                  <Phone className="w-3 h-3" />
                                </a>
                              )}
                              {waitingWa && (
                                <a
                                  href={waitingWa}
                                  target="_blank"
                                  rel="noreferrer"
                                  title="WhatsApp"
                                  className="p-1 rounded-md bg-orange-50 border border-slate-200 hover:bg-orange-100 text-[#C9480B]"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          )}
                        </div>

                        {hasPermission('appointments') && (
                          <button
                            type="button"
                            onClick={() => handleBookFromDashboard(doctor.doctorId, selectedDate)}
                            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            <CalendarPlus className="w-3.5 h-3.5" />
                            {lang === 'bn'
                              ? `সিরিয়াল দিন (#${toBnDigits(nextNewSerial)})`
                              : `Book Serial (#${nextNewSerial})`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Alternate-Week Friday Doctors notice */}
            {otherWeekFridayDoctors.length > 0 && (
              <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/60 px-4 py-3 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p>
                  <strong>
                    {lang === 'bn'
                      ? 'এই শুক্রবারে নয়, মাসের অন্য শুক্রবারের ডাক্তার:'
                      : 'Doctors visiting on alternate Fridays this month:'}
                  </strong>{' '}
                  {otherWeekFridayDoctors
                    .map(
                      ({ doctor, ruleLabelBn }) =>
                        `${doctor.name} (${ruleLabelBn || ''}${doctor.appointmentFee > 0 ? `, ${formatBDT(doctor.appointmentFee, lang)}` : ''})`
                    )
                    .join(' · ')}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedDate(shiftDateString(selectedDate, 7))}
                  className="px-3 py-1.5 rounded-lg bg-white border border-indigo-300 text-indigo-900 font-semibold hover:bg-indigo-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {lang === 'bn' ? 'পরের শুক্রবার দেখুন →' : 'Next Friday →'}
                </button>
              </div>
            )}
            {/* Unavailable / Off-week Doctors notice */}
            {unavailableDoctors.length > 0 && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50/70 px-4 py-3 text-xs text-rose-950">
                <strong>
                  {lang === 'bn'
                    ? 'এই তারিখে / সপ্তাহে বন্ধ থাকা ডাক্তার:'
                    : 'Doctors unavailable on this date:'}
                </strong>{' '}
                {unavailableDoctors.map(({ doctor }) => doctor.name).join(' · ')}
              </div>
            )}
          </div>
        </section>

        {/* 7. PANEL 2: বিভাগভিত্তিক রিপোর্ট জমা (আইডি নম্বর সহ) */}
        <section className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 w-full spectrum-bar" />
          <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shadow-sm shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">
                    {lang === 'bn'
                      ? 'বিভাগভিত্তিক রিপোর্ট জমা (আইডি নম্বর সহ)'
                      : 'Department-wise Report Entries (with IDs)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formattedSelectedDate} ·{' '}
                    <span className="font-bold text-[#F26722] tabular-nums">
                      {lang === 'bn'
                        ? `মোট জমা: ${toBnDigits(departmentEntries.total)}টি`
                        : `Total Submitted: ${departmentEntries.total}`}
                    </span>
                  </p>
                </div>
              </div>

              {hasPermission('report_entry') && (
                <button
                  type="button"
                  onClick={() => onNavigate('report_entry')}
                  className="btn-3d-brand px-3 py-1.5 rounded-xl text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {lang === 'bn' ? 'রিপোর্ট এন্ট্রি →' : 'Report Entry →'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {departmentEntries.groups.map((dept) => {
                const Icon = DEPT_ICON_MAP[dept.key];
                const hasItems = dept.entries.length > 0;
                return (
                  <div
                    key={dept.key}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between transition-all ${
                      hasItems
                        ? 'border-[#F26722]/55 bg-orange-50/35'
                        : 'border-orange-200/80 bg-slate-50/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-orange-100/80">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              hasItems
                                ? 'bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white'
                                : 'bg-orange-100/70 text-[#F26722]/70'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 truncate">{dept.label}</h3>
                        </div>
                        <span
                          className={`text-lg font-bold tabular-nums shrink-0 ${
                            hasItems ? 'text-[#F26722]' : 'text-slate-400'
                          }`}
                        >
                          {dept.entries.length}
                        </span>
                      </div>

                      {!hasItems ? (
                        <p className="text-xs text-slate-400 py-4 text-center">
                          {lang === 'bn' ? 'কোনো জমা নেই' : 'No entries'}
                        </p>
                      ) : (
                        <div className="mt-2.5 space-y-2 max-h-48 overflow-y-auto pr-0.5">
                          {dept.entries.map((entry) => {
                            const tel = formatTelHref(entry.patientMobile);
                            return (
                              <div
                                key={entry.docId || entry.entryId}
                                className="rounded-xl bg-white border border-orange-200/80 hover:border-[#F26722] px-2.5 py-2 transition-colors flex items-start justify-between gap-1.5"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleOpenReport(entry.reportId, 'report_entry')}
                                  className="text-left min-w-0 flex-1"
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="font-mono text-xs font-bold text-[#F26722] truncate">
                                      {entry.reportId}
                                    </span>
                                    <span className="text-[11.5px] font-semibold text-[#F26722] shrink-0">
                                      {lang === 'bn'
                                        ? ENTRY_STATUS_LABEL_BN[entry.currentStatus] || entry.currentStatus
                                        : entry.currentStatus}
                                    </span>
                                  </div>
                                  <p className="text-[11.5px] text-slate-600 truncate mt-0.5">
                                    {entry.patientName} · {entry.reportType}
                                  </p>
                                </button>
                                {tel && (
                                  <a
                                    href={tel}
                                    title={lang === 'bn' ? 'কল করুন' : 'Call'}
                                    className="p-1 rounded-md text-[#F26722] hover:bg-orange-50 shrink-0 mt-0.5"
                                  >
                                    <Phone className="w-3 h-3" />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 8. PANEL 3: বিভাগভিত্তিক রিপোর্ট ডেলিভারি (আইডি নম্বর সহ) */}
        <section className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 w-full two-tone-bar" />
          <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F7941D] to-[#C9480B] text-white flex items-center justify-center shadow-sm shrink-0">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">
                    {lang === 'bn'
                      ? 'বিভাগভিত্তিক রিপোর্ট ডেলিভারি (আইডি নম্বর সহ)'
                      : 'Department-wise Report Deliveries (with IDs)'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formattedSelectedDate} ·{' '}
                    <span className="font-bold text-[#F26722] tabular-nums">
                      {lang === 'bn'
                        ? `আজ ডেলিভারি: ${toBnDigits(departmentDeliveries.totalDelivered)}টি`
                        : `Delivered Today: ${departmentDeliveries.totalDelivered}`}
                    </span>{' '}
                    ·{' '}
                    <span className="font-semibold text-[#F26722] tabular-nums">
                      {lang === 'bn'
                        ? `মোট পেন্ডিং: ${toBnDigits(departmentDeliveries.totalPending)}টি`
                        : `Total Pending: ${departmentDeliveries.totalPending}`}
                    </span>
                  </p>
                </div>
              </div>

              {hasPermission('report_delivery') && (
                <button
                  type="button"
                  onClick={() => onNavigate('report_delivery')}
                  className="btn-3d-brand px-3 py-1.5 rounded-xl text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  {lang === 'bn' ? 'ডেলিভারি কাউন্টার →' : 'Delivery Counter →'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {departmentDeliveries.groups.map((dept) => {
                const Icon = DEPT_ICON_MAP[dept.key];
                const hasDelivered = dept.deliveries.length > 0;
                return (
                  <div
                    key={dept.key}
                    className={`rounded-2xl border p-3.5 flex flex-col justify-between transition-all ${
                      hasDelivered
                        ? 'border-[#F7941D]/70 bg-amber-50/30'
                        : 'border-orange-200/80 bg-slate-50/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-orange-100/80">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                              hasDelivered
                                ? 'bg-gradient-to-br from-[#F7941D] to-[#F26722] text-white'
                                : 'bg-orange-100/70 text-[#F26722]/70'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-900 truncate">{dept.label}</h3>
                            {dept.pendingCount > 0 && (
                              <p className="text-[11.5px] font-semibold text-[#F26722] tabular-nums">
                                {lang === 'bn'
                                  ? `পেন্ডিং: ${toBnDigits(dept.pendingCount)}`
                                  : `Pending: ${dept.pendingCount}`}
                              </p>
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-lg font-bold tabular-nums shrink-0 ${
                            hasDelivered ? 'text-[#F26722]' : 'text-slate-400'
                          }`}
                        >
                          {dept.deliveries.length}
                        </span>
                      </div>

                      {!hasDelivered ? (
                        <p className="text-xs text-slate-400 py-4 text-center">
                          {lang === 'bn' ? 'আজ কোনো ডেলিভারি হয়নি' : 'No deliveries today'}
                        </p>
                      ) : (
                        <div className="mt-2.5 space-y-2 max-h-48 overflow-y-auto pr-0.5">
                          {dept.deliveries.map((del) => {
                            const isWa = del.deliveryMethod === 'WhatsApp Delivery';
                            return (
                              <button
                                key={del.docId || del.deliveryId}
                                type="button"
                                onClick={() => handleOpenReport(del.reportId, 'report_delivery')}
                                className="w-full text-left rounded-xl bg-white border border-orange-200/80 hover:border-[#F26722] hover:bg-orange-50/50 px-2.5 py-2 transition-colors"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-xs font-bold text-[#7A2B06] truncate">
                                    {del.reportId}
                                  </span>
                                  <span className="text-[11.5px] font-semibold text-[#C9480B] shrink-0 tabular-nums inline-flex items-center gap-1">
                                    {isWa && <MessageCircle className="w-3 h-3" />}
                                    {formatDisplayTime12h(del.deliveryTime)}
                                  </span>
                                </div>
                                <p className="text-[11.5px] text-slate-600 truncate mt-0.5">
                                  {del.patientName} ·{' '}
                                  {isWa
                                    ? 'WhatsApp'
                                    : lang === 'bn'
                                      ? 'সরাসরি কাউন্টার'
                                      : 'Counter'}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 9. PANEL 4: আজকের দৈনিক আয় ও ওটি (OT) সারসংক্ষেপ */}
        {canSeeFinance && (
          <section className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
            <div className="h-1.5 w-full spectrum-bar" />
            <div className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shadow-sm shrink-0">
                    <Banknote className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold text-slate-900">
                      {lang === 'bn'
                        ? 'আজকের দৈনিক আয় ও ওটি (OT) সারসংক্ষেপ'
                        : "Today's Daily Accounts & OT Summary"}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {formattedSelectedDate} ·{' '}
                      <span className="font-bold text-[#F26722] tabular-nums">
                        {lang === 'bn'
                          ? `আজকের মোট নিট: ${formatBDT(dailyFinance.grandNet, lang)}`
                          : `Today Net Total: ${formatBDT(dailyFinance.grandNet, lang)}`}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
                {hasPermission('ultrasound_accounts') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('ultrasound_accounts')}
                    className="rounded-2xl border border-orange-200/80 bg-orange-50/35 hover:border-[#F26722] p-4 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#7A2B06] inline-flex items-center gap-1.5">
                        <Activity className="w-4 h-4 text-[#F26722]" />
                        {lang === 'bn' ? 'আল্ট্রাসনো (আজ)' : 'Ultrasound (Today)'}
                      </span>
                      <span className="text-xs font-bold bg-orange-100 text-[#F26722] px-2 py-0.5 rounded-md tabular-nums">
                        {dailyFinance.usQty} {lang === 'bn' ? 'টি' : 'pcs'}
                      </span>
                    </div>
                    <p className="text-xl font-bold text-[#5C1F05] tabular-nums mt-2.5">
                      {formatBDT(dailyFinance.usNet, lang)}
                    </p>
                    <p className="text-[11.5px] text-slate-600 tabular-nums mt-1">
                      {lang === 'bn'
                        ? `মূল: ${formatBDT(dailyFinance.usGross, lang)} · ছাড়: ${formatBDT(dailyFinance.usDiscount, lang)}`
                        : `Gross: ${formatBDT(dailyFinance.usGross, lang)} · Disc: ${formatBDT(dailyFinance.usDiscount, lang)}`}
                    </p>
                  </button>
                )}

                {hasPermission('ecg_accounts') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('ecg_accounts')}
                    className="rounded-2xl border border-orange-200/80 bg-orange-50/35 hover:border-[#F26722] p-4 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#7A2B06] inline-flex items-center gap-1.5">
                        <HeartPulse className="w-4 h-4 text-[#F7941D]" />
                        {lang === 'bn' ? 'ইসিজি (আজ)' : 'ECG (Today)'}
                      </span>
                      <span className="text-xs font-bold bg-orange-100 text-[#F26722] px-2 py-0.5 rounded-md tabular-nums">
                        {dailyFinance.ecgQty} {lang === 'bn' ? 'টি' : 'pcs'}
                      </span>
                    </div>
                    <p className="text-xl font-bold text-[#5C1F05] tabular-nums mt-2.5">
                      {formatBDT(dailyFinance.ecgNet, lang)}
                    </p>
                    <p className="text-[11.5px] text-slate-600 tabular-nums mt-1">
                      {lang === 'bn'
                        ? `মূল: ${formatBDT(dailyFinance.ecgGross, lang)} · ছাড়: ${formatBDT(dailyFinance.ecgDiscount, lang)}`
                        : `Gross: ${formatBDT(dailyFinance.ecgGross, lang)} · Disc: ${formatBDT(dailyFinance.ecgDiscount, lang)}`}
                    </p>
                  </button>
                )}

                {hasPermission('ot_management') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('ot_management')}
                    className="rounded-2xl border border-orange-200/80 bg-orange-50/35 hover:border-[#F26722] p-4 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#7A2B06] inline-flex items-center gap-1.5">
                        <Scissors className="w-4 h-4 text-[#F26722]" />
                        {lang === 'bn' ? 'ওটি (OT) আজ' : 'OT Cases (Today)'}
                      </span>
                      <span className="text-xs font-bold bg-orange-100 text-[#F26722] px-2 py-0.5 rounded-md tabular-nums">
                        {dailyFinance.otCount} {lang === 'bn' ? 'টি' : 'cases'}
                      </span>
                    </div>
                    <p className="text-xl font-bold text-[#5C1F05] tabular-nums mt-2.5">
                      {formatBDT(dailyFinance.otNet, lang)}
                    </p>
                    <p className="text-[11.5px] text-slate-600 tabular-nums mt-1">
                      {lang === 'bn'
                        ? `মূল: ${formatBDT(dailyFinance.otGross, lang)} · ছাড়: ${formatBDT(dailyFinance.otDiscount, lang)}`
                        : `Gross: ${formatBDT(dailyFinance.otGross, lang)} · Disc: ${formatBDT(dailyFinance.otDiscount, lang)}`}
                    </p>
                  </button>
                )}

                <div className="rounded-2xl bg-gradient-to-br from-[#5C1F05] via-[#F26722] to-[#F26722] text-white p-4 shadow-sm flex flex-col justify-between">
                  <span className="text-xs font-semibold text-[#FFE484]">
                    {lang === 'bn' ? 'আজকের সর্বমোট নিট আয়' : 'Daily Grand Net Total'}
                  </span>
                  <p className="text-2xl font-bold tabular-nums mt-2">
                    <AnimatedNumber value={dailyFinance.grandNet} formatter={(v) => formatBDT(v, lang)} />
                  </p>
                  <p className="text-[11.5px] text-[#FDE68A] tabular-nums mt-1">
                    {lang === 'bn'
                      ? `মূল: ${formatBDT(dailyFinance.grandGross, lang)} · ছাড়: ${formatBDT(dailyFinance.grandDiscount, lang)}`
                      : `Gross: ${formatBDT(dailyFinance.grandGross, lang)} · Disc: ${formatBDT(dailyFinance.grandDiscount, lang)}`}
                  </p>
                </div>
              </div>

              {hasPermission('ot_management') && dailyFinance.dayOt.length > 0 && (
                <div className="mt-4 overflow-x-auto rounded-xl border border-orange-200/70">
                  <table className="w-full text-left border-collapse min-w-[540px] text-xs">
                    <thead>
                      <tr className="bg-orange-50/80 border-b border-orange-200/80 text-[11.5px] font-bold text-[#7A2B06]">
                        <th className="py-2 px-3">{lang === 'bn' ? 'ওটি আইডি' : 'OT ID'}</th>
                        <th className="py-2 px-3">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                        <th className="py-2 px-3">{lang === 'bn' ? 'ওটি নাম' : 'Procedure'}</th>
                        <th className="py-2 px-3">{lang === 'bn' ? 'ডাক্তার' : 'Doctor'}</th>
                        <th className="py-2 px-3 text-right">{lang === 'bn' ? 'নিট টাকা' : 'Net Amount'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dailyFinance.dayOt.map((ot) => (
                        <tr key={ot.otRecordId} className="hover:bg-orange-50/40">
                          <td className="py-2 px-3 font-mono font-bold text-[#F26722]">{ot.otRecordId}</td>
                          <td className="py-2 px-3 font-semibold text-slate-900">{ot.patientName}</td>
                          <td className="py-2 px-3 text-slate-700">{ot.otName}</td>
                          <td className="py-2 px-3 text-slate-600">{ot.doctorName}</td>
                          <td className="py-2 px-3 text-right font-bold tabular-nums text-[#5C1F05]">
                            {formatBDT(ot.netAmount, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* 10. PANEL 5: আজকের রেফারেল ব্যবস্থাপনা */}
        <section className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
          <div className="h-1.5 w-full two-tone-bar" />
          <div className="p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#9A3406] to-[#F7941D] text-white flex items-center justify-center shadow-sm shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-base font-bold text-slate-900">
                    {lang === 'bn' ? 'আজকের রেফারেল ব্যবস্থাপনা' : "Today's Referral Management"}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {formattedSelectedDate} ·{' '}
                    <span className="font-bold text-[#F26722] tabular-nums">
                      {lang === 'bn'
                        ? `মোট রেফারেল: ${toBnDigits(dailyReferrals.total)}টি`
                        : `Total Referrals: ${dailyReferrals.total}`}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {hasPermission('rp_register') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('rp_register')}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-orange-50/60 hover:bg-orange-100 text-xs font-semibold text-[#F26722] transition-colors whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'আরপি রেজিস্টার' : 'RP Register'}
                  </button>
                )}
                {hasPermission('referrals') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('referrals')}
                    className="btn-3d-brand px-3 py-1.5 rounded-xl text-white text-xs font-bold whitespace-nowrap"
                  >
                    {lang === 'bn' ? 'রেফারেল পরিচালনা →' : 'Manage Referrals →'}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 mb-4">
              <div className="rounded-xl border border-orange-200/70 bg-orange-50/40 p-2.5">
                <p className="text-[11.5px] font-semibold text-slate-600 truncate">
                  {lang === 'bn' ? 'পিসি ডাক্তার' : 'PC Doctor'}
                </p>
                <p className="text-lg font-bold text-[#7A2B06] tabular-nums mt-0.5">
                  {dailyReferrals.sourceCounts['PC Doctor']}
                </p>
              </div>
              <div className="rounded-xl border border-orange-200/70 bg-orange-50/40 p-2.5">
                <p className="text-[11.5px] font-semibold text-slate-600 truncate">
                  {lang === 'bn' ? 'অভ্যন্তরীণ স্টাফ' : 'Internal Staff'}
                </p>
                <p className="text-lg font-bold text-[#7A2B06] tabular-nums mt-0.5">
                  {dailyReferrals.sourceCounts['Internal Staff']}
                </p>
              </div>
              <div className="rounded-xl border border-orange-200/70 bg-orange-50/40 p-2.5">
                <p className="text-[11.5px] font-semibold text-slate-600 truncate">
                  {lang === 'bn' ? 'মার্কেটিং' : 'Marketing'}
                </p>
                <p className="text-lg font-bold text-[#7A2B06] tabular-nums mt-0.5">
                  {dailyReferrals.sourceCounts['Marketing Personnel']}
                </p>
              </div>
              <div className="rounded-xl border border-orange-200/70 bg-orange-50/40 p-2.5">
                <p className="text-[11.5px] font-semibold text-slate-600 truncate">
                  {lang === 'bn' ? 'সরাসরি' : 'Direct'}
                </p>
                <p className="text-lg font-bold text-[#7A2B06] tabular-nums mt-0.5">
                  {dailyReferrals.sourceCounts['General/Direct']}
                </p>
              </div>
              <div className="rounded-xl border border-amber-300/70 bg-amber-50/45 p-2.5">
                <p className="text-[11.5px] font-semibold text-[#B45309] truncate">
                  {lang === 'bn' ? 'আরপি জমা হয়নি' : 'Not Submitted'}
                </p>
                <p className="text-lg font-bold text-[#B45309] tabular-nums mt-0.5">
                  {dailyReferrals.statusCounts['Not Submitted']}
                </p>
              </div>
              <div className="rounded-xl border border-[#F26722]/40 bg-orange-50/60 p-2.5">
                <p className="text-[11.5px] font-semibold text-[#9A3406] truncate">
                  {lang === 'bn' ? 'আরপি জমা হয়েছে' : 'RP Submitted'}
                </p>
                <p className="text-lg font-bold text-[#9A3406] tabular-nums mt-0.5">
                  {dailyReferrals.statusCounts.Submitted}
                </p>
              </div>
              <div className="rounded-xl border border-[#F26722]/60 bg-gradient-to-br from-[#F26722]/10 to-[#F7941D]/15 p-2.5">
                <p className="text-[11.5px] font-semibold text-[#7A2B06] truncate">
                  {lang === 'bn' ? 'যাচাইকৃত' : 'RP Verified'}
                </p>
                <p className="text-lg font-bold text-[#7A2B06] tabular-nums mt-0.5">
                  {dailyReferrals.statusCounts.Verified}
                </p>
              </div>
            </div>

            {dailyReferrals.rows.length === 0 ? (
              <div className="py-8 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-orange-50/30">
                <Share2 className="w-6 h-6 text-[#F26722]/60 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  {lang === 'bn'
                    ? `${formattedSelectedDate} তারিখে কোনো রেফারেল রেকর্ড নেই`
                    : `No referral records on ${formattedSelectedDate}`}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-orange-200/70">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-orange-50/80 border-b border-orange-200/80 text-[11.5px] font-bold text-[#7A2B06]">
                      <th className="py-2.5 px-3">{lang === 'bn' ? 'রেফারেল আইডি' : 'Referral ID'}</th>
                      <th className="py-2.5 px-3">{lang === 'bn' ? 'রোগী ও মোবাইল' : 'Patient & Mobile'}</th>
                      <th className="py-2.5 px-3">{lang === 'bn' ? 'রেফারেল ধরন ও ব্যক্তি' : 'Source & Person'}</th>
                      <th className="py-2.5 px-3">{lang === 'bn' ? 'পরীক্ষাসমূহ' : 'Diagnostic Tests'}</th>
                      <th className="py-2.5 px-3 text-right">{lang === 'bn' ? 'আরপি স্ট্যাটাস' : 'RP Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {dailyReferrals.rows.map(({ referral, sourcePerson, effectiveStatus }) => {
                      const tel = formatTelHref(referral.patientMobile);
                      return (
                        <tr key={referral.referralId} className="hover:bg-orange-50/40 transition-colors">
                          <td className="py-2.5 px-3 font-mono font-bold text-[#F26722] whitespace-nowrap">
                            {referral.referralId}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-slate-900">{referral.patientName}</p>
                            <div className="flex items-center gap-1.5 text-[11.5px] text-slate-500 tabular-nums">
                              <span>{referral.patientMobile}</span>
                              {tel && (
                                <a
                                  href={tel}
                                  title={lang === 'bn' ? 'কল করুন' : 'Call'}
                                  className="text-[#F26722] hover:text-[#F7941D]"
                                >
                                  <Phone className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[#9A3406]">
                              {lang === 'bn'
                                ? SOURCE_LABEL_BN[referral.referralSourceType]
                                : referral.referralSourceType}
                            </p>
                            <p className="text-[11.5px] text-slate-600">{sourcePerson}</p>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 max-w-xs truncate">
                            {referral.diagnosticTests || '-'}
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-md text-[11.5px] font-bold ${
                                effectiveStatus === 'Verified'
                                  ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white'
                                  : effectiveStatus === 'Submitted'
                                    ? 'bg-orange-100 text-[#F26722]'
                                    : 'bg-amber-100/80 text-[#7A2B06]'
                              }`}
                            >
                              {lang === 'bn'
                                ? RP_STATUS_LABEL_BN[effectiveStatus]
                                : effectiveStatus}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* 11. Monthly Summary & Recent Activities Split */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
            <div className="h-1.5 w-full two-tone-bar" />
            <div className="p-5">
              <h3 className="text-sm font-bold text-slate-900 mb-4">{t.dashboard.monthlySummary}</h3>

              <div className="space-y-3 mb-5 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-600 font-medium">
                      {lang === 'bn' ? 'মাসিক উপস্থিতির হার' : 'Monthly Attendance Rate'}
                    </span>
                    <span className="font-bold tabular-nums text-[#F26722]">{attendancePct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-orange-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#F7941D] to-[#F26722] transition-all"
                      style={{ width: `${Math.min(attendancePct, 100)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-slate-600 font-medium">
                      {lang === 'bn' ? 'রিপোর্ট ডেলিভারি সম্পন্ন' : 'Report Delivery Completion'}
                    </span>
                    <span className="font-bold tabular-nums text-[#C9480B]">{deliveryPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#F26722] to-[#F7941D] transition-all"
                      style={{ width: `${Math.min(deliveryPct, 100)}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-100 text-sm">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">{lang === 'bn' ? 'মোট বুকিং' : 'Monthly Booked'}</span>
                  <span className="font-bold tabular-nums text-[#7A2B06]">{stats.monthAppointments}</span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">{lang === 'bn' ? 'প্রকৃত উপস্থিত রোগী' : 'Actual Attendance'}</span>
                  <span className="font-bold tabular-nums text-[#F26722]">{stats.monthAttendance}</span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-600">{lang === 'bn' ? 'রিপোর্ট ডেলিভারি' : 'Reports Delivered'}</span>
                  <span className="font-bold tabular-nums text-[#C9480B]">{stats.monthDeliveries}</span>
                </div>
                {hasPermission('ultrasound_accounts') && (
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-600 inline-flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-[#F26722]" />
                      {lang === 'bn' ? 'আল্ট্রাসাউন্ড নিট' : 'Ultrasound Net'}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">{formatBDT(stats.monthUsNet, lang)}</span>
                  </div>
                )}
                {hasPermission('ecg_accounts') && (
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-600 inline-flex items-center gap-1.5">
                      <HeartPulse className="w-3.5 h-3.5 text-[#F7941D]" />
                      {lang === 'bn' ? 'ইসিজি নিট' : 'ECG Net'}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">{formatBDT(stats.monthEcgNet, lang)}</span>
                  </div>
                )}
                {hasPermission('ot_management') && (
                  <div className="py-2.5 flex items-center justify-between">
                    <span className="text-slate-600 inline-flex items-center gap-1.5">
                      <Scissors className="w-3.5 h-3.5 text-[#C9480B]" />
                      {lang === 'bn' ? 'ওটি (OT) নিট' : 'OT Net'}
                    </span>
                    <span className="font-bold tabular-nums text-slate-900">{formatBDT(stats.monthOtNet, lang)}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs">
            <div className="h-1.5 w-full spectrum-bar" />
            <div className="p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-bold text-slate-900">{t.dashboard.recentActivities}</h3>
                {hasPermission('audit_logs') && (
                  <button
                    type="button"
                    onClick={() => onNavigate('audit_logs')}
                    className="text-xs font-bold text-[#C9480B] hover:text-[#F7941D] hover:underline whitespace-nowrap"
                  >
                    {t.nav.audit_logs} →
                  </button>
                )}
              </div>

              {auditLogs.length > 0 ? (
                <div className="divide-y divide-slate-100">
                  {auditLogs.slice(0, 8).map((log) => (
                    <div key={log.logId} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {log.username} · <span className={actionTone(log.actionType)}>{log.actionType}</span> · {log.moduleName}
                        </p>
                        <p className="text-slate-500 truncate font-mono">ID: {log.recordId}</p>
                      </div>
                      <span className="text-slate-500 tabular-nums shrink-0">
                        {formatDisplayDate(log.date)} · {formatDisplayTime12h(log.time)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {appointments.slice(0, 5).map((apt) => (
                    <div key={apt.appointmentId} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {apt.patientName} — {apt.doctorName}
                        </p>
                        <p className="text-slate-500">
                          {getSerialTypeLabel(apt.serialType, lang)} {formatSerialCode(apt.serialNumber, apt.serialType)} · {apt.appointmentStatus} / {apt.attendanceStatus}
                        </p>
                      </div>
                      <span className="text-slate-500 tabular-nums">{formatDisplayDate(apt.date)}</span>
                    </div>
                  ))}
                  {appointments.length === 0 && (
                    <p className="py-6 text-sm text-slate-500 text-center">{t.common.noRecords}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 12. PRINT-ONLY A4 DAILY COUNTER SUMMARY */}
      <div className="hidden print:block">
        <PrintReportLayout
          title={lang === 'bn' ? 'দৈনিক কাউন্টার সারসংক্ষেপ প্রতিবেদন' : 'Daily Counter Summary Report'}
          subtitle={formattedSelectedDate}
          lang={lang}
          hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
          hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
          hospitalPhone={settings?.phone}
          preparedBy={actor.username}
          inChargeName={settings?.inChargeDefaultName}
          showInChargeSignature
          statementDate={selectedDate}
        >
          <div className="space-y-5 text-[11.5px] text-slate-900">
            {/* Print KPI Grid */}
            <div className="grid grid-cols-4 gap-2">
              <div className="border border-slate-300 p-2">
                <p className="text-[11.5px] text-slate-600">{lang === 'bn' ? 'মোট সিরিয়াল' : 'Appointments'}</p>
                <p className="text-sm font-bold tabular-nums">{stats.totalAppointments}</p>
              </div>
              <div className="border border-slate-300 p-2">
                <p className="text-[11.5px] text-slate-600">{lang === 'bn' ? 'রিপোর্ট জমা' : 'Report Entries'}</p>
                <p className="text-sm font-bold tabular-nums">{departmentEntries.total}</p>
              </div>
              <div className="border border-slate-300 p-2">
                <p className="text-[11.5px] text-slate-600">{lang === 'bn' ? 'আজ ডেলিভারি' : 'Delivered Today'}</p>
                <p className="text-sm font-bold tabular-nums">{departmentDeliveries.totalDelivered}</p>
              </div>
              <div className="border border-slate-300 p-2">
                <p className="text-[11.5px] text-slate-600">{lang === 'bn' ? 'রেফারেল' : 'Referrals'}</p>
                <p className="text-sm font-bold tabular-nums">{dailyReferrals.total}</p>
              </div>
            </div>

            {/* Active Notices */}
            {activeNotices.length > 0 && (
              <div>
                <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                  {lang === 'bn' ? 'জরুরি নোটিশ ও শিফট নির্দেশনা' : 'Urgent Notices & Handover'}
                </h3>
                <ul className="list-disc pl-5 space-y-1">
                  {activeNotices.map((n) => (
                    <li key={n.noticeId}>
                      <strong>[{n.priority}] {n.title}</strong>
                      {n.message ? ` — ${n.message}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Doctors Schedule */}
            <div>
              <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                {lang === 'bn' ? '১. আজকের ডাক্তার ও সিরিয়াল' : '1. Doctors & Serials'}
              </h3>
              <table className="w-full border-collapse border border-slate-300 text-left">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'ডাক্তার' : 'Doctor'}</th>
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'সময়' : 'Time'}</th>
                    <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'মোট' : 'Total'}</th>
                    <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'উপস্থিত' : 'Present'}</th>
                    <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'অপেক্ষায়' : 'Waiting'}</th>
                    <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'অনুপস্থিত' : 'Absent'}</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyDoctors.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="border border-slate-300 p-2 text-center text-slate-500">
                        {t.common.noRecords}
                      </td>
                    </tr>
                  ) : (
                    dailyDoctors.map(({ doctor, totalSerials, presentCount, waitingCount, absentCount }) => (
                      <tr key={doctor.doctorId}>
                        <td className="border border-slate-300 p-1.5 font-semibold">
                          {doctor.name}
                          <div className="text-[11.5px] font-normal text-slate-600">
                            {doctor.specialty} · {formatBDT(doctor.appointmentFee, lang)}
                            {hasSurgeryAvailable(doctor) ? (lang === 'bn' ? ' · সার্জারি' : ' · Surgery') : ''}
                          </div>
                        </td>
                        <td className="border border-slate-300 p-1.5 tabular-nums">
                          {formatDisplayTime12h(doctor.chamberStartTime)}–{formatDisplayTime12h(doctor.chamberEndTime)}
                        </td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{totalSerials}</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{presentCount}</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{waitingCount}</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{absentCount}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Department-wise Entries & Deliveries */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                  {lang === 'bn' ? '২. বিভাগভিত্তিক রিপোর্ট জমা' : '2. Report Entries by Department'}
                </h3>
                <table className="w-full border-collapse border border-slate-300 text-left">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'বিভাগ' : 'Department'}</th>
                      <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'সংখ্যা' : 'Qty'}</th>
                      <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'রিপোর্ট আইডি' : 'IDs'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {departmentEntries.groups.map((dept) => (
                      <tr key={dept.key}>
                        <td className="border border-slate-300 p-1.5 font-semibold">{dept.label}</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{dept.entries.length}</td>
                        <td className="border border-slate-300 p-1.5 font-mono text-[11.5px]">
                          {dept.entries.map((e) => e.reportId).join(', ') || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                  {lang === 'bn' ? '৩. বিভাগভিত্তিক রিপোর্ট ডেলিভারি' : '3. Report Deliveries by Department'}
                </h3>
                <table className="w-full border-collapse border border-slate-300 text-left">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'বিভাগ' : 'Department'}</th>
                      <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'সংখ্যা' : 'Qty'}</th>
                      <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'রিপোর্ট আইডি' : 'IDs'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {departmentDeliveries.groups.map((dept) => (
                      <tr key={dept.key}>
                        <td className="border border-slate-300 p-1.5 font-semibold">{dept.label}</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{dept.deliveries.length}</td>
                        <td className="border border-slate-300 p-1.5 font-mono text-[11.5px]">
                          {dept.deliveries.map((d) => d.reportId).join(', ') || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Overdue Pending Reports */}
            {overdueData.overdue.length > 0 && (
              <div>
                <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                  {lang === 'bn' ? '৪. বিলম্বিত (পুরনো) পেন্ডিং রিপোর্ট' : '4. Overdue Pending Reports'}
                </h3>
                <p className="font-mono text-[11.5px]">
                  {overdueData.overdue
                    .map((o) => `${o.delivery.reportId} (${o.delivery.patientName}, ${o.daysPending}d)`)
                    .join(' · ')}
                </p>
              </div>
            )}

            {/* Daily Financial Summary */}
            {canSeeFinance && (
              <div>
                <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                  {lang === 'bn' ? '৫. দৈনিক আয় ও ওটি (OT) সারসংক্ষেপ' : '5. Daily Accounts & OT Summary'}
                </h3>
                <table className="w-full border-collapse border border-slate-300 text-left">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'খাত' : 'Head'}</th>
                      <th className="border border-slate-300 p-1.5 text-center">{lang === 'bn' ? 'সংখ্যা' : 'Count'}</th>
                      <th className="border border-slate-300 p-1.5 text-right">{lang === 'bn' ? 'মূল টাকা' : 'Gross'}</th>
                      <th className="border border-slate-300 p-1.5 text-right">{lang === 'bn' ? 'ছাড়' : 'Discount'}</th>
                      <th className="border border-slate-300 p-1.5 text-right">{lang === 'bn' ? 'নিট টাকা' : 'Net'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hasPermission('ultrasound_accounts') && (
                      <tr>
                        <td className="border border-slate-300 p-1.5">Ultrasound</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{dailyFinance.usQty}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.usGross, lang)}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.usDiscount, lang)}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums font-bold">{formatBDT(dailyFinance.usNet, lang)}</td>
                      </tr>
                    )}
                    {hasPermission('ecg_accounts') && (
                      <tr>
                        <td className="border border-slate-300 p-1.5">ECG</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{dailyFinance.ecgQty}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.ecgGross, lang)}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.ecgDiscount, lang)}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums font-bold">{formatBDT(dailyFinance.ecgNet, lang)}</td>
                      </tr>
                    )}
                    {hasPermission('ot_management') && (
                      <tr>
                        <td className="border border-slate-300 p-1.5">OT</td>
                        <td className="border border-slate-300 p-1.5 text-center tabular-nums">{dailyFinance.otCount}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.otGross, lang)}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.otDiscount, lang)}</td>
                        <td className="border border-slate-300 p-1.5 text-right tabular-nums font-bold">{formatBDT(dailyFinance.otNet, lang)}</td>
                      </tr>
                    )}
                    <tr className="bg-slate-100 font-bold">
                      <td className="border border-slate-300 p-1.5" colSpan={2}>{lang === 'bn' ? 'সর্বমোট' : 'Grand Total'}</td>
                      <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.grandGross, lang)}</td>
                      <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.grandDiscount, lang)}</td>
                      <td className="border border-slate-300 p-1.5 text-right tabular-nums">{formatBDT(dailyFinance.grandNet, lang)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}

            {/* Referrals */}
            <div>
              <h3 className="font-bold border-b border-slate-400 pb-1 mb-2">
                {lang === 'bn' ? '৬. আজকের রেফারেল তালিকা' : '6. Daily Referrals'} ({dailyReferrals.total})
              </h3>
              <table className="w-full border-collapse border border-slate-300 text-left">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'আইডি' : 'ID'}</th>
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'ধরন ও ব্যক্তি' : 'Source & Person'}</th>
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'পরীক্ষাসমূহ' : 'Tests'}</th>
                    <th className="border border-slate-300 p-1.5">{lang === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyReferrals.rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="border border-slate-300 p-2 text-center text-slate-500">
                        {t.common.noRecords}
                      </td>
                    </tr>
                  ) : (
                    dailyReferrals.rows.map(({ referral, sourcePerson, effectiveStatus }) => (
                      <tr key={referral.referralId}>
                        <td className="border border-slate-300 p-1.5 font-mono">{referral.referralId}</td>
                        <td className="border border-slate-300 p-1.5">{referral.patientName} ({referral.patientMobile})</td>
                        <td className="border border-slate-300 p-1.5">
                          {lang === 'bn' ? SOURCE_LABEL_BN[referral.referralSourceType] : referral.referralSourceType} — {sourcePerson}
                        </td>
                        <td className="border border-slate-300 p-1.5">{referral.diagnosticTests || '-'}</td>
                        <td className="border border-slate-300 p-1.5">
                          {lang === 'bn' ? RP_STATUS_LABEL_BN[effectiveStatus] : effectiveStatus}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </PrintReportLayout>
      </div>
    </>
  );
}
