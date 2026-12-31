export type Language = 'bn' | 'en';

export type UserRole = 'super_admin' | 'user_1' | 'user_2' | 'user_3' | 'custom';

export type ModuleKey =
  | 'dashboard'
  | 'doctors'
  | 'staff'
  | 'marketing'
  | 'patients'
  | 'appointments'
  | 'report_entry'
  | 'report_delivery'
  | 'phone_calls'
  | 'referrals'
  | 'rp_register'
  | 'test_prices'
  | 'ot_management'
  | 'ultrasound_accounts'
  | 'ecg_accounts'
  | 'reports_center'
  | 'users'
  | 'permissions'
  | 'audit_logs'
  | 'settings';

export type PageKey = ModuleKey | 'important_links' | 'serial_summary' | 'fm_hotel' | 'fm_restaurant' | 'fm_convention';

export type ModulePermissionsMap = Record<ModuleKey, boolean>;

export const ALL_MODULES: ModuleKey[] = [
  'dashboard',
  'doctors',
  'staff',
  'marketing',
  'patients',
  'appointments',
  'report_entry',
  'report_delivery',
  'phone_calls',
  'referrals',
  'rp_register',
  'test_prices',
  'ot_management',
  'ultrasound_accounts',
  'ecg_accounts',
  'reports_center',
  'users',
  'permissions',
  'audit_logs',
  'settings',
];

export const ROLE_PERMISSION_PRESETS: Record<UserRole, ModulePermissionsMap> = {
  super_admin: {
    dashboard: true,
    doctors: true,
    staff: true,
    marketing: true,
    patients: true,
    appointments: true,
    report_entry: true,
    report_delivery: true,
    phone_calls: true,
    referrals: true,
    rp_register: true,
    test_prices: true,
    ot_management: true,
    ultrasound_accounts: true,
    ecg_accounts: true,
    reports_center: true,
    users: true,
    permissions: true,
    audit_logs: true,
    settings: true,
  },
  user_1: {
    dashboard: true,
    doctors: true,
    staff: true,
    marketing: true,
    patients: true,
    appointments: true,
    report_entry: true,
    report_delivery: true,
    phone_calls: true,
    referrals: true,
    rp_register: true,
    test_prices: true,
    ot_management: true,
    ultrasound_accounts: true,
    ecg_accounts: true,
    reports_center: true,
    users: false,
    permissions: false,
    audit_logs: false,
    settings: false,
  },
  user_2: {
    dashboard: true,
    doctors: true,
    staff: true,
    marketing: true,
    patients: true,
    appointments: true,
    report_entry: true,
    report_delivery: true,
    phone_calls: true,
    referrals: true,
    rp_register: true,
    test_prices: true,
    ot_management: true,
    ultrasound_accounts: true,
    ecg_accounts: true,
    reports_center: true,
    users: false,
    permissions: false,
    audit_logs: false,
    settings: false,
  },
  user_3: {
    dashboard: true,
    doctors: true,
    staff: true,
    marketing: true,
    patients: true,
    appointments: true,
    report_entry: true,
    report_delivery: true,
    phone_calls: true,
    referrals: true,
    rp_register: true,
    test_prices: true,
    ot_management: true,
    ultrasound_accounts: true,
    ecg_accounts: true,
    reports_center: true,
    users: false,
    permissions: false,
    audit_logs: false,
    settings: false,
  },
  custom: {
    dashboard: true,
    doctors: false,
    staff: false,
    marketing: false,
    patients: false,
    appointments: false,
    report_entry: false,
    report_delivery: false,
    phone_calls: false,
    referrals: false,
    rp_register: false,
    test_prices: false,
    ot_management: false,
    ultrasound_accounts: false,
    ecg_accounts: false,
    reports_center: false,
    users: false,
    permissions: false,
    audit_logs: false,
    settings: false,
  },
};

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  SHORT_ID_MAX: 64,
  NAME_MAX: 120,
  USERNAME_MAX: 80,
  EMAIL_MAX: 160,
  MOBILE_MAX: 20,
  ADDRESS_MAX: 250,
  NOTES_MAX: 500,
  DETAILS_MAX: 1000,
  TESTS_MAX: 300,
  AUDIT_VALUE_MAX: 4000,
} as const;

