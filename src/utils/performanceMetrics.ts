import {
  Appointment,
  MarketingPerson,
  Referral,
  ReportDelivery,
  ReportEntry,
  StaffMember,
} from '../types/hospital';

export type PeriodMode = 'MONTH' | 'DAY' | 'ALL';

export function matchesPeriod(
  dateStr: string,
  mode: PeriodMode,
  dayFilter: string,
  monthFilter: string
): boolean {
  if (!dateStr) return false;
  if (mode === 'DAY') return dayFilter ? dateStr === dayFilter : true;
  if (mode === 'MONTH') return monthFilter ? dateStr.startsWith(monthFilter) : true;
  return true;
}

export function normalizeNameKey(name: string): string {
  return (name || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function getPatientIdentityKey(patientId: string, name: string, mobile: string): string {
  if (patientId && patientId.trim()) return `ID:${patientId.trim()}`;
  return `NM:${normalizeNameKey(name)}|${(mobile || '').replace(/\s+/g, '')}`;
}

export interface DeduplicatedReferralsResult {
  uniqueReferrals: Referral[];
  duplicateCount: number;
  linkedAppointmentIds: Set<string>;
}

/**
 * Prevents duplicate referral counting:
 * 1. Excludes soft-deleted and Cancelled referrals.
 * 2. Deduplicates by referralId.
 * 3. Ensures at most ONE active referral is counted per relatedAppointmentId.
 * 4. Guards against accidental identical duplicate entries on the same date + patient + source + referrer.
 */
export function deduplicateReferrals(referrals: Referral[]): DeduplicatedReferralsResult {
  const seenIds = new Set<string>();
  const seenAptIds = new Set<string>();
  const seenComposite = new Set<string>();
  const uniqueReferrals: Referral[] = [];
  let duplicateCount = 0;

  for (const r of referrals) {
    if (r.isDeleted || r.submissionStatus === 'Cancelled') continue;

    if (seenIds.has(r.referralId)) {
      duplicateCount++;
      continue;
    }
    seenIds.add(r.referralId);

    const aptId = (r.relatedAppointmentId || '').trim();
    if (aptId) {
      if (seenAptIds.has(aptId)) {
        duplicateCount++;
        continue;
      }
      seenAptIds.add(aptId);
    }

    const sourceKey =
      r.referralSourceType === 'PC Doctor'
        ? normalizeNameKey(r.pcDoctorName)
        : r.referralSourceType === 'Internal Staff'
        ? r.staffId || normalizeNameKey(r.staffName)
        : r.referralSourceType === 'Marketing Personnel'
        ? r.marketingId || normalizeNameKey(r.marketingPersonName)
        : 'direct';

    const compositeKey = `${r.date}|${getPatientIdentityKey(r.patientId, r.patientName, r.patientMobile)}|${r.referralSourceType}|${sourceKey}|${normalizeNameKey(r.diagnosticTests)}`;
    if (seenComposite.has(compositeKey)) {
      duplicateCount++;
      continue;
    }
    seenComposite.add(compositeKey);

    uniqueReferrals.push(r);
  }

  return {
    uniqueReferrals,
    duplicateCount,
    linkedAppointmentIds: seenAptIds,
  };
}

export interface StaffPerformanceRow {
  staff: StaffMember;
  bookedAppointments: number;
  actualPresentPatients: number;
  absentPatients: number;
  appointmentFees: number;
  referrals: number;
  rpNotSubmitted: number;
  rpSubmitted: number;
  rpVerified: number;
  uniquePatientsServed: number;
  reportsReceived: number;
  reportsDelivered: number;
}

export function computeStaffPerformance(params: {
  staffList: StaffMember[];
  appointments: Appointment[];
  referrals: Referral[];
  reportEntries: ReportEntry[];
  reportDeliveries: ReportDelivery[];
  mode: PeriodMode;
  dayFilter: string;
  monthFilter: string;
}): StaffPerformanceRow[] {
  const { staffList, appointments, referrals, reportEntries, reportDeliveries, mode, dayFilter, monthFilter } = params;
  const { uniqueReferrals } = deduplicateReferrals(referrals);

  const patientSets = new Map<string, Set<string>>();
  const map = new Map<string, StaffPerformanceRow>();

  for (const s of staffList) {
    patientSets.set(s.staffId, new Set<string>());
    map.set(s.staffId, {
      staff: s,
      bookedAppointments: 0,
      actualPresentPatients: 0,
      absentPatients: 0,
      appointmentFees: 0,
      referrals: 0,
      rpNotSubmitted: 0,
      rpSubmitted: 0,
      rpVerified: 0,
      uniquePatientsServed: 0,
      reportsReceived: 0,
      reportsDelivered: 0,
    });
  }

  const staffByName = new Map<string, string>();
  for (const s of staffList) {
    staffByName.set(normalizeNameKey(s.name), s.staffId);
  }

  for (const apt of appointments) {
    if (apt.isDeleted || apt.appointmentStatus === 'Cancelled') continue;
    if (!matchesPeriod(apt.date, mode, dayFilter, monthFilter)) continue;
    const targetId = apt.staffId || (apt.staffName ? staffByName.get(normalizeNameKey(apt.staffName)) : undefined);
    if (!targetId) continue;
    const row = map.get(targetId);
    if (!row) continue;

    row.bookedAppointments += 1;
    if (apt.attendanceStatus === 'Present' || apt.appointmentStatus === 'Completed') {
      row.actualPresentPatients += 1;
      row.appointmentFees += apt.appointmentFee || 0;
    } else if (apt.attendanceStatus === 'Absent') {
      row.absentPatients += 1;
    }
    patientSets.get(targetId)?.add(getPatientIdentityKey(apt.patientId, apt.patientName, apt.patientMobile));
  }

  for (const ref of uniqueReferrals) {
    if (ref.referralSourceType !== 'Internal Staff') continue;
    if (!matchesPeriod(ref.date, mode, dayFilter, monthFilter)) continue;
    const targetId = ref.staffId || (ref.staffName ? staffByName.get(normalizeNameKey(ref.staffName)) : undefined);
    if (!targetId) continue;
    const row = map.get(targetId);
    if (!row) continue;

    row.referrals += 1;
    if (ref.submissionStatus === 'Verified') row.rpVerified += 1;
    else if (ref.submissionStatus === 'Submitted') row.rpSubmitted += 1;
    else row.rpNotSubmitted += 1;

    patientSets.get(targetId)?.add(getPatientIdentityKey(ref.patientId, ref.patientName, ref.patientMobile));
  }

  for (const entry of reportEntries) {
    if (entry.isDeleted || entry.currentStatus === 'Cancelled') continue;
    if (!matchesPeriod(entry.date, mode, dayFilter, monthFilter)) continue;
    const targetId = staffByName.get(normalizeNameKey(entry.receivedBy));
    if (!targetId) continue;
    const row = map.get(targetId);
    if (row) row.reportsReceived += 1;
  }

  for (const del of reportDeliveries) {
    if (del.isDeleted || del.deliveryStatus !== 'Delivered') continue;
    if (!matchesPeriod(del.deliveryDate, mode, dayFilter, monthFilter)) continue;
    const targetId = staffByName.get(normalizeNameKey(del.deliveredBy));
    if (!targetId) continue;
    const row = map.get(targetId);
    if (row) row.reportsDelivered += 1;
  }

  for (const [staffId, row] of map.entries()) {
    row.uniquePatientsServed = patientSets.get(staffId)?.size || 0;
  }

  return Array.from(map.values()).sort((a, b) => a.staff.staffNumber - b.staff.staffNumber);
}

export interface MarketingPerformanceRow {
  person: MarketingPerson;
  bookedAppointments: number;
  actualPresentPatients: number;
  referrals: number;
  rpNotSubmitted: number;
  rpSubmitted: number;
  rpVerified: number;
  uniquePatients: number;
  verificationRate: number;
}

export function computeMarketingPerformance(params: {
  marketingPersons: MarketingPerson[];
  appointments: Appointment[];
  referrals: Referral[];
  mode: PeriodMode;
  dayFilter: string;
  monthFilter: string;
}): MarketingPerformanceRow[] {
  const { marketingPersons, appointments, referrals, mode, dayFilter, monthFilter } = params;
  const { uniqueReferrals } = deduplicateReferrals(referrals);

  const patientSets = new Map<string, Set<string>>();
  const map = new Map<string, MarketingPerformanceRow>();
  const byName = new Map<string, string>();

  for (const m of marketingPersons) {
    patientSets.set(m.marketingId, new Set<string>());
    byName.set(normalizeNameKey(m.name), m.marketingId);
    map.set(m.marketingId, {
      person: m,
      bookedAppointments: 0,
      actualPresentPatients: 0,
      referrals: 0,
      rpNotSubmitted: 0,
      rpSubmitted: 0,
      rpVerified: 0,
      uniquePatients: 0,
      verificationRate: 0,
    });
  }

  for (const apt of appointments) {
    if (apt.isDeleted || apt.appointmentStatus === 'Cancelled') continue;
    if (!matchesPeriod(apt.date, mode, dayFilter, monthFilter)) continue;
    const targetId =
      apt.marketingId || (apt.marketingPersonName ? byName.get(normalizeNameKey(apt.marketingPersonName)) : undefined);
    if (!targetId) continue;
    const row = map.get(targetId);
    if (!row) continue;

    row.bookedAppointments += 1;
    if (apt.attendanceStatus === 'Present' || apt.appointmentStatus === 'Completed') {
      row.actualPresentPatients += 1;
    }
    patientSets.get(targetId)?.add(getPatientIdentityKey(apt.patientId, apt.patientName, apt.patientMobile));
  }

  for (const ref of uniqueReferrals) {
    if (ref.referralSourceType !== 'Marketing Personnel') continue;
    if (!matchesPeriod(ref.date, mode, dayFilter, monthFilter)) continue;
    const targetId =
      ref.marketingId || (ref.marketingPersonName ? byName.get(normalizeNameKey(ref.marketingPersonName)) : undefined);
    if (!targetId) continue;
    const row = map.get(targetId);
    if (!row) continue;

    row.referrals += 1;
    if (ref.submissionStatus === 'Verified') row.rpVerified += 1;
    else if (ref.submissionStatus === 'Submitted') row.rpSubmitted += 1;
    else row.rpNotSubmitted += 1;

    patientSets.get(targetId)?.add(getPatientIdentityKey(ref.patientId, ref.patientName, ref.patientMobile));
  }

  for (const [id, row] of map.entries()) {
    row.uniquePatients = patientSets.get(id)?.size || 0;
    const processed = row.rpSubmitted + row.rpVerified;
    row.verificationRate = row.referrals > 0 ? Math.round((processed / row.referrals) * 100) : 0;
  }

  return Array.from(map.values()).sort(
    (a, b) => b.referrals - a.referrals || b.uniquePatients - a.uniquePatients || a.person.name.localeCompare(b.person.name)
  );
}

export interface PcDoctorPerformanceRow {
  key: string;
  pcDoctorName: string;
  referrals: number;
  unlinkedAppointments: number;
  uniquePatients: number;
  rpNotSubmitted: number;
  rpSubmitted: number;
  rpVerified: number;
  submissionRate: number;
  referralRecords: Referral[];
}

export function computePcDoctorPerformance(params: {
  referrals: Referral[];
  appointments: Appointment[];
  mode: PeriodMode;
  dayFilter: string;
  monthFilter: string;
}): { rows: PcDoctorPerformanceRow[]; duplicateCount: number } {
  const { referrals, appointments, mode, dayFilter, monthFilter } = params;
  const { uniqueReferrals, duplicateCount, linkedAppointmentIds } = deduplicateReferrals(referrals);

  const patientSets = new Map<string, Set<string>>();
  const map = new Map<string, PcDoctorPerformanceRow>();

  const ensureRow = (rawName: string): PcDoctorPerformanceRow => {
    const cleanDisplay = (rawName || '').trim().replace(/\s+/g, ' ') || 'Unspecified PC Doctor';
    const key = normalizeNameKey(cleanDisplay);
    let existing = map.get(key);
    if (!existing) {
      patientSets.set(key, new Set<string>());
      existing = {
        key,
        pcDoctorName: cleanDisplay,
        referrals: 0,
        unlinkedAppointments: 0,
        uniquePatients: 0,
        rpNotSubmitted: 0,
        rpSubmitted: 0,
        rpVerified: 0,
        submissionRate: 0,
        referralRecords: [],
      };
      map.set(key, existing);
    }
    return existing;
  };

  for (const ref of uniqueReferrals) {
    if (ref.referralSourceType !== 'PC Doctor') continue;
    if (!matchesPeriod(ref.date, mode, dayFilter, monthFilter)) continue;

    const row = ensureRow(ref.pcDoctorName);
    row.referrals += 1;
    row.referralRecords.push(ref);
    if (ref.submissionStatus === 'Verified') row.rpVerified += 1;
    else if (ref.submissionStatus === 'Submitted') row.rpSubmitted += 1;
    else row.rpNotSubmitted += 1;

    patientSets.get(row.key)?.add(getPatientIdentityKey(ref.patientId, ref.patientName, ref.patientMobile));
  }

  for (const apt of appointments) {
    if (apt.isDeleted || apt.appointmentStatus === 'Cancelled') continue;
    if (apt.referralSource !== 'PC Doctor') continue;
    if (!matchesPeriod(apt.date, mode, dayFilter, monthFilter)) continue;

    // Skip if already linked to a referral record so it is never double-counted
    if (linkedAppointmentIds.has(apt.appointmentId)) continue;

    const row = ensureRow(apt.pcDoctorName);
    row.unlinkedAppointments += 1;
    patientSets.get(row.key)?.add(getPatientIdentityKey(apt.patientId, apt.patientName, apt.patientMobile));
  }

  for (const [key, row] of map.entries()) {
    row.uniquePatients = patientSets.get(key)?.size || 0;
    const processed = row.rpSubmitted + row.rpVerified;
    row.submissionRate = row.referrals > 0 ? Math.round((processed / row.referrals) * 100) : 0;
  }

  const rows = Array.from(map.values()).sort(
    (a, b) => b.uniquePatients - a.uniquePatients || b.referrals - a.referrals || a.pcDoctorName.localeCompare(b.pcDoctorName)
  );

  return { rows, duplicateCount };
}
