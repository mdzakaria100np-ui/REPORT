import {
  Appointment,
  AuditLog,
  DailyModalityAccount,
  DailyNotice,
  DiagnosticTest,
  Doctor,
  MarketingPerson,
  MonthlyAccountClosure,
  OtRecord,
  Patient,
  PhoneCall,
  PriceHistory,
  Referral,
  ReportDelivery,
  ReportEntry,
  RpRecord,
  StaffMember,
} from '../types/hospital';
import { OFFICIAL_CHAMBER_DOCTORS } from './chamberDoctors';
import { OFFICIAL_TEST_PRICES } from './officialTestPrices';

export interface DemoSandboxStore {
  doctors: Doctor[];
  staff: StaffMember[];
  marketingPersons: MarketingPerson[];
  patients: Patient[];
  appointments: Appointment[];
  reportEntries: ReportEntry[];
  reportDeliveries: ReportDelivery[];
  phoneCalls: PhoneCall[];
  referrals: Referral[];
  rpRecords: RpRecord[];
  tests: DiagnosticTest[];
  priceHistory: PriceHistory[];
  otRecords: OtRecord[];
  ultrasoundAccounts: DailyModalityAccount[];
  ecgAccounts: DailyModalityAccount[];
  monthlyClosures: MonthlyAccountClosure[];
  dailyNotices: DailyNotice[];
  auditLogs: AuditLog[];
}

/**
 * Clean production baseline store — all demo names, addresses, phones,
 * and sample transactional records have been cleared for live deployment.
 * Only verified official LB Hospital chamber doctors and test prices remain.
 */
export function createDemoSandboxStore(): DemoSandboxStore {
  return {
    doctors: [...OFFICIAL_CHAMBER_DOCTORS],
    staff: [],
    marketingPersons: [],
    patients: [],
    appointments: [],
    reportEntries: [],
    reportDeliveries: [],
    phoneCalls: [],
    referrals: [],
    rpRecords: [],
    tests: [...OFFICIAL_TEST_PRICES],
    priceHistory: [],
    otRecords: [],
    ultrasoundAccounts: [],
    ecgAccounts: [],
    monthlyClosures: [],
    dailyNotices: [],
    auditLogs: [],
  };
}
