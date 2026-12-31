import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Banknote,
  Building2,
  Calendar,
  CalendarDays,
  Check,
  ClipboardList,
  Clock,
  Edit2,
  FileSpreadsheet,
  FileText,
  MapPin,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Stethoscope,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useConfirm } from '../context/ConfirmContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { PcDoctorAutocomplete } from '../components/PcDoctorAutocomplete';
import { DateInput } from '../components/DateInput';
import { TRANSLATIONS } from '../i18n/translations';
import {
  Appointment,
  AppointmentStatus,
  AttendanceStatus,
  CLINICAL_DEPARTMENT_GROUP_LABEL,
  CLINICAL_DEPARTMENTS,
  formatSerialCode,
  Gender,
  getAppointmentDocId,
  getReferralSourceLabel,
  getSerialTypeLabel,
  matchesClinicalDepartment,
  normalizeClinicalDepartment,
  normalizeSerialType,
  ReferralSource,
  SerialType,
} from '../types/hospital';
import {
  createAppointmentSafe,
  savePatient,
  softArchiveRecord,
  updateAppointmentFields,
} from '../services/firestoreService';
import {
  formatBDT,
  formatDisplayDate,
  formatDisplayTime12h,
  formatFullDateWithDay,
  generateRecordId,
  getDhakaDateString,
  getWeekdayFromDateString,
  isValidBdPhone,
  shiftDateString,
  WeekdayKey,
} from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import {
  CHAMBER_DAY_ORDER,
  DAY_LABELS_BN as CHAMBER_DAY_LABELS_BN,
  DAY_SHORT_LABELS_BN,
  doesDoctorSitOnDate,
  formatChamberDaysLabel,
  getNextAvailableDatesForDoctor,
  getNextDatesForWeekday,
  getWeekdayOccurrenceLabelBn,
  hasSurgeryAvailable,
} from '../data/chamberDoctors';

const DAY_LABELS_BN: Record<string, string> = DAY_SHORT_LABELS_BN;

interface AppointmentsPageProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

type StatusFilterOption = 'ALL' | 'Waiting' | 'Present' | 'Absent' | 'Cancelled';
type SerialTypeFilterOption = 'ALL' | SerialType;