export type ActiveStatus = 'Active' | 'Inactive';
export type Gender = 'Male' | 'Female' | 'Other';
export type ReferralSource = 'PC Doctor' | 'Internal Staff' | 'Marketing Personnel' | 'General/Direct';
export type AppointmentStatus = 'Booked' | 'Confirmed' | 'Cancelled' | 'Completed';
export type AttendanceStatus = 'Waiting' | 'Present' | 'Absent';
export type SerialType = 'Consultation' | 'ReportShow';
export type ReportCategory =
  | 'Lab'
  | 'Blood'
  | 'X-Ray'
  | 'ECG'
  | 'Ultrasound'
  | 'Echo'
  | 'CT Scan'
  | 'OPG'
  | 'Hospital'
  | 'Other';

export type HospitalDepartmentKey =
  | 'Lab'
  | 'X-Ray'
  | 'ECG'
  | 'Ultrasound'
  | 'Echo'
  | 'CT Scan'
  | 'OPG'
  | 'Hospital';

export const HOSPITAL_DEPARTMENTS: {
  key: HospitalDepartmentKey;
  nameBn: string;
  nameEn: string;
}[] = [
  { key: 'Lab', nameBn: 'ল্যাব', nameEn: 'Lab' },
  { key: 'X-Ray', nameBn: 'এক্সরে', nameEn: 'X-Ray' },
  { key: 'ECG', nameBn: 'ইসিজি', nameEn: 'ECG' },
  { key: 'Ultrasound', nameBn: 'আল্ট্রাসনো', nameEn: 'Ultrasound' },
  { key: 'Echo', nameBn: 'ইকো কার্ডিওগ্রাম', nameEn: 'Echocardiogram' },
  { key: 'CT Scan', nameBn: 'সিটি স্ক্যান', nameEn: 'CT Scan' },
  { key: 'OPG', nameBn: 'ওপিজি', nameEn: 'OPG' },
  { key: 'Hospital', nameBn: 'হাসপাতাল', nameEn: 'Hospital' },
];

export const REPORT_CATEGORY_OPTIONS: ReportCategory[] = [
  'Lab',
  'X-Ray',
  'ECG',
  'Ultrasound',
  'Echo',
  'CT Scan',
  'OPG',
  'Hospital',
  'Blood',
  'Other',
];

export function normalizeToDepartment(cat: string): HospitalDepartmentKey | 'Other' {
  if (cat === 'Lab' || cat === 'Blood') return 'Lab';
  if (cat === 'X-Ray') return 'X-Ray';
  if (cat === 'ECG') return 'ECG';
  if (cat === 'Ultrasound') return 'Ultrasound';
  if (cat === 'Echo') return 'Echo';
  if (cat === 'CT Scan') return 'CT Scan';
  if (cat === 'OPG') return 'OPG';
  if (cat === 'Hospital') return 'Hospital';
  return 'Other';
}

export function getReportCategoryLabel(cat: string, lang: Language): string {
  const dept = HOSPITAL_DEPARTMENTS.find((d) => d.key === cat);
  if (dept) return lang === 'bn' ? dept.nameBn : dept.nameEn;
  if (cat === 'Blood') return lang === 'bn' ? 'ল্যাব (Blood)' : 'Lab (Blood)';
  if (cat === 'Other') return lang === 'bn' ? 'অন্যান্য' : 'Other';
  return cat;
}

export function getReferralSourceLabel(source: string, lang: Language): string {
  switch (source) {
    case 'PC Doctor':
      return lang === 'bn' ? 'PC Doctor / Staff (পিসি ডাক্তার / স্টাফ)' : 'PC Doctor / Staff';
    case 'Internal Staff':
      return lang === 'bn' ? 'Internal Staff / PC Doctor (স্টাফ / পিসি ডাক্তার)' : 'Internal Staff / PC Doctor';
    case 'Marketing Personnel':
      return lang === 'bn' ? 'Marketing Personnel / PC Doctor (মার্কেটিং / পিসি ডাক্তার)' : 'Marketing Personnel / PC Doctor';
    case 'General/Direct':
      return lang === 'bn' ? 'General / Direct (সাধারণ)' : 'General / Direct';
    default:
      return source;
  }
}

export function getReportDocKey(record: { docId?: string; reportId: string }): string {
  return record.docId || record.reportId;
}

export const CLINICAL_DEPARTMENT_GROUP_LABEL = 'চিকিৎসা ও কনসালটেশন বিভাগ (Clinical / OPD & IPD)';

