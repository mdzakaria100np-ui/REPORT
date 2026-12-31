import { FormEvent, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  BarChart3,
  CheckCircle2,
  Edit2,
  Eye,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  Search,
  Stethoscope,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { getReferralSourceLabel, HOSPITAL_DEPARTMENTS, Referral, ReferralSource, RpStatus } from '../types/hospital';
import { savePatient, saveReferralWithRpSync, softArchiveReferralAndRpPair, updateRpStatusSynced } from '../services/firestoreService';
import { formatDisplayDate, generateRecordId, getDhakaDateString, isValidBdPhone } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';
import { PcDoctorAutocomplete } from '../components/PcDoctorAutocomplete';
import {
  computeMarketingPerformance,
  computePcDoctorPerformance,
  computeStaffPerformance,
  deduplicateReferrals,
  getPatientIdentityKey,
  matchesPeriod,
  PeriodMode,
} from '../utils/performanceMetrics';

interface ReferralsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

type ReferralTab = 'register' | 'pc_doctors' | 'monthly_summary';

export function ReferralsPage({ onToast }: ReferralsPageProps) {
  const { lang, userAccount, demoMode, isSuperAdmin, settings } = useAuth();
  const confirm = useConfirm();
  const {
    referrals,
    rpRecords,
    patients,
    doctors,
    staff,
    marketingPersons,
    appointments,
    reportEntries,
    reportDeliveries,
    tests,
    refreshAll,
    setDemoStore,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const currentMonth = today.slice(0, 7);

  const [activeTab, setActiveTab] = useState<ReferralTab>('register');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('MONTH');
  const [dayFilter, setDayFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(currentMonth);
  const [searchTerm, setSearchTerm] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | ReferralSource>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | RpStatus>('ALL');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Referral | null>(null);
  const [saving, setSaving] = useState(false);
  const [patientLookup, setPatientLookup] = useState('');
  const [aptLookup, setAptLookup] = useState('');
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [selectedPcDoctorKey, setSelectedPcDoctorKey] = useState<string | null>(null);

  const [form, setForm] = useState({
    referralId: '',
    date: today,
    patientId: '',
    patientName: '',
    patientMobile: '',
    doctorName: '',
    pcDoctorName: '',
    staffId: '',
    marketingId: '',
    referralSourceType: 'PC Doctor' as ReferralSource,
    diagnosticTests: '',
    relatedAppointmentId: '',
    notes: '',
    submissionStatus: 'Not Submitted' as RpStatus,
  });

  const activeTests = useMemo(() => tests.filter((x) => x.status === 'Active'), [tests]);
  const activeStaff = useMemo(
    () => staff.filter((s) => s.status === 'Active').sort((a, b) => a.staffNumber - b.staffNumber),
    [staff]
  );
  const activeMarketing = useMemo(
    () => marketingPersons.filter((m) => m.status === 'Active'),
    [marketingPersons]
  );

  // Known PC doctor names for autocomplete
  const knownPcDoctors = useMemo(() => {
    const set = new Set<string>();
    referrals.forEach((r) => {
      if (r.pcDoctorName.trim()) set.add(r.pcDoctorName.trim());
    });
    appointments.forEach((a) => {
      if (a.pcDoctorName.trim()) set.add(a.pcDoctorName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [referrals, appointments]);

  const { uniqueReferrals, duplicateCount, linkedAppointmentIds } = useMemo(
    () => deduplicateReferrals(referrals),
    [referrals]
  );

  const patientMatches = useMemo(() => {
    const q = patientLookup.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.mobile.includes(q) ||
          p.patientId.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [patients, patientLookup]);

  const appointmentMatches = useMemo(() => {
    const q = aptLookup.trim().toLowerCase();
    if (!q) return [];
    return appointments
      .filter(
        (a) =>
          a.appointmentStatus !== 'Cancelled' &&
          (a.appointmentId.toLowerCase().includes(q) ||
            a.patientName.toLowerCase().includes(q) ||
            a.patientMobile.includes(q) ||
            a.doctorName.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [appointments, aptLookup]);

  // Live duplicate check on form
  const formDuplicateAlert = useMemo(() => {
    if (editing) return null;
    const cleanApt = form.relatedAppointmentId.trim();
    if (cleanApt) {
      const existingByApt = referrals.find(
        (r) => !r.isDeleted && r.submissionStatus !== 'Cancelled' && r.relatedAppointmentId === cleanApt
      );
      if (existingByApt) {
        return {
          type: 'appointment',
          message:
            lang === 'bn'
              ? `এই অ্যাপয়েন্টমেন্ট (${cleanApt}) এর জন্য ইতিমধ্যে রেফারেল (${existingByApt.referralId}) নিবন্ধিত আছে।`
              : `Appointment ${cleanApt} already has an active referral (${existingByApt.referralId}).`,
        };
      }
    }

    const cleanName = form.patientName.trim().toLowerCase();
    const cleanMobile = form.patientMobile.trim();
    if (cleanName && cleanMobile) {
      const sourcePerson =
        form.referralSourceType === 'PC Doctor'
          ? form.pcDoctorName.trim().toLowerCase()
          : form.referralSourceType === 'Internal Staff'
          ? (staff.find((s) => s.staffId === form.staffId)?.name || '').trim().toLowerCase()
          : form.referralSourceType === 'Marketing Personnel'
          ? (marketingPersons.find((m) => m.marketingId === form.marketingId)?.name || '').trim().toLowerCase()
          : 'general/direct';

      const normTests = form.diagnosticTests.trim().toLowerCase();
      const sameDayMatch = referrals.find((r) => {
        if (r.isDeleted || r.submissionStatus === 'Cancelled') return false;
        if (r.date !== form.date) return false;
        const ptMatches = form.patientId
          ? r.patientId === form.patientId
          : r.patientName.trim().toLowerCase() === cleanName && r.patientMobile.trim() === cleanMobile;
        if (!ptMatches || r.referralSourceType !== form.referralSourceType) return false;
        const itemSource = (
          r.referralSourceType === 'PC Doctor'
            ? r.pcDoctorName
            : r.referralSourceType === 'Internal Staff'
            ? r.staffName
            : r.referralSourceType === 'Marketing Personnel'
            ? r.marketingPersonName
            : 'General/Direct'
        )
          .trim()
          .toLowerCase();
        return itemSource === sourcePerson && (r.diagnosticTests || '').trim().toLowerCase() === normTests;
      });

      if (sameDayMatch) {
        return {
          type: 'exact',
          message:
            lang === 'bn'
              ? `একই রোগী ও তারিখে অভিন্ন সক্রিয় রেফারেল (${sameDayMatch.referralId}) ইতিমধ্যে রয়েছে।`
              : `An identical active referral (${sameDayMatch.referralId}) already exists for this patient on ${formatDisplayDate(form.date)}.`,
        };
      }
    }
    return null;
  }, [editing, form, referrals, staff, marketingPersons, lang]);

  const filteredRegister = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return referrals.filter((r) => {
      if (sourceFilter !== 'ALL' && r.referralSourceType !== sourceFilter) return false;
      if (statusFilter !== 'ALL' && r.submissionStatus !== statusFilter) return false;
      if (!matchesPeriod(r.date, periodMode, dayFilter, monthFilter)) return false;
      if (!q) return true;
      return (
        r.referralId.toLowerCase().includes(q) ||
        r.patientId.toLowerCase().includes(q) ||
        r.patientName.toLowerCase().includes(q) ||
        r.patientMobile.includes(q) ||
        r.pcDoctorName.toLowerCase().includes(q) ||
        r.staffName.toLowerCase().includes(q) ||
        r.marketingPersonName.toLowerCase().includes(q) ||
        r.diagnosticTests.toLowerCase().includes(q) ||
        r.relatedAppointmentId.toLowerCase().includes(q)
      );
    });
  }, [referrals, sourceFilter, statusFilter, periodMode, dayFilter, monthFilter, searchTerm]);

  // Deduplicated counts for selected period
  const registerStats = useMemo(() => {
    const activePeriodRefs = uniqueReferrals.filter((r) =>
      matchesPeriod(r.date, periodMode, dayFilter, monthFilter)
    );
    const uniquePatients = new Set(
      activePeriodRefs.map((r) => getPatientIdentityKey(r.patientId, r.patientName, r.patientMobile))
    ).size;

    return {
      total: activePeriodRefs.length,
      uniquePatients,
      submitted: activePeriodRefs.filter((r) => r.submissionStatus === 'Submitted').length,
      verified: activePeriodRefs.filter((r) => r.submissionStatus === 'Verified').length,
      notSubmitted: activePeriodRefs.filter((r) => r.submissionStatus === 'Not Submitted').length,
      pcDoctor: activePeriodRefs.filter((r) => r.referralSourceType === 'PC Doctor').length,
      internalStaff: activePeriodRefs.filter((r) => r.referralSourceType === 'Internal Staff').length,
      marketing: activePeriodRefs.filter((r) => r.referralSourceType === 'Marketing Personnel').length,
      direct: activePeriodRefs.filter((r) => r.referralSourceType === 'General/Direct').length,
    };
  }, [uniqueReferrals, periodMode, dayFilter, monthFilter]);

  const pcDoctorPerf = useMemo(
    () =>
      computePcDoctorPerformance({
        referrals,
        appointments,
        mode: periodMode,
        dayFilter,
        monthFilter,
      }),
    [referrals, appointments, periodMode, dayFilter, monthFilter]
  );

  const filteredPcDoctors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return pcDoctorPerf.rows;
    return pcDoctorPerf.rows.filter((r) => r.pcDoctorName.toLowerCase().includes(q));
  }, [pcDoctorPerf.rows, searchTerm]);

  const selectedPcDoctorRow = useMemo(
    () => pcDoctorPerf.rows.find((r) => r.key === selectedPcDoctorKey) || null,
    [pcDoctorPerf.rows, selectedPcDoctorKey]
  );

  const staffPerfRows = useMemo(
    () =>
      computeStaffPerformance({
        staffList: staff,
        appointments,
        referrals,
        reportEntries,
        reportDeliveries,
        mode: periodMode,
        dayFilter,
        monthFilter,
      }),
    [staff, appointments, referrals, reportEntries, reportDeliveries, periodMode, dayFilter, monthFilter]
  );

  const marketingPerfRows = useMemo(
    () =>
      computeMarketingPerformance({
        marketingPersons,
        appointments,
        referrals,
        mode: periodMode,
        dayFilter,
        monthFilter,
      }),
    [marketingPersons, appointments, referrals, periodMode, dayFilter, monthFilter]
  );

  // Monthly Cross-Source Summary with zero double-counting between appointments and referrals
  const sourceSummaryRows = useMemo(() => {
    const sources: ReferralSource[] = ['PC Doctor', 'Internal Staff', 'Marketing Personnel', 'General/Direct'];
    return sources.map((src) => {
      const refs = uniqueReferrals.filter(
        (r) => r.referralSourceType === src && matchesPeriod(r.date, periodMode, dayFilter, monthFilter)
      );
      const apts = appointments.filter(
        (a) =>
          !a.isDeleted &&
          a.appointmentStatus !== 'Cancelled' &&
          a.referralSource === src &&
          matchesPeriod(a.date, periodMode, dayFilter, monthFilter)
      );
      const unlinkedApts = apts.filter((a) => !linkedAppointmentIds.has(a.appointmentId));
      const patientSet = new Set<string>();
      refs.forEach((r) => patientSet.add(getPatientIdentityKey(r.patientId, r.patientName, r.patientMobile)));
      unlinkedApts.forEach((a) => patientSet.add(getPatientIdentityKey(a.patientId, a.patientName, a.patientMobile)));

      const notSubmitted = refs.filter((r) => r.submissionStatus === 'Not Submitted').length;
      const submitted = refs.filter((r) => r.submissionStatus === 'Submitted').length;
      const verified = refs.filter((r) => r.submissionStatus === 'Verified').length;

      return {
        source: src,
        appointments: apts.length,
        unlinkedAppointments: unlinkedApts.length,
        referrals: refs.length,
        uniquePatients: patientSet.size,
        notSubmitted,
        submitted,
        verified,
        rate: refs.length > 0 ? Math.round(((submitted + verified) / refs.length) * 100) : 0,
      };
    });
  }, [uniqueReferrals, appointments, linkedAppointmentIds, periodMode, dayFilter, monthFilter]);

  const openNew = () => {
    setEditing(null);
    setPatientLookup('');
    setAptLookup('');
    setForm({
      referralId: generateRecordId('REF'),
      date: periodMode === 'DAY' && dayFilter ? dayFilter : getDhakaDateString(),
      patientId: '',
      patientName: '',
      patientMobile: '',
      doctorName: '',
      pcDoctorName: '',
      staffId: '',
      marketingId: '',
      referralSourceType: 'PC Doctor',
      diagnosticTests: '',
      relatedAppointmentId: '',
      notes: '',
      submissionStatus: 'Not Submitted',
    });
    setShowForm(true);
  };

  const openEdit = (item: Referral) => {
    const linkedRp = rpRecords.find((rp) => rp.referralId === item.referralId);
    if ((item.submissionStatus === 'Verified' || linkedRp?.rpStatus === 'Verified') && !isSuperAdmin) {
      onToast(
        'error',
        lang === 'bn'
          ? 'যাচাইকৃত (Verified) RP রেফারেল শুধুমাত্র সুপার অ্যাডমিন সম্পাদনা করতে পারবেন।'
          : 'Verified RP referrals can only be modified by Super Admin.'
      );
      return;
    }
    setEditing(item);
    setForm({
      referralId: item.referralId,
      date: item.date,
      patientId: item.patientId,
      patientName: item.patientName,
      patientMobile: item.patientMobile,
      doctorName: item.doctorName,
      pcDoctorName: item.pcDoctorName,
      staffId: item.staffId,
      marketingId: item.marketingId,
      referralSourceType: item.referralSourceType,
      diagnosticTests: item.diagnosticTests,
      relatedAppointmentId: item.relatedAppointmentId,
      notes: item.notes,
      submissionStatus: item.submissionStatus,
    });
    setShowForm(true);
  };

  const appendTestToken = (testName: string) => {
    const clean = testName.trim();
    if (!clean) return;
    setForm((prev) => {
      const existing = prev.diagnosticTests
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);
      if (existing.some((x) => x.toLowerCase() === clean.toLowerCase())) return prev;
      return {
        ...prev,
        diagnosticTests: [...existing, clean].join(', '),
      };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (form.patientName.trim().length < 2) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (form.patientMobile.trim() && !isValidBdPhone(form.patientMobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }
    if (form.referralSourceType === 'PC Doctor' && form.pcDoctorName.trim().length < 2) {
      onToast('error', lang === 'bn' ? 'পিসি ডাক্তারের নাম দিন' : 'Please enter PC Doctor name');
      return;
    }
    if (form.referralSourceType === 'Internal Staff' && !form.staffId) {
      onToast('error', lang === 'bn' ? 'স্টাফ নির্বাচন করুন' : 'Please select an internal staff member');
      return;
    }
    if (form.referralSourceType === 'Marketing Personnel' && !form.marketingId) {
      onToast('error', lang === 'bn' ? 'মার্কেটিং কর্মী নির্বাচন করুন' : 'Please select marketing personnel');
      return;
    }
    if (formDuplicateAlert) {
      onToast('error', formDuplicateAlert.message);
      return;
    }

    // Preserve combined attribution (e.g., PC Doctor + Staff) while primary source stays single-counted
    const pcDoctorName = form.pcDoctorName.trim();
    const staffObj = form.staffId ? staff.find((s) => s.staffId === form.staffId) : undefined;
    const mktObj = form.marketingId
      ? marketingPersons.find((m) => m.marketingId === form.marketingId)
      : undefined;
    const sourcePersonName =
      form.referralSourceType === 'PC Doctor'
        ? pcDoctorName || staffObj?.name || mktObj?.name || 'General/Direct'
        : form.referralSourceType === 'Internal Staff'
        ? staffObj?.name || pcDoctorName || mktObj?.name || 'General/Direct'
        : form.referralSourceType === 'Marketing Personnel'
        ? mktObj?.name || pcDoctorName || staffObj?.name || 'General/Direct'
        : 'General/Direct';

    setSaving(true);
    try {
      let patientId = form.patientId;
      if (!patientId) {
        const existing = patients.find(
          (p) =>
            p.mobile.trim() === form.patientMobile.trim() &&
            p.name.trim().toLowerCase() === form.patientName.trim().toLowerCase()
        );
        if (existing) {
          patientId = existing.patientId;
        } else {
          patientId = generateRecordId('LB-P');
          if (demoMode) {
            setDemoStore((prev) => ({
              ...prev,
              patients: [
                {
                  patientId,
                  name: form.patientName.trim(),
                  age: '30',
                  gender: 'Other',
                  mobile: form.patientMobile.trim(),
                  address: '',
                  registrationDate: form.date,
                  isDeleted: false,
                  createdBy: 'demo',
                  updatedBy: 'demo',
                },
                ...prev.patients,
              ],
            }));
          } else {
            await savePatient(
              { uid: userAccount!.uid, username: userAccount!.fullName },
              {
                patientId,
                name: form.patientName.trim(),
                age: '30',
                gender: 'Other',
                mobile: form.patientMobile.trim(),
                address: '',
                registrationDate: form.date,
              },
              false
            );
          }
        }
      }

      const payload: Omit<Referral, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'> = {
        referralId: form.referralId,
        date: form.date,
        patientId,
        patientName: form.patientName.trim(),
        patientMobile: form.patientMobile.trim(),
        doctorName: form.doctorName.trim(),
        pcDoctorName,
        staffId: staffObj?.staffId || '',
        staffName: staffObj?.name || '',
        marketingId: mktObj?.marketingId || '',
        marketingPersonName: mktObj?.name || '',
        referralSourceType: form.referralSourceType,
        diagnosticTests: form.diagnosticTests.trim(),
        relatedAppointmentId: form.relatedAppointmentId.trim(),
        notes: form.notes.trim(),
        submissionStatus: form.submissionStatus,
      };

      if (demoMode) {
        const rec: Referral = { ...payload, isDeleted: false, createdBy: 'demo', updatedBy: 'demo' };
        const rpId = `RP-${rec.referralId}`;
        setDemoStore((prev) => ({
          ...prev,
          referrals: editing
            ? prev.referrals.map((r) => (r.referralId === rec.referralId ? rec : r))
            : [rec, ...prev.referrals],
          rpRecords: editing
            ? prev.rpRecords.map((rp) =>
                rp.referralId === rec.referralId
                  ? {
                      ...rp,
                      ...(isSuperAdmin
                        ? {
                            date: rec.date,
                            patientName: rec.patientName,
                            patientMobile: rec.patientMobile,
                          }
                        : {}),
                      referralSourceType: rec.referralSourceType,
                      sourcePersonName,
                      diagnosticTests: rec.diagnosticTests,
                      rpStatus: rec.submissionStatus,
                      submittedBy:
                        rec.submissionStatus === 'Submitted' || rec.submissionStatus === 'Verified'
                          ? rp.submittedBy || userAccount!.fullName
                          : rec.submissionStatus === 'Not Submitted'
                          ? ''
                          : rp.submittedBy,
                      verifiedBy:
                        rec.submissionStatus === 'Verified'
                          ? rp.verifiedBy || userAccount!.fullName
                          : rec.submissionStatus === 'Not Submitted' || rec.submissionStatus === 'Submitted'
                          ? ''
                          : rp.verifiedBy,
                      notes: rec.notes,
                    }
                  : rp
              )
            : [
                {
                  rpId,
                  referralId: rec.referralId,
                  date: rec.date,
                  patientId: rec.patientId,
                  patientName: rec.patientName,
                  patientMobile: rec.patientMobile,
                  referralSourceType: rec.referralSourceType,
                  sourcePersonName,
                  diagnosticTests: rec.diagnosticTests,
                  rpStatus: rec.submissionStatus,
                  submittedBy:
                    rec.submissionStatus === 'Submitted' || rec.submissionStatus === 'Verified'
                      ? userAccount!.fullName
                      : '',
                  verifiedBy: rec.submissionStatus === 'Verified' ? userAccount!.fullName : '',
                  notes: rec.notes,
                  isDeleted: false,
                  createdBy: 'demo',
                  updatedBy: 'demo',
                },
                ...prev.rpRecords,
              ],
        }));
      } else {
        await saveReferralWithRpSync(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          payload,
          Boolean(editing),
          editing,
          isSuperAdmin
        );
        await refreshAll();
      }
      onToast('success', editing ? t.common.updatedSuccess : t.common.savedSuccess);
      setShowForm(false);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (item: Referral) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'সতর্কতা! রেফারেল বাতিল/আর্কাইভ করবেন?' : 'Warning! Archive Referral?',
      message:
        lang === 'bn'
          ? `রেফারেল "${item.referralId}" (রোগী: ${item.patientName}, তারিখ: ${formatDisplayDate(item.date)}) এবং এর সাথে যুক্ত RP রেকর্ড আর্কাইভ করতে চান?`
          : `Are you sure you want to archive referral "${item.referralId}" for ${item.patientName} (${formatDisplayDate(item.date)})?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, আর্কাইভ করুন' : 'Yes, Archive',
      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
    });
    if (!ok) {
      setConfirmArchiveId(null);
      return;
    }
    try {
      const rpId = `RP-${item.referralId}`;
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          referrals: prev.referrals.filter((r) => r.referralId !== item.referralId),
          rpRecords: prev.rpRecords.filter((rp) => rp.referralId !== item.referralId),
        }));
      } else {
        const linkedRp = rpRecords.find((rp) => rp.rpId === rpId) || null;
        await softArchiveReferralAndRpPair(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          item.referralId,
          rpId,
          item,
          linkedRp,
          isSuperAdmin
        );
        await refreshAll();
      }
      setConfirmArchiveId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleQuickRpSubmit = async (item: Referral) => {
    const linkedRp = rpRecords.find((rp) => rp.referralId === item.referralId);
    if (!linkedRp) return;
    setSaving(true);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          referrals: prev.referrals.map((r) =>
            r.referralId === item.referralId ? { ...r, submissionStatus: 'Submitted' } : r
          ),
          rpRecords: prev.rpRecords.map((rp) =>
            rp.rpId === linkedRp.rpId
              ? { ...rp, rpStatus: 'Submitted', submittedBy: rp.submittedBy || userAccount!.fullName }
              : rp
          ),
        }));
      } else {
        await updateRpStatusSynced(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          linkedRp,
          'Submitted',
          linkedRp.notes || '',
          isSuperAdmin
        );
        await refreshAll();
      }
      onToast('success', lang === 'bn' ? 'RP জমা সম্পন্ন হয়েছে।' : 'RP marked as Submitted.');
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const periodSubtitle =
    periodMode === 'DAY'
      ? `${t.common.date}: ${formatDisplayDate(dayFilter)}`
      : periodMode === 'MONTH'
      ? `${t.common.month}: ${formatMonthLabel(monthFilter, lang)}`
      : t.common.all;

  const handleExportCurrentTab = () => {
    if (activeTab === 'pc_doctors') {
      exportToExcel(`pc-doctor-performance-${monthFilter}`, 'PC Doctor Performance', filteredPcDoctors, [
        { header: 'PC Doctor Name', value: (r) => r.pcDoctorName },
        { header: 'Referrals', value: (r) => r.referrals },
        { header: 'Unlinked Appointments', value: (r) => r.unlinkedAppointments },
        { header: 'Unique Patients', value: (r) => r.uniquePatients },
        { header: 'RP Not Submitted', value: (r) => r.rpNotSubmitted },
        { header: 'RP Submitted', value: (r) => r.rpSubmitted },
        { header: 'RP Verified', value: (r) => r.rpVerified },
        { header: 'Submission Rate (%)', value: (r) => r.submissionRate },
      ]);
      return;
    }
    if (activeTab === 'monthly_summary') {
      exportToExcel(`referral-source-summary-${monthFilter}`, 'Source Summary', sourceSummaryRows, [
        { header: 'Referral Source', value: (r) => r.source },
        { header: 'Appointments', value: (r) => r.appointments },
        { header: 'Unlinked Appointments', value: (r) => r.unlinkedAppointments },
        { header: 'Referrals', value: (r) => r.referrals },
        { header: 'Unique Patients', value: (r) => r.uniquePatients },
        { header: 'RP Not Submitted', value: (r) => r.notSubmitted },
        { header: 'RP Submitted', value: (r) => r.submitted },
        { header: 'RP Verified', value: (r) => r.verified },
        { header: 'Submission Rate (%)', value: (r) => r.rate },
      ]);
      return;
    }
    exportToExcel(`referrals-${monthFilter}`, 'Referrals', filteredRegister, [
      { header: 'Referral ID', value: (r) => r.referralId },
      { header: 'Date', value: (r) => formatDisplayDate(r.date) },
      { header: 'Patient ID', value: (r) => r.patientId },
      { header: 'Patient Name', value: (r) => r.patientName },
      { header: 'Mobile', value: (r) => r.patientMobile },
      { header: 'Source Type', value: (r) => getReferralSourceLabel(r.referralSourceType, lang) },
      { header: 'PC Doctor', value: (r) => r.pcDoctorName },
      { header: 'Staff', value: (r) => r.staffName },
      { header: 'Marketing', value: (r) => r.marketingPersonName },
      { header: 'Linked Apt', value: (r) => r.relatedAppointmentId },
      { header: 'Tests', value: (r) => r.diagnosticTests },
      { header: 'RP Status', value: (r) => r.submissionStatus },
    ]);
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation Tabs */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-2">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('register');
              setPrintPreview(false);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'register' ? 'bg-[#F26722] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            {lang === 'bn' ? 'রেফারেল রেজিস্টার' : 'Referral Register'}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('pc_doctors');
              setShowForm(false);
              setPrintPreview(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'pc_doctors' ? 'bg-[#F26722] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Stethoscope className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'পিসি ডাক্তার পারফরম্যান্স' : 'PC Doctor Performance'}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('monthly_summary');
              setShowForm(false);
              setPrintPreview(false);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
              activeTab === 'monthly_summary' ? 'bg-[#F26722] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            {lang === 'bn' ? 'মাসিক উৎস ও পারফরম্যান্স সারসংক্ষেপ' : 'Monthly Performance Summary'}
          </button>
        </div>

        {duplicateCount > 0 && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-xs font-medium text-amber-800">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {lang === 'bn'
              ? `${duplicateCount}টি সম্ভাব্য ডুপ্লিকেট রেফারেল গণনা থেকে বাদ দেওয়া হয়েছে`
              : `${duplicateCount} duplicate referral(s) excluded from totals`}
          </div>
        )}
      </div>

      {/* Clean 4-Card KPI Strip (Deduplicated) */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট রেফারেল' : 'Unique Referrals'}</p>
          <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{registerStats.total}</p>
          <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            PC: {registerStats.pcDoctor} · {lang === 'bn' ? 'স্টাফ' : 'Staff'}: {registerStats.internalStaff} · {lang === 'bn' ? 'মার্কেটিং' : 'Mkt'}: {registerStats.marketing}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}</p>
          <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{registerStats.uniquePatients}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{t.statuses['Not Submitted']}</p>
          <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">{registerStats.notSubmitted}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">{lang === 'bn' ? 'জমা ও যাচাইকৃত RP' : 'Submitted / Verified RP'}</p>
          <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">
            {registerStats.submitted + registerStats.verified}
            <span className="text-xs font-normal text-slate-500 ml-1.5">
              ({registerStats.submitted}S · {registerStats.verified}V)
            </span>
          </p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3 flex-1">
          {activeTab !== 'monthly_summary' && (
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  activeTab === 'pc_doctors'
                    ? lang === 'bn'
                      ? 'পিসি ডাক্তারের নাম খুঁজুন...'
                      : 'Search PC Doctor name...'
                    : lang === 'bn'
                    ? 'রেফারেল আইডি, রোগী, পিসি ডাক্তার, টেস্ট...'
                    : 'Referral ID, patient, PC doctor, test...'
                }
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div>
            <label className="block text-[11.5px] text-slate-500 mb-1">
              {lang === 'bn' ? 'সময়কাল' : 'Period'}
            </label>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['MONTH', 'DAY', 'ALL'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriodMode(p)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md ${
                    periodMode === p ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {p === 'MONTH' ? (lang === 'bn' ? 'মাসিক' : 'Monthly') : p === 'DAY' ? (lang === 'bn' ? 'দৈনিক' : 'Daily') : t.common.all}
                </button>
              ))}
            </div>
          </div>

          {periodMode === 'MONTH' && (
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.month}</label>
              <MonthInput value={monthFilter} onChange={setMonthFilter} />
            </div>
          )}

          {periodMode === 'DAY' && (
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.date}</label>
              <DateInput
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                className="min-w-[132px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          )}

          {activeTab === 'register' && (
            <>
              <div>
                <label className="block text-[11.5px] text-slate-500 mb-1">
                  {lang === 'bn' ? 'উৎস' : 'Source'}
                </label>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value as 'ALL' | ReferralSource)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">{lang === 'bn' ? 'সকল উৎস' : 'All Sources'}</option>
                  <option value="PC Doctor">{getReferralSourceLabel('PC Doctor', lang)}</option>
                  <option value="Internal Staff">{getReferralSourceLabel('Internal Staff', lang)}</option>
                  <option value="Marketing Personnel">{getReferralSourceLabel('Marketing Personnel', lang)}</option>
                  <option value="General/Direct">{getReferralSourceLabel('General/Direct', lang)}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.status}</label>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'ALL' | RpStatus)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">{t.common.all}</option>
                  <option value="Not Submitted">{t.statuses['Not Submitted']}</option>
                  <option value="Submitted">{t.statuses.Submitted}</option>
                  <option value="Verified">{t.statuses.Verified}</option>
                  <option value="Cancelled">{t.statuses.Cancelled}</option>
                </select>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportCurrentTab}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium text-slate-700"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {t.common.exportExcel}
          </button>

          <button
            type="button"
            onClick={() => setPrintPreview(!printPreview)}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium text-slate-700"
          >
            <Printer className="w-3.5 h-3.5" />
            {printPreview ? t.common.cancel : t.common.printPdf}
          </button>

          {activeTab === 'register' && (
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F26722] hover:bg-[#F26722] text-white text-xs font-medium rounded-lg"
            >
              <Plus className="w-4 h-4" />
              {lang === 'bn' ? 'নতুন রেফারেল' : 'Add Referral'}
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Referral Form */}
      {showForm && activeTab === 'register' && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900">
              {editing
                ? lang === 'bn'
                  ? 'রেফারেল সম্পাদনা'
                  : 'Edit Referral'
                : lang === 'bn'
                ? 'নতুন রেফারেল এন্ট্রি'
                : 'New Referral Event'}
            </h3>
            <span className="text-xs font-mono text-slate-500">{form.referralId}</span>
          </div>

          {formDuplicateAlert && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[#FFF0E6] border border-[#9A3406]/35 text-xs text-[#7A2B06]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formDuplicateAlert.message}</span>
            </div>
          )}

          {!editing && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? '১. বিদ্যমান রোগী খুঁজুন' : '1. Link Existing Patient'}
                </label>
                <input
                  type="text"
                  value={patientLookup}
                  onChange={(e) => setPatientLookup(e.target.value)}
                  placeholder={lang === 'bn' ? 'রোগীর নাম, আইডি বা মোবাইল...' : 'Patient name, ID, or mobile...'}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                {patientMatches.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {patientMatches.map((p) => (
                      <button
                        key={p.patientId}
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            patientId: p.patientId,
                            patientName: p.name,
                            patientMobile: p.mobile,
                          }));
                          setPatientLookup('');
                        }}
                        className="px-2.5 py-1 text-xs bg-white border border-[#F26722]/50 text-[#F26722] rounded-lg hover:bg-[#FFF0E6]"
                      >
                        {p.name} · {p.mobile}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? '২. অ্যাপয়েন্টমেন্টের সাথে যুক্ত করুন (ঐচ্ছিক)' : '2. Link Appointment (Optional — prevents duplicate)'}
                </label>
                <input
                  type="text"
                  value={aptLookup}
                  onChange={(e) => setAptLookup(e.target.value)}
                  placeholder={lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট আইডি, রোগী বা ডাক্তার...' : 'Appointment ID, patient, or doctor...'}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                {appointmentMatches.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {appointmentMatches.map((a) => {
                      const alreadyLinked = linkedAppointmentIds.has(a.appointmentId);
                      return (
                        <button
                          key={a.appointmentId}
                          type="button"
                          disabled={alreadyLinked}
                          onClick={() => {
                            setForm((prev) => ({
                              ...prev,
                              relatedAppointmentId: a.appointmentId,
                              date: a.date,
                              patientId: a.patientId,
                              patientName: a.patientName,
                              patientMobile: a.patientMobile,
                              doctorName: a.doctorName,
                              referralSourceType: a.referralSource,
                              pcDoctorName: a.referralSource === 'PC Doctor' ? a.pcDoctorName : '',
                              staffId: a.referralSource === 'Internal Staff' ? a.staffId : '',
                              marketingId: a.referralSource === 'Marketing Personnel' ? a.marketingId : '',
                            }));
                            setAptLookup('');
                          }}
                          className={`px-2.5 py-1 text-xs rounded-lg border ${
                            alreadyLinked
                              ? 'bg-[#FFF0E6] border-[#9A3406]/35 text-[#F26722] cursor-not-allowed'
                              : 'bg-white border-[#F26722]/50 text-[#F26722] hover:bg-[#FFF0E6]'
                          }`}
                        >
                          {formatDisplayDate(a.date)} · {a.patientName} ({a.doctorName})
                          {alreadyLinked ? (lang === 'bn' ? ' — ইতিমধ্যে লিঙ্কড' : ' — Already Referred') : ''}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.date} *</label>
              <DateInput
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
              </label>
              <input
                type="text"
                value={form.patientName}
                onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রোগীর মোবাইল (ঐচ্ছিক)' : 'Patient Mobile (Optional)'}
              </label>
              <input
                type="text"
                value={form.patientMobile}
                onChange={(e) => setForm({ ...form, patientMobile: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                placeholder="01XXXXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রেফারেল উৎস *' : 'Referral Source *'}
              </label>
              <select
                value={form.referralSourceType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    referralSourceType: e.target.value as ReferralSource,
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PC Doctor">{getReferralSourceLabel('PC Doctor', lang)}</option>
                <option value="Internal Staff">{getReferralSourceLabel('Internal Staff', lang)}</option>
                <option value="Marketing Personnel">{getReferralSourceLabel('Marketing Personnel', lang)}</option>
                <option value="General/Direct">{getReferralSourceLabel('General/Direct', lang)}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn'
                  ? `পিসি ডাক্তারের নাম${form.referralSourceType === 'PC Doctor' ? ' *' : ' (যদি জড়িত থাকে)'}`
                  : `PC Doctor Name${form.referralSourceType === 'PC Doctor' ? ' *' : ''}`}
              </label>
              <PcDoctorAutocomplete
                value={form.pcDoctorName}
                onChange={(val) => setForm({ ...form, pcDoctorName: val })}
                extraNames={knownPcDoctors}
                placeholder={lang === 'bn' ? 'নাম, এলাকা বা মোবাইল লিখুন...' : 'Search PC doctor, area, or phone...'}
                required={form.referralSourceType === 'PC Doctor'}
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn'
                  ? `স্টাফ${form.referralSourceType === 'Internal Staff' ? ' *' : ' (যদি জড়িত থাকে)'}`
                  : `Internal Staff${form.referralSourceType === 'Internal Staff' ? ' *' : ''}`}
              </label>
              <select
                value={form.staffId}
                onChange={(e) => setForm({ ...form, staffId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                required={form.referralSourceType === 'Internal Staff'}
              >
                <option value="">{lang === 'bn' ? '-- স্টাফ নির্বাচন (ঐচ্ছিক) --' : '-- Select Staff --'}</option>
                {activeStaff.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    #{s.staffNumber} {s.name}
                  </option>
                ))}
              </select>
            </div>

            {form.referralSourceType === 'Marketing Personnel' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn' ? 'মার্কেটিং কর্মী নির্বাচন *' : 'Marketing Person *'}
                </label>
                <select
                  value={form.marketingId}
                  onChange={(e) => setForm({ ...form, marketingId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  required
                >
                  <option value="">{lang === 'bn' ? '-- মার্কেটিং কর্মী --' : '-- Select Marketing --'}</option>
                  {activeMarketing.map((m) => (
                    <option key={m.marketingId} value={m.marketingId}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'সংশ্লিষ্ট ডাক্তার' : 'Consulting Doctor'}
              </label>
              <input
                type="text"
                list="ref-doc-list"
                value={form.doctorName}
                onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="ref-doc-list">
                {doctors.map((d) => (
                  <option key={d.doctorId} value={d.name} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'বিভাগ / ডায়াগনস্টিক টেস্টসমূহ' : 'Departments / Diagnostic Tests'}
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {HOSPITAL_DEPARTMENTS.map((dept) => {
                  const token = lang === 'bn' ? dept.nameBn : dept.nameEn;
                  const active = form.diagnosticTests
                    .toLowerCase()
                    .split(',')
                    .map((s) => s.trim())
                    .includes(token.toLowerCase());
                  return (
                    <button
                      key={dept.key}
                      type="button"
                      onClick={() => appendTestToken(token)}
                      className={`px-2.5 py-1 text-xs rounded-lg border font-medium transition-colors ${
                        active
                          ? 'bg-[#FFF0E6] border-[#F26722] text-[#9A3406]'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-[#FFF0E6] hover:border-[#F26722]/50'
                      }`}
                    >
                      + {token}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                list="ref-tests-list"
                value={form.diagnosticTests}
                onChange={(e) => setForm({ ...form, diagnosticTests: e.target.value })}
                placeholder={lang === 'bn' ? 'উপর থেকে ক্লিক করুন বা লিখুন (CBC, USG, ECG...)' : 'Click above or type tests...'}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <datalist id="ref-tests-list">
                {activeTests.map((tst) => (
                  <option key={tst.testId} value={tst.testName} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'RP জমা অবস্থা' : 'RP Submission Status'}
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['Not Submitted', 'Submitted', 'Verified'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setForm({ ...form, submissionStatus: st })}
                    className={`py-1.5 px-1 text-[11px] font-semibold rounded-md transition-colors ${
                      form.submissionStatus === st
                        ? st === 'Verified'
                          ? 'bg-emerald-600 text-white'
                          : st === 'Submitted'
                          ? 'bg-[#F26722] text-white'
                          : 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.statuses[st]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'লিঙ্কড অ্যাপয়েন্টমেন্ট আইডি' : 'Linked Appointment ID'}
              </label>
              <input
                type="text"
                value={form.relatedAppointmentId}
                onChange={(e) => setForm({ ...form, relatedAppointmentId: e.target.value })}
                disabled={Boolean(editing) && !isSuperAdmin}
                placeholder="APT-..."
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              disabled={saving || Boolean(formDuplicateAlert)}
              className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#F26722] text-white rounded-lg disabled:opacity-50"
            >
              {saving ? t.common.loading : editing ? t.common.update : t.common.save}
            </button>
          </div>
        </form>
      )}

      {/* A4 Print Layout Mode */}
      {printPreview ? (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] text-white text-xs font-medium rounded-lg"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট / PDF সংরক্ষণ' : 'Print / Save A4 PDF'}
            </button>
          </div>
          <PrintReportLayout
            title={
              activeTab === 'pc_doctors'
                ? lang === 'bn'
                  ? 'পিসি ডাক্তার পারফরম্যান্স রিপোর্ট'
                  : 'PC DOCTOR REFERRAL PERFORMANCE REPORT'
                : activeTab === 'monthly_summary'
                ? lang === 'bn'
                  ? 'মাসিক রেফারেল ও পারফরম্যান্স সারসংক্ষেপ'
                  : 'MONTHLY REFERRAL & PERFORMANCE SUMMARY'
                : lang === 'bn'
                ? 'রেফারেল রেজিস্টার রিপোর্ট'
                : 'REFERRAL REGISTER REPORT'
            }
            subtitle={periodSubtitle}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={today}
          >
            {activeTab === 'pc_doctors' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-800">
                    <th className="py-2 px-2">PC Doctor</th>
                    <th className="py-2 px-2 text-right">Referrals</th>
                    <th className="py-2 px-2 text-right">Unlinked Apts</th>
                    <th className="py-2 px-2 text-right">Unique Pts</th>
                    <th className="py-2 px-2 text-right">Not Sub</th>
                    <th className="py-2 px-2 text-right">Submitted</th>
                    <th className="py-2 px-2 text-right">Verified</th>
                    <th className="py-2 px-2 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredPcDoctors.map((r) => (
                    <tr key={r.key}>
                      <td className="py-2 px-2 font-medium">{r.pcDoctorName}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.referrals}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.unlinkedAppointments}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-bold">{r.uniquePatients}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.rpNotSubmitted}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.rpSubmitted}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.rpVerified}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{r.submissionRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : activeTab === 'monthly_summary' ? (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-800">
                    <th className="py-2 px-2">Source</th>
                    <th className="py-2 px-2 text-right">Referrals</th>
                    <th className="py-2 px-2 text-right">Unlinked Apts</th>
                    <th className="py-2 px-2 text-right">Unique Patients</th>
                    <th className="py-2 px-2 text-right">Submitted</th>
                    <th className="py-2 px-2 text-right">Verified</th>
                    <th className="py-2 px-2 text-right">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sourceSummaryRows.map((s) => (
                    <tr key={s.source}>
                      <td className="py-2 px-2 font-medium">{s.source}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.referrals}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.unlinkedAppointments}</td>
                      <td className="py-2 px-2 text-right tabular-nums font-bold">{s.uniquePatients}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.submitted}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.verified}</td>
                      <td className="py-2 px-2 text-right tabular-nums">{s.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-800">
                    <th className="py-2 px-2">Referral ID</th>
                    <th className="py-2 px-2">Date</th>
                    <th className="py-2 px-2">Patient</th>
                    <th className="py-2 px-2">Source</th>
                    <th className="py-2 px-2">Tests</th>
                    <th className="py-2 px-2">RP Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredRegister.map((r) => (
                    <tr key={r.referralId}>
                      <td className="py-2 px-2 font-mono">{r.referralId}</td>
                      <td className="py-2 px-2 tabular-nums">{formatDisplayDate(r.date)}</td>
                      <td className="py-2 px-2">{r.patientName} ({r.patientMobile})</td>
                      <td className="py-2 px-2">
                        {getReferralSourceLabel(r.referralSourceType, lang)} —{' '}
                        {[r.pcDoctorName, r.staffName, r.marketingPersonName].filter(Boolean).join(' / ') || 'Direct'}
                      </td>
                      <td className="py-2 px-2">{r.diagnosticTests || '-'}</td>
                      <td className="py-2 px-2">{r.submissionStatus}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </PrintReportLayout>
        </div>
      ) : activeTab === 'register' ? (
        /* TAB 1: Referral Register Table */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-3 px-4 font-semibold">Referral ID</th>
                  <th className="py-3 px-4 font-semibold">{t.common.date}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'উৎস ও রেফারার' : 'Source & Referrer'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'টেস্টসমূহ' : 'Tests'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'RP অবস্থা' : 'RP Status'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRegister.map((r) => {
                  const locked = r.submissionStatus === 'Verified' && !isSuperAdmin;
                  return (
                    <tr key={r.referralId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-[#F26722]">
                        <p>{r.referralId}</p>
                        {r.relatedAppointmentId && (
                          <p className="text-[11.5px] text-slate-400">Apt: {r.relatedAppointmentId}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 tabular-nums text-xs text-slate-600">{formatDisplayDate(r.date)}</td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{r.patientName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {r.patientId} · {r.patientMobile}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs space-y-0.5">
                        <p className="font-medium text-slate-800">{getReferralSourceLabel(r.referralSourceType, lang)}</p>
                        {r.pcDoctorName && (
                          <p className="text-slate-600">
                            <span className="font-semibold text-[#C9480B]">{lang === 'bn' ? 'পিসি ডা.:' : 'PC Dr:'}</span> {r.pcDoctorName}
                          </p>
                        )}
                        {r.staffName && (
                          <p className="text-slate-600">
                            <span className="font-semibold text-slate-700">{lang === 'bn' ? 'স্টাফ:' : 'Staff:'}</span> {r.staffName}
                          </p>
                        )}
                        {r.marketingPersonName && (
                          <p className="text-slate-600">
                            <span className="font-semibold text-amber-700">{lang === 'bn' ? 'মার্কেটিং:' : 'Mkt:'}</span> {r.marketingPersonName}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{r.diagnosticTests || '-'}</td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border ${
                            r.submissionStatus === 'Verified'
                              ? 'bg-emerald-50 border-emerald-200 text-[#047857]'
                              : r.submissionStatus === 'Submitted'
                              ? 'bg-[#FFF0E6] border-[#F26722]/30 text-[#C9480B]'
                              : r.submissionStatus === 'Cancelled'
                              ? 'bg-slate-100 border-slate-200 text-slate-500'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          {t.statuses[r.submissionStatus]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {confirmArchiveId === r.referralId ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleArchive(r)}
                              className="px-2 py-1 rounded bg-[#BE123C] text-white text-xs font-medium"
                            >
                              {t.common.yes}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId(null)}
                              className="px-2 py-1 rounded border border-slate-300 text-xs"
                            >
                              {t.common.no}
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {r.submissionStatus === 'Not Submitted' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleQuickRpSubmit(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#047857] hover:bg-[#065f46] text-white text-xs font-semibold"
                                title={lang === 'bn' ? 'এক ক্লিকে RP জমা দিন' : 'Quick Submit RP'}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                {lang === 'bn' ? 'RP জমা' : 'Submit'}
                              </button>
                            )}
                            {locked ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-500 text-xs"
                                title={lang === 'bn' ? 'যাচাইকৃত রেকর্ড লক করা' : 'Verified RP locked'}
                              >
                                <Lock className="w-3 h-3" />
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openEdit(r)}
                                className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                                title={t.common.edit}
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(r.referralId)}
                                className="p-1.5 rounded-lg border border-[#9A3406]/35 text-[#F26722] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredRegister.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-sm text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'pc_doctors' ? (
        /* TAB 2: PC Doctor Performance */
        <div className="space-y-4">
          {selectedPcDoctorRow && (
            <div className="bg-white border border-[#F26722]/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
                <div>
                  <p className="text-xs text-slate-500">
                    {lang === 'bn' ? 'পিসি ডাক্তার-ভিত্তিক রেফার করা রোগীর তালিকা' : 'PC Doctor Referred Patients Detail'}
                  </p>
                  <h4 className="text-sm font-bold text-slate-900">
                    {selectedPcDoctorRow.pcDoctorName} · {selectedPcDoctorRow.uniquePatients}{' '}
                    {lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedPcDoctorKey(null)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  {t.common.cancel}
                </button>
              </div>
              <div className="overflow-x-auto max-h-64">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="py-2 px-3">Referral ID</th>
                      <th className="py-2 px-3">{t.common.date}</th>
                      <th className="py-2 px-3">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                      <th className="py-2 px-3">{lang === 'bn' ? 'টেস্ট' : 'Tests'}</th>
                      <th className="py-2 px-3">{lang === 'bn' ? 'RP অবস্থা' : 'RP Status'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedPcDoctorRow.referralRecords.map((rec) => (
                      <tr key={rec.referralId}>
                        <td className="py-2 px-3 font-mono text-[#F26722]">{rec.referralId}</td>
                        <td className="py-2 px-3 tabular-nums">{formatDisplayDate(rec.date)}</td>
                        <td className="py-2 px-3">
                          {rec.patientName} ({rec.patientMobile})
                        </td>
                        <td className="py-2 px-3">{rec.diagnosticTests || '-'}</td>
                        <td className="py-2 px-3 font-medium">{t.statuses[rec.submissionStatus]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'পিসি ডাক্তারের নাম' : 'PC Doctor Name'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'মোট রেফারেল' : 'Referrals'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'অতিরিক্ত সিরিয়াল' : 'Unlinked Apts'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.statuses['Not Submitted']}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.statuses.Submitted}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.statuses.Verified}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'RP হার' : 'RP Rate'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredPcDoctors.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{row.pcDoctorName}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-[#F26722]">{row.referrals}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">{row.unlinkedAppointments}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-slate-900">{row.uniquePatients}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-amber-700">{row.rpNotSubmitted}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#F26722]">{row.rpSubmitted}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#047857]">{row.rpVerified}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold text-slate-700">
                        {row.submissionRate}%
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedPcDoctorKey(row.key)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {lang === 'bn' ? 'বিস্তারিত' : 'Details'}
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredPcDoctors.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-sm text-slate-500">
                        {t.common.noRecords}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 3: Monthly Source & Cross-Team Performance Summary */
        <div className="space-y-5">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900">
                {lang === 'bn'
                  ? `উৎস-ভিত্তিক রেফারেল ও একক রোগী হিসাব (${periodSubtitle})`
                  : `Source-wise Deduplicated Referral Breakdown (${periodSubtitle})`}
              </h3>
              <span className="inline-flex items-center gap-1 text-[11.5px] text-[#047857] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'ডাবল-কাউন্টিং সুরক্ষিত' : 'Double-Counting Guarded'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'উৎস' : 'Source'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'মোট সিরিয়াল' : 'Appointments'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'আনলিঙ্কড সিরিয়াল' : 'Unlinked Apts'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'একক রেফারেল' : 'Referrals'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'একক রোগী' : 'Unique Patients'}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.statuses['Not Submitted']}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.statuses.Submitted}</th>
                    <th className="py-3 px-4 font-semibold text-right">{t.statuses.Verified}</th>
                    <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'RP %' : 'RP %'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sourceSummaryRows.map((s) => (
                    <tr key={s.source} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-slate-900">{getReferralSourceLabel(s.source, lang)}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">{s.appointments}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">{s.unlinkedAppointments}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-[#F26722]">{s.referrals}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-bold text-slate-900">{s.uniquePatients}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-amber-700">{s.notSubmitted}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#F26722]">{s.submitted}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-[#047857]">{s.verified}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-semibold">{s.rate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top Performers Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
                {lang === 'bn' ? 'শীর্ষ পিসি ডাক্তার (একক রোগী)' : 'Top PC Doctors (Unique Patients)'}
              </h4>
              <div className="space-y-1.5 text-xs">
                {pcDoctorPerf.rows.slice(0, 6).map((row) => (
                  <div key={row.key} className="flex items-center justify-between py-1">
                    <span className="font-medium text-slate-800 truncate pr-2">{row.pcDoctorName}</span>
                    <span className="tabular-nums font-bold text-[#F26722] shrink-0">
                      {row.uniquePatients} ({row.referrals} ref)
                    </span>
                  </div>
                ))}
                {pcDoctorPerf.rows.length === 0 && <p className="text-slate-400">{t.common.noRecords}</p>}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
                {lang === 'bn' ? 'শীর্ষ স্টাফ (একক রোগী)' : 'Top Staff Performance (Unique Patients)'}
              </h4>
              <div className="space-y-1.5 text-xs">
                {[...staffPerfRows]
                  .filter((r) => r.uniquePatientsServed > 0 || r.referrals > 0)
                  .sort((a, b) => b.uniquePatientsServed - a.uniquePatientsServed)
                  .slice(0, 6)
                  .map((row) => (
                    <div key={row.staff.staffId} className="flex items-center justify-between py-1">
                      <span className="font-medium text-slate-800 truncate pr-2">
                        #{row.staff.staffNumber} {row.staff.name}
                      </span>
                      <span className="tabular-nums font-bold text-[#047857] shrink-0">
                        {row.uniquePatientsServed} ({row.referrals} ref)
                      </span>
                    </div>
                  ))}
                {staffPerfRows.every((r) => r.uniquePatientsServed === 0) && (
                  <p className="text-slate-400">{t.common.noRecords}</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-bold text-slate-900 border-b border-slate-100 pb-2">
                {lang === 'bn' ? 'শীর্ষ মার্কেটিং কর্মী (একক রোগী)' : 'Top Marketing Personnel (Unique Patients)'}
              </h4>
              <div className="space-y-1.5 text-xs">
                {marketingPerfRows
                  .filter((r) => r.uniquePatients > 0 || r.referrals > 0)
                  .slice(0, 6)
                  .map((row) => (
                    <div key={row.person.marketingId} className="flex items-center justify-between py-1">
                      <span className="font-medium text-slate-800 truncate pr-2">{row.person.name}</span>
                      <span className="tabular-nums font-bold text-[#F26722] shrink-0">
                        {row.uniquePatients} ({row.referrals} ref)
                      </span>
                    </div>
                  ))}
                {marketingPerfRows.every((r) => r.uniquePatients === 0) && (
                  <p className="text-slate-400">{t.common.noRecords}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
