import { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { formatBDT, formatDisplayDate, formatDisplayTime12h, getClosureDocId, getDhakaDateString, getDhakaYearMonth, getMonthName, roundMoney } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import {
  computeMarketingPerformance,
  computePcDoctorPerformance,
  computeStaffPerformance,
} from '../utils/performanceMetrics';
import { formatSerialCode, getSerialTypeLabel, normalizeSerialType } from '../types/hospital';

type ReportId =
  | 'daily_doctor_serial'
  | 'daily_actual_attendance'
  | 'doctor_monthly_patients'
  | 'staff_daily_patients'
  | 'staff_monthly_patients'
  | 'marketing_performance'
  | 'pc_doctor_referrals'
  | 'rp_submission'
  | 'daily_report_delivery'
  | 'monthly_report_delivery'
  | 'pending_reports'
  | 'report_receiver_wise'
  | 'report_delivery_person_wise'
  | 'phone_calls'
  | 'daily_ot'
  | 'monthly_ot'
  | 'ultrasound_monthly'
  | 'ecg_monthly';

const REPORT_DEFINITIONS: { id: ReportId; en: string; bn: string }[] = [
  { id: 'daily_doctor_serial', en: '1. Daily Doctor Serial Report', bn: '১. দৈনিক ডাক্তার সিরিয়াল রিপোর্ট' },
  { id: 'daily_actual_attendance', en: '2. Daily Actual Patient Attendance Report', bn: '২. দৈনিক প্রকৃত রোগী উপস্থিতি রিপোর্ট' },
  { id: 'doctor_monthly_patients', en: '3. Doctor-wise Monthly Patient Report', bn: '৩. ডাক্তার-ভিত্তিক মাসিক রোগী রিপোর্ট' },
  { id: 'staff_daily_patients', en: '4. Staff-wise Daily Patient Report', bn: '৪. স্টাফ-ভিত্তিক দৈনিক রোগী রিপোর্ট' },
  { id: 'staff_monthly_patients', en: '5. Staff-wise Monthly Patient Report', bn: '৫. স্টাফ-ভিত্তিক মাসিক রোগী রিপোর্ট' },
  { id: 'marketing_performance', en: '6. Marketing Person-wise Performance', bn: '৬. মার্কেটিং কর্মী পারফরম্যান্স রিপোর্ট' },
  { id: 'pc_doctor_referrals', en: '7. PC Doctor-wise Referral Report', bn: '৭. পিসি ডাক্তার-ভিত্তিক রেফারেল রিপোর্ট' },
  { id: 'rp_submission', en: '8. RP Submission Report', bn: '৮. আরপি (RP) জমা রিপোর্ট' },
  { id: 'daily_report_delivery', en: '9. Daily Report Delivery Report', bn: '৯. দৈনিক রিপোর্ট ডেলিভারি রিপোর্ট' },
  { id: 'monthly_report_delivery', en: '10. Monthly Report Delivery Report', bn: '১০. মাসিক রিপোর্ট ডেলিভারি রিপোর্ট' },
  { id: 'pending_reports', en: '11. Pending Report List', bn: '১১. অপেক্ষমান রিপোর্ট তালিকা' },
  { id: 'report_receiver_wise', en: '12. Report Receiver-wise Report', bn: '১২. রিপোর্ট গ্রহণকারী-ভিত্তিক রিপোর্ট' },
  { id: 'report_delivery_person_wise', en: '13. Report Delivery Person-wise Report', bn: '১৩. রিপোর্ট ডেলিভারিকারী-ভিত্তিক রিপোর্ট' },
  { id: 'phone_calls', en: '14. Phone Call Report', bn: '১৪. ফোন কল রিপোর্ট' },
  { id: 'daily_ot', en: '15. Daily OT Report', bn: '১৫. দৈনিক ওটি (OT) রিপোর্ট' },
  { id: 'monthly_ot', en: '16. Monthly OT Report', bn: '১৬. মাসিক ওটি (OT) রিপোর্ট' },
  { id: 'ultrasound_monthly', en: '17. Ultrasound Monthly Account', bn: '১৭. আল্ট্রাসাউন্ড মাসিক হিসাব' },
  { id: 'ecg_monthly', en: '18. ECG Monthly Account', bn: '১৮. ইসিজি মাসিক হিসাব' },
];

export function ReportsCenterPage() {
  const { lang, userAccount, settings } = useAuth();
  const {
    staff,
    marketingPersons,
    appointments,
    referrals,
    rpRecords,
    reportEntries,
    reportDeliveries,
    phoneCalls,
    otRecords,
    ultrasoundAccounts,
    ecgAccounts,
    monthlyClosures,
  } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const { year: curYear, month: curMonth } = getDhakaYearMonth();

  const [selectedReport, setSelectedReport] = useState<ReportId>('daily_doctor_serial');
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [month, setMonth] = useState(curMonth);
  const [year, setYear] = useState(curYear);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortCol, setSortCol] = useState<number>(0);
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [printPreview, setPrintPreview] = useState(false);

  const pageSize = 20;
  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const inDateRange = (d: string) => {
    if (!d) return false;
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const reportPayload = useMemo((): {
    headers: string[];
    rows: (string | number)[][];
    totals?: string;
  } => {
    switch (selectedReport) {
      case 'daily_doctor_serial': {
        const list = appointments
          .filter((a) => inDateRange(a.date) && a.appointmentStatus !== 'Cancelled')
          .sort((a, b) => {
            if (a.date !== b.date) return a.date.localeCompare(b.date);
            if (a.doctorName !== b.doctorName) return a.doctorName.localeCompare(b.doctorName);
            const tA = normalizeSerialType(a.serialType) === 'Consultation' ? 0 : 1;
            const tB = normalizeSerialType(b.serialType) === 'Consultation' ? 0 : 1;
            if (tA !== tB) return tA - tB;
            return a.serialNumber - b.serialNumber;
          });
        const consultationCount = list.filter((a) => normalizeSerialType(a.serialType) === 'Consultation').length;
        const reportShowCount = list.length - consultationCount;
        return {
          headers: ['Date', 'Serial', 'Type', 'Doctor', 'Patient', 'Mobile', 'Source', 'Status', 'Attendance'],
          rows: list.map((a) => [
            formatDisplayDate(a.date),
            formatSerialCode(a.serialNumber, a.serialType),
            getSerialTypeLabel(a.serialType, lang),
            a.doctorName,
            a.patientName,
            a.patientMobile,
            a.referralSource,
            a.appointmentStatus,
            a.attendanceStatus,
          ]),
          totals:
            lang === 'bn'
              ? `মোট সিরিয়াল: ${list.length} (রোগী দেখানো: ${consultationCount}, রিপোর্ট দেখানো: ${reportShowCount})`
              : `Total Serials: ${list.length} (Consultation: ${consultationCount}, Report Show: ${reportShowCount})`,
        };
      }
      case 'daily_actual_attendance': {
        const list = appointments
          .filter(
            (a) =>
              inDateRange(a.date) &&
              a.appointmentStatus !== 'Cancelled' &&
              (a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed')
          )
          .sort((a, b) => {
            if (a.date !== b.date) return a.date.localeCompare(b.date);
            if (a.doctorName !== b.doctorName) return a.doctorName.localeCompare(b.doctorName);
            const tA = normalizeSerialType(a.serialType) === 'Consultation' ? 0 : 1;
            const tB = normalizeSerialType(b.serialType) === 'Consultation' ? 0 : 1;
            if (tA !== tB) return tA - tB;
            return a.serialNumber - b.serialNumber;
          });
        const consultationCount = list.filter((a) => normalizeSerialType(a.serialType) === 'Consultation').length;
        const reportShowCount = list.length - consultationCount;
        const totalFee = list.reduce((s, a) => s + a.appointmentFee, 0);
        return {
          headers: ['Date', 'Serial', 'Type', 'Doctor', 'Patient', 'Mobile', 'Fee (BDT)', 'Attendance'],
          rows: list.map((a) => [
            formatDisplayDate(a.date),
            formatSerialCode(a.serialNumber, a.serialType),
            getSerialTypeLabel(a.serialType, lang),
            a.doctorName,
            a.patientName,
            a.patientMobile,
            a.appointmentFee,
            a.attendanceStatus,
          ]),
          totals:
            lang === 'bn'
              ? `উপস্থিত রোগী: ${list.length} (রোগী: ${consultationCount}, রিপোর্ট: ${reportShowCount}) · মোট ফি: ${formatBDT(totalFee, lang)}`
              : `Actual Patients: ${list.length} (Consultation: ${consultationCount}, Report Show: ${reportShowCount}) · Total Fee: ${formatBDT(totalFee, lang)}`,
        };
      }
      case 'doctor_monthly_patients': {
        const map = new Map<string, { booked: number; present: number; absent: number; fees: number }>();
        appointments
          .filter((a) => a.date.startsWith(monthPrefix) && a.appointmentStatus !== 'Cancelled')
          .forEach((a) => {
            const p = map.get(a.doctorName) || { booked: 0, present: 0, absent: 0, fees: 0 };
            p.booked += 1;
            if (a.attendanceStatus === 'Present' || a.appointmentStatus === 'Completed') {
              p.present += 1;
              p.fees += a.appointmentFee;
            } else if (a.attendanceStatus === 'Absent') {
              p.absent += 1;
            }
            map.set(a.doctorName, p);
          });
        const rows = Array.from(map.entries()).map(([docName, v]) => [docName, v.booked, v.present, v.absent, v.fees]);
        return {
          headers: ['Doctor Name', 'Total Booked', 'Actual Present', 'Absent', 'Actual Fees (BDT)'],
          rows,
          totals: `Month: ${monthPrefix} · Doctors: ${rows.length}`,
        };
      }
      case 'staff_daily_patients':
      case 'staff_monthly_patients': {
        const isMonthly = selectedReport === 'staff_monthly_patients';
        const rows = computeStaffPerformance({
          staffList: staff,
          appointments: isMonthly ? appointments : appointments.filter((a) => inDateRange(a.date)),
          referrals: isMonthly ? referrals : referrals.filter((r) => inDateRange(r.date)),
          reportEntries: isMonthly ? reportEntries : reportEntries.filter((e) => inDateRange(e.date)),
          reportDeliveries: isMonthly ? reportDeliveries : reportDeliveries.filter((d) => inDateRange(d.deliveryDate)),
          mode: isMonthly ? 'MONTH' : 'ALL',
          dayFilter: '',
          monthFilter: monthPrefix,
        })
          .filter(
            (r) =>
              r.bookedAppointments > 0 ||
              r.referrals > 0 ||
              r.reportsReceived > 0 ||
              r.reportsDelivered > 0
          )
          .map((r) => [
            `#${r.staff.staffNumber} ${r.staff.name}`,
            r.bookedAppointments,
            r.actualPresentPatients,
            r.referrals,
            r.rpVerified,
            r.uniquePatientsServed,
          ]);
        return {
          headers: ['Staff Member', 'Booked Apts', 'Actual Present', 'Unique Referrals', 'RP Verified', 'Unique Patients Served'],
          rows,
          totals: `Active Staff Reported: ${rows.length}`,
        };
      }
      case 'marketing_performance': {
        const rows = computeMarketingPerformance({
          marketingPersons,
          appointments,
          referrals,
          mode: 'MONTH',
          dayFilter: '',
          monthFilter: monthPrefix,
        })
          .filter((r) => r.bookedAppointments > 0 || r.referrals > 0)
          .map((r) => [
            r.person.name,
            r.bookedAppointments,
            r.actualPresentPatients,
            r.referrals,
            r.rpSubmitted + r.rpVerified,
            r.uniquePatients,
            `${r.verificationRate}%`,
          ]);
        return {
          headers: ['Marketing Person', 'Appointments', 'Actual Present', 'Unique Referrals', 'Submitted/Verified RP', 'Unique Patients', 'RP Rate'],
          rows,
          totals: `Month: ${monthPrefix} · Marketing Staff: ${rows.length}`,
        };
      }
      case 'pc_doctor_referrals': {
        const { rows: pcRows } = computePcDoctorPerformance({
          referrals: referrals.filter((r) => inDateRange(r.date)),
          appointments: appointments.filter((a) => inDateRange(a.date)),
          mode: 'ALL',
          dayFilter: '',
          monthFilter: '',
        });
        return {
          headers: ['PC Doctor Name', 'Referrals', 'Unlinked Apts', 'Unique Patients', 'Not Submitted', 'Submitted', 'Verified'],
          rows: pcRows.map((r) => [
            r.pcDoctorName,
            r.referrals,
            r.unlinkedAppointments,
            r.uniquePatients,
            r.rpNotSubmitted,
            r.rpSubmitted,
            r.rpVerified,
          ]),
          totals: `PC Doctors: ${pcRows.length}`,
        };
      }
      case 'rp_submission': {
        const list = rpRecords.filter((rp) => inDateRange(rp.date));
        return {
          headers: ['RP ID', 'Date', 'Patient', 'Source Type', 'Referrer', 'Status', 'Submitted By', 'Verified By'],
          rows: list.map((r) => [r.rpId, formatDisplayDate(r.date), r.patientName, r.referralSourceType, r.sourcePersonName, r.rpStatus, r.submittedBy || '-', r.verifiedBy || '-']),
          totals: `Total RP Records: ${list.length}`,
        };
      }
      case 'daily_report_delivery': {
        const list = reportDeliveries.filter((d) => d.deliveryStatus === 'Delivered' && inDateRange(d.deliveryDate));
        return {
          headers: ['Delivery Date', 'Time', 'Report ID', 'Patient', 'Category', 'Method', 'Delivered By'],
          rows: list.map((d) => [formatDisplayDate(d.deliveryDate), formatDisplayTime12h(d.deliveryTime), d.reportId, d.patientName, d.reportCategory, d.deliveryMethod, d.deliveredBy]),
          totals: `Delivered Count: ${list.length}`,
        };
      }
      case 'monthly_report_delivery': {
        const list = reportDeliveries.filter((d) => d.deliveryStatus === 'Delivered' && d.deliveryDate.startsWith(monthPrefix));
        return {
          headers: ['Delivery Date', 'Report ID', 'Patient', 'Category', 'Report Type', 'Method', 'Delivered By'],
          rows: list.map((d) => [formatDisplayDate(d.deliveryDate), d.reportId, d.patientName, d.reportCategory, d.reportType, d.deliveryMethod, d.deliveredBy]),
          totals: `Monthly Delivered (${monthPrefix}): ${list.length}`,
        };
      }
      case 'pending_reports': {
        const list = reportDeliveries.filter((d) => d.deliveryStatus === 'Pending');
        return {
          headers: ['Report ID', 'Patient', 'Mobile', 'Category', 'Report Type', 'Received By', 'Status'],
          rows: list.map((d) => [d.reportId, d.patientName, d.patientMobile, d.reportCategory, d.reportType, d.receivedBy, d.deliveryStatus]),
          totals: `Pending Reports: ${list.length}`,
        };
      }
      case 'report_receiver_wise': {
        const map = new Map<string, number>();
        reportEntries
          .filter((e) => inDateRange(e.date))
          .forEach((e) => map.set(e.receivedBy, (map.get(e.receivedBy) || 0) + 1));
        return {
          headers: ['Report Receiver Name', 'Total Reports Received'],
          rows: Array.from(map.entries()).map(([name, count]) => [name, count]),
        };
      }
      case 'report_delivery_person_wise': {
        const map = new Map<string, { direct: number; whatsapp: number; total: number }>();
        reportDeliveries
          .filter((d) => d.deliveryStatus === 'Delivered' && inDateRange(d.deliveryDate))
          .forEach((d) => {
            const p = map.get(d.deliveredBy) || { direct: 0, whatsapp: 0, total: 0 };
            if (d.deliveryMethod === 'WhatsApp Delivery') p.whatsapp += 1;
            else p.direct += 1;
            p.total += 1;
            map.set(d.deliveredBy, p);
          });
        return {
          headers: ['Delivery Person', 'Direct Counter', 'WhatsApp', 'Total Delivered'],
          rows: Array.from(map.entries()).map(([name, v]) => [name, v.direct, v.whatsapp, v.total]),
        };
      }
      case 'phone_calls': {
        const list = phoneCalls.filter((c) => inDateRange(c.date));
        return {
          headers: ['Date', 'Time', 'Caller', 'Mobile', 'Subject', 'Handled By', 'Status'],
          rows: list.map((c) => [formatDisplayDate(c.date), formatDisplayTime12h(c.time), c.callerName, c.mobile, c.subject, c.handledBy, c.callStatus]),
          totals: `Total Calls: ${list.length}`,
        };
      }
      case 'daily_ot':
      case 'monthly_ot': {
        const isMonthly = selectedReport === 'monthly_ot';
        const list = otRecords.filter((o) => (isMonthly ? o.date.startsWith(monthPrefix) : inDateRange(o.date)));
        const netSum = list.reduce((s, o) => s + o.netAmount, 0);
        return {
          headers: ['Date', 'OT ID', 'Patient', 'OT Name', 'Doctor', 'Original', 'Discount', 'Net Amount'],
          rows: list.map((o) => [formatDisplayDate(o.date), o.otRecordId, o.patientName, o.otName, o.doctorName, o.originalPrice, o.discount, o.netAmount]),
          totals: `OT Cases: ${list.length} · Total Net: ${formatBDT(netSum, lang)}`,
        };
      }
      case 'ultrasound_monthly': {
        const list = [...ultrasoundAccounts]
          .filter((u) => u.year === year && u.month === month)
          .sort((a, b) => a.date.localeCompare(b.date));
        const qty = list.reduce((s, r) => s + r.quantity, 0);
        const orig = roundMoney(list.reduce((s, r) => s + r.originalAmount, 0));
        const disc = roundMoney(list.reduce((s, r) => s + r.discount, 0));
        const net = roundMoney(list.reduce((s, r) => s + r.netTotal, 0));
        return {
          headers: ['Date', 'Quantity', 'Original Amount', 'Discount', 'Net Total', 'Notes'],
          rows: list.map((r) => [formatDisplayDate(r.date), r.quantity, r.originalAmount, r.discount, r.netTotal, r.notes || '-']),
          totals: `Total Qty: ${qty} · Original: ${formatBDT(orig, lang)} · Discount: ${formatBDT(disc, lang)} · Net Payable: ${formatBDT(net, lang)}`,
        };
      }
      case 'ecg_monthly': {
        const list = [...ecgAccounts]
          .filter((e) => e.year === year && e.month === month)
          .sort((a, b) => a.date.localeCompare(b.date));
        const qty = list.reduce((s, r) => s + r.quantity, 0);
        const orig = roundMoney(list.reduce((s, r) => s + r.originalAmount, 0));
        const disc = roundMoney(list.reduce((s, r) => s + r.discount, 0));
        const net = roundMoney(list.reduce((s, r) => s + r.netTotal, 0));
        return {
          headers: ['Date', 'Quantity', 'Original Amount', 'Discount', 'Net Total', 'Notes'],
          rows: list.map((r) => [formatDisplayDate(r.date), r.quantity, r.originalAmount, r.discount, r.netTotal, r.notes || '-']),
          totals: `Total Qty: ${qty} · Original: ${formatBDT(orig, lang)} · Discount: ${formatBDT(disc, lang)} · Net Payable: ${formatBDT(net, lang)}`,
        };
      }
    }
  }, [
    selectedReport,
    appointments,
    referrals,
    staff,
    marketingPersons,
    rpRecords,
    reportEntries,
    reportDeliveries,
    phoneCalls,
    otRecords,
    ultrasoundAccounts,
    ecgAccounts,
    startDate,
    endDate,
    month,
    year,
    monthPrefix,
    lang,
  ]);

  const filteredAndSortedRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = q
      ? reportPayload.rows.filter((row) => row.some((cell) => String(cell).toLowerCase().includes(q)))
      : reportPayload.rows;

    const sorted = [...filtered].sort((a, b) => {
      const av = a[sortCol] ?? '';
      const bv = b[sortCol] ?? '';
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      const toSortable = (v: string | number) => {
        const s = String(v);
        const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        return m ? `${m[3]}-${m[2]}-${m[1]}` : s;
      };
      return sortAsc ? toSortable(av).localeCompare(toSortable(bv)) : toSortable(bv).localeCompare(toSortable(av));
    });
    return sorted;
  }, [reportPayload.rows, searchTerm, sortCol, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSortedRows.length / pageSize));
  const pagedRows = filteredAndSortedRows.slice((page - 1) * pageSize, page * pageSize);

  const activeDef = REPORT_DEFINITIONS.find((d) => d.id === selectedReport)!;

  const handleExport = () => {
    exportToExcel(
      `${selectedReport}-${monthPrefix}`,
      activeDef.en.slice(0, 28),
      filteredAndSortedRows,
      reportPayload.headers.map((h, idx) => ({
        header: h,
        value: (row) => row[idx] ?? '',
      }))
    );
  };

  return (
    <div className="space-y-5">
      {/* Report Selector & Filter Panel */}
      <div className="no-print bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-[11.5px] text-slate-500 mb-1">
              {lang === 'bn' ? 'রিপোর্ট নির্বাচন করুন (১৮টি রিপোর্ট)' : 'Select Report (18 Operational & Financial Reports)'}
            </label>
            <select
              value={selectedReport}
              onChange={(e) => {
                setSelectedReport(e.target.value as ReportId);
                setPage(1);
                setSortCol(0);
              }}
              className="w-full px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white"
            >
              {REPORT_DEFINITIONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {lang === 'bn' ? r.bn : r.en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.startDate}</label>
            <DateInput
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.endDate}</label>
            <DateInput
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3 flex-1">
            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.month}</label>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <option key={m} value={m}>
                    {getMonthName(m, lang)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11.5px] text-slate-500 mb-1">{t.common.year}</label>
              <input
                type="number"
                min="2020"
                max="2100"
                value={year}
                onChange={(e) => setYear(Number(e.target.value) || curYear)}
                className="w-24 px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
              />
            </div>

            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder={t.common.search}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs font-medium text-slate-700"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>
            <button
              type="button"
              onClick={() => setPrintPreview(!printPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F26722] text-white rounded-lg text-xs font-medium"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? t.common.cancel : t.common.printPdf}
            </button>
          </div>
        </div>
      </div>

      {/* Print Preview OR Interactive Paginated Table */}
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
            title={lang === 'bn' ? activeDef.bn : activeDef.en}
            subtitle={`${formatDisplayDate(startDate)} ${lang === 'bn' ? 'থেকে' : 'to'} ${formatDisplayDate(endDate)} · ${getMonthName(month, lang)} ${year}`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone}
            preparedBy={
              (selectedReport === 'ultrasound_monthly' || selectedReport === 'ecg_monthly'
                ? monthlyClosures.find(
                    (c) =>
                      c.closureId ===
                      getClosureDocId(
                        selectedReport === 'ultrasound_monthly' ? 'ultrasound' : 'ecg',
                        year,
                        month
                      )
                  )?.preparedBy
                : undefined) || userAccount?.fullName
            }
            inChargeName={
              (selectedReport === 'ultrasound_monthly' || selectedReport === 'ecg_monthly'
                ? monthlyClosures.find(
                    (c) =>
                      c.closureId ===
                      getClosureDocId(
                        selectedReport === 'ultrasound_monthly' ? 'ultrasound' : 'ecg',
                        year,
                        month
                      )
                  )?.inChargeName
                : undefined) || settings?.inChargeDefaultName
            }
            showInChargeSignature={selectedReport === 'ultrasound_monthly' || selectedReport === 'ecg_monthly'}
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b-2 border-slate-800">
                  {reportPayload.headers.map((h, i) => (
                    <th key={i} className="py-2 px-2 font-semibold">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredAndSortedRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2 px-2 tabular-nums">{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {reportPayload.totals && (
              <p className="mt-4 text-xs font-bold text-slate-900">{reportPayload.totals}</p>
            )}
          </PrintReportLayout>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {reportPayload.totals && (
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-[#5C1F05] tabular-nums">
              {reportPayload.totals}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  {reportPayload.headers.map((h, idx) => (
                    <th key={idx} className="py-3 px-4 font-semibold whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (sortCol === idx) setSortAsc(!sortAsc);
                          else {
                            setSortCol(idx);
                            setSortAsc(true);
                          }
                        }}
                        className="inline-flex items-center gap-1 hover:text-slate-900"
                      >
                        {h}
                        <ArrowUpDown className="w-3 h-3 text-slate-400" />
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-3 px-4 tabular-nums text-slate-800">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
                {pagedRows.length === 0 && (
                  <tr>
                    <td colSpan={reportPayload.headers.length} className="py-10 text-center text-sm text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              {filteredAndSortedRows.length} {lang === 'bn' ? 'টি রেকর্ড' : 'records'} · Page {page} / {totalPages}
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded border border-slate-200 disabled:opacity-40"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
