import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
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
import { useAuth } from './AuthContext';
import { createDemoSandboxStore, DemoSandboxStore } from '../data/demoSandbox';
import { mergeOfficialChamberDoctors, OFFICIAL_CHAMBER_DOCTORS } from '../data/chamberDoctors';
import { mergeOfficialTests, OFFICIAL_TEST_PRICES } from '../data/officialTestPrices';
import { fetchCollectionRecords } from '../services/firestoreService';

interface HospitalDataContextValue {
  loading: boolean;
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
  preselectedPatientId: string | null;
  setPreselectedPatientId: (patientId: string | null) => void;
  preselectedReportId: string | null;
  setPreselectedReportId: (reportId: string | null) => void;
  preselectedBooking: { doctorId?: string; date?: string } | null;
  setPreselectedBooking: (booking: { doctorId?: string; date?: string } | null) => void;
  refreshAll: () => Promise<void>;
  setDemoStore: React.Dispatch<React.SetStateAction<DemoSandboxStore>>;
}

const HospitalDataContext = createContext<HospitalDataContextValue | null>(null);

export function HospitalDataProvider({ children }: { children: ReactNode }) {
  const { authReady, userAccount, demoMode, hasPermission, isSuperAdmin } = useAuth();
  const [loading, setLoading] = useState(false);

  const [demoStore, setDemoStore] = useState<DemoSandboxStore>(() => createDemoSandboxStore());

  const [doctors, setDoctors] = useState<Doctor[]>(() => OFFICIAL_CHAMBER_DOCTORS);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [marketingPersons, setMarketingPersons] = useState<MarketingPerson[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [reportEntries, setReportEntries] = useState<ReportEntry[]>([]);
  const [reportDeliveries, setReportDeliveries] = useState<ReportDelivery[]>([]);
  const [phoneCalls, setPhoneCalls] = useState<PhoneCall[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [rpRecords, setRpRecords] = useState<RpRecord[]>([]);
  const [tests, setTests] = useState<DiagnosticTest[]>(() => OFFICIAL_TEST_PRICES);
  const [priceHistory, setPriceHistory] = useState<PriceHistory[]>([]);
  const [otRecords, setOtRecords] = useState<OtRecord[]>([]);
  const [ultrasoundAccounts, setUltrasoundAccounts] = useState<DailyModalityAccount[]>([]);
  const [ecgAccounts, setEcgAccounts] = useState<DailyModalityAccount[]>([]);
  const [monthlyClosures, setMonthlyClosures] = useState<MonthlyAccountClosure[]>([]);
  const [dailyNotices, setDailyNotices] = useState<DailyNotice[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [preselectedPatientId, setPreselectedPatientId] = useState<string | null>(null);
  const [preselectedReportId, setPreselectedReportId] = useState<string | null>(null);
  const [preselectedBooking, setPreselectedBooking] = useState<{ doctorId?: string; date?: string } | null>(null);

  const refreshAll = useCallback(async () => {
    if (demoMode || !authReady || !userAccount) return;

    setLoading(true);
    try {
      const canDoctors = isSuperAdmin || hasPermission('doctors') || hasPermission('appointments') || hasPermission('reports_center') || hasPermission('ot_management') || hasPermission('referrals');
      const canPatients = isSuperAdmin || hasPermission('patients') || hasPermission('appointments') || hasPermission('report_entry') || hasPermission('report_delivery') || hasPermission('referrals') || hasPermission('ot_management');
      const canAppointments = isSuperAdmin || hasPermission('appointments') || hasPermission('dashboard') || hasPermission('reports_center') || hasPermission('patients') || hasPermission('staff') || hasPermission('marketing') || hasPermission('referrals');
      const canReportEntry = isSuperAdmin || hasPermission('report_entry') || hasPermission('report_delivery') || hasPermission('dashboard') || hasPermission('reports_center') || hasPermission('patients') || hasPermission('staff');
      const canReportDelivery = isSuperAdmin || hasPermission('report_delivery') || hasPermission('report_entry') || hasPermission('dashboard') || hasPermission('reports_center') || hasPermission('patients') || hasPermission('staff');
      const canCalls = isSuperAdmin || hasPermission('phone_calls') || hasPermission('dashboard') || hasPermission('reports_center');
      const canReferrals = isSuperAdmin || hasPermission('referrals') || hasPermission('rp_register') || hasPermission('dashboard') || hasPermission('reports_center') || hasPermission('patients') || hasPermission('staff') || hasPermission('marketing');
      const canRp = isSuperAdmin || hasPermission('rp_register') || hasPermission('referrals') || hasPermission('reports_center');
      const canTests = true; // Active staff can view test catalog
      const canPriceHistory = isSuperAdmin || hasPermission('test_prices');
      const canOt = isSuperAdmin || hasPermission('ot_management') || hasPermission('dashboard') || hasPermission('reports_center');
      const canUs = isSuperAdmin || hasPermission('ultrasound_accounts') || hasPermission('dashboard') || hasPermission('reports_center');
      const canEcg = isSuperAdmin || hasPermission('ecg_accounts') || hasPermission('dashboard') || hasPermission('reports_center');
      const canClosures = isSuperAdmin || hasPermission('ultrasound_accounts') || hasPermission('ecg_accounts') || hasPermission('reports_center');
      const canAudit = isSuperAdmin || hasPermission('audit_logs');

      const tasks: Promise<void>[] = [];

      tasks.push(
        fetchCollectionRecords<StaffMember>('staff', 300).then((d) => setStaff(d.filter((x) => !x.isDeleted))),
        fetchCollectionRecords<MarketingPerson>('marketing_persons', 200).then((d) => setMarketingPersons(d.filter((x) => !x.isDeleted))),
        fetchCollectionRecords<DailyNotice>('daily_notices', 50).then((d) => setDailyNotices(d.filter((x) => !x.isDeleted)))
      );

      if (canDoctors) {
        tasks.push(
          fetchCollectionRecords<Doctor>('doctors', 250).then((d) =>
            setDoctors(mergeOfficialChamberDoctors(d))
          )
        );
      }
      if (canPatients) tasks.push(fetchCollectionRecords<Patient>('patients', 400).then((d) => setPatients(d.filter((x) => !x.isDeleted))));
      if (canAppointments) tasks.push(fetchCollectionRecords<Appointment>('appointments', 400).then((d) => setAppointments(d.filter((x) => !x.isDeleted))));
      if (canReportEntry) tasks.push(fetchCollectionRecords<ReportEntry>('report_entries', 400).then((d) => setReportEntries(d.filter((x) => !x.isDeleted))));
      if (canReportDelivery) tasks.push(fetchCollectionRecords<ReportDelivery>('report_deliveries', 400).then((d) => setReportDeliveries(d.filter((x) => !x.isDeleted))));
      if (canCalls) tasks.push(fetchCollectionRecords<PhoneCall>('phone_calls', 300).then((d) => setPhoneCalls(d.filter((x) => !x.isDeleted))));
      if (canReferrals) tasks.push(fetchCollectionRecords<Referral>('referrals', 400).then((d) => setReferrals(d.filter((x) => !x.isDeleted))));
      if (canRp) tasks.push(fetchCollectionRecords<RpRecord>('rp_records', 400).then((d) => setRpRecords(d.filter((x) => !x.isDeleted))));
      if (canTests) {
        tasks.push(
          fetchCollectionRecords<DiagnosticTest>('tests', 400).then((d) =>
            setTests(mergeOfficialTests(d))
          )
        );
      }
      if (canPriceHistory) tasks.push(fetchCollectionRecords<PriceHistory>('price_history', 300).then(setPriceHistory));
      if (canOt) tasks.push(fetchCollectionRecords<OtRecord>('ot_records', 300).then((d) => setOtRecords(d.filter((x) => !x.isDeleted))));
      if (canUs) tasks.push(fetchCollectionRecords<DailyModalityAccount>('ultrasound_accounts', 300).then((d) => setUltrasoundAccounts(d.filter((x) => !x.isDeleted))));
      if (canEcg) tasks.push(fetchCollectionRecords<DailyModalityAccount>('ecg_accounts', 300).then((d) => setEcgAccounts(d.filter((x) => !x.isDeleted))));
      if (canClosures) tasks.push(fetchCollectionRecords<MonthlyAccountClosure>('monthly_account_closures', 100).then(setMonthlyClosures));
      if (canAudit) tasks.push(fetchCollectionRecords<AuditLog>('audit_logs', 300).then(setAuditLogs));

      await Promise.allSettled(tasks);
    } finally {
      setLoading(false);
    }
  }, [demoMode, authReady, userAccount, isSuperAdmin, hasPermission]);

  useEffect(() => {
    if (authReady && userAccount && !demoMode) {
      refreshAll();
    }
  }, [authReady, userAccount, demoMode, refreshAll]);

  const value: HospitalDataContextValue = demoMode
    ? {
        loading: false,
        doctors: demoStore.doctors,
        staff: demoStore.staff,
        marketingPersons: demoStore.marketingPersons,
        patients: demoStore.patients,
        appointments: demoStore.appointments,
        reportEntries: demoStore.reportEntries,
        reportDeliveries: demoStore.reportDeliveries,
        phoneCalls: demoStore.phoneCalls,
        referrals: demoStore.referrals,
        rpRecords: demoStore.rpRecords,
        tests: demoStore.tests,
        priceHistory: demoStore.priceHistory,
        otRecords: demoStore.otRecords,
        ultrasoundAccounts: demoStore.ultrasoundAccounts,
        ecgAccounts: demoStore.ecgAccounts,
        monthlyClosures: demoStore.monthlyClosures,
        dailyNotices: demoStore.dailyNotices,
        auditLogs: demoStore.auditLogs,
        preselectedPatientId,
        setPreselectedPatientId,
        preselectedReportId,
        setPreselectedReportId,
        preselectedBooking,
        setPreselectedBooking,
        refreshAll: async () => undefined,
        setDemoStore,
      }
    : {
        loading,
        doctors,
        staff,
        marketingPersons,
        patients,
        appointments,
        reportEntries,
        reportDeliveries,
        phoneCalls,
        referrals,
        rpRecords,
        tests,
        priceHistory,
        otRecords,
        ultrasoundAccounts,
        ecgAccounts,
        monthlyClosures,
        dailyNotices,
        auditLogs,
        preselectedPatientId,
        setPreselectedPatientId,
        preselectedReportId,
        setPreselectedReportId,
        preselectedBooking,
        setPreselectedBooking,
        refreshAll,
        setDemoStore,
      };

  return (
    <HospitalDataContext.Provider value={value}>
      {children}
    </HospitalDataContext.Provider>
  );
}

export function useHospitalData(): HospitalDataContextValue {
  const ctx = useContext(HospitalDataContext);
  if (!ctx) throw new Error('useHospitalData must be used inside HospitalDataProvider');
  return ctx;
}