export const CLINICAL_DEPARTMENTS = [
  'মেডিসিন বিভাগ (Medicine)',
  'সার্জারি / জেনারেল সার্জারি (General Surgery)',
  'গাইনী ও প্রসূতি বিভাগ (Gynecology & Obstetrics)',
  'শিশু বিভাগ (Pediatrics / Child Specialist)',
  'অর্থোপেডিকস / হাড় ও জোড়া (Orthopedics)',
  'হৃদরোগ বিভাগ (Cardiology)',
  'নাক-কান-গলা বিভাগ (ENT)',
  'চক্ষু বিভাগ (Ophthalmology / Eye)',
  'চর্ম ও যৌনরোগ বিভাগ (Dermatology & VD)',
  'নিউরোলজি ও নিউরোসার্জারি (Neurology / Neurosurgery)',
  'ইউরোলজি (Urology)',
  'গ্যাস্ট্রোএন্টারোলজি (Gastroenterology)',
  'বক্ষব্যাধি / রেসপিরেটরি মেডিসিন (Pulmonology)',
  'ডায়াবেটিস ও হরমোন (Endocrinology / Diabetology)',
] as const;

export type ClinicalDepartment = (typeof CLINICAL_DEPARTMENTS)[number];

const CLINICAL_DEPT_KEYWORDS: { dept: ClinicalDepartment; terms: string[] }[] = [
  { dept: 'গাইনী ও প্রসূতি বিভাগ (Gynecology & Obstetrics)', terms: ['gynec', 'gynaec', 'obs', 'গাইনী', 'প্রসূতি'] },
  { dept: 'শিশু বিভাগ (Pediatrics / Child Specialist)', terms: ['pediatric', 'paediatric', 'child', 'neonat', 'শিশু'] },
  { dept: 'অর্থোপেডিকস / হাড় ও জোড়া (Orthopedics)', terms: ['orthoped', 'orthopaed', 'ortho', 'spine', 'অর্থোপেডিক', 'হাড়'] },
  { dept: 'হৃদরোগ বিভাগ (Cardiology)', terms: ['cardiolog', 'cardiac', 'হৃদরোগ'] },
  { dept: 'নাক-কান-গলা বিভাগ (ENT)', terms: ['ent', 'otolaryng', 'নাক', 'কান', 'গলা'] },
  { dept: 'চক্ষু বিভাগ (Ophthalmology / Eye)', terms: ['ophthalm', 'eye', 'চক্ষু'] },
  { dept: 'চর্ম ও যৌনরোগ বিভাগ (Dermatology & VD)', terms: ['dermat', 'skin', 'vd', 'venere', 'চর্ম', 'যৌন'] },
  { dept: 'নিউরোলজি ও নিউরোসার্জারি (Neurology / Neurosurgery)', terms: ['neurol', 'neurosurg', 'নিউরোলজি', 'নিউরোসার্জারি'] },
  { dept: 'ইউরোলজি (Urology)', terms: ['urolog', 'ইউরোলজি'] },
  { dept: 'গ্যাস্ট্রোএন্টারোলজি (Gastroenterology)', terms: ['gastro', 'hepat', 'গ্যাস্ট্রো'] },
  { dept: 'বক্ষব্যাধি / রেসপিরেটরি মেডিসিন (Pulmonology)', terms: ['pulmon', 'respirat', 'chest', 'বক্ষব্যাধি'] },
  { dept: 'ডায়াবেটিস ও হরমোন (Endocrinology / Diabetology)', terms: ['endocrin', 'diabet', 'hormon', 'ডায়াবেটিস', 'ডায়াবেটিস', 'হরমোন'] },
  { dept: 'সার্জারি / জেনারেল সার্জারি (General Surgery)', terms: ['surgery', 'surgeon', 'surgical', 'সার্জারি'] },
  { dept: 'মেডিসিন বিভাগ (Medicine)', terms: ['medicine', 'internal med', 'মেডিসিন'] },
];

export function normalizeClinicalDepartment(specialty?: string): string {
  const raw = (specialty || '').trim();
  if (!raw) return '';
  if ((CLINICAL_DEPARTMENTS as readonly string[]).includes(raw)) return raw;
  const lower = raw.toLowerCase();
  for (const entry of CLINICAL_DEPT_KEYWORDS) {
    if (entry.terms.some((term) => (term === 'ent' ? /\bent\b/.test(lower) : term === 'vd' ? /\bvd\b/.test(lower) : lower.includes(term)))) {
      return entry.dept;
    }
  }
  return raw;
}