export function AppointmentsPage({ onToast }: AppointmentsPageProps) {
  const { lang, userAccount, demoMode, settings, isSuperAdmin } = useAuth();
  const confirm = useConfirm();
  const {
    doctors,
    staff,
    marketingPersons,
    patients,
    appointments,
    preselectedPatientId,
    setPreselectedPatientId,
    preselectedBooking,
    setPreselectedBooking,
    refreshAll,
    setDemoStore,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const [dateFilter, setDateFilter] = useState(getDhakaDateString());
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  const [serialTypeFilter, setSerialTypeFilter] = useState<SerialTypeFilterOption>('ALL');
  const [printListMode, setPrintListMode] = useState<SerialTypeFilterOption>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingApt, setEditingApt] = useState<Appointment | null>(null);
  const [confirmArchiveDocId, setConfirmArchiveDocId] = useState<string | null>(null);
  const [printPreview, setPrintPreview] = useState(false);
  const [slipApt, setSlipApt] = useState<Appointment | null>(null);
  const [saving, setSaving] = useState(false);

  const [patientSearch, setPatientSearch] = useState('');
  const [selectedExistingPatientId, setSelectedExistingPatientId] = useState('');

  const [form, setForm] = useState({
    date: getDhakaDateString(),
    department: 'ALL',
    doctorId: '',
    serialType: 'Consultation' as SerialType,
    patientName: '',
    patientAge: '30',
    patientGender: 'Male' as Gender,
    patientMobile: '',
    patientAddress: '',
    pcDoctorName: '',
    staffId: '',
    customStaffName: '',
    marketingId: '',
    referralSource: 'General/Direct' as ReferralSource,
    appointmentFee: '',
    appointmentStatus: 'Booked' as AppointmentStatus,
    attendanceStatus: 'Waiting' as AttendanceStatus,
    notes: '',
  });

  const [editForm, setEditForm] = useState({
    date: '',
    serialNumber: '1',
    serialType: 'Consultation' as SerialType,
    doctorId: '',
    patientName: '',
    patientMobile: '',
    patientAddress: '',
    appointmentStatus: 'Booked' as AppointmentStatus,
    attendanceStatus: 'Waiting' as AttendanceStatus,
    referralSource: 'General/Direct' as ReferralSource,
    pcDoctorName: '',
    staffId: '',
    customStaffName: '',
    marketingId: '',
    appointmentFee: '600',
    notes: '',
  });

  const activeDoctors = useMemo(() => doctors.filter((d) => d.status === 'Active'), [doctors]);
  const getDoctorDept = (specialty?: string) => normalizeClinicalDepartment(specialty) || 'General';

  const filterDepartmentOptions = useMemo(() => {
    const list: string[] = [...CLINICAL_DEPARTMENTS];
    doctors.forEach((d) => {
      const normalized = getDoctorDept(d.specialty);
      if (normalized && !list.includes(normalized)) list.push(normalized);
    });
    return list;
  }, [doctors]);

  const formDepartmentOptions = useMemo(() => {
    const list: string[] = [...CLINICAL_DEPARTMENTS];
    activeDoctors.forEach((d) => {
      const normalized = getDoctorDept(d.specialty);
      if (normalized && !list.includes(normalized)) list.push(normalized);
    });
    return list;
  }, [activeDoctors]);

  const filterWeekday = useMemo(
    () => (dateFilter ? getWeekdayFromDateString(dateFilter) : null),
    [dateFilter]
  );

  const formWeekday = useMemo(
    () => (form.date ? getWeekdayFromDateString(form.date) : null),
    [form.date]
  );

  const filteredDoctorOptions = useMemo(() => {
    if (departmentFilter === 'ALL') return doctors;
    return doctors.filter((d) => matchesClinicalDepartment(d.specialty, departmentFilter));
  }, [doctors, departmentFilter]);

  const formDoctorOptions = useMemo(() => {
    const base =
      !form.department || form.department === 'ALL'
        ? activeDoctors
        : activeDoctors.filter((d) => matchesClinicalDepartment(d.specialty, form.department));
    const open: typeof activeDoctors = [];
    const other: typeof activeDoctors = [];
    base.forEach((d) => {
      if (form.date && doesDoctorSitOnDate(d, form.date).sits) {
        open.push(d);
      } else {
        other.push(d);
      }
    });
    return { open, other, all: [...open, ...other] };
  }, [activeDoctors, form.department, form.date]);

  const upcomingDatesForFormWeekday = useMemo(() => {
    if (!formWeekday) return [];
    const baseToday = getDhakaDateString();
    return getNextDatesForWeekday(formWeekday.key, baseToday, 4);
  }, [formWeekday]);

  const selectedFilterDoctor = useMemo(
    () => (doctorFilter !== 'ALL' ? doctors.find((d) => d.doctorId === doctorFilter) || null : null),
    [doctors, doctorFilter]
  );

  const selectedFormDoctor = useMemo(
    () => (form.doctorId ? doctors.find((d) => d.doctorId === form.doctorId) || null : null),
    [doctors, form.doctorId]
  );

  const filterDoctorDateCheck = useMemo(() => {
    if (!selectedFilterDoctor || !dateFilter) return null;
    return doesDoctorSitOnDate(selectedFilterDoctor, dateFilter);
  }, [selectedFilterDoctor, dateFilter]);

  const formDoctorDateCheck = useMemo(() => {
    if (!selectedFormDoctor || !form.date) return null;
    return doesDoctorSitOnDate(selectedFormDoctor, form.date);
  }, [selectedFormDoctor, form.date]);

  const isFilterDoctorSitting = filterDoctorDateCheck ? filterDoctorDateCheck.sits : null;
  const isFormDoctorSitting = formDoctorDateCheck ? formDoctorDateCheck.sits : null;

  const selectedFormDoctorNextDates = useMemo(() => {
    if (!selectedFormDoctor) return [];
    return getNextAvailableDatesForDoctor(selectedFormDoctor, getDhakaDateString(), 8);
  }, [selectedFormDoctor]);

  const formDoctorDateStats = useMemo(() => {
    if (!selectedFormDoctor || !form.date) {
      return {
        total: 0,
        consultationCount: 0,
        reportShowCount: 0,
        present: 0,
        waiting: 0,
        absent: 0,
        nextConsultationSerial: 1,
        nextReportSerial: 1,
        nextSerial: 1,
      };
    }
    const dayList = appointments.filter(
      (a) => a.date === form.date && a.doctorId === selectedFormDoctor.doctorId
    );
    const consultList = dayList.filter((a) => normalizeSerialType(a.serialType) === 'Consultation');
    const reportList = dayList.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow');
    const maxConsult = consultList.length > 0 ? Math.max(...consultList.map((a) => a.serialNumber)) : 0;
    const maxReport = reportList.length > 0 ? Math.max(...reportList.map((a) => a.serialNumber)) : 0;
    const valid = dayList.filter((a) => a.appointmentStatus !== 'Cancelled');
    const validConsult = valid.filter((a) => normalizeSerialType(a.serialType) === 'Consultation');
    const validReport = valid.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow');
    return {
      total: valid.length,
      consultationCount: validConsult.length,
      reportShowCount: validReport.length,
      present: valid.filter((a) => a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed').length,
      waiting: valid.filter((a) => a.attendanceStatus === 'Waiting').length,
      absent: valid.filter((a) => a.attendanceStatus === 'Absent').length,
      nextConsultationSerial: maxConsult + 1,
      nextReportSerial: maxReport + 1,
      nextSerial: form.serialType === 'ReportShow' ? maxReport + 1 : maxConsult + 1,
    };
  }, [appointments, selectedFormDoctor, form.date, form.serialType]);

  const filterDoctorNextSerial = useMemo(() => {
    if (!selectedFilterDoctor || !dateFilter) return null;
    const dayList = appointments.filter(
      (a) => a.date === dateFilter && a.doctorId === selectedFilterDoctor.doctorId
    );
    const maxConsult = dayList
      .filter((a) => normalizeSerialType(a.serialType) === 'Consultation')
      .reduce((m, a) => Math.max(m, a.serialNumber), 0);
    const maxReport = dayList
      .filter((a) => normalizeSerialType(a.serialType) === 'ReportShow')
      .reduce((m, a) => Math.max(m, a.serialNumber), 0);
    return { consultation: maxConsult + 1, reportShow: maxReport + 1 };
  }, [appointments, selectedFilterDoctor, dateFilter]);

  const selectedFilterDoctorNextDates = useMemo(() => {
    if (!selectedFilterDoctor) return [];
    return getNextAvailableDatesForDoctor(selectedFilterDoctor, getDhakaDateString(), 8);
  }, [selectedFilterDoctor]);

  const selectedFilterDoctorUpcomingBookings = useMemo(() => {
    if (!selectedFilterDoctor) return [] as Array<{ date: string; consultation: number; reportShow: number }>;
    const todayStr = getDhakaDateString();
    const map = new Map<string, { consultation: number; reportShow: number }>();
    appointments.forEach((a) => {
      if (a.doctorId !== selectedFilterDoctor.doctorId) return;
      if (a.appointmentStatus === 'Cancelled') return;
      if (!a.date || a.date < todayStr) return;
      const cur = map.get(a.date) || { consultation: 0, reportShow: 0 };
      if (normalizeSerialType(a.serialType) === 'ReportShow') cur.reportShow += 1;
      else cur.consultation += 1;
      map.set(a.date, cur);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, counts]) => ({ date, ...counts }))
      .slice(0, 10);
  }, [appointments, selectedFilterDoctor]);

  const getDoctorDateSerialSummary = (doctorId: string, targetDate: string) => {
    const dayList = appointments.filter((a) => a.doctorId === doctorId && a.date === targetDate);
    const valid = dayList.filter((a) => a.appointmentStatus !== 'Cancelled');
    const maxConsult = dayList
      .filter((a) => normalizeSerialType(a.serialType) === 'Consultation')
      .reduce((m, a) => Math.max(m, a.serialNumber), 0);
    const maxReport = dayList
      .filter((a) => normalizeSerialType(a.serialType) === 'ReportShow')
      .reduce((m, a) => Math.max(m, a.serialNumber), 0);
    return {
      consultation: valid.filter((a) => normalizeSerialType(a.serialType) === 'Consultation').length,
      reportShow: valid.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow').length,
      nextConsultation: maxConsult + 1,
      nextReportShow: maxReport + 1,
    };
  };

  const selectedFilterDoctorScheduleOverrides = useMemo(() => {
    if (!selectedFilterDoctor) return { extra: [] as string[], off: [] as string[] };
    const todayStr = getDhakaDateString();
    const extra = Array.from(new Set(selectedFilterDoctor.extraChamberDates || []))
      .filter((d) => d >= todayStr)
      .sort()
      .slice(0, 6);
    const off = Array.from(new Set(selectedFilterDoctor.unavailableDates || []))
      .filter((d) => d >= todayStr)
      .sort()
      .slice(0, 6);
    return { extra, off };
  }, [selectedFilterDoctor]);

  const selectedDoctorBreakdown = useMemo(() => {
    const scope = selectedFilterDoctor
      ? appointments.filter(
          (a) => a.doctorId === selectedFilterDoctor.doctorId && (!dateFilter || a.date === dateFilter)
        )
      : [];
    const valid = scope.filter((a) => a.appointmentStatus !== 'Cancelled');
    const consultValid = valid.filter((a) => normalizeSerialType(a.serialType) === 'Consultation');
    const reportValid = valid.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow');
    const isPresent = (a: Appointment) =>
      a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed';
    return {
      total: valid.length,
      cancelled: scope.length - valid.length,
      consultation: {
        total: consultValid.length,
        present: consultValid.filter(isPresent).length,
        waiting: consultValid.filter((a) => !isPresent(a) && a.attendanceStatus === 'Waiting').length,
        absent: consultValid.filter((a) => a.attendanceStatus === 'Absent').length,
        fees: consultValid.filter(isPresent).reduce((s, a) => s + a.appointmentFee, 0),
        expectedFees: consultValid.reduce((s, a) => s + a.appointmentFee, 0),
      },
      reportShow: {
        total: reportValid.length,
        present: reportValid.filter(isPresent).length,
        waiting: reportValid.filter((a) => !isPresent(a) && a.attendanceStatus === 'Waiting').length,
        absent: reportValid.filter((a) => a.attendanceStatus === 'Absent').length,
        fees: reportValid.filter(isPresent).reduce((s, a) => s + a.appointmentFee, 0),
      },
    };
  }, [appointments, selectedFilterDoctor, dateFilter]);

  const doctorDateCountsMap = useMemo(() => {
    const map = new Map<string, { consultation: number; reportShow: number }>();
    appointments.forEach((a) => {
      if (dateFilter && a.date !== dateFilter) return;
      if (a.appointmentStatus === 'Cancelled') return;
      const cur = map.get(a.doctorId) || { consultation: 0, reportShow: 0 };
      if (normalizeSerialType(a.serialType) === 'ReportShow') {
        cur.reportShow += 1;
      } else {
        cur.consultation += 1;
      }
      map.set(a.doctorId, cur);
    });
    return map;
  }, [appointments, dateFilter]);

  const quickDoctorList = useMemo(() => {
    const base = filteredDoctorOptions.filter((d) => d.status === 'Active');
    const sitting: typeof base = [];
    const withSerials: typeof base = [];
    const rest: typeof base = [];
    base.forEach((d) => {
      const counts = doctorDateCountsMap.get(d.doctorId);
      const hasCount = Boolean(counts && (counts.consultation > 0 || counts.reportShow > 0));
      const sits = dateFilter ? doesDoctorSitOnDate(d, dateFilter).sits : false;
      if (sits) sitting.push(d);
      else if (hasCount) withSerials.push(d);
      else rest.push(d);
    });
    return [...sitting, ...withSerials, ...rest];
  }, [filteredDoctorOptions, doctorDateCountsMap, dateFilter]);

  const activeStaff = useMemo(
    () => staff.filter((s) => s.status === 'Active').sort((a, b) => a.staffNumber - b.staffNumber),
    [staff]
  );
  const activeMarketing = useMemo(
    () => marketingPersons.filter((m) => m.status === 'Active'),
    [marketingPersons]
  );

  // Consume patient handoff from PatientsPage
  useEffect(() => {
    if (!preselectedPatientId) return;
    const found = patients.find((p) => p.patientId === preselectedPatientId);
    if (found) {
      setSelectedExistingPatientId(found.patientId);
      setForm((prev) => ({
        ...prev,
        date: dateFilter || getDhakaDateString(),
        department: departmentFilter !== 'ALL' ? departmentFilter : prev.department,
        doctorId:
          doctorFilter !== 'ALL' && activeDoctors.some((d) => d.doctorId === doctorFilter)
            ? doctorFilter
            : prev.doctorId,
        appointmentFee:
          doctorFilter !== 'ALL'
            ? (() => {
                const matched = activeDoctors.find((d) => d.doctorId === doctorFilter);
                return matched ? String(matched.appointmentFee) : prev.appointmentFee;
              })()
            : prev.appointmentFee,
        patientName: found.name,
        patientAge: found.age,
        patientGender: found.gender,
        patientMobile: found.mobile,
        patientAddress: found.address,
      }));
      setEditingApt(null);
      setShowForm(true);
    }
    setPreselectedPatientId(null);
  }, [preselectedPatientId, patients, activeDoctors, dateFilter, departmentFilter, doctorFilter, setPreselectedPatientId]);

  // Consume direct booking handoff from Dashboard doctor cards
  useEffect(() => {
    if (!preselectedBooking) return;
    const targetDate = preselectedBooking.date || getDhakaDateString();
    const matchedDoc = preselectedBooking.doctorId
      ? doctors.find((d) => d.doctorId === preselectedBooking.doctorId)
      : null;

    setDateFilter(targetDate);
    if (matchedDoc) {
      const dept = getDoctorDept(matchedDoc.specialty);
      setDepartmentFilter(dept);
      setDoctorFilter(matchedDoc.doctorId);
      setForm((prev) => ({
        ...prev,
        date: targetDate,
        department: dept,
        doctorId: matchedDoc.doctorId,
        appointmentFee: String(matchedDoc.appointmentFee),
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        date: targetDate,
      }));
    }
    setEditingApt(null);
    setShowForm(true);
    setPreselectedBooking(null);
  }, [preselectedBooking, doctors, setPreselectedBooking]);

  const matchingPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return [];
    return patients
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.mobile.includes(q) ||
          p.patientId.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [patients, patientSearch]);

  const baseFilteredAppointments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...appointments]
      .filter((a) => {
        if (dateFilter && a.date !== dateFilter) return false;
        if (departmentFilter !== 'ALL') {
          const doc = doctors.find((d) => d.doctorId === a.doctorId);
          if (!doc || !matchesClinicalDepartment(doc.specialty, departmentFilter)) return false;
        }
        if (doctorFilter !== 'ALL' && a.doctorId !== doctorFilter) return false;
        if (!q) return true;
        return (
          a.patientName.toLowerCase().includes(q) ||
          a.patientMobile.includes(q) ||
          a.doctorName.toLowerCase().includes(q) ||
          a.staffName.toLowerCase().includes(q) ||
          a.pcDoctorName.toLowerCase().includes(q) ||
          a.appointmentId.toLowerCase().includes(q) ||
          a.patientId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        if (a.doctorName !== b.doctorName) return a.doctorName.localeCompare(b.doctorName);
        const typeOrderA = normalizeSerialType(a.serialType) === 'ReportShow' ? 1 : 0;
        const typeOrderB = normalizeSerialType(b.serialType) === 'ReportShow' ? 1 : 0;
        if (typeOrderA !== typeOrderB) return typeOrderA - typeOrderB;
        return a.serialNumber - b.serialNumber;
      });
  }, [appointments, dateFilter, departmentFilter, doctorFilter, doctors, searchTerm]);

  const typeCounts = useMemo(() => {
    const valid = baseFilteredAppointments.filter((a) => a.appointmentStatus !== 'Cancelled');
    return {
      all: valid.length,
      consultation: valid.filter((a) => normalizeSerialType(a.serialType) === 'Consultation').length,
      reportShow: valid.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow').length,
    };
  }, [baseFilteredAppointments]);

  const statusFilteredAppointments = useMemo(() => {
    return baseFilteredAppointments.filter((a) => {
      if (statusFilter === 'ALL') return true;
      if (statusFilter === 'Cancelled') return a.appointmentStatus === 'Cancelled';
      if (a.appointmentStatus === 'Cancelled') return false;
      if (statusFilter === 'Present') {
        return a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed';
      }
      return a.attendanceStatus === statusFilter;
    });
  }, [baseFilteredAppointments, statusFilter]);

  const filteredAppointments = useMemo(() => {
    if (serialTypeFilter === 'ALL') return statusFilteredAppointments;
    return statusFilteredAppointments.filter((a) => normalizeSerialType(a.serialType) === serialTypeFilter);
  }, [statusFilteredAppointments, serialTypeFilter]);

  const printConsultationList = useMemo(
    () =>
      statusFilteredAppointments
        .filter((a) => normalizeSerialType(a.serialType) === 'Consultation')
        .sort((a, b) => a.doctorName.localeCompare(b.doctorName) || a.serialNumber - b.serialNumber),
    [statusFilteredAppointments]
  );

  const printReportShowList = useMemo(
    () =>
      statusFilteredAppointments
        .filter((a) => normalizeSerialType(a.serialType) === 'ReportShow')
        .sort((a, b) => a.doctorName.localeCompare(b.doctorName) || a.serialNumber - b.serialNumber),
    [statusFilteredAppointments]
  );

  const filteredConsultationAppointments = useMemo(
    () => statusFilteredAppointments.filter((a) => normalizeSerialType(a.serialType) === 'Consultation'),
    [statusFilteredAppointments]
  );

  const filteredReportShowAppointments = useMemo(
    () => statusFilteredAppointments.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow'),
    [statusFilteredAppointments]
  );

  const summary = useMemo(() => {
    const valid = baseFilteredAppointments.filter((a) => a.appointmentStatus !== 'Cancelled');
    const actualPresent = valid.filter(
      (a) => a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed'
    ).length;
    const absent = valid.filter((a) => a.attendanceStatus === 'Absent').length;
    const waiting = valid.filter((a) => a.attendanceStatus === 'Waiting').length;
    const consultationCount = valid.filter((a) => normalizeSerialType(a.serialType) === 'Consultation').length;
    const reportShowCount = valid.filter((a) => normalizeSerialType(a.serialType) === 'ReportShow').length;
    const totalFees = valid
      .filter((a) => a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed')
      .reduce((sum, a) => sum + a.appointmentFee, 0);
    return { total: valid.length, consultationCount, reportShowCount, actualPresent, absent, waiting, totalFees };
  }, [baseFilteredAppointments]);

  const selectExistingPatient = (patientId: string) => {
    const found = patients.find((p) => p.patientId === patientId);
    if (!found) return;
    setSelectedExistingPatientId(found.patientId);
    setForm((prev) => ({
      ...prev,
      patientName: found.name,
      patientAge: found.age,
      patientGender: found.gender,
      patientMobile: found.mobile,
      patientAddress: found.address,
    }));
    setPatientSearch('');
  };

  const handleFilterDepartmentChange = (dept: string) => {
    setDepartmentFilter(dept);
    if (dept === 'ALL') return;
    if (doctorFilter !== 'ALL') {
      const currentDoc = doctors.find((d) => d.doctorId === doctorFilter);
      if (!currentDoc || !matchesClinicalDepartment(currentDoc.specialty, dept)) {
        setDoctorFilter('ALL');
      }
    }
  };

  const handleFormDepartmentChange = (dept: string) => {
    setForm((prev) => {
      if (dept === 'ALL') {
        return { ...prev, department: 'ALL' };
      }
      const currentDoc = doctors.find((d) => d.doctorId === prev.doctorId);
      const keepDoc = currentDoc && matchesClinicalDepartment(currentDoc.specialty, dept);
      return {
        ...prev,
        department: dept,
        doctorId: keepDoc ? prev.doctorId : '',
        appointmentFee: keepDoc ? prev.appointmentFee : '',
      };
    });
  };

  const handleDoctorChange = (doctorId: string) => {
    const docItem = doctors.find((d) => d.doctorId === doctorId);
    setForm((prev) => ({
      ...prev,
      department:
        prev.department === 'ALL'
          ? 'ALL'
          : docItem
          ? getDoctorDept(docItem.specialty)
          : prev.department,
      doctorId,
      appointmentFee:
        prev.serialType === 'ReportShow'
          ? '0'
          : docItem
          ? String(docItem.appointmentFee)
          : '',
    }));
  };

  const handleSerialTypeChange = (nextType: SerialType) => {
    setForm((prev) => {
      const docItem = doctors.find((d) => d.doctorId === prev.doctorId);
      const nextFee =
        nextType === 'ReportShow'
          ? '0'
          : docItem
          ? String(docItem.appointmentFee)
          : prev.appointmentFee;
      return { ...prev, serialType: nextType, appointmentFee: nextFee };
    });
  };

  const handleFormWeekdayClick = (weekdayKey: WeekdayKey) => {
    const nextDate = getNextDatesForWeekday(weekdayKey, getDhakaDateString(), 1)[0];
    if (nextDate) {
      setForm((prev) => ({ ...prev, date: nextDate }));
    }
  };

  const handleFilterWeekdayClick = (weekdayKey: WeekdayKey) => {
    const nextDate = getNextDatesForWeekday(weekdayKey, getDhakaDateString(), 1)[0];
    if (nextDate) {
      setDateFilter(nextDate);
    }
  };

  const formatChamberDays = (days?: string[]) => {
    if (!days || days.length === 0) return lang === 'bn' ? 'নির্ধারিত নয়' : 'Not set';
    return formatChamberDaysLabel(days, lang);
  };

  const handleOpenNewSerial = (forcedType?: SerialType, forcedDate?: string) => {
    setEditingApt(null);
    setPrintPreview(false);
    setSelectedExistingPatientId('');
    const preDoc =
      doctorFilter !== 'ALL' ? activeDoctors.find((d) => d.doctorId === doctorFilter) : null;
    const preDept = preDoc
      ? getDoctorDept(preDoc.specialty)
      : departmentFilter !== 'ALL' && formDepartmentOptions.includes(departmentFilter)
      ? departmentFilter
      : 'ALL';
    const initialType: SerialType =
      forcedType ?? (serialTypeFilter === 'ReportShow' ? 'ReportShow' : 'Consultation');
    const targetDate = forcedDate || dateFilter || getDhakaDateString();
    setForm({
      date: targetDate,
      department: preDept,
      doctorId: preDoc ? preDoc.doctorId : '',
      serialType: initialType,
      patientName: '',
      patientAge: '30',
      patientGender: 'Male',
      patientMobile: '',
      patientAddress: '',
      pcDoctorName: '',
      staffId: '',
      customStaffName: '',
      marketingId: '',
      referralSource: 'General/Direct',
      appointmentFee:
        initialType === 'ReportShow'
          ? '0'
          : preDoc
          ? String(preDoc.appointmentFee)
          : '',
      appointmentStatus: 'Booked',
      attendanceStatus: 'Waiting',
      notes: '',
    });
    setShowForm(true);
  };

  const openA4Print = (mode: SerialTypeFilterOption) => {
    setShowForm(false);
    setEditingApt(null);
    setSlipApt(null);
    setPrintListMode(mode);
    setPrintPreview(true);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const openSerialSlipPrint = (apt: Appointment) => {
    setShowForm(false);
    setEditingApt(null);
    setPrintPreview(false);
    setSlipApt(apt);
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const openEditAppointment = (apt: Appointment) => {
    setShowForm(false);
    setEditingApt(apt);
    const hasStaffMatch = Boolean(apt.staffId && staff.some((s) => s.staffId === apt.staffId));
    const useCustomStaff = !hasStaffMatch && Boolean(apt.staffName && apt.staffName.trim());
    setEditForm({
      date: apt.date,
      serialNumber: String(apt.serialNumber),
      serialType: normalizeSerialType(apt.serialType),
      doctorId: apt.doctorId,
      patientName: apt.patientName,
      patientMobile: apt.patientMobile,
      patientAddress: apt.patientAddress,
      appointmentStatus: apt.appointmentStatus,
      attendanceStatus: apt.attendanceStatus,
      referralSource: apt.referralSource,
      pcDoctorName: apt.pcDoctorName,
      staffId: useCustomStaff ? '__CUSTOM__' : apt.staffId,
      customStaffName: useCustomStaff ? apt.staffName : '',
      marketingId: apt.marketingId,
      appointmentFee: String(apt.appointmentFee),
      notes: apt.notes,
    });
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingApt) return;

    const fee = Number(editForm.appointmentFee);
    if (Number.isNaN(fee) || fee < 0) {
      onToast('error', t.common.invalidAmount);
      return;
    }

    if (!editForm.date || !editForm.doctorId || editForm.patientName.trim().length < 2) {
      onToast('error', t.common.requiredField);
      return;
    }
    if (editForm.patientMobile.trim() && !isValidBdPhone(editForm.patientMobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }

    if (isSuperAdmin) {
      const serialNum = Number(editForm.serialNumber);
      if (!Number.isInteger(serialNum) || serialNum < 1) {
        onToast('error', t.common.requiredField);
        return;
      }
    }

    const isCustomStaff = editForm.staffId === '__CUSTOM__';
    const staffObj = !isCustomStaff ? staff.find((s) => s.staffId === editForm.staffId) : undefined;
    const resolvedStaffId = isCustomStaff ? 'CUSTOM' : staffObj?.staffId || '';
    const resolvedStaffName = isCustomStaff
      ? editForm.customStaffName.trim()
      : staffObj?.name || '';
    const mktObj = marketingPersons.find((m) => m.marketingId === editForm.marketingId);
    const docObj = doctors.find((d) => d.doctorId === editForm.doctorId);
    const docId = getAppointmentDocId(editingApt);

    const prevType = normalizeSerialType(editingApt.serialType);
    const slotChanged =
      editForm.date !== editingApt.date ||
      editForm.doctorId !== editingApt.doctorId ||
      editForm.serialType !== prevType;

    let nextDemoSerial = editingApt.serialNumber;
    if (demoMode) {
      if (isSuperAdmin) {
        nextDemoSerial = Math.max(1, Math.trunc(Number(editForm.serialNumber) || 1));
      } else if (slotChanged) {
        const sameSlot = appointments.filter(
          (a) =>
            (a.docId || a.appointmentId) !== (editingApt.docId || editingApt.appointmentId) &&
            a.date === editForm.date &&
            a.doctorId === editForm.doctorId &&
            normalizeSerialType(a.serialType) === editForm.serialType
        );
        nextDemoSerial = (sameSlot.length > 0 ? Math.max(...sameSlot.map((a) => a.serialNumber)) : 0) + 1;
      }
    }

    const updates: Partial<Appointment> = {
      date: editForm.date,
      doctorId: docObj?.doctorId || editForm.doctorId,
      doctorName: docObj?.name || editingApt.doctorName,
      patientName: editForm.patientName.trim(),
      patientMobile: editForm.patientMobile.trim(),
      patientAddress: editForm.patientAddress.trim(),
      ...(isSuperAdmin
        ? { serialNumber: Math.max(1, Math.trunc(Number(editForm.serialNumber) || 1)) }
        : demoMode && slotChanged
        ? { serialNumber: nextDemoSerial }
        : {}),
      serialType: editForm.serialType,
      appointmentStatus: editForm.appointmentStatus,
      attendanceStatus: editForm.attendanceStatus,
      referralSource: editForm.referralSource,
      pcDoctorName: editForm.pcDoctorName.trim(),
      staffId: resolvedStaffId,
      staffName: resolvedStaffName,
      marketingId: mktObj?.marketingId || '',
      marketingPersonName: mktObj?.name || '',
      appointmentFee: fee,
      notes: editForm.notes.trim(),
    };

    setSaving(true);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          appointments: prev.appointments.map((a) =>
            (a.docId || a.appointmentId) === (editingApt.docId || editingApt.appointmentId)
              ? { ...a, ...updates }
              : a
          ),
        }));
      } else {
        await updateAppointmentFields(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          docId,
          updates,
          editingApt,
          isSuperAdmin
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
      setEditingApt(null);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.doctorId || form.patientName.trim().length < 2) {
      onToast(
        'error',
        form.patientName.trim().length < 2 && form.patientName.trim().length > 0
          ? lang === 'bn'
            ? 'রোগীর নাম কমপক্ষে ২ অক্ষরের হতে হবে'
            : 'Patient name must be at least 2 characters'
          : t.common.requiredField
      );
      return;
    }
    if (form.patientMobile.trim() && !isValidBdPhone(form.patientMobile)) {
      onToast('error', t.common.invalidPhone);
      return;
    }
    const fee = Number(form.appointmentFee);
    if (Number.isNaN(fee) || fee < 0) {
      onToast('error', t.common.invalidAmount);
      return;
    }

    const doctor = doctors.find((d) => d.doctorId === form.doctorId);
    if (!doctor) return;
    const isCustomStaff = form.staffId === '__CUSTOM__';
    const staffObj = !isCustomStaff ? staff.find((s) => s.staffId === form.staffId) : undefined;
    const resolvedStaffId = isCustomStaff ? 'CUSTOM' : staffObj?.staffId || '';
    const resolvedStaffName = isCustomStaff ? form.customStaffName.trim() : staffObj?.name || '';
    const mktObj = marketingPersons.find((m) => m.marketingId === form.marketingId);

    setSaving(true);
    try {
      let patientId = selectedExistingPatientId;
      if (!patientId) {
        // Check exact mobile + name match only when mobile is provided
        const cleanMobile = form.patientMobile.trim();
        const existingByMobile = cleanMobile
          ? patients.find(
              (p) =>
                p.mobile.trim() === cleanMobile &&
                p.name.trim().toLowerCase() === form.patientName.trim().toLowerCase()
            )
          : undefined;
        if (existingByMobile) {
          patientId = existingByMobile.patientId;
        } else {
          const newPatientId = generateRecordId('LB-P');
          if (demoMode) {
            setDemoStore((prev) => ({
              ...prev,
              patients: [
                {
                  patientId: newPatientId,
                  name: form.patientName.trim(),
                  age: form.patientAge.trim() || '30',
                  gender: form.patientGender,
                  mobile: form.patientMobile.trim(),
                  address: form.patientAddress.trim(),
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
                patientId: newPatientId,
                name: form.patientName.trim(),
                age: form.patientAge.trim() || '30',
                gender: form.patientGender,
                mobile: form.patientMobile.trim(),
                address: form.patientAddress.trim(),
                registrationDate: form.date,
              },
              false
            );
          }
          patientId = newPatientId;
        }
      }

      const chosenSerialType: SerialType =
        form.serialType === 'ReportShow' ? 'ReportShow' : 'Consultation';

      if (demoMode) {
        const existingSerials = appointments
          .filter(
            (a) =>
              a.date === form.date &&
              a.doctorId === doctor.doctorId &&
              normalizeSerialType(a.serialType) === chosenSerialType
          )
          .map((a) => a.serialNumber);
        const nextSerial = (existingSerials.length > 0 ? Math.max(...existingSerials) : 0) + 1;
        const prefix = chosenSerialType === 'ReportShow' ? 'R' : 'S';
        const newApt: Appointment = {
          docId: `${form.date}_${doctor.doctorId}_${prefix}${nextSerial}`,
          appointmentId: generateRecordId('APT'),
          date: form.date,
          serialNumber: nextSerial,
          serialType: chosenSerialType,
          doctorId: doctor.doctorId,
          doctorName: doctor.name,
          patientId,
          patientName: form.patientName.trim(),
          patientMobile: form.patientMobile.trim(),
          patientAddress: form.patientAddress.trim(),
          pcDoctorName: form.pcDoctorName.trim(),
          staffId: resolvedStaffId,
          staffName: resolvedStaffName,
          marketingId: mktObj?.marketingId || '',
          marketingPersonName: mktObj?.name || '',
          referralSource: form.referralSource,
          appointmentFee: fee,
          appointmentStatus: form.appointmentStatus,
          attendanceStatus: form.attendanceStatus,
          notes: form.notes.trim(),
          isDeleted: false,
          createdBy: 'demo',
          updatedBy: 'demo',
        };
        setDemoStore((prev) => ({ ...prev, appointments: [newApt, ...prev.appointments] }));
      } else {
        await createAppointmentSafe(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          {
            date: form.date,
            serialType: chosenSerialType,
            doctorId: doctor.doctorId,
            doctorName: doctor.name,
            patientId,
            patientName: form.patientName.trim(),
            patientMobile: form.patientMobile.trim(),
            patientAddress: form.patientAddress.trim(),
            pcDoctorName: form.pcDoctorName.trim(),
            staffId: resolvedStaffId,
            staffName: resolvedStaffName,
            marketingId: mktObj?.marketingId || '',
            marketingPersonName: mktObj?.name || '',
            referralSource: form.referralSource,
            appointmentFee: fee,
            appointmentStatus: form.appointmentStatus,
            attendanceStatus: form.attendanceStatus,
            notes: form.notes.trim(),
          }
        );
        await refreshAll();
      }

      onToast('success', t.common.savedSuccess);
      setDateFilter(form.date);
      setDepartmentFilter(getDoctorDept(doctor.specialty));
      setDoctorFilter(doctor.doctorId);
      setShowForm(false);
      setSelectedExistingPatientId('');
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    } finally {
      setSaving(false);
    }
  };

  const quickUpdateStatus = async (
    apt: Appointment,
    nextAptStatus: AppointmentStatus,
    nextAttStatus: AttendanceStatus
  ) => {
    const docId = getAppointmentDocId(apt);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          appointments: prev.appointments.map((a) =>
            (a.docId || a.appointmentId) === (apt.docId || apt.appointmentId)
              ? { ...a, appointmentStatus: nextAptStatus, attendanceStatus: nextAttStatus }
              : a
          ),
        }));
      } else {
        await updateAppointmentFields(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          docId,
          { appointmentStatus: nextAptStatus, attendanceStatus: nextAttStatus },
          apt
        );
        await refreshAll();
      }
      onToast('success', t.common.updatedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleArchive = async (apt: Appointment) => {
    const ok = await confirm({
      title: lang === 'bn' ? 'সিরিয়াল আর্কাইভ করার সতর্কতা' : 'Confirm Archive Serial',
      message:
        lang === 'bn'
          ? `আপনি কি "${apt.patientName}"-এর সিরিয়ালটি (#${apt.serialNumber}) আর্কাইভ/মুছে ফেলতে চান?`
          : `Are you sure you want to archive serial #${apt.serialNumber} for "${apt.patientName}"?`,
      confirmText: lang === 'bn' ? 'হ্যাঁ, আর্কাইভ করুন' : 'Yes, Archive',
      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
      variant: 'danger',
    });
    if (!ok) {
      setConfirmArchiveDocId(null);
      return;
    }
    const docId = getAppointmentDocId(apt);
    try {
      if (demoMode) {
        setDemoStore((prev) => ({
          ...prev,
          appointments: prev.appointments.filter(
            (a) => (a.docId || a.appointmentId) !== (apt.docId || apt.appointmentId)
          ),
        }));
      } else {
        await softArchiveRecord(
          { uid: userAccount!.uid, username: userAccount!.fullName },
          'appointments',
          docId,
          'appointments',
          apt
        );
        await refreshAll();
      }
      setConfirmArchiveDocId(null);
      onToast('success', t.common.archivedSuccess);
    } catch (err) {
      onToast('error', (err as Error).message || t.common.errorOccurred);
    }
  };

  const handleExportExcel = () => {
    exportToExcel(
      `doctor-serials-${dateFilter || 'all'}`,
      'Appointments',
      filteredAppointments,
      [
        { header: 'Serial', value: (r) => formatSerialCode(r.serialNumber, r.serialType) },
        { header: 'Serial Type', value: (r) => getSerialTypeLabel(r.serialType, lang) },
        { header: 'Appointment ID', value: (r) => r.appointmentId },
        { header: 'Date', value: (r) => formatDisplayDate(r.date) },
        { header: 'Doctor', value: (r) => r.doctorName },
        { header: 'Patient ID', value: (r) => r.patientId },
        { header: 'Patient Name', value: (r) => r.patientName },
        { header: 'Mobile', value: (r) => r.patientMobile },
        { header: 'Referral Source', value: (r) => getReferralSourceLabel(r.referralSource, lang) },
        { header: 'PC Doctor', value: (r) => r.pcDoctorName },
        { header: 'Staff', value: (r) => r.staffName },
        { header: 'Marketing', value: (r) => r.marketingPersonName },
        { header: 'Fee (BDT)', value: (r) => r.appointmentFee },
        { header: 'Status', value: (r) => r.appointmentStatus },
        { header: 'Attendance', value: (r) => r.attendanceStatus },
      ]
    );
  };

  if (slipApt) {
    const isReport = normalizeSerialType(slipApt.serialType) === 'ReportShow';
    const serialBadge = formatSerialCode(slipApt.serialNumber, slipApt.serialType);
    const hospitalTitle =
      lang === 'bn'
        ? settings?.hospitalNameBn || 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সেন্টার'
        : settings?.hospitalNameEn || 'LB Hospital & Diagnostic Center';
    const hospitalAddr =
      lang === 'bn'
        ? settings?.addressBn || 'FM টাওয়ার। নওয়াপাড়া। অভয়নগর। যশোর।'
        : settings?.addressEn || 'FM Tower, Noapara, Abhaynagar, Jessore';
    const hospitalPhone = settings?.phone || '01711-488344';

    return (
      <div className="space-y-4">
        <div className="no-print bg-white border border-orange-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm font-bold text-[#5C1F05]">
            {lang === 'bn' ? 'রোগীর সিরিয়াল স্লিপ / টোকেন প্রিন্ট' : 'Patient Serial Slip / Token'}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSlipApt(null)}
              className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {lang === 'bn' ? 'তালিকায় ফিরুন' : 'Back to List'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#F26722] hover:bg-[#C9480B] text-white cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'স্লিপ প্রিন্ট করুন' : 'Print Slip'}
            </button>
          </div>
        </div>

        <div className="mx-auto max-w-[340px] bg-white border-2 border-slate-900 rounded-lg p-5 text-slate-900 print:max-w-[320px] print:border-slate-900 print:rounded-none">
          <div className="text-center border-b-2 border-dashed border-slate-400 pb-3 mb-3">
            <h1 className="text-base font-extrabold leading-snug">{hospitalTitle}</h1>
            <p className="text-[11px] text-slate-700 mt-0.5">{hospitalAddr}</p>
            <p className="text-xs font-bold mt-0.5 tabular-nums">
              {lang === 'bn' ? 'সিরিয়াল/তথ্য:' : 'Hotline:'} {hospitalPhone}
            </p>
          </div>

          <div className="text-center my-3 py-2.5 border border-slate-900 rounded-md">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
              {isReport
                ? lang === 'bn'
                  ? 'রিপোর্ট দেখানো সিরিয়াল'
                  : 'REPORT SHOW SERIAL'
                : lang === 'bn'
                ? 'রোগী দেখানোর সিরিয়াল'
                : 'PATIENT SERIAL TOKEN'}
            </p>
            <p className="text-4xl font-black tabular-nums leading-none mt-1.5">{serialBadge}</p>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 pb-1">
              <span className="text-slate-600">{lang === 'bn' ? 'তারিখ:' : 'Date:'}</span>
              <span className="font-bold tabular-nums">{formatDisplayDate(slipApt.date)}</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 pb-1">
              <span className="text-slate-600 shrink-0">{lang === 'bn' ? 'ডাক্তার:' : 'Doctor:'}</span>
              <span className="font-bold text-right">{slipApt.doctorName}</span>
            </div>
            <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 pb-1">
              <span className="text-slate-600 shrink-0">{lang === 'bn' ? 'রোগীর নাম:' : 'Patient:'}</span>
              <span className="font-bold text-right">{slipApt.patientName}</span>
            </div>
            {slipApt.patientMobile && (
              <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 pb-1">
                <span className="text-slate-600">{lang === 'bn' ? 'মোবাইল:' : 'Mobile:'}</span>
                <span className="font-semibold tabular-nums">{slipApt.patientMobile}</span>
              </div>
            )}
            <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 pb-1">
              <span className="text-slate-600">{lang === 'bn' ? 'ধরন:' : 'Type:'}</span>
              <span className="font-semibold">{getSerialTypeLabel(slipApt.serialType, lang)}</span>
            </div>
            {slipApt.appointmentFee > 0 && (
              <div className="flex justify-between gap-2 border-b border-dotted border-slate-300 pb-1">
                <span className="text-slate-600">{lang === 'bn' ? 'ভিজিট ফি:' : 'Fee:'}</span>
                <span className="font-bold tabular-nums">{formatBDT(slipApt.appointmentFee)}</span>
              </div>
            )}
          </div>

          <div className="mt-4 pt-2 border-t border-dashed border-slate-400 text-center text-[10px] text-slate-600">
            <p>{lang === 'bn' ? 'ধন্যবাদ। সিরিয়াল অনুযায়ী অপেক্ষা করুন।' : 'Thank you. Please wait for your serial.'}</p>
            <p className="mt-0.5">{lang === 'bn' ? `প্রিন্ট: ${userAccount?.fullName || ''}` : `By: ${userAccount?.fullName || ''}`}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Exact Order -> 1. Date, 2. Department, 3. Doctor, 4. Weekday, 5. Fee */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* 1. Date */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11.5px] font-semibold text-slate-700">
                {lang === 'bn' ? '১. তারিখ' : '1. Date'}
              </label>
              <button
                type="button"
                onClick={() => setDateFilter(dateFilter ? '' : getDhakaDateString())}
                className="text-[11.5px] font-medium text-[#F26722] hover:underline"
              >
                {dateFilter
                  ? lang === 'bn' ? 'সকল তারিখ' : 'All Dates'
                  : lang === 'bn' ? 'আজ' : 'Today'}
              </button>
            </div>
            <div className="relative">
              <Calendar className="w-3.5 h-3.5 text-[#F26722] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <DateInput
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              />
            </div>
          </div>

          {/* 2. Department */}
          <div>
            <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? '২. ডিপার্টমেন্ট' : '2. Department'}
            </label>
            <div className="relative">
              <Building2 className="w-3.5 h-3.5 text-[#F26722] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={departmentFilter}
                onChange={(e) => handleFilterDepartmentChange(e.target.value)}
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]/30 focus:border-[#F26722]"
              >
                <option value="ALL">
                  {lang === 'bn' ? 'সকল ডিপার্টমেন্ট' : 'All Departments'}
                </option>
                <optgroup label={CLINICAL_DEPARTMENT_GROUP_LABEL}>
                  {filterDepartmentOptions
                    .filter((d) => (CLINICAL_DEPARTMENTS as readonly string[]).includes(d))
                    .map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                </optgroup>
                {filterDepartmentOptions.some((d) => !(CLINICAL_DEPARTMENTS as readonly string[]).includes(d)) && (
                  <optgroup label={lang === 'bn' ? 'অন্যান্য বিভাগ' : 'Other Specialties'}>
                    {filterDepartmentOptions
                      .filter((d) => !(CLINICAL_DEPARTMENTS as readonly string[]).includes(d))
                      .map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>
          </div>

          {/* 3. Doctor */}
          <div>
            <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? '৩. ডাক্তার' : '3. Doctor'}
            </label>
            <div className="relative">
              <Stethoscope className="w-3.5 h-3.5 text-[#F26722] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={doctorFilter}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setDoctorFilter(nextId);
                  if (nextId !== 'ALL') {
                    const matched = doctors.find((d) => d.doctorId === nextId);
                    if (matched) setDepartmentFilter(getDoctorDept(matched.specialty));
                  }
                }}
                className="w-full pl-8 pr-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]/30 focus:border-[#F26722]"
              >
                <option value="ALL">
                  {lang === 'bn' ? 'সকল ডাক্তার' : 'All Doctors'}
                </option>
                {filteredDoctorOptions.map((d) => {
                  const check = dateFilter ? doesDoctorSitOnDate(d, dateFilter) : null;
                  const tag =
                    check?.sits
                      ? ' ✓'
                      : check?.reason === 'wrong_week'
                      ? lang === 'bn'
                        ? ` (${check.ruleLabelBn})`
                        : ' (Alt week)'
                      : check?.reason === 'wrong_day'
                      ? lang === 'bn'
                        ? ' (চেম্বার নেই)'
                        : ' (Off)'
                      : '';
                  return (
                    <option key={d.doctorId} value={d.doctorId}>
                      {d.name}
                      {tag}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* 4. Weekday (Auto) */}
          <div>
            <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? '৪. বার' : '4. Weekday'}
            </label>
            <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm border border-[#F26722]/25 bg-[#FFF0E6] rounded-lg min-h-[38px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#5C1F05] truncate">
                <CalendarDays className="w-3.5 h-3.5 text-[#F26722] shrink-0" />
                {filterWeekday
                  ? lang === 'bn'
                    ? filterWeekday.labelBn
                    : filterWeekday.labelEn
                  : '—'}
              </span>
              {isFilterDoctorSitting !== null && (
                <span
                  className={`text-[11.5px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${
                    isFilterDoctorSitting
                      ? 'bg-[#F26722] text-white'
                      : 'bg-amber-200 text-[#7A2B06]'
                  }`}
                >
                  {isFilterDoctorSitting
                    ? lang === 'bn'
                      ? 'চেম্বার আছে'
                      : 'Active'
                    : lang === 'bn'
                    ? 'চেম্বার নেই'
                    : 'Off'}
                </span>
              )}
            </div>
          </div>

          {/* 5. Fee (Auto) */}
          <div>
            <label className="block text-[11.5px] font-semibold text-slate-700 mb-1">
              {lang === 'bn' ? '৫. ফি' : '5. Fee'}
            </label>
            <div className="flex items-center gap-1.5 px-3 py-2 text-sm border border-[#F7941D]/35 bg-[#FFF8EB] rounded-lg min-h-[38px] font-bold text-[#7A2B06] tabular-nums">
              <Banknote className="w-3.5 h-3.5 text-[#C9480B] shrink-0" />
              {selectedFilterDoctor ? formatBDT(selectedFilterDoctor.appointmentFee, lang) : '—'}
            </div>
          </div>
        </div>

        {/* Weekday Quick Filter Bar */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <span className="text-[11.5px] font-semibold text-slate-500 mr-1">
            {lang === 'bn' ? 'বার অনুযায়ী দেখুন:' : 'Filter by weekday:'}
          </span>
          <button
            type="button"
            onClick={() => setDateFilter(getDhakaDateString())}
            className={`px-2.5 py-1 rounded-lg text-[11.5px] font-bold border transition-colors cursor-pointer ${
              dateFilter === getDhakaDateString()
                ? 'bg-[#F26722] text-white border-[#F26722]'
                : 'bg-white text-[#7A2B06] border-slate-200 hover:bg-orange-50'
            }`}
          >
            {lang === 'bn' ? 'আজ' : 'Today'}
          </button>
          {CHAMBER_DAY_ORDER.map((dayKey) => {
            const active = filterWeekday?.key === dayKey && Boolean(dateFilter);
            return (
              <button
                key={dayKey}
                type="button"
                onClick={() => handleFilterWeekdayClick(dayKey)}
                className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B]'
                    : 'bg-orange-50/50 text-slate-700 border-orange-200/80 hover:bg-orange-100'
                }`}
              >
                {lang === 'bn' ? DAY_LABELS_BN[dayKey] : dayKey}
              </button>
            );
          })}
        </div>

        {/* One-Click Quick Doctor Selector Chips */}
        {quickDoctorList.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[11.5px] font-semibold text-slate-500 mr-1">
              {lang === 'bn' ? 'দ্রুত ডাক্তার বাছুন:' : 'Quick Doctor:'}
            </span>
            <button
              type="button"
              onClick={() => {
                setDoctorFilter('ALL');
                setDepartmentFilter('ALL');
              }}
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                doctorFilter === 'ALL'
                  ? 'bg-[#5C1F05] text-white border-[#5C1F05]'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {lang === 'bn' ? 'সকল' : 'All'}
            </button>
            {quickDoctorList.map((d) => {
              const active = doctorFilter === d.doctorId;
              const check = dateFilter ? doesDoctorSitOnDate(d, dateFilter) : null;
              const counts = doctorDateCountsMap.get(d.doctorId);
              const consultC = counts?.consultation || 0;
              const reportC = counts?.reportShow || 0;
              return (
                <button
                  key={d.doctorId}
                  type="button"
                  onClick={() => {
                    setDoctorFilter(d.doctorId);
                    setDepartmentFilter(getDoctorDept(d.specialty));
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F26722] text-white border-[#C9480B] shadow-xs'
                      : check?.sits
                      ? 'bg-[#FFF0E6] text-[#5C1F05] border-[#F26722]/35 hover:bg-orange-100'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span>{d.name}</span>
                  {(consultC > 0 || reportC > 0) && (
                    <span
                      className={`text-[10.5px] font-bold px-1.5 py-0.5 rounded tabular-nums ${
                        active ? 'bg-white/25 text-white' : 'bg-white text-[#5C1F05] border border-orange-200'
                      }`}
                    >
                      {consultC}
                      {reportC > 0 ? `/R${reportC}` : ''}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Secondary Controls Row */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            {/* Serial Type Filter Tabs */}
            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-orange-50/70 border border-orange-200/80">
              {(
                [
                  {
                    key: 'ALL' as SerialTypeFilterOption,
                    label: lang === 'bn' ? `সকল (${typeCounts.all})` : `All (${typeCounts.all})`,
                  },
                  {
                    key: 'Consultation' as SerialTypeFilterOption,
                    label:
                      lang === 'bn'
                        ? `রোগী দেখানো (${typeCounts.consultation})`
                        : `Consultation (${typeCounts.consultation})`,
                  },
                  {
                    key: 'ReportShow' as SerialTypeFilterOption,
                    label:
                      lang === 'bn'
                        ? `রিপোর্ট দেখানো (${typeCounts.reportShow})`
                        : `Report Show (${typeCounts.reportShow})`,
                  },
                ] as const
              ).map((tab) => {
                const active = serialTypeFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setSerialTypeFilter(tab.key);
                      setPrintListMode(tab.key);
                    }}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F26722] text-white shadow-xs'
                        : 'text-[#5C1F05] hover:bg-white/80'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterOption)}
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-700"
              aria-label={lang === 'bn' ? 'উপস্থিতি / অবস্থা' : 'Status Filter'}
            >
              <option value="ALL">{lang === 'bn' ? 'সকল অবস্থা' : 'All Statuses'}</option>
              <option value="Waiting">{t.statuses.Waiting}</option>
              <option value="Present">{t.statuses.Present}</option>
              <option value="Absent">{t.statuses.Absent}</option>
              <option value="Cancelled">{t.statuses.Cancelled}</option>
            </select>

            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={
                  lang === 'bn'
                    ? 'রোগী, ডাক্তার, স্টাফ, পিসি ডাক্তার খুঁজুন...'
                    : 'Search patient, doctor, staff, PC doctor...'
                }
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            {(departmentFilter !== 'ALL' ||
              doctorFilter !== 'ALL' ||
              serialTypeFilter !== 'ALL' ||
              statusFilter !== 'ALL' ||
              searchTerm) && (
              <button
                type="button"
                onClick={() => {
                  setDepartmentFilter('ALL');
                  setDoctorFilter('ALL');
                  setSerialTypeFilter('ALL');
                  setPrintListMode('ALL');
                  setStatusFilter('ALL');
                  setSearchTerm('');
                }}
                className="text-xs font-medium text-[#F26722] hover:underline px-1 cursor-pointer"
              >
                {lang === 'bn' ? 'ফিল্টার মুছুন' : 'Clear filters'}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>
            <button
              type="button"
              onClick={() => setPrintPreview(!printPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? t.common.cancel : t.common.printPdf}
            </button>
            <button
              type="button"
              onClick={() => handleOpenNewSerial()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {lang === 'bn' ? 'নতুন সিরিয়াল' : 'New Serial'}
            </button>
          </div>
        </div>
      </div>

      {/* Selected Doctor Full Information & Serial Command Hub */}
      {selectedFilterDoctor && !showForm && !editingApt && (
        <div className="no-print bg-white border border-[#F26722]/40 rounded-2xl overflow-hidden shadow-xs">
          {/* Header with Complete Doctor Details */}
          <div className="p-4 sm:p-5 bg-gradient-to-r from-[#FFF8EB] via-[#FFF0E6] to-white border-b border-[#F26722]/20">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#F26722] text-white flex items-center justify-center shrink-0">
                    <Stethoscope className="w-4 h-4" />
                  </div>
                  <h3 className="text-lg font-bold text-[#5C1F05]">{selectedFilterDoctor.name}</h3>
                  <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded bg-white text-[#F26722] border border-[#F26722]/30">
                    {getDoctorDept(selectedFilterDoctor.specialty)}
                  </span>
                  {filterDoctorDateCheck && (
                    <span
                      className={`text-[11.5px] font-semibold px-2 py-0.5 rounded ${
                        filterDoctorDateCheck.reason === 'extra_date'
                          ? 'bg-emerald-700 text-white'
                          : filterDoctorDateCheck.sits
                          ? 'bg-[#F26722] text-white'
                          : filterDoctorDateCheck.reason === 'unavailable_date'
                          ? 'bg-rose-200 text-rose-900'
                          : 'bg-amber-200 text-[#7A2B06]'
                      }`}
                    >
                      {filterDoctorDateCheck.reason === 'extra_date'
                        ? lang === 'bn'
                          ? 'অতিরিক্ত চেম্বার দিন'
                          : 'Extra Chamber Date'
                        : filterDoctorDateCheck.sits
                        ? lang === 'bn'
                          ? dateFilter === getDhakaDateString()
                            ? 'আজ চেম্বার আছে'
                            : 'এই তারিখে চেম্বার আছে'
                          : 'Chamber Open'
                        : filterDoctorDateCheck.reason === 'unavailable_date'
                        ? lang === 'bn'
                          ? 'বন্ধ / ছুটি'
                          : 'Unavailable / Off'
                        : filterDoctorDateCheck.reason === 'wrong_week'
                        ? lang === 'bn'
                          ? `অন্য সপ্তাহ (${filterDoctorDateCheck.ruleLabelBn || ''})`
                          : 'Alternate Week'
                        : lang === 'bn'
                        ? 'এই বারে চেম্বার নেই'
                        : 'Chamber Closed'}
                    </span>
                  )}
                  {hasSurgeryAvailable(selectedFilterDoctor) && (
                    <span className="text-[11.5px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {lang === 'bn' ? '✓ সার্জারি করা হয়' : '✓ Surgery Available'}
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-[13px] text-slate-700 font-medium">
                  {[selectedFilterDoctor.degree, selectedFilterDoctor.designation].filter(Boolean).join(' · ') ||
                    (lang === 'bn' ? 'ডিগ্রি/পদবি তথ্য যুক্ত করা হয়নি' : 'No degree/designation listed')}
                </p>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-0.5 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-[#F26722]" />
                    <strong>{lang === 'bn' ? 'চেম্বার বার:' : 'Chamber Days:'}</strong>{' '}
                    {formatChamberDays(selectedFilterDoctor.chamberDays)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#F26722]" />
                    <strong>{lang === 'bn' ? 'সময়:' : 'Time:'}</strong>{' '}
                    {selectedFilterDoctor.chamberStartTime && selectedFilterDoctor.chamberEndTime
                      ? `${formatDisplayTime12h(selectedFilterDoctor.chamberStartTime)} – ${formatDisplayTime12h(selectedFilterDoctor.chamberEndTime)}`
                      : formatDisplayTime12h(
                          selectedFilterDoctor.chamberStartTime,
                          lang === 'bn' ? 'নির্ধারিত নয়' : 'Not set'
                        )}
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Banknote className="w-3.5 h-3.5 text-[#C9480B]" />
                    <strong>{lang === 'bn' ? 'ভিজিট ফি:' : 'Fee:'}</strong>{' '}
                    <span className="font-bold text-[#5C1F05]">
                      {formatBDT(selectedFilterDoctor.appointmentFee, lang)}
                    </span>
                  </span>
                  {selectedFilterDoctor.notes && (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#F26722]" />
                      <strong>{lang === 'bn' ? 'রুম / নোট:' : 'Room / Notes:'}</strong>{' '}
                      {selectedFilterDoctor.notes}
                    </span>
                  )}
                  {selectedFilterDoctor.mobile && (
                    <a
                      href={`tel:${selectedFilterDoctor.mobile}`}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#F26722] hover:underline tabular-nums"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      {selectedFilterDoctor.mobile}
                    </a>
                  )}
                </div>

                {/* Extra chamber dates / unavailable dates / next sitting dates */}
                {(selectedFilterDoctorScheduleOverrides.extra.length > 0 ||
                  selectedFilterDoctorScheduleOverrides.off.length > 0 ||
                  (isFilterDoctorSitting === false && selectedFilterDoctorNextDates.length > 0)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1.5 text-[11.5px]">
                    {selectedFilterDoctorScheduleOverrides.extra.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-semibold text-emerald-800">
                          {lang === 'bn' ? 'অতিরিক্ত দিন:' : 'Extra dates:'}
                        </span>
                        {selectedFilterDoctorScheduleOverrides.extra.map((dStr) => (
                          <button
                            key={dStr}
                            type="button"
                            onClick={() => setDateFilter(dStr)}
                            className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100 tabular-nums cursor-pointer"
                          >
                            {formatDisplayDate(dStr)}
                          </button>
                        ))}
                      </div>
                    )}
                    {selectedFilterDoctorScheduleOverrides.off.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-semibold text-rose-800">
                          {lang === 'bn' ? 'বন্ধ / ছুটি:' : 'Off dates:'}
                        </span>
                        {selectedFilterDoctorScheduleOverrides.off.map((dStr) => (
                          <span
                            key={dStr}
                            className="px-2 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-800 font-medium tabular-nums"
                          >
                            {formatDisplayDate(dStr)}
                          </span>
                        ))}
                      </div>
                    )}
                    {isFilterDoctorSitting === false && selectedFilterDoctorNextDates.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-semibold text-[#7A2B06]">
                          {lang === 'bn' ? 'পরবর্তী চেম্বার:' : 'Next chamber:'}
                        </span>
                        {selectedFilterDoctorNextDates.map((dStr) => {
                          const wk = getWeekdayFromDateString(dStr);
                          return (
                            <button
                              key={dStr}
                              type="button"
                              onClick={() => setDateFilter(dStr)}
                              className="px-2 py-0.5 rounded bg-white border border-amber-300 text-[#7A2B06] font-semibold hover:bg-amber-50 tabular-nums cursor-pointer"
                            >
                              {formatDisplayDate(dStr)} ({lang === 'bn' ? DAY_LABELS_BN[wk.key] : wk.key})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-col items-start lg:items-end gap-1.5 shrink-0">
                <p className="text-xs font-semibold text-[#7A2B06]">
                  {dateFilter
                    ? formatFullDateWithDay(dateFilter, lang)
                    : lang === 'bn'
                    ? 'সকল তারিখ (মোট হিসাব)'
                    : 'All Dates (Total)'}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-slate-900">
                    {lang === 'bn' ? 'মোট সিরিয়াল:' : 'Total:'} {selectedDoctorBreakdown.total}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-white border border-[#F7941D]/35 font-bold text-[#7A2B06]">
                    {lang === 'bn' ? 'সংগৃহীত ফি:' : 'Fees:'}{' '}
                    {formatBDT(selectedDoctorBreakdown.consultation.fees + selectedDoctorBreakdown.reportShow.fees, lang)}
                  </span>
                  {selectedDoctorBreakdown.cancelled > 0 && (
                    <span className="px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 font-semibold text-rose-700">
                      {lang === 'bn' ? 'বাতিল:' : 'Cancelled:'} {selectedDoctorBreakdown.cancelled}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Two Dedicated Serial Hubs: 1. রোগী দেখানো সিরিয়াল  &  2. রিপোর্ট দেখানো সিরিয়াল */}
          <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Hub 1: Patient Consultation Serials */}
            <div
              className={`rounded-xl border-2 p-4 transition-colors ${
                serialTypeFilter === 'Consultation'
                  ? 'border-[#F26722] bg-[#FFF0E6]/60'
                  : 'border-orange-200/80 bg-[#FFF8EB]/50'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setSerialTypeFilter(serialTypeFilter === 'Consultation' ? 'ALL' : 'Consultation')
                  }
                  className="text-left cursor-pointer group"
                >
                  <p className="text-xs font-bold text-[#C9480B] inline-flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4" />
                    {lang === 'bn' ? '১. রোগী দেখানো সিরিয়াল' : '1. Patient Consultation Serial'}
                  </p>
                  <div className="flex items-baseline gap-2.5 mt-1.5">
                    <span className="text-3xl font-extrabold text-[#5C1F05] tabular-nums">
                      {selectedDoctorBreakdown.consultation.total}
                    </span>
                    <span className="text-xs font-semibold text-slate-600">
                      {lang === 'bn' ? 'জন রোগী' : 'patients'}
                    </span>
                  </div>
                </button>
                {filterDoctorNextSerial && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-white border border-[#F26722]/30 text-right shrink-0">
                    <p className="text-[10.5px] font-semibold text-slate-500">
                      {lang === 'bn' ? 'পরবর্তী সিরিয়াল' : 'Next Serial'}
                    </p>
                    <p className="text-base font-extrabold text-[#F26722] tabular-nums leading-tight">
                      #{filterDoctorNextSerial.consultation}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 mt-2.5 text-[11.5px] font-semibold tabular-nums">
                <span className="text-[#047857]">
                  {lang === 'bn' ? 'উপস্থিত:' : 'Present:'} {selectedDoctorBreakdown.consultation.present}
                </span>
                <span className="text-[#C9480B]">
                  {lang === 'bn' ? 'অপেক্ষমাণ:' : 'Waiting:'} {selectedDoctorBreakdown.consultation.waiting}
                </span>
                <span className="text-amber-700">
                  {lang === 'bn' ? 'অনুপস্থিত:' : 'Absent:'} {selectedDoctorBreakdown.consultation.absent}
                </span>
                <span className="text-slate-600">
                  {lang === 'bn' ? 'ফি:' : 'Fees:'}{' '}
                  {formatBDT(selectedDoctorBreakdown.consultation.fees, lang)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-3.5 pt-3 border-t border-orange-200/70">
                <button
                  type="button"
                  onClick={() => handleOpenNewSerial('Consultation')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'bn'
                    ? `রোগী সিরিয়াল দিন${filterDoctorNextSerial ? ` (#${filterDoctorNextSerial.consultation})` : ''}`
                    : `Book Patient Serial${filterDoctorNextSerial ? ` (#${filterDoctorNextSerial.consultation})` : ''}`}
                </button>
                <button
                  type="button"
                  onClick={() => openA4Print('Consultation')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-orange-50 text-[#5C1F05] border border-[#F26722]/40 text-xs font-bold rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#F26722]" />
                  {lang === 'bn' ? 'রোগী সিরিয়াল A4 প্রিন্ট' : 'Print Consultation A4'}
                </button>
              </div>
            </div>

            {/* Hub 2: Report Showing Serials */}
            <div
              className={`rounded-xl border-2 p-4 transition-colors ${
                serialTypeFilter === 'ReportShow'
                  ? 'border-[#047857] bg-emerald-50/80'
                  : 'border-emerald-200/80 bg-emerald-50/35'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setSerialTypeFilter(serialTypeFilter === 'ReportShow' ? 'ALL' : 'ReportShow')
                  }
                  className="text-left cursor-pointer group"
                >
                  <p className="text-xs font-bold text-[#047857] inline-flex items-center gap-1.5">
                    <FileText className="w-4 h-4" />
                    {lang === 'bn' ? '২. রিপোর্ট দেখানো সিরিয়াল' : '2. Report Showing Serial'}
                  </p>
                  <div className="flex items-baseline gap-2.5 mt-1.5">
                    <span className="text-3xl font-extrabold text-[#065F46] tabular-nums">
                      {selectedDoctorBreakdown.reportShow.total}
                    </span>
                    <span className="text-xs font-semibold text-slate-600">
                      {lang === 'bn' ? 'জন রোগী' : 'patients'}
                    </span>
                  </div>
                </button>
                {filterDoctorNextSerial && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-right shrink-0">
                    <p className="text-[10.5px] font-semibold text-slate-500">
                      {lang === 'bn' ? 'পরবর্তী সিরিয়াল' : 'Next Serial'}
                    </p>
                    <p className="text-base font-extrabold text-[#047857] tabular-nums leading-tight">
                      R-{filterDoctorNextSerial.reportShow}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 mt-2.5 text-[11.5px] font-semibold tabular-nums">
                <span className="text-[#047857]">
                  {lang === 'bn' ? 'উপস্থিত:' : 'Present:'} {selectedDoctorBreakdown.reportShow.present}
                </span>
                <span className="text-[#C9480B]">
                  {lang === 'bn' ? 'অপেক্ষমাণ:' : 'Waiting:'} {selectedDoctorBreakdown.reportShow.waiting}
                </span>
                <span className="text-amber-700">
                  {lang === 'bn' ? 'অনুপস্থিত:' : 'Absent:'} {selectedDoctorBreakdown.reportShow.absent}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2 mt-3.5 pt-3 border-t border-emerald-200/70">
                <button
                  type="button"
                  onClick={() => handleOpenNewSerial('ReportShow')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#047857] hover:bg-[#065F46] text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'bn'
                    ? `রিপোর্ট সিরিয়াল দিন${filterDoctorNextSerial ? ` (R-${filterDoctorNextSerial.reportShow})` : ''}`
                    : `Book Report Serial${filterDoctorNextSerial ? ` (R-${filterDoctorNextSerial.reportShow})` : ''}`}
                </button>
                <button
                  type="button"
                  onClick={() => openA4Print('ReportShow')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-emerald-50 text-[#065F46] border border-emerald-300 text-xs font-bold rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#047857]" />
                  {lang === 'bn' ? 'রিপোর্ট সিরিয়াল A4 প্রিন্ট' : 'Print Report A4'}
                </button>
              </div>
            </div>
          </div>

          {/* Advance / Any Future Date Serial Booking Bar */}
          <div className="px-4 sm:px-5 py-3.5 bg-[#FFF8EB]/55 border-t border-orange-200/70 space-y-2.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-[#5C1F05] inline-flex items-center gap-1.5 mr-1">
                  <Calendar className="w-3.5 h-3.5 text-[#F26722]" />
                  {lang === 'bn'
                    ? 'পরবর্তী যেকোনো দিনে সিরিয়াল (অগ্রিম বুকিং):'
                    : 'Book Any Future Date (Advance):'}
                </span>
                {(
                  [
                    { labelBn: 'আজ', labelEn: 'Today', offset: 0 },
                    { labelBn: 'আগামীকাল', labelEn: 'Tomorrow', offset: 1 },
                    { labelBn: '+৭ দিন', labelEn: '+7 Days', offset: 7 },
                    { labelBn: '+১৪ দিন', labelEn: '+14 Days', offset: 14 },
                    { labelBn: '+৩০ দিন', labelEn: '+30 Days', offset: 30 },
                  ] as const
                ).map((preset) => {
                  const targetDate = shiftDateString(getDhakaDateString(), preset.offset);
                  const active = dateFilter === targetDate;
                  return (
                    <button
                      key={preset.offset}
                      type="button"
                      onClick={() => setDateFilter(targetDate)}
                      className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F26722] text-white border-[#C9480B]'
                          : 'bg-white text-[#7A2B06] border-orange-200 hover:bg-orange-100'
                      }`}
                    >
                      {lang === 'bn' ? preset.labelBn : preset.labelEn}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <DateInput
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="min-w-[126px] px-2.5 py-1.5 text-xs bg-white border border-orange-300 rounded-lg font-semibold text-[#5C1F05]"
                  aria-label={lang === 'bn' ? 'অগ্রিম সিরিয়ালের তারিখ বাছুন' : 'Pick any future date'}
                />
                <button
                  type="button"
                  onClick={() => handleOpenNewSerial('Consultation', dateFilter || getDhakaDateString())}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {lang === 'bn'
                    ? `${dateFilter ? formatDisplayDate(dateFilter) : 'আজ'} তারিখে সিরিয়াল দিন`
                    : `Book ${dateFilter ? formatDisplayDate(dateFilter) : 'Today'}`}
                </button>
              </div>
            </div>

            {selectedFilterDoctorNextDates.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11.5px] font-semibold text-slate-600 mr-1">
                  {lang === 'bn' ? 'আসন্ন চেম্বার তারিখসমূহ:' : 'Upcoming chamber dates:'}
                </span>
                {selectedFilterDoctorNextDates.map((dStr) => {
                  const wk = getWeekdayFromDateString(dStr);
                  const selected = dateFilter === dStr;
                  const info = getDoctorDateSerialSummary(selectedFilterDoctor.doctorId, dStr);
                  const check = doesDoctorSitOnDate(selectedFilterDoctor, dStr);
                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => setDateFilter(dStr)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border tabular-nums transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#5C1F05] text-white border-[#5C1F05]'
                          : check.reason === 'extra_date'
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-orange-300 hover:bg-orange-50'
                      }`}
                    >
                      <span>
                        {formatDisplayDate(dStr)} ({lang === 'bn' ? DAY_LABELS_BN[wk.key] : wk.key})
                      </span>
                      {(info.consultation > 0 || info.reportShow > 0) && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            selected
                              ? 'bg-white/20 text-white'
                              : 'bg-orange-50 text-[#C9480B] border border-orange-200'
                          }`}
                        >
                          {info.consultation}
                          {info.reportShow > 0 ? `/R${info.reportShow}` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedFilterDoctorUpcomingBookings.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-orange-200/60">
                <span className="text-[11.5px] font-semibold text-[#7A2B06] mr-1">
                  {lang === 'bn' ? 'আগেই সিরিয়াল বুক আছে:' : 'Dates with active bookings:'}
                </span>
                {selectedFilterDoctorUpcomingBookings.map((entry) => {
                  const selected = dateFilter === entry.date;
                  return (
                    <button
                      key={entry.date}
                      type="button"
                      onClick={() => setDateFilter(entry.date)}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border tabular-nums cursor-pointer ${
                        selected
                          ? 'bg-[#F26722] text-white border-[#C9480B]'
                          : 'bg-white text-[#5C1F05] border-orange-200 hover:bg-orange-50'
                      }`}
                    >
                      {formatDisplayDate(entry.date)} ·{' '}
                      {lang === 'bn'
                        ? `রোগী ${entry.consultation} / রিপোর্ট ${entry.reportShow}`
                        : `C:${entry.consultation} / R:${entry.reportShow}`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Combined A4 Print & Quick Reset Strip */}
          <div className="px-4 sm:px-5 py-3 bg-slate-50/80 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-600">
              {lang === 'bn'
                ? 'রোগী দেখানো বা রিপোর্ট দেখানোর কার্ডে ক্লিক করে তালিকা ফিল্টার করতে পারবেন অথবা সরাসরি A4 প্রিন্ট নিতে পারবেন।'
                : 'Click either card to filter that list or print directly on A4 paper.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openA4Print('ALL')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#5C1F05] hover:bg-[#7A2B06] text-white text-xs font-bold rounded-lg cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {lang === 'bn' ? 'উভয় তালিকা একসাথে A4 প্রিন্ট' : 'Print Both Lists (A4)'}
              </button>
              {serialTypeFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSerialTypeFilter('ALL')}
                  className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {lang === 'bn' ? 'উভয় তালিকা দেখান' : 'Show Both'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDoctorFilter('ALL');
                  setDepartmentFilter('ALL');
                }}
                className="px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg cursor-pointer"
              >
                {lang === 'bn' ? 'সব ডাক্তার' : 'All Doctors'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Summary Bar (shown when viewing all doctors or while booking/editing) */}
      {(!selectedFilterDoctor || showForm || editingApt) && (
        <div className="no-print grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোট সিরিয়াল' : 'Total Booked'}</p>
            <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{summary.total}</p>
            <p className="text-[11.5px] text-slate-500 mt-0.5 tabular-nums">
              {lang === 'bn'
                ? `রোগী: ${summary.consultationCount} · রিপোর্ট: ${summary.reportShowCount}`
                : `Consult: ${summary.consultationCount} · Report: ${summary.reportShowCount}`}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-xs text-slate-500">{lang === 'bn' ? 'প্রকৃত উপস্থিত' : 'Actual Present'}</p>
            <p className="text-xl font-bold tabular-nums text-[#047857] mt-1">{summary.actualPresent}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-xs text-slate-500">{lang === 'bn' ? 'অনুপস্থিত' : 'Absent'}</p>
            <p className="text-xl font-bold tabular-nums text-amber-700 mt-1">{summary.absent}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-xs text-slate-500">{lang === 'bn' ? 'অপেক্ষমাণ' : 'Waiting'}</p>
            <p className="text-xl font-bold tabular-nums text-[#F26722] mt-1">{summary.waiting}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3.5">
            <p className="text-xs text-slate-500">{lang === 'bn' ? 'প্রকৃত ফি সংগ্রহ' : 'Actual Fees'}</p>
            <p className="text-xl font-bold tabular-nums text-slate-900 mt-1">{formatBDT(summary.totalFees, lang)}</p>
          </div>
        </div>
      )}

      {/* Edit Appointment Form */}
      {editingApt && (
        <form onSubmit={handleEditSubmit} className="no-print bg-white border border-[#F26722]/30 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট সম্পাদনা' : 'Edit Appointment'} ·{' '}
                {formatSerialCode(editingApt.serialNumber, editingApt.serialType)}
              </h3>
              <p className="text-xs text-slate-500">
                {editingApt.patientName}
                {editingApt.patientMobile ? ` (${editingApt.patientMobile})` : ''} · {editingApt.doctorName} · {formatDisplayDate(editingApt.date)}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500">{editingApt.appointmentId}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-[#FFF0E6]/60 border border-[#F26722]/25 rounded-lg p-3.5">
            <div>
              <label className="block text-xs font-medium text-[#5C1F05] mb-1">
                {t.common.date} *
              </label>
              <DateInput
                value={editForm.date}
                onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C1F05] mb-1">
                {lang === 'bn' ? 'ক্রমিক / সিরিয়াল নং' : 'Serial No'}
              </label>
              {isSuperAdmin ? (
                <input
                  type="number"
                  min="1"
                  value={editForm.serialNumber}
                  onChange={(e) => setEditForm({ ...editForm, serialNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
                  required
                />
              ) : (
                <div className="w-full px-3 py-2 text-sm bg-white/70 border border-slate-200 rounded-lg tabular-nums font-bold text-[#5C1F05]">
                  {formatSerialCode(editingApt.serialNumber, editForm.serialType)}
                  <span className="block text-[10.5px] font-normal text-slate-500">
                    {lang === 'bn'
                      ? 'ডাক্তার/তারিখ/ধরন বদলালে নতুন ক্রমিক অটোমেটিক হবে'
                      : 'Auto-assigns next unique serial if doctor/date/type changes'}
                  </span>
                </div>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C1F05] mb-1">
                {lang === 'bn' ? 'ডাক্তার *' : 'Doctor *'}
              </label>
              <select
                value={editForm.doctorId}
                onChange={(e) => setEditForm({ ...editForm, doctorId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                required
              >
                {doctors.map((d) => (
                  <option key={d.doctorId} value={d.doctorId}>
                    {d.name} ({getDoctorDept(d.specialty)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C1F05] mb-1">
                {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
              </label>
              <input
                type="text"
                value={editForm.patientName}
                onChange={(e) => setEditForm({ ...editForm, patientName: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C1F05] mb-1">
                {lang === 'bn' ? 'রোগীর মোবাইল (ঐচ্ছিক)' : 'Patient Mobile (optional)'}
              </label>
              <input
                type="text"
                value={editForm.patientMobile}
                onChange={(e) => setEditForm({ ...editForm, patientMobile: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C1F05] mb-1">
                {lang === 'bn' ? 'রোগীর ঠিকানা' : 'Patient Address'}
              </label>
              <input
                type="text"
                value={editForm.patientAddress}
                onChange={(e) => setEditForm({ ...editForm, patientAddress: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'সিরিয়ালের ধরন' : 'Serial Type'}
              </label>
              <select
                value={editForm.serialType}
                onChange={(e) => setEditForm({ ...editForm, serialType: e.target.value as SerialType })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Consultation">
                  {lang === 'bn' ? '১. রোগী দেখানো সিরিয়াল' : '1. Consultation Serial'}
                </option>
                <option value="ReportShow">
                  {lang === 'bn' ? '২. রিপোর্ট দেখানো সিরিয়াল' : '2. Report Show Serial'}
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'অবস্থা' : 'Appointment Status'}
              </label>
              <select
                value={editForm.appointmentStatus}
                onChange={(e) => setEditForm({ ...editForm, appointmentStatus: e.target.value as AppointmentStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Booked">{t.statuses.Booked}</option>
                <option value="Confirmed">{t.statuses.Confirmed}</option>
                <option value="Completed">{t.statuses.Completed}</option>
                <option value="Cancelled">{t.statuses.Cancelled}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'উপস্থিতি' : 'Attendance Status'}
              </label>
              <select
                value={editForm.attendanceStatus}
                onChange={(e) => setEditForm({ ...editForm, attendanceStatus: e.target.value as AttendanceStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Waiting">{t.statuses.Waiting}</option>
                <option value="Present">{t.statuses.Present}</option>
                <option value="Absent">{t.statuses.Absent}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'অ্যাপয়েন্টমেন্ট ফি' : 'Appointment Fee'}
              </label>
              <input
                type="number"
                min="0"
                value={editForm.appointmentFee}
                onChange={(e) => setEditForm({ ...editForm, appointmentFee: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'রেফারেল উৎস' : 'Referral Source'}
              </label>
              <select
                value={editForm.referralSource}
                onChange={(e) => setEditForm({ ...editForm, referralSource: e.target.value as ReferralSource })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="General/Direct">{getReferralSourceLabel('General/Direct', lang)}</option>
                <option value="PC Doctor">{getReferralSourceLabel('PC Doctor', lang)}</option>
                <option value="Internal Staff">{getReferralSourceLabel('Internal Staff', lang)}</option>
                <option value="Marketing Personnel">{getReferralSourceLabel('Marketing Personnel', lang)}</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'পিসি ডাক্তারের নাম (যদি জড়িত থাকে)' : 'PC Doctor Name'}
              </label>
              <PcDoctorAutocomplete
                value={editForm.pcDoctorName}
                onChange={(val) => setEditForm({ ...editForm, pcDoctorName: val })}
                placeholder={lang === 'bn' ? 'নাম, এলাকা বা মোবাইল লিখুন...' : 'Search PC doctor, area, or phone...'}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-700">
                  {lang === 'bn' ? 'সিরিয়ালদাতা স্টাফের নাম' : 'Booking Staff Name'}
                </label>
                {userAccount?.fullName && (
                  <button
                    type="button"
                    onClick={() =>
                      setEditForm({
                        ...editForm,
                        staffId: '__CUSTOM__',
                        customStaffName: userAccount.fullName,
                      })
                    }
                    className="text-[11px] font-semibold text-[#C9480B] hover:underline"
                  >
                    {lang === 'bn' ? 'নিজের নাম' : 'Use my name'}
                  </button>
                )}
              </div>
              <select
                value={editForm.staffId}
                onChange={(e) =>
                  setEditForm({
                    ...editForm,
                    staffId: e.target.value,
                    customStaffName: e.target.value === '__CUSTOM__' ? editForm.customStaffName : '',
                  })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">{lang === 'bn' ? '-- স্টাফ নির্বাচন করুন --' : '-- Optional --'}</option>
                {activeStaff.map((s) => (
                  <option key={s.staffId} value={s.staffId}>
                    #{s.staffNumber} {s.name}
                  </option>
                ))}
                <option value="__CUSTOM__">
                  {lang === 'bn' ? '✎ অন্য স্টাফ (নাম লিখুন)' : '✎ Other staff (type name)'}
                </option>
              </select>
              {editForm.staffId === '__CUSTOM__' && (
                <input
                  type="text"
                  value={editForm.customStaffName}
                  onChange={(e) => setEditForm({ ...editForm, customStaffName: e.target.value })}
                  placeholder={lang === 'bn' ? 'স্টাফের নাম লিখুন...' : 'Type staff name...'}
                  className="w-full px-3 py-1.5 text-sm border border-orange-300 rounded-lg bg-orange-50/40"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {lang === 'bn' ? 'মার্কেটিং কর্মী' : 'Marketing Person'}
              </label>
              <select
                value={editForm.marketingId}
                onChange={(e) => setEditForm({ ...editForm, marketingId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Optional --</option>
                {activeMarketing.map((m) => (
                  <option key={m.marketingId} value={m.marketingId}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
              <input
                type="text"
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div>
              {editingApt.appointmentStatus !== 'Cancelled' ? (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirm({
                      title: lang === 'bn' ? 'সতর্কতা! সিরিয়াল বাতিল করবেন?' : 'Warning! Cancel Serial?',
                      message:
                        lang === 'bn'
                          ? `${editingApt.patientName}-এর সিরিয়াল ${formatSerialCode(editingApt.serialNumber, editingApt.serialType)} (${editingApt.doctorName}, তারিখ: ${formatDisplayDate(editingApt.date)}) বাতিল করতে চান?`
                          : `Are you sure you want to cancel serial ${formatSerialCode(editingApt.serialNumber, editingApt.serialType)} for ${editingApt.patientName} (${formatDisplayDate(editingApt.date)})?`,
                      confirmText: lang === 'bn' ? 'হ্যাঁ, বাতিল করুন' : 'Yes, Cancel',
                      cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
                    });
                    if (!ok) return;
                    await quickUpdateStatus(editingApt, 'Cancelled', editingApt.attendanceStatus);
                    setEditingApt(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'এই সিরিয়াল বাতিল করুন' : 'Cancel This Serial'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await quickUpdateStatus(editingApt, 'Booked', 'Waiting');
                    setEditingApt(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {lang === 'bn' ? 'সিরিয়াল পুনরায় চালু করুন' : 'Restore Serial'}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingApt(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-[#F26722] hover:bg-[#C9480B] text-white rounded-lg"
              >
                {saving ? t.common.loading : t.common.update}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Booking Form: Step 1-5 first (Date -> Dept -> Doctor -> Weekday -> Fee), then reveal full info & fields */}
      {showForm && (
        <form onSubmit={handleSubmit} className="no-print bg-white border border-[#F26722]/35 rounded-xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#5C1F05]">
                {lang === 'bn' ? 'ডাক্তার সিরিয়াল ও অ্যাপয়েন্টমেন্ট বুকিং' : 'Book Doctor Appointment Serial'}
              </h3>
              <p className="text-xs text-slate-500">
                {lang === 'bn'
                  ? 'রোগী নিজের পছন্দমতো তারিখ অথবা বার নির্বাচন করে যেকোনো ডাক্তারের সিরিয়াল নিতে পারবেন; ফি ও সময় স্বয়ংক্রিয়ভাবে দেখাবে'
                  : 'Select any date or weekday and book any doctor directly; fee and schedule fill automatically'}
              </p>
            </div>
            {selectedExistingPatientId && (
              <span className="text-xs font-medium px-2.5 py-1 rounded-lg bg-[#FFF0E6] border border-[#F26722]/30 text-[#F26722]">
                {lang === 'bn' ? 'লিঙ্কড রোগী:' : 'Linked Patient:'} {form.patientName} ({selectedExistingPatientId})
              </span>
            )}
          </div>

          {/* Quick Future Date Shortcuts + Weekday Picker + Upcoming Dates for Flexible Advance Booking */}
          <div className="bg-orange-50/40 border border-orange-200/80 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] font-bold text-[#7A2B06] mr-1">
                {lang === 'bn' ? 'দ্রুত তারিখ বাছাই:' : 'Quick date:'}
              </span>
              {(
                [
                  { labelBn: 'আজ', labelEn: 'Today', offset: 0 },
                  { labelBn: 'আগামীকাল', labelEn: 'Tomorrow', offset: 1 },
                  { labelBn: '+২ দিন', labelEn: '+2 Days', offset: 2 },
                  { labelBn: '+৭ দিন', labelEn: '+7 Days', offset: 7 },
                  { labelBn: '+১৪ দিন', labelEn: '+14 Days', offset: 14 },
                  { labelBn: '+১ মাস', labelEn: '+1 Month', offset: 30 },
                ] as const
              ).map((preset) => {
                const dStr = shiftDateString(getDhakaDateString(), preset.offset);
                const active = form.date === dStr;
                return (
                  <button
                    key={preset.offset}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, date: dStr }))}
                    className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#5C1F05] text-white border-[#5C1F05]'
                        : 'bg-white text-[#7A2B06] border-orange-200 hover:bg-orange-100'
                    }`}
                  >
                    {lang === 'bn' ? preset.labelBn : preset.labelEn}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/50">
              <span className="text-[11.5px] font-bold text-[#7A2B06] mr-1">
                {lang === 'bn' ? 'পছন্দের বার বাছাই করুন:' : 'Pick by weekday:'}
              </span>
              {CHAMBER_DAY_ORDER.map((dayKey) => {
                const active = formWeekday?.key === dayKey;
                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => handleFormWeekdayClick(dayKey)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#F26722] text-white border-[#F26722]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-orange-100'
                    }`}
                  >
                    {lang === 'bn' ? CHAMBER_DAY_LABELS_BN[dayKey] : dayKey}
                  </button>
                );
              })}
            </div>
            {upcomingDatesForFormWeekday.length > 0 && formWeekday && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/50">
                <span className="text-[11.5px] font-medium text-slate-600 mr-1">
                  {lang === 'bn'
                    ? `আসন্ন ${formWeekday.labelBn}ের তারিখসমূহ:`
                    : `Upcoming ${formWeekday.labelEn} dates:`}
                </span>
                {upcomingDatesForFormWeekday.map((dStr) => {
                  const selected = form.date === dStr;
                  const occLabel =
                    formWeekday.key === 'Fri' ? ` (${getWeekdayOccurrenceLabelBn(dStr)})` : '';
                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, date: dStr }))}
                      className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border tabular-nums transition-colors cursor-pointer ${
                        selected
                          ? 'bg-gradient-to-r from-[#F26722] to-[#F7941D] text-white border-[#C9480B]'
                          : 'bg-white text-[#7A2B06] border-slate-200 hover:bg-orange-100'
                      }`}
                    >
                      {formatDisplayDate(dStr)}
                      {occLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Serial Type Selector: 1. রোগী দেখানো সিরিয়াল  2. রিপোর্ট দেখানো সিরিয়াল */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleSerialTypeChange('Consultation')}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                form.serialType === 'Consultation'
                  ? 'bg-[#FFF0E6] border-[#F26722] shadow-xs'
                  : 'bg-white border-slate-200 hover:border-orange-300'
              }`}
            >
              <div>
                <p
                  className={`text-sm font-bold ${
                    form.serialType === 'Consultation' ? 'text-[#5C1F05]' : 'text-slate-800'
                  }`}
                >
                  {lang === 'bn' ? '১. রোগী দেখানো সিরিয়াল' : '1. Patient Consultation Serial'}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lang === 'bn'
                    ? 'নতুন বা ফলো-আপ রোগী দেখানো (ফি প্রযোজ্য)'
                    : 'Regular patient visit (doctor fee auto-filled)'}
                </p>
              </div>
              <span
                className={`text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg shrink-0 ${
                  form.serialType === 'Consultation'
                    ? 'bg-[#F26722] text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {selectedFormDoctor ? `#${formDoctorDateStats.nextConsultationSerial}` : '#'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSerialTypeChange('ReportShow')}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                form.serialType === 'ReportShow'
                  ? 'bg-emerald-50 border-[#047857] shadow-xs'
                  : 'bg-white border-slate-200 hover:border-emerald-300'
              }`}
            >
              <div>
                <p
                  className={`text-sm font-bold ${
                    form.serialType === 'ReportShow' ? 'text-[#065F46]' : 'text-slate-800'
                  }`}
                >
                  {lang === 'bn' ? '২. রিপোর্ট দেখানো সিরিয়াল' : '2. Report Showing Serial'}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {lang === 'bn'
                    ? 'পরীক্ষার রিপোর্ট দেখানোর আলাদা সিরিয়াল (ডিফল্ট ফি ০৳)'
                    : 'Separate sequence for showing lab/test reports (default ৳0)'}
                </p>
              </div>
              <span
                className={`text-xs font-bold tabular-nums px-2.5 py-1 rounded-lg shrink-0 ${
                  form.serialType === 'ReportShow'
                    ? 'bg-[#047857] text-white'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {selectedFormDoctor ? `R-${formDoctorDateStats.nextReportSerial}` : 'R'}
              </span>
            </button>
          </div>

          {/* EXACT STEP 1-5 GRID: Date -> Department -> Doctor -> Weekday -> Fee */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-[#FFF8EB]/60 border border-[#F7941D]/25 rounded-xl p-4">
            {/* 1. Date */}
            <div>
              <label className="block text-xs font-semibold text-[#5C1F05] mb-1">
                {lang === 'bn' ? '১. তারিখ *' : '1. Date *'}
              </label>
              <DateInput
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                required
              />
            </div>

            {/* 2. Department (Optional filter — ALL lets user pick any doctor directly) */}
            <div>
              <label className="block text-xs font-semibold text-[#5C1F05] mb-1">
                {lang === 'bn' ? '২. ডিপার্টমেন্ট' : '2. Department'}
              </label>
              <select
                value={form.department}
                onChange={(e) => handleFormDepartmentChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]/30 focus:border-[#F26722]"
              >
                <option value="ALL">
                  {lang === 'bn' ? 'সকল ডিপার্টমেন্ট (যেকোনো ডাক্তার)' : 'All Departments (Any Doctor)'}
                </option>
                <optgroup label={CLINICAL_DEPARTMENT_GROUP_LABEL}>
                  {formDepartmentOptions
                    .filter((d) => (CLINICAL_DEPARTMENTS as readonly string[]).includes(d))
                    .map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                </optgroup>
                {formDepartmentOptions.some((d) => !(CLINICAL_DEPARTMENTS as readonly string[]).includes(d)) && (
                  <optgroup label={lang === 'bn' ? 'অন্যান্য বিভাগ' : 'Other Specialties'}>
                    {formDepartmentOptions
                      .filter((d) => !(CLINICAL_DEPARTMENTS as readonly string[]).includes(d))
                      .map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                  </optgroup>
                )}
              </select>
            </div>

            {/* 3. Doctor (Always enabled! Grouped by Open on selected Date vs Other Doctors) */}
            <div>
              <label className="block text-xs font-semibold text-[#5C1F05] mb-1">
                {lang === 'bn' ? '৩. ডাক্তার *' : '3. Doctor *'}
              </label>
              <select
                value={form.doctorId}
                onChange={(e) => handleDoctorChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#F26722]/30 focus:border-[#F26722]"
                required
              >
                <option value="">
                  {formDoctorOptions.all.length === 0
                    ? lang === 'bn'
                      ? 'এই বিভাগে ডাক্তার যুক্ত নেই'
                      : 'No doctors in this dept'
                    : lang === 'bn'
                    ? '-- যেকোনো ডাক্তার নির্বাচন করুন --'
                    : '-- Select Any Doctor --'}
                </option>
                {formDoctorOptions.open.length > 0 && (
                  <optgroup
                    label={
                      lang === 'bn'
                        ? `এই তারিখে চেম্বার আছে (${formDoctorOptions.open.length})`
                        : `Scheduled on this date (${formDoctorOptions.open.length})`
                    }
                  >
                    {formDoctorOptions.open.map((d) => {
                      const check = form.date ? doesDoctorSitOnDate(d, form.date) : null;
                      const extraTag =
                        check?.reason === 'extra_date'
                          ? lang === 'bn'
                            ? ' (+ অতিরিক্ত দিন)'
                            : ' (+ Extra Date)'
                          : '';
                      return (
                        <option key={d.doctorId} value={d.doctorId}>
                          {d.name} — {formatBDT(d.appointmentFee, lang)} ✓{extraTag}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
                {formDoctorOptions.other.length > 0 && (
                  <optgroup
                    label={
                      lang === 'bn'
                        ? `অন্যান্য সকল ডাক্তার (${formDoctorOptions.other.length})`
                        : `Other Doctors (${formDoctorOptions.other.length})`
                    }
                  >
                    {formDoctorOptions.other.map((d) => {
                      const check = form.date ? doesDoctorSitOnDate(d, form.date) : null;
                      const noteTag =
                        check?.reason === 'unavailable_date'
                          ? lang === 'bn'
                            ? ' (বন্ধ/ছুটি)'
                            : ' (Off)'
                          : check?.reason === 'wrong_week' && check.ruleLabelBn
                          ? ` (${check.ruleLabelBn})`
                          : ` (${formatChamberDays(d.chamberDays)})`;
                      return (
                        <option key={d.doctorId} value={d.doctorId}>
                          {d.name} — {formatBDT(d.appointmentFee, lang)}
                          {noteTag}
                        </option>
                      );
                    })}
                  </optgroup>
                )}
              </select>
            </div>

            {/* 4. Weekday (Auto) */}
            <div>
              <label className="block text-xs font-semibold text-[#5C1F05] mb-1">
                {lang === 'bn' ? '৪. বার' : '4. Weekday'}
              </label>
              <div className="flex items-center justify-between gap-1.5 px-3 py-2 text-sm bg-white border border-[#F26722]/30 rounded-lg min-h-[38px]">
                <span className="font-semibold text-[#5C1F05] truncate">
                  {formWeekday
                    ? lang === 'bn'
                      ? `${formWeekday.labelBn}${
                          formWeekday.key === 'Fri'
                            ? ` (${getWeekdayOccurrenceLabelBn(form.date)})`
                            : ''
                        }`
                      : formWeekday.labelEn
                    : '—'}
                </span>
                {isFormDoctorSitting !== null && (
                  <span
                    className={`text-[11.5px] font-semibold px-1.5 py-0.5 rounded whitespace-nowrap ${
                      formDoctorDateCheck?.reason === 'extra_date'
                        ? 'bg-emerald-700 text-white'
                        : isFormDoctorSitting
                        ? 'bg-[#F26722] text-white'
                        : formDoctorDateCheck?.reason === 'unavailable_date'
                        ? 'bg-rose-200 text-rose-900'
                        : 'bg-amber-200 text-[#7A2B06]'
                    }`}
                  >
                    {formDoctorDateCheck?.reason === 'extra_date'
                      ? lang === 'bn'
                        ? 'অতিরিক্ত দিন'
                        : 'Extra Date'
                      : isFormDoctorSitting
                      ? lang === 'bn'
                        ? 'চেম্বার আছে'
                        : 'Open'
                      : formDoctorDateCheck?.reason === 'unavailable_date'
                      ? lang === 'bn'
                        ? 'বন্ধ / ছুটি'
                        : 'Unavailable'
                      : formDoctorDateCheck?.reason === 'wrong_week'
                      ? lang === 'bn'
                        ? 'অন্য সপ্তাহ'
                        : 'Alt week'
                      : lang === 'bn'
                      ? 'চেম্বার নেই'
                      : 'Off'}
                  </span>
                )}
              </div>
            </div>

            {/* 5. Fee (Auto-filled on Doctor select) */}
            <div>
              <label className="block text-xs font-semibold text-[#5C1F05] mb-1">
                {lang === 'bn' ? '৫. ফি (টাকা)' : '5. Fee (BDT)'}
              </label>
              <input
                type="number"
                min="0"
                disabled={!selectedFormDoctor}
                value={form.appointmentFee}
                onChange={(e) => setForm({ ...form, appointmentFee: e.target.value })}
                placeholder="—"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg tabular-nums font-bold text-[#7A2B06] disabled:bg-slate-100 disabled:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#F26722]/30 focus:border-[#F26722]"
                required={Boolean(selectedFormDoctor)}
              />
            </div>
          </div>

          {/* Progressive Disclosure: Everything below shows AFTER Date + Department + Doctor are selected */}
          {!selectedFormDoctor ? (
            <div className="space-y-4">
              <div className="bg-[#FFF0E6]/70 border border-dashed border-[#F26722]/40 rounded-xl p-6 text-center">
                <Stethoscope className="w-7 h-7 text-[#F26722] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#5C1F05]">
                  {lang === 'bn'
                    ? 'উপরের ধাপগুলো থেকে তারিখ, ডিপার্টমেন্ট ও ডাক্তার নির্বাচন করুন'
                    : 'Select Date, Department, and Doctor above'}
                </p>
                <p className="text-xs text-slate-600 mt-1">
                  {lang === 'bn'
                    ? 'ডাক্তার সিলেক্ট করার সাথে সাথে ডাক্তারের সময়, বার, রুম, পরবর্তী সিরিয়াল, ফি ও রোগীর তথ্য ফর্ম দেখা যাবে।'
                    : 'Once selected, chamber schedule, room, next serial, fee, and patient booking fields will appear here.'}
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Full Doctor Info & Live Serial Stats Panel */}
              <div className="bg-[#FFF0E6] border border-[#F26722]/30 rounded-xl p-4 space-y-3">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-bold text-[#5C1F05]">{selectedFormDoctor.name}</h4>
                      <span className="text-[11.5px] font-semibold px-2 py-0.5 rounded bg-white text-[#F26722] border border-[#F26722]/25">
                        {getDoctorDept(selectedFormDoctor.specialty)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">
                      {[selectedFormDoctor.degree, selectedFormDoctor.designation]
                        .filter(Boolean)
                        .join(' · ') || (lang === 'bn' ? 'ডিগ্রি/পদবি যুক্ত করা হয়নি' : 'No degree/designation')}
                    </p>
                    <p className="text-xs text-[#7A2B06] font-medium">
                      {formatFullDateWithDay(form.date, lang)}
                    </p>
                  </div>

                  <div className="space-y-2 shrink-0">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div className="bg-white border border-[#F26722]/30 rounded-lg px-3 py-1.5 text-center">
                        <p className="text-[11px] text-slate-600">
                          {lang === 'bn' ? 'রোগী দেখানো' : 'Consult'}
                        </p>
                        <p className="text-sm font-bold text-[#F26722] tabular-nums">
                          {formDoctorDateStats.consultationCount}
                          <span className="block text-[10px] font-semibold text-slate-500">
                            {lang === 'bn' ? `পরবর্তী #${formDoctorDateStats.nextConsultationSerial}` : `Next #${formDoctorDateStats.nextConsultationSerial}`}
                          </span>
                        </p>
                      </div>
                      <div className="bg-white border border-emerald-200 rounded-lg px-3 py-1.5 text-center">
                        <p className="text-[11px] text-slate-600">
                          {lang === 'bn' ? 'রিপোর্ট দেখানো' : 'Report'}
                        </p>
                        <p className="text-sm font-bold text-[#047857] tabular-nums">
                          {formDoctorDateStats.reportShowCount}
                          <span className="block text-[10px] font-semibold text-slate-500">
                            {lang === 'bn' ? `পরবর্তী R-${formDoctorDateStats.nextReportSerial}` : `Next R-${formDoctorDateStats.nextReportSerial}`}
                          </span>
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-center">
                        <p className="text-[11px] text-slate-600">{lang === 'bn' ? 'মোট বুকড' : 'Booked'}</p>
                        <p className="text-sm font-bold text-slate-900 tabular-nums">
                          {formDoctorDateStats.total}
                        </p>
                      </div>
                      <div className="bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-center">
                        <p className="text-[11px] text-slate-600">{lang === 'bn' ? 'উপস্থিত' : 'Present'}</p>
                        <p className="text-sm font-bold text-[#047857] tabular-nums">
                          {formDoctorDateStats.present}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDateFilter(form.date);
                          setDoctorFilter(selectedFormDoctor.doctorId);
                          setDepartmentFilter(getDoctorDept(selectedFormDoctor.specialty));
                          openA4Print('Consultation');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-[#F26722]/40 text-[#5C1F05] hover:bg-orange-50 text-[11px] font-bold cursor-pointer"
                      >
                        <Printer className="w-3 h-3 text-[#F26722]" />
                        {lang === 'bn' ? 'রোগী A4' : 'Consult A4'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateFilter(form.date);
                          setDoctorFilter(selectedFormDoctor.doctorId);
                          setDepartmentFilter(getDoctorDept(selectedFormDoctor.specialty));
                          openA4Print('ReportShow');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-300 text-[#065F46] hover:bg-emerald-50 text-[11px] font-bold cursor-pointer"
                      >
                        <Printer className="w-3 h-3 text-[#047857]" />
                        {lang === 'bn' ? 'রিপোর্ট A4' : 'Report A4'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDateFilter(form.date);
                          setDoctorFilter(selectedFormDoctor.doctorId);
                          setDepartmentFilter(getDoctorDept(selectedFormDoctor.specialty));
                          openA4Print('ALL');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#5C1F05] text-white hover:bg-[#7A2B06] text-[11px] font-bold cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        {lang === 'bn' ? 'উভয় A4' : 'Both A4'}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-2 border-t border-[#F26722]/15 text-xs text-slate-700">
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-[#F26722]" />
                    <strong>{lang === 'bn' ? 'চেম্বার বার:' : 'Chamber Days:'}</strong>{' '}
                    {formatChamberDays(selectedFormDoctor.chamberDays)}
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Clock className="w-3.5 h-3.5 text-[#F26722]" />
                    <strong>{lang === 'bn' ? 'সময়:' : 'Time:'}</strong>{' '}
                    {selectedFormDoctor.chamberStartTime && selectedFormDoctor.chamberEndTime
                      ? `${formatDisplayTime12h(selectedFormDoctor.chamberStartTime)} – ${formatDisplayTime12h(selectedFormDoctor.chamberEndTime)}`
                      : formatDisplayTime12h(selectedFormDoctor.chamberStartTime, lang === 'bn' ? 'নির্ধারিত নয়' : 'Not set')}
                  </span>
                  {hasSurgeryAvailable(selectedFormDoctor) && (
                    <span className="text-[11.5px] font-bold text-emerald-700">
                      {lang === 'bn' ? '✓ সার্জারি করা হয়' : '✓ Surgery available'}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#F26722]" />
                    <strong>{lang === 'bn' ? 'রুম / নোট:' : 'Room:'}</strong>{' '}
                    {selectedFormDoctor.notes || '—'}
                  </span>
                  {selectedFormDoctor.mobile && (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Phone className="w-3.5 h-3.5 text-[#F26722]" />
                      {selectedFormDoctor.mobile}
                    </span>
                  )}
                </div>

                {selectedFormDoctorNextDates.length > 0 && (
                  <div className="pt-2 border-t border-[#F26722]/15 space-y-1.5">
                    <p className="text-[11.5px] font-bold text-[#5C1F05]">
                      {lang === 'bn'
                        ? `${selectedFormDoctor.name}-এর পরবর্তী চেম্বার তারিখ (যেকোনো দিন বাছাই করুন, অথবা উপরের ক্যালেন্ডার থেকে পছন্দমতো তারিখ দিন):`
                        : `Upcoming chamber dates for ${selectedFormDoctor.name} (click any date or use calendar above):`}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedFormDoctorNextDates.map((dStr) => {
                        const wk = getWeekdayFromDateString(dStr);
                        const selected = form.date === dStr;
                        const info = getDoctorDateSerialSummary(selectedFormDoctor.doctorId, dStr);
                        const check = doesDoctorSitOnDate(selectedFormDoctor, dStr);
                        return (
                          <button
                            key={dStr}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, date: dStr }))}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11.5px] font-bold tabular-nums transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#F26722] text-white border-[#C9480B]'
                                : check.reason === 'extra_date'
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100'
                                : 'bg-white text-[#7A2B06] border-orange-200 hover:bg-orange-100'
                            }`}
                          >
                            <span>
                              {formatDisplayDate(dStr)} ({lang === 'bn' ? DAY_LABELS_BN[wk.key] : wk.key})
                            </span>
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                                selected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-orange-50 text-[#C9480B]'
                              }`}
                            >
                              #{info.nextConsultation}/R-{info.nextReportShow}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {isFormDoctorSitting === false && (
                  <div className="text-xs font-medium text-[#7A2B06] bg-amber-100 border border-amber-300 rounded-lg px-3 py-2.5">
                    <p>
                      {formDoctorDateCheck?.reason === 'unavailable_date'
                        ? lang === 'bn'
                          ? `সতর্কতা: ${selectedFormDoctor.name} এই তারিখে বন্ধ (ছুটিতে) হিসেবে চিহ্নিত আছেন। তবুও চাইলে অগ্রিম বা বিশেষ প্রয়োজনে এই তারিখে সিরিয়াল সংরক্ষণ করতে পারবেন।`
                          : `Warning: ${selectedFormDoctor.name} is marked unavailable / off on this date. You may still book if needed.`
                        : formDoctorDateCheck?.reason === 'wrong_week' && formDoctorDateCheck.ruleLabelBn
                        ? lang === 'bn'
                          ? `নোট: নির্বাচিত তারিখটি মাসের ${formDoctorDateCheck.occurrenceBn} শুক্রবার। ${selectedFormDoctor.name} বসেন ${formDoctorDateCheck.ruleLabelBn}। তবুও চাইলে এই তারিখে অগ্রিম সিরিয়াল সংরক্ষণ করতে পারবেন।`
                          : `Note: Selected Friday is the ${formDoctorDateCheck.occurrenceBn} Friday of the month. This doctor visits on ${formDoctorDateCheck.ruleLabelBn}. You may still book if needed.`
                        : lang === 'bn'
                        ? `নোট: নির্বাচিত ${formWeekday?.labelBn || ''} তারিখে এই ডাক্তারের নিয়মিত চেম্বার নেই (${formatChamberDays(selectedFormDoctor.chamberDays)})। তবুও চাইলে অগ্রিম বুকিং হিসেবে এই তারিখেই সিরিয়াল সংরক্ষণ করতে পারবেন।`
                        : `Note: This doctor is not normally scheduled on ${formWeekday?.labelEn || 'this weekday'} (${formatChamberDays(selectedFormDoctor.chamberDays)}). You may still book an advance serial for this date.`}
                    </p>
                  </div>
                )}
              </div>

              {/* Link Existing Patient Lookup */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {lang === 'bn'
                    ? 'বিদ্যমান রোগী খুঁজুন ও লিঙ্ক করুন (ডুপ্লিকেট এড়াতে)'
                    : 'Link Existing Patient (Avoid Duplicate)'}
                </label>
                <input
                  type="text"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder={
                    lang === 'bn'
                      ? 'রোগীর মোবাইল বা নাম লিখুন...'
                      : 'Type patient mobile, name, or ID...'
                  }
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                />
                {matchingPatients.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {matchingPatients.map((p) => (
                      <button
                        key={p.patientId}
                        type="button"
                        onClick={() => selectExistingPatient(p.patientId)}
                        className="px-3 py-1.5 text-xs bg-white border border-[#F26722]/50 text-[#F26722] rounded-lg hover:bg-[#FFF0E6]"
                      >
                        {p.name} · {p.mobile} ({p.patientId})
                      </button>
                    ))}
                  </div>
                )}
                {selectedExistingPatientId && (
                  <p className="mt-1.5 text-xs text-[#047857] font-medium">
                    {lang === 'bn' ? 'লিঙ্কড রোগী আইডি:' : 'Linked Patient ID:'}{' '}
                    {selectedExistingPatientId}{' '}
                    <button
                      type="button"
                      onClick={() => setSelectedExistingPatientId('')}
                      className="underline text-slate-600 ml-2"
                    >
                      {lang === 'bn' ? 'সরান' : 'Clear'}
                    </button>
                  </p>
                )}
              </div>

              {/* Patient & Referral Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'রোগীর নাম *' : 'Patient Name *'}
                  </label>
                  <input
                    type="text"
                    value={form.patientName}
                    onChange={(e) => setForm({ ...form, patientName: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'রোগীর মোবাইল (ঐচ্ছিক)' : 'Patient Mobile (optional)'}
                  </label>
                  <input
                    type="text"
                    value={form.patientMobile}
                    onChange={(e) => setForm({ ...form, patientMobile: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'রোগীর ঠিকানা' : 'Patient Address'}
                  </label>
                  <input
                    type="text"
                    value={form.patientAddress}
                    onChange={(e) => setForm({ ...form, patientAddress: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'রেফারেল উৎস' : 'Referral Source'}
                  </label>
                  <select
                    value={form.referralSource}
                    onChange={(e) =>
                      setForm({ ...form, referralSource: e.target.value as ReferralSource })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="General/Direct">{getReferralSourceLabel('General/Direct', lang)}</option>
                    <option value="PC Doctor">{getReferralSourceLabel('PC Doctor', lang)}</option>
                    <option value="Internal Staff">{getReferralSourceLabel('Internal Staff', lang)}</option>
                    <option value="Marketing Personnel">{getReferralSourceLabel('Marketing Personnel', lang)}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'পিসি ডাক্তারের নাম (যদি জড়িত থাকে)' : 'PC Doctor Name'}
                  </label>
                  <PcDoctorAutocomplete
                    value={form.pcDoctorName}
                    onChange={(val) => setForm({ ...form, pcDoctorName: val })}
                    placeholder={lang === 'bn' ? 'নাম, এলাকা বা মোবাইল লিখুন...' : 'Search PC doctor, area, or phone...'}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-slate-700">
                      {lang === 'bn' ? 'সিরিয়ালদাতা স্টাফের নাম' : 'Booking Staff Name'}
                    </label>
                    {userAccount?.fullName && (
                      <button
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            staffId: '__CUSTOM__',
                            customStaffName: userAccount.fullName,
                          })
                        }
                        className="text-[11px] font-semibold text-[#C9480B] hover:underline"
                      >
                        {lang === 'bn' ? 'নিজের নাম' : 'Use my name'}
                      </button>
                    )}
                  </div>
                  <select
                    value={form.staffId}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        staffId: e.target.value,
                        customStaffName: e.target.value === '__CUSTOM__' ? form.customStaffName : '',
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">{lang === 'bn' ? '-- স্টাফ নির্বাচন করুন --' : '-- Optional --'}</option>
                    {activeStaff.map((s) => (
                      <option key={s.staffId} value={s.staffId}>
                        #{s.staffNumber} {s.name}
                      </option>
                    ))}
                    <option value="__CUSTOM__">
                      {lang === 'bn' ? '✎ অন্য স্টাফ (নাম লিখুন)' : '✎ Other staff (type name)'}
                    </option>
                  </select>
                  {form.staffId === '__CUSTOM__' && (
                    <input
                      type="text"
                      value={form.customStaffName}
                      onChange={(e) => setForm({ ...form, customStaffName: e.target.value })}
                      placeholder={lang === 'bn' ? 'স্টাফের নাম লিখুন...' : 'Type staff name...'}
                      className="w-full px-3 py-1.5 text-sm border border-orange-300 rounded-lg bg-orange-50/40"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'মার্কেটিং কর্মী' : 'Marketing Person'}
                  </label>
                  <select
                    value={form.marketingId}
                    onChange={(e) => setForm({ ...form, marketingId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">-- Optional --</option>
                    {activeMarketing.map((m) => (
                      <option key={m.marketingId} value={m.marketingId}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'অবস্থা' : 'Appointment Status'}
                  </label>
                  <select
                    value={form.appointmentStatus}
                    onChange={(e) =>
                      setForm({ ...form, appointmentStatus: e.target.value as AppointmentStatus })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Booked">{t.statuses.Booked}</option>
                    <option value="Confirmed">{t.statuses.Confirmed}</option>
                    <option value="Completed">{t.statuses.Completed}</option>
                    <option value="Cancelled">{t.statuses.Cancelled}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {lang === 'bn' ? 'উপস্থিতি' : 'Attendance Status'}
                  </label>
                  <select
                    value={form.attendanceStatus}
                    onChange={(e) =>
                      setForm({ ...form, attendanceStatus: e.target.value as AttendanceStatus })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Waiting">{t.statuses.Waiting}</option>
                    <option value="Present">{t.statuses.Present}</option>
                    <option value="Absent">{t.statuses.Absent}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">{t.common.notes}</label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className={`px-5 py-2 text-xs font-semibold text-white rounded-lg cursor-pointer ${
                    form.serialType === 'ReportShow'
                      ? 'bg-[#047857] hover:bg-[#065F46]'
                      : 'bg-[#F26722] hover:bg-[#C9480B]'
                  }`}
                >
                  {saving
                    ? t.common.loading
                    : lang === 'bn'
                    ? form.serialType === 'ReportShow'
                      ? `রিপোর্ট দেখানো সিরিয়াল R-${formDoctorDateStats.nextSerial} সংরক্ষণ করুন`
                      : `রোগী দেখানো সিরিয়াল #${formDoctorDateStats.nextSerial} সংরক্ষণ করুন`
                    : form.serialType === 'ReportShow'
                    ? `Save Report Serial R-${formDoctorDateStats.nextSerial}`
                    : `Save Consultation Serial #${formDoctorDateStats.nextSerial}`}
                </button>
              </div>
            </div>
          )}
        </form>
      )}

      {/* A4 Printable Doctor Serial List OR Interactive Table */}
      {printPreview ? (
        <div className="space-y-3">
          {/* Print Mode Controls (hidden when printing on A4) */}
          <div className="no-print bg-white border border-orange-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#5C1F05] mr-1">
                {lang === 'bn' ? 'A4 প্রিন্ট তালিকা:' : 'A4 Print List:'}
              </span>
              {(
                [
                  {
                    key: 'ALL' as SerialTypeFilterOption,
                    label:
                      lang === 'bn'
                        ? `উভয় তালিকা আলাদাভাবে (${printConsultationList.length + printReportShowList.length})`
                        : `Both Lists Separate (${printConsultationList.length + printReportShowList.length})`,
                  },
                  {
                    key: 'Consultation' as SerialTypeFilterOption,
                    label:
                      lang === 'bn'
                        ? `শুধু রোগী দেখানো (${printConsultationList.length})`
                        : `Consultation Only (${printConsultationList.length})`,
                  },
                  {
                    key: 'ReportShow' as SerialTypeFilterOption,
                    label:
                      lang === 'bn'
                        ? `শুধু রিপোর্ট দেখানো (${printReportShowList.length})`
                        : `Report Show Only (${printReportShowList.length})`,
                  },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.key}
                  type="button"
                  onClick={() => setPrintListMode(mode.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    printListMode === mode.key
                      ? 'bg-[#F26722] text-white border-[#C9480B]'
                      : 'bg-orange-50/50 text-[#5C1F05] border-orange-200 hover:bg-orange-100'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('ALL')}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 bg-amber-50 text-[#7A2B06] hover:bg-amber-100 cursor-pointer"
                >
                  {lang === 'bn'
                    ? `ফিল্টার: ${t.statuses[statusFilter]} · সকল দেখান`
                    : `Filter: ${t.statuses[statusFilter]} · Show All`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPrintPreview(false)}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {lang === 'bn' ? 'তালিকায় ফিরুন' : 'Back to List'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {lang === 'bn' ? 'A4 প্রিন্ট / PDF সংরক্ষণ' : 'Print / Save A4 PDF'}
              </button>
            </div>
          </div>

          <PrintReportLayout
            title={
              lang === 'bn'
                ? printListMode === 'Consultation'
                  ? 'রোগী দেখানো সিরিয়াল তালিকা (A4)'
                  : printListMode === 'ReportShow'
                  ? 'রিপোর্ট দেখানো সিরিয়াল তালিকা (A4)'
                  : 'দৈনিক ডাক্তার সিরিয়াল তালিকা (A4)'
                : printListMode === 'Consultation'
                ? 'CONSULTATION SERIAL LIST (A4)'
                : printListMode === 'ReportShow'
                ? 'REPORT SHOWING SERIAL LIST (A4)'
                : 'DAILY DOCTOR SERIAL LIST (A4)'
            }
            subtitle={`${t.common.date}: ${dateFilter ? formatDisplayDate(dateFilter) : t.common.all}${
              selectedFilterDoctor ? ` · ${selectedFilterDoctor.name}` : ''
            }`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={userAccount?.fullName}
            statementDate={dateFilter || getDhakaDateString()}
          >
            {/* A4 Doctor Summary Strip */}
            <div className="mb-4 p-3 border border-slate-400 rounded-md bg-slate-50/70 print:bg-white text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                {selectedFilterDoctor ? (
                  <>
                    <p className="font-bold text-slate-900 text-sm">
                      {selectedFilterDoctor.name}{' '}
                      <span className="font-normal text-slate-700">
                        ({getDoctorDept(selectedFilterDoctor.specialty)})
                      </span>
                    </p>
                    <p className="text-slate-700">
                      {[
                        selectedFilterDoctor.degree,
                        selectedFilterDoctor.designation,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    <p className="text-slate-700 tabular-nums">
                      {[
                        `${lang === 'bn' ? 'বার:' : 'Days:'} ${formatChamberDays(selectedFilterDoctor.chamberDays)}`,
                        selectedFilterDoctor.chamberStartTime && selectedFilterDoctor.chamberEndTime
                          ? `${formatDisplayTime12h(selectedFilterDoctor.chamberStartTime)} – ${formatDisplayTime12h(selectedFilterDoctor.chamberEndTime)}`
                          : '',
                        `${lang === 'bn' ? 'ফি:' : 'Fee:'} ${formatBDT(selectedFilterDoctor.appointmentFee, lang)}`,
                        selectedFilterDoctor.mobile ? `${lang === 'bn' ? 'মোবাইল:' : 'Mob:'} ${selectedFilterDoctor.mobile}` : '',
                        selectedFilterDoctor.notes ? `${lang === 'bn' ? 'রুম:' : 'Room:'} ${selectedFilterDoctor.notes}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </>
                ) : (
                  <p className="font-bold text-slate-900">
                    {lang === 'bn'
                      ? `সকল ডাক্তার (${departmentFilter === 'ALL' ? 'সকল ডিপার্টমেন্ট' : departmentFilter})`
                      : `All Doctors (${departmentFilter === 'ALL' ? 'All Departments' : departmentFilter})`}
                  </p>
                )}
              </div>
              <div className="text-right tabular-nums text-slate-900 font-semibold space-y-0.5">
                <p>
                  {lang === 'bn'
                    ? `তারিখ: ${dateFilter ? formatFullDateWithDay(dateFilter, 'bn') : 'সকল তারিখ'}`
                    : `Date: ${dateFilter ? formatFullDateWithDay(dateFilter, 'en') : 'All Dates'}`}
                </p>
                <p className="text-[11.5px]">
                  {lang === 'bn'
                    ? `রোগী দেখানো: ${printConsultationList.length} জন · রিপোর্ট দেখানো: ${printReportShowList.length} জন · মোট: ${printConsultationList.length + printReportShowList.length} জন`
                    : `Consultation: ${printConsultationList.length} · Report Show: ${printReportShowList.length} · Total: ${printConsultationList.length + printReportShowList.length}`}
                </p>
              </div>
            </div>

            {/* SECTION 1: রোগী দেখানো সিরিয়াল তালিকা */}
            {(printListMode === 'ALL' || printListMode === 'Consultation') && (
              <div className="mb-6">
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5 mb-2 print:break-after-avoid">
                  <h3 className="text-sm font-bold text-slate-900">
                    {lang === 'bn'
                      ? '১. রোগী দেখানো সিরিয়াল তালিকা'
                      : '1. Patient Consultation Serial List'}
                  </h3>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                    {lang === 'bn'
                      ? `মোট: ${printConsultationList.length} জন`
                      : `Total: ${printConsultationList.length}`}
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-[11.5px] border border-slate-700">
                  <thead>
                    <tr className="bg-slate-100 print:bg-slate-100 border-b border-slate-700">
                      <th className="py-1.5 px-2 border-r border-slate-400 w-[64px] text-center">
                        {lang === 'bn' ? 'ক্রমিক' : 'SL'}
                      </th>
                      {!selectedFilterDoctor && (
                        <th className="py-1.5 px-2 border-r border-slate-400">
                          {lang === 'bn' ? 'ডাক্তার' : 'Doctor'}
                        </th>
                      )}
                      <th className="py-1.5 px-2 border-r border-slate-400">
                        {lang === 'bn' ? 'রোগীর নাম ও ঠিকানা' : 'Patient Name & Address'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400 w-[102px]">
                        {lang === 'bn' ? 'মোবাইল' : 'Mobile'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400">
                        {lang === 'bn' ? 'স্টাফ / পিসি ডাক্তার / উৎস' : 'Staff / PC Dr / Source'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400 text-right w-[68px]">
                        {lang === 'bn' ? 'ফি (৳)' : 'Fee'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400 text-center w-[70px]">
                        {lang === 'bn' ? 'উপস্থিতি' : 'Status'}
                      </th>
                      <th className="py-1.5 px-2 text-center w-[84px]">
                        {lang === 'bn' ? 'মন্তব্য / স্বাক্ষর' : 'Remarks'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {printConsultationList.map((a) => {
                      const isCancelled = a.appointmentStatus === 'Cancelled';
                      const attrLines = [
                        a.staffName ? `${lang === 'bn' ? 'স্টাফ' : 'Staff'}: ${a.staffName}` : '',
                        a.pcDoctorName ? `${lang === 'bn' ? 'পিসি ডা.' : 'PC Dr'}: ${a.pcDoctorName}` : '',
                        a.marketingPersonName ? `${lang === 'bn' ? 'মার্কেটিং' : 'Mkt'}: ${a.marketingPersonName}` : '',
                      ].filter(Boolean);
                      return (
                        <tr
                          key={a.appointmentId}
                          className={`border-b border-slate-400 print:break-inside-avoid ${isCancelled ? 'text-slate-500 line-through' : ''}`}
                        >
                          <td className="py-1.5 px-2 border-r border-slate-400 font-bold text-center tabular-nums">
                            {a.serialNumber}
                          </td>
                          {!selectedFilterDoctor && (
                            <td className="py-1.5 px-2 border-r border-slate-400">{a.doctorName}</td>
                          )}
                          <td className="py-1.5 px-2 border-r border-slate-400">
                            <span className={`font-semibold ${isCancelled ? 'text-slate-500' : 'text-slate-900'}`}>{a.patientName}</span>
                            {a.patientAddress ? (
                              <span className="text-[11px] text-slate-600 block">{a.patientAddress}</span>
                            ) : null}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 tabular-nums">
                            {a.patientMobile || '-'}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 text-[10.5px] leading-snug">
                            {attrLines.length > 0
                              ? attrLines.map((line) => (
                                  <span key={line} className="block">
                                    {line}
                                  </span>
                                ))
                              : getReferralSourceLabel(a.referralSource, lang)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 text-right tabular-nums">
                            {formatBDT(a.appointmentFee, lang)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 text-center">
                            {isCancelled ? (lang === 'bn' ? 'বাতিল' : 'Cancelled') : t.statuses[a.attendanceStatus]}
                          </td>
                          <td className="py-1.5 px-2">{a.notes || ''}</td>
                        </tr>
                      );
                    })}
                    {printConsultationList.length === 0 && (
                      <tr>
                        <td
                          colSpan={selectedFilterDoctor ? 7 : 8}
                          className="py-4 text-center text-slate-500"
                        >
                          {lang === 'bn'
                            ? 'কোনো রোগী দেখানো সিরিয়াল নেই'
                            : 'No consultation serials listed'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* SECTION 2: রিপোর্ট দেখানো সিরিয়াল তালিকা */}
            {(printListMode === 'ALL' || printListMode === 'ReportShow') && (
              <div className="mb-4">
                <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1.5 mb-2 print:break-after-avoid">
                  <h3 className="text-sm font-bold text-slate-900">
                    {lang === 'bn'
                      ? '২. রিপোর্ট দেখানো সিরিয়াল তালিকা'
                      : '2. Report Showing Serial List'}
                  </h3>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">
                    {lang === 'bn'
                      ? `মোট: ${printReportShowList.length} জন`
                      : `Total: ${printReportShowList.length}`}
                  </span>
                </div>
                <table className="w-full text-left border-collapse text-[11.5px] border border-slate-700">
                  <thead>
                    <tr className="bg-slate-100 print:bg-slate-100 border-b border-slate-700">
                      <th className="py-1.5 px-2 border-r border-slate-400 w-[64px] text-center">
                        {lang === 'bn' ? 'ক্রমিক' : 'SL'}
                      </th>
                      {!selectedFilterDoctor && (
                        <th className="py-1.5 px-2 border-r border-slate-400">
                          {lang === 'bn' ? 'ডাক্তার' : 'Doctor'}
                        </th>
                      )}
                      <th className="py-1.5 px-2 border-r border-slate-400">
                        {lang === 'bn' ? 'রোগীর নাম ও ঠিকানা' : 'Patient Name & Address'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400 w-[102px]">
                        {lang === 'bn' ? 'মোবাইল' : 'Mobile'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400">
                        {lang === 'bn' ? 'স্টাফ / পিসি ডাক্তার / উৎস' : 'Staff / PC Dr / Source'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400 text-right w-[68px]">
                        {lang === 'bn' ? 'ফি (৳)' : 'Fee'}
                      </th>
                      <th className="py-1.5 px-2 border-r border-slate-400 text-center w-[70px]">
                        {lang === 'bn' ? 'উপস্থিতি' : 'Status'}
                      </th>
                      <th className="py-1.5 px-2 text-center w-[84px]">
                        {lang === 'bn' ? 'মন্তব্য / স্বাক্ষর' : 'Remarks'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {printReportShowList.map((a) => {
                      const isCancelled = a.appointmentStatus === 'Cancelled';
                      const attrLines = [
                        a.staffName ? `${lang === 'bn' ? 'স্টাফ' : 'Staff'}: ${a.staffName}` : '',
                        a.pcDoctorName ? `${lang === 'bn' ? 'পিসি ডা.' : 'PC Dr'}: ${a.pcDoctorName}` : '',
                        a.marketingPersonName ? `${lang === 'bn' ? 'মার্কেটিং' : 'Mkt'}: ${a.marketingPersonName}` : '',
                      ].filter(Boolean);
                      return (
                        <tr
                          key={a.appointmentId}
                          className={`border-b border-slate-400 print:break-inside-avoid ${isCancelled ? 'text-slate-500 line-through' : ''}`}
                        >
                          <td className="py-1.5 px-2 border-r border-slate-400 font-bold text-center tabular-nums">
                            {a.serialNumber}
                            <span className="block text-[9.5px] font-normal text-slate-600">
                              R-{a.serialNumber}
                            </span>
                          </td>
                          {!selectedFilterDoctor && (
                            <td className="py-1.5 px-2 border-r border-slate-400">{a.doctorName}</td>
                          )}
                          <td className="py-1.5 px-2 border-r border-slate-400">
                            <span className={`font-semibold ${isCancelled ? 'text-slate-500' : 'text-slate-900'}`}>{a.patientName}</span>
                            {a.patientAddress ? (
                              <span className="text-[11px] text-slate-600 block">{a.patientAddress}</span>
                            ) : null}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 tabular-nums">
                            {a.patientMobile || '-'}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 text-[10.5px] leading-snug">
                            {attrLines.length > 0
                              ? attrLines.map((line) => (
                                  <span key={line} className="block">
                                    {line}
                                  </span>
                                ))
                              : getReferralSourceLabel(a.referralSource, lang)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 text-right tabular-nums">
                            {formatBDT(a.appointmentFee, lang)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-400 text-center">
                            {isCancelled ? (lang === 'bn' ? 'বাতিল' : 'Cancelled') : t.statuses[a.attendanceStatus]}
                          </td>
                          <td className="py-1.5 px-2">{a.notes || ''}</td>
                        </tr>
                      );
                    })}
                    {printReportShowList.length === 0 && (
                      <tr>
                        <td
                          colSpan={selectedFilterDoctor ? 7 : 8}
                          className="py-4 text-center text-slate-500"
                        >
                          {lang === 'bn'
                            ? 'কোনো রিপোর্ট দেখানো সিরিয়াল নেই'
                            : 'No report showing serials listed'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {/* A4 Totals Summary Footer */}
            <div className="mt-4 pt-2 border-t border-slate-500 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900 tabular-nums">
              <span>
                {lang === 'bn'
                  ? `সর্বমোট: রোগী দেখানো ${printConsultationList.length} জন | রিপোর্ট দেখানো ${printReportShowList.length} জন | মোট ${printConsultationList.length + printReportShowList.length} জন`
                  : `Total: Consultation ${printConsultationList.length} | Report Show ${printReportShowList.length} | Combined ${printConsultationList.length + printReportShowList.length}`}
              </span>
              <span>
                {lang === 'bn' ? 'মোট ফি:' : 'Total Fee:'}{' '}
                {formatBDT(
                  (printListMode === 'ReportShow'
                    ? printReportShowList
                    : printListMode === 'Consultation'
                    ? printConsultationList
                    : [...printConsultationList, ...printReportShowList]
                  ).reduce((s, r) => s + r.appointmentFee, 0),
                  lang
                )}
              </span>
            </div>
          </PrintReportLayout>
        </div>
      ) : (() => {
        const renderAppointmentTable = (rows: Appointment[], emptyLabel: string) => (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'সিরিয়াল ও ধরন' : 'Serial & Type'}</th>
                  {!selectedFilterDoctor && (
                    <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'ডাক্তার' : 'Doctor'}</th>
                  )}
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'রোগী' : 'Patient'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'উৎস / পিসি / স্টাফ' : 'Source / Staff'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{lang === 'bn' ? 'ফি' : 'Fee'}</th>
                  <th className="py-3 px-4 font-semibold">{lang === 'bn' ? 'উপস্থিতি ও অবস্থা' : 'Attendance / Status'}</th>
                  <th className="py-3 px-4 font-semibold text-right">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((apt) => {
                  const aptDocId = getAppointmentDocId(apt);
                  const isReportShow = normalizeSerialType(apt.serialType) === 'ReportShow';
                  return (
                    <tr key={apt.appointmentId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-bold tabular-nums text-[#5C1F05]">
                        <span className={`text-base ${isReportShow ? 'text-[#047857]' : 'text-[#5C1F05]'}`}>
                          {apt.serialNumber}
                        </span>
                        <span className={`ml-1.5 text-[11px] font-semibold ${isReportShow ? 'text-[#047857]' : 'text-slate-500'}`}>
                          ({formatSerialCode(apt.serialNumber, apt.serialType)})
                        </span>
                        <span
                          className={`block text-[11px] font-semibold mt-0.5 ${
                            isReportShow ? 'text-[#047857]' : 'text-[#C9480B]'
                          }`}
                        >
                          {getSerialTypeLabel(apt.serialType, lang)}
                        </span>
                        <p className="text-[11px] font-mono font-normal text-slate-400">
                          {apt.appointmentId}
                        </p>
                      </td>
                      {!selectedFilterDoctor && (
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => {
                              setDoctorFilter(apt.doctorId);
                              const matched = doctors.find((d) => d.doctorId === apt.doctorId);
                              if (matched) setDepartmentFilter(getDoctorDept(matched.specialty));
                            }}
                            className="font-medium text-slate-900 hover:text-[#F26722] hover:underline text-left cursor-pointer"
                          >
                            {apt.doctorName}
                          </button>
                          <p className="text-xs text-slate-500 tabular-nums">{formatDisplayDate(apt.date)}</p>
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{apt.patientName}</p>
                        <p className="text-xs text-slate-500 tabular-nums">
                          {apt.patientMobile ? `${apt.patientMobile} · ` : ''}{apt.patientId}
                        </p>
                        {apt.patientAddress && (
                          <p className="text-[11.5px] text-slate-500">{apt.patientAddress}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 space-y-0.5">
                        <p className="font-medium text-slate-700">{getReferralSourceLabel(apt.referralSource, lang)}</p>
                        {apt.staffName && (
                          <p className="text-[11.5px] text-slate-700">
                            <span className="font-semibold text-[#C9480B]">
                              {lang === 'bn' ? 'স্টাফ:' : 'Staff:'}
                            </span>{' '}
                            {apt.staffName}
                          </p>
                        )}
                        {apt.pcDoctorName && (
                          <p className="text-[11.5px] text-slate-700">
                            <span className="font-semibold text-emerald-700">
                              {lang === 'bn' ? 'পিসি ডা.:' : 'PC Dr:'}
                            </span>{' '}
                            {apt.pcDoctorName}
                          </p>
                        )}
                        {apt.marketingPersonName && (
                          <p className="text-[11px] text-slate-500">
                            {lang === 'bn' ? 'মার্কেটিং:' : 'Mkt:'} {apt.marketingPersonName}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-900">
                        {formatBDT(apt.appointmentFee, lang)}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <p className={`font-semibold ${
                          apt.appointmentStatus === 'Cancelled'
                            ? 'text-slate-500'
                            : apt.attendanceStatus === 'Present'
                            ? 'text-[#047857]'
                            : apt.attendanceStatus === 'Absent'
                            ? 'text-[#F26722]'
                            : 'text-amber-700'
                        }`}>
                          {t.statuses[apt.attendanceStatus]}
                        </p>
                        <p className="text-slate-500">{t.statuses[apt.appointmentStatus]}</p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openSerialSlipPrint(apt)}
                            className="p-1.5 rounded-lg border border-orange-200 text-[#C9480B] hover:bg-orange-50 cursor-pointer"
                            title={lang === 'bn' ? 'সিরিয়াল টোকেন / স্লিপ প্রিন্ট' : 'Print Serial Slip'}
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => quickUpdateStatus(apt, 'Completed', 'Present')}
                            className="p-1.5 rounded-lg border border-[#F7941D]/35 text-[#047857] hover:bg-[#FFF8EB]"
                            title={lang === 'bn' ? 'উপস্থিত ও সম্পন্ন' : 'Mark Present & Completed'}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => quickUpdateStatus(apt, 'Confirmed', 'Present')}
                            className="p-1.5 rounded-lg border border-[#F26722]/30 text-[#C9480B] hover:bg-[#FFF0E6]"
                            title={lang === 'bn' ? 'উপস্থিত' : 'Mark Present'}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              quickUpdateStatus(
                                apt,
                                apt.appointmentStatus === 'Cancelled' ? 'Booked' : apt.appointmentStatus,
                                'Absent'
                              )
                            }
                            className="p-1.5 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"
                            title={lang === 'bn' ? 'অনুপস্থিত' : 'Mark Absent'}
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                          {apt.appointmentStatus !== 'Cancelled' ? (
                            <button
                              type="button"
                              onClick={async () => {
                                const ok = await confirm({
                                  title: lang === 'bn' ? 'সতর্কতা! সিরিয়াল বাতিল করবেন?' : 'Warning! Cancel Serial?',
                                  message:
                                    lang === 'bn'
                                      ? `${apt.patientName}-এর সিরিয়াল ${formatSerialCode(apt.serialNumber, apt.serialType)} (${apt.doctorName}, তারিখ: ${formatDisplayDate(apt.date)}) বাতিল করতে চান?`
                                      : `Are you sure you want to cancel serial ${formatSerialCode(apt.serialNumber, apt.serialType)} for ${apt.patientName} (${formatDisplayDate(apt.date)})?`,
                                  confirmText: lang === 'bn' ? 'হ্যাঁ, বাতিল করুন' : 'Yes, Cancel',
                                  cancelText: lang === 'bn' ? 'না, ফিরে যান' : 'No, Keep',
                                });
                                if (!ok) return;
                                await quickUpdateStatus(apt, 'Cancelled', apt.attendanceStatus);
                              }}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title={lang === 'bn' ? 'সিরিয়াল বাতিল করুন' : 'Cancel Serial'}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => quickUpdateStatus(apt, 'Booked', 'Waiting')}
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                              title={lang === 'bn' ? 'সিরিয়াল পুনরায় চালু করুন' : 'Restore Serial'}
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditAppointment(apt)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                            title={t.common.edit}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          {isSuperAdmin && (
                            confirmArchiveDocId === aptDocId ? (
                              <div className="inline-flex items-center gap-1 bg-[#FFF0E6] border border-[#9A3406]/35 rounded-lg px-2 py-0.5 text-[11.5px]">
                                <button
                                  type="button"
                                  onClick={() => handleArchive(apt)}
                                  className="text-[#F26722] font-semibold hover:underline"
                                >
                                  {t.common.yes}
                                </button>
                                <span className="text-slate-400">/</span>
                                <button
                                  type="button"
                                  onClick={() => setConfirmArchiveDocId(null)}
                                  className="text-slate-600 hover:underline"
                                >
                                  {t.common.no}
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveDocId(aptDocId)}
                                className="p-1.5 rounded-lg border border-slate-200 text-[#9A3406] hover:bg-[#FFF0E6]"
                                title={t.common.archive}
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={selectedFilterDoctor ? 6 : 7} className="py-8 text-center text-sm text-slate-500">
                      {emptyLabel}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        );

        if (selectedFilterDoctor && serialTypeFilter === 'ALL') {
          return (
            <div className="space-y-4">
              {/* Section 1: Patient Consultation List */}
              <div className="bg-white border border-orange-200/80 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-[#FFF8EB] border-b border-orange-200/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-[#F26722]" />
                    <h4 className="text-sm font-bold text-[#5C1F05]">
                      {lang === 'bn' ? '১. রোগী দেখানো সিরিয়াল তালিকা' : '1. Patient Consultation Serial List'}
                    </h4>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-white border border-orange-200 text-[#C9480B] tabular-nums">
                      {filteredConsultationAppointments.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenNewSerial('Consultation')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#F26722] hover:bg-[#C9480B] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'রোগী সিরিয়াল দিন' : 'Add Consultation'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openA4Print('Consultation')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-orange-50 text-[#5C1F05] border border-[#F26722]/35 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#F26722]" />
                      {lang === 'bn' ? 'A4 প্রিন্ট' : 'Print A4'}
                    </button>
                  </div>
                </div>
                {renderAppointmentTable(
                  filteredConsultationAppointments,
                  lang === 'bn'
                    ? 'এই ডাক্তারের কোনো রোগী দেখানো সিরিয়াল নেই'
                    : 'No consultation serials for this doctor'
                )}
              </div>

              {/* Section 2: Report Showing List */}
              <div className="bg-white border border-emerald-200/80 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#047857]" />
                    <h4 className="text-sm font-bold text-[#065F46]">
                      {lang === 'bn' ? '২. রিপোর্ট দেখানো সিরিয়াল তালিকা' : '2. Report Showing Serial List'}
                    </h4>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-white border border-emerald-200 text-[#047857] tabular-nums">
                      {filteredReportShowAppointments.length}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenNewSerial('ReportShow')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {lang === 'bn' ? 'রিপোর্ট সিরিয়াল দিন' : 'Add Report Serial'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openA4Print('ReportShow')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-emerald-50 text-[#065F46] border border-emerald-300 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#047857]" />
                      {lang === 'bn' ? 'A4 প্রিন্ট' : 'Print A4'}
                    </button>
                  </div>
                </div>
                {renderAppointmentTable(
                  filteredReportShowAppointments,
                  lang === 'bn'
                    ? 'এই ডাক্তারের কোনো রিপোর্ট দেখানো সিরিয়াল নেই'
                    : 'No report showing serials for this doctor'
                )}
              </div>
            </div>
          );
        }

        return (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {renderAppointmentTable(filteredAppointments, t.common.noRecords)}
          </div>
        );
      })()}
    </div>
  );
}