export function matchesClinicalDepartment(specialty: string | undefined, selectedDept: string): boolean {
  const raw = (specialty || '').trim();
  if (!raw || !selectedDept) return false;
  if (raw === selectedDept) return true;
  if (normalizeClinicalDepartment(raw) === selectedDept) return true;
  const lower = raw.toLowerCase();
  const entry = CLINICAL_DEPT_KEYWORDS.find((e) => e.dept === selectedDept);
  if (!entry) return false;
  return entry.terms.some((term) => (term === 'ent' ? /\bent\b/.test(lower) : term === 'vd' ? /\bvd\b/.test(lower) : lower.includes(term)));
}

export type ReportEntryStatus = 'Received' | 'Pending' | 'Delivered' | 'Cancelled';
export type DeliveryMethod = 'Direct Counter Delivery' | 'WhatsApp Delivery';
export type DeliveryStatus = 'Pending' | 'Delivered' | 'Cancelled';
export type WhatsappConfirmStatus = 'Not Applicable' | 'Pending External Confirmation' | 'Confirmed by Staff';
export type CallStatus = 'Open' | 'Pending Follow-Up' | 'Resolved' | 'Closed';
export type RpStatus = 'Not Submitted' | 'Submitted' | 'Verified' | 'Cancelled';
export type AuditActionType = 'Create' | 'Edit' | 'Archive' | 'Approve' | 'Finalize' | 'Reopen' | 'Export' | 'Login' | 'Logout';

export interface UserAccount {
  uid: string;
  username: string;
  fullName: string;
  email: string;
  role: UserRole;
  roleLabel: string;
  staffId: string;
  inviteId: string;
  status: ActiveStatus;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuthorizedEmail {
  id?: string;
  email: string;
  fullName: string;
  username: string;
  role: UserRole;
  roleLabel: string;
  staffId: string;
  modules: ModulePermissionsMap;
  status: 'Pending' | 'Claimed' | 'Revoked';
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPermission {
  uid: string;
  role: UserRole;
  inviteId: string;
  modules: ModulePermissionsMap;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Doctor {
  doctorId: string;
  name: string;
  specialty: string;
  degree: string;
  designation: string;
  mobile: string;
  chamberDays: string[];
  extraChamberDates?: string[];
  unavailableDates?: string[];
  chamberStartTime: string;
  chamberEndTime: string;
  appointmentFee: number;
  status: ActiveStatus;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMember {
  staffId: string;
  staffNumber: number;
  name: string;
  mobile: string;
  address: string;
  designation: string;
  joiningDate: string;
  status: ActiveStatus;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MarketingPerson {
  marketingId: string;
  name: string;
  mobile: string;
  address: string;
  joiningDate: string;
  status: ActiveStatus;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Patient {
  patientId: string;
  name: string;
  age: string;
  gender: Gender;
  mobile: string;
  address: string;
  registrationDate: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Appointment {
  docId?: string;
  appointmentId: string;
  date: string;
  serialNumber: number;
  serialType?: SerialType;
  doctorId: string;
  doctorName: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  patientAddress: string;
  pcDoctorName: string;
  staffId: string;
  staffName: string;
  marketingId: string;
  marketingPersonName: string;
  referralSource: ReferralSource;
  appointmentFee: number;
  appointmentStatus: AppointmentStatus;
  attendanceStatus: AttendanceStatus;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export function normalizeSerialType(type?: string): SerialType {
  return type === 'ReportShow' ? 'ReportShow' : 'Consultation';
}

export function getSerialTypeLabel(type: string | undefined, lang: Language): string {
  const norm = normalizeSerialType(type);
  if (norm === 'ReportShow') {
    return lang === 'bn' ? 'রিপোর্ট দেখানো' : 'Report Show';
  }
  return lang === 'bn' ? 'রোগী দেখানো' : 'Consultation';
}

export function formatSerialCode(serialNumber: number, type?: string): string {
  return normalizeSerialType(type) === 'ReportShow' ? `R-${serialNumber}` : `#${serialNumber}`;
}

export function getAppointmentDocId(
  apt: Pick<Appointment, 'docId' | 'date' | 'doctorId' | 'serialNumber' | 'serialType'>
): string {
  if (apt.docId) return apt.docId;
  const prefix = normalizeSerialType(apt.serialType) === 'ReportShow' ? 'R' : 'S';
  return `${apt.date}_${apt.doctorId}_${prefix}${apt.serialNumber}`;
}

export interface Referral {
  referralId: string;
  date: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  doctorName: string;
  pcDoctorName: string;
  staffId: string;
  staffName: string;
  marketingId: string;
  marketingPersonName: string;
  referralSourceType: ReferralSource;
  diagnosticTests: string;
  relatedAppointmentId: string;
  notes: string;
  submissionStatus: RpStatus;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RpRecord {
  rpId: string;
  referralId: string;
  date: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  referralSourceType: ReferralSource;
  sourcePersonName: string;
  diagnosticTests: string;
  rpStatus: RpStatus;
  submittedBy: string;
  verifiedBy: string;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportEntry {
  docId?: string;
  entryId: string;
  date: string;
  reportId: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  reportCategory: ReportCategory;
  reportType: string;
  receivedBy: string;
  deliveredBy: string;
  currentStatus: ReportEntryStatus;
  remarks: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReportDelivery {
  docId?: string;
  deliveryId: string;
  deliveryDate: string;
  deliveryTime: string;
  reportId: string;
  patientId: string;
  patientName: string;
  patientMobile: string;
  reportCategory: ReportCategory;
  reportType: string;
  receivedBy: string;
  deliveredBy: string;
  deliveryMethod: DeliveryMethod;
  whatsappRecipient: string;
  whatsappConfirmationStatus: WhatsappConfirmStatus;
  deliveryStatus: DeliveryStatus;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PhoneCall {
  callId: string;
  date: string;
  time: string;
  callerName: string;
  mobile: string;
  subject: string;
  doctorName: string;
  reportId: string;
  handledBy: string;
  details: string;
  followUpRequired: boolean;
  followUpDate: string;
  callStatus: CallStatus;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiagnosticTest {
  testId: string;
  testName: string;
  category: ReportCategory;
  standardPrice: number;
  discountAllowance: number;
  effectiveDate: string;
  status: ActiveStatus;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PriceHistory {
  historyId: string;
  testId: string;
  testName: string;
  category: string;
  previousPrice: number;
  newPrice: number;
  previousDiscountAllowance: number;
  newDiscountAllowance: number;
  effectiveDate: string;
  changedBy: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OtRecord {
  otRecordId: string;
  date: string;
  patientId: string;
  patientName: string;
  otName: string;
  doctorId: string;
  doctorName: string;
  originalPrice: number;
  discount: number;
  netAmount: number;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DailyModalityAccount {
  entryId: string;
  date: string;
  year: number;
  month: number;
  closureDocId: string;
  quantity: number;
  originalAmount: number;
  discount: number;
  netTotal: number;
  notes: string;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MonthlyAccountClosure {
  closureId: string;
  accountType: 'ultrasound' | 'ecg';
  year: number;
  month: number;
  status: 'open' | 'locked';
  preparedBy: string;
  inChargeName: string;
  approvedBy: string;
  approvedDate: string;
  totalQuantity: number;
  totalOriginalAmount: number;
  totalDiscount: number;
  totalNetAmount: number;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  logId: string;
  actorUid: string;
  username: string;
  actionType: AuditActionType;
  moduleName: string;
  recordId: string;
  previousValue: string;
  newValue: string;
  date: string;
  time: string;
  createdAt?: unknown;
}

export interface HospitalSettings {
  hospitalNameEn: string;
  hospitalNameBn: string;
  softwareTitleEn: string;
  softwareTitleBn: string;
  addressEn: string;
  addressBn: string;
  phone: string;
  defaultLanguage: Language;
  inChargeDefaultName: string;
  whatsappIntegrationNote: string;
  lastBackupExportAt: string;
  lastBackupExportBy: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DailyNoticePriority = 'Urgent' | 'Normal';
export type DailyNoticeShift = 'Morning' | 'Evening' | 'All Day';

export interface DailyNotice {
  docId?: string;
  noticeId: string;
  date: string;
  priority: DailyNoticePriority;
  title: string;
  message: string;
  shift: DailyNoticeShift;
  authorName: string;
  isActive: boolean;
  isDeleted: boolean;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

