import { useMemo, useState } from 'react';
import { FileSpreadsheet, Printer, Search, Stethoscope, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useHospitalData } from '../context/HospitalDataContext';
import { TRANSLATIONS } from '../i18n/translations';
import { Appointment, normalizeSerialType } from '../types/hospital';
import { formatDisplayDate, getDhakaDateString } from '../utils/timezone';
import { exportToExcel } from '../utils/exportUtils';
import { PrintReportLayout } from '../components/PrintReportLayout';
import { DateInput } from '../components/DateInput';
import { formatMonthLabel, MonthInput } from '../components/MonthInput';

type SummaryTab = 'doctors' | 'sources';
type PeriodMode = 'DAY' | 'MONTH';
type SourceFilter = 'ALL' | 'PC Doctor' | 'Internal Staff' | 'Marketing Personnel';

interface DoctorSummaryRow {
  doctorId: string;
  doctorName: string;
  total: number;
  consultation: number;
  reportShow: number;
  cancelled: number;
}

interface AttributionEntry {
  key: string;
  date: string;
  sourceType: 'PC Doctor' | 'Internal Staff' | 'Marketing Personnel';
  personName: string;
  doctorId: string;
  doctorName: string;
  consultation: number;
  reportShow: number;
  total: number;
}

interface PersonTotalRow {
  key: string;
  sourceType: 'PC Doctor' | 'Internal Staff' | 'Marketing Personnel';
  personName: string;
  consultation: number;
  reportShow: number;
  total: number;
  doctorsBreakdown: Map<string, number>;
}

const SOURCE_LABELS_BN: Record<AttributionEntry['sourceType'], string> = {
  'PC Doctor': 'পিসি ডাক্তার',
  'Internal Staff': 'স্টাফ',
  'Marketing Personnel': 'মার্কেটিং',
};

const SOURCE_LABELS_EN: Record<AttributionEntry['sourceType'], string> = {
  'PC Doctor': 'PC Doctor',
  'Internal Staff': 'Staff',
  'Marketing Personnel': 'Marketing',
};

function getAppointmentAttributions(apt: Appointment): Array<{
  sourceType: AttributionEntry['sourceType'];
  personName: string;
}> {
  const result: Array<{ sourceType: AttributionEntry['sourceType']; personName: string }> = [];
  const pc = (apt.pcDoctorName || '').trim();
  const st = (apt.staffName || '').trim();
  const mk = (apt.marketingPersonName || '').trim();

  if (pc) result.push({ sourceType: 'PC Doctor', personName: pc });
  if (st) result.push({ sourceType: 'Internal Staff', personName: st });
  if (mk) result.push({ sourceType: 'Marketing Personnel', personName: mk });

  if (result.length === 0) {
    if (apt.referralSource === 'PC Doctor') {
      result.push({ sourceType: 'PC Doctor', personName: '(নাম নেই)' });
    } else if (apt.referralSource === 'Internal Staff') {
      result.push({ sourceType: 'Internal Staff', personName: '(নাম নেই)' });
    } else if (apt.referralSource === 'Marketing Personnel') {
      result.push({ sourceType: 'Marketing Personnel', personName: '(নাম নেই)' });
    }
  }
  return result;
}

export function SerialSummaryPage() {
  const { lang, userAccount, settings } = useAuth();
  const { appointments, doctors } = useHospitalData();
  const t = TRANSLATIONS[lang];

  const today = getDhakaDateString();
  const [activeTab, setActiveTab] = useState<SummaryTab>('doctors');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('DAY');
  const [dayFilter, setDayFilter] = useState(today);
  const [monthFilter, setMonthFilter] = useState(today.slice(0, 7));
  const [doctorFilter, setDoctorFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [printPreview, setPrintPreview] = useState(false);

  const periodAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (a.isDeleted) return false;
      if (periodMode === 'DAY') return a.date === dayFilter;
      return (a.date || '').slice(0, 7) === monthFilter;
    });
  }, [appointments, periodMode, dayFilter, monthFilter]);

  const activeDoctorsList = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of doctors) {
      if (!d.isDeleted) map.set(d.doctorId, d.name);
    }
    for (const a of periodAppointments) {
      if (a.doctorId && !map.has(a.doctorId)) {
        map.set(a.doctorId, a.doctorName || a.doctorId);
      }
    }
    return Array.from(map.entries())
      .map(([doctorId, name]) => ({ doctorId, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [doctors, periodAppointments]);

  const doctorSummaryRows = useMemo<DoctorSummaryRow[]>(() => {
    const q = searchTerm.trim().toLowerCase();
    const map = new Map<string, DoctorSummaryRow>();

    for (const a of periodAppointments) {
      if (doctorFilter !== 'ALL' && a.doctorId !== doctorFilter) continue;
      const key = a.doctorId || a.doctorName;
      if (!map.has(key)) {
        map.set(key, {
          doctorId: a.doctorId,
          doctorName: a.doctorName || a.doctorId,
          total: 0,
          consultation: 0,
          reportShow: 0,
          cancelled: 0,
        });
      }
      const row = map.get(key)!;
      if (a.appointmentStatus === 'Cancelled') {
        row.cancelled += 1;
        continue;
      }
      row.total += 1;
      if (normalizeSerialType(a.serialType) === 'ReportShow') {
        row.reportShow += 1;
      } else {
        row.consultation += 1;
      }
    }

    return Array.from(map.values())
      .filter((r) => !q || r.doctorName.toLowerCase().includes(q))
      .sort((a, b) => b.total - a.total || a.doctorName.localeCompare(b.doctorName));
  }, [periodAppointments, doctorFilter, searchTerm]);

  const doctorTotals = useMemo(
    () =>
      doctorSummaryRows.reduce(
        (acc, r) => ({
          total: acc.total + r.total,
          consultation: acc.consultation + r.consultation,
          reportShow: acc.reportShow + r.reportShow,
          cancelled: acc.cancelled + r.cancelled,
        }),
        { total: 0, consultation: 0, reportShow: 0, cancelled: 0 }
      ),
    [doctorSummaryRows]
  );

  const sourceDetailRows = useMemo<AttributionEntry[]>(() => {
    const q = searchTerm.trim().toLowerCase();
    const map = new Map<string, AttributionEntry>();

    for (const a of periodAppointments) {
      if (a.appointmentStatus === 'Cancelled') continue;
      if (doctorFilter !== 'ALL' && a.doctorId !== doctorFilter) continue;

      const isReport = normalizeSerialType(a.serialType) === 'ReportShow';
      const attrs = getAppointmentAttributions(a);

      for (const attr of attrs) {
        if (sourceFilter !== 'ALL' && attr.sourceType !== sourceFilter) continue;
        const nameLower = attr.personName.toLowerCase();
        const docLower = (a.doctorName || '').toLowerCase();
        if (q && !nameLower.includes(q) && !docLower.includes(q)) continue;

        const key = `${a.date}|${attr.sourceType}|${nameLower}|${a.doctorId}`;
        if (!map.has(key)) {
          map.set(key, {
            key,
            date: a.date,
            sourceType: attr.sourceType,
            personName: attr.personName,
            doctorId: a.doctorId,
            doctorName: a.doctorName || a.doctorId,
            consultation: 0,
            reportShow: 0,
            total: 0,
          });
        }
        const entry = map.get(key)!;
        if (isReport) entry.reportShow += 1;
        else entry.consultation += 1;
        entry.total += 1;
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      if (a.sourceType !== b.sourceType) return a.sourceType.localeCompare(b.sourceType);
      if (b.total !== a.total) return b.total - a.total;
      return a.personName.localeCompare(b.personName);
    });
  }, [periodAppointments, doctorFilter, sourceFilter, searchTerm]);

  const personTotalRows = useMemo<PersonTotalRow[]>(() => {
    const map = new Map<string, PersonTotalRow>();
    for (const row of sourceDetailRows) {
      const key = `${row.sourceType}|${row.personName.toLowerCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          sourceType: row.sourceType,
          personName: row.personName,
          consultation: 0,
          reportShow: 0,
          total: 0,
          doctorsBreakdown: new Map(),
        });
      }
      const p = map.get(key)!;
      p.consultation += row.consultation;
      p.reportShow += row.reportShow;
      p.total += row.total;
      p.doctorsBreakdown.set(
        row.doctorName,
        (p.doctorsBreakdown.get(row.doctorName) || 0) + row.total
      );
    }
    return Array.from(map.values()).sort(
      (a, b) => b.total - a.total || a.personName.localeCompare(b.personName)
    );
  }, [sourceDetailRows]);

  const sourceTotals = useMemo(
    () =>
      sourceDetailRows.reduce(
        (acc, r) => ({
          consultation: acc.consultation + r.consultation,
          reportShow: acc.reportShow + r.reportShow,
          total: acc.total + r.total,
        }),
        { consultation: 0, reportShow: 0, total: 0 }
      ),
    [sourceDetailRows]
  );

  const periodLabel =
    periodMode === 'DAY'
      ? `${lang === 'bn' ? 'তারিখ' : 'Date'}: ${formatDisplayDate(dayFilter)}`
      : `${lang === 'bn' ? 'মাস' : 'Month'}: ${formatMonthLabel(monthFilter, lang)}`;

  const sourceLabel = (s: AttributionEntry['sourceType']) =>
    lang === 'bn' ? SOURCE_LABELS_BN[s] : SOURCE_LABELS_EN[s];

  const handleExportExcel = () => {
    if (activeTab === 'doctors') {
      exportToExcel(
        `doctor-serial-summary-${periodMode === 'DAY' ? dayFilter : monthFilter}`,
        'Doctor Serial Summary',
        doctorSummaryRows.map((r, idx) => ({ sl: idx + 1, ...r })),
        [
          { header: lang === 'bn' ? 'ক্রমিক' : 'SL', value: (r) => r.sl },
          { header: lang === 'bn' ? 'ডাক্তারের নাম' : 'Doctor', value: (r) => r.doctorName },
          { header: lang === 'bn' ? 'মোট সিরিয়াল' : 'Total Serials', value: (r) => r.total },
          { header: lang === 'bn' ? 'রোগী' : 'Patients', value: (r) => r.consultation },
          { header: lang === 'bn' ? 'রিপোর্ট' : 'Reports', value: (r) => r.reportShow },
          { header: lang === 'bn' ? 'বাতিল' : 'Cancelled', value: (r) => r.cancelled },
        ]
      );
    } else {
      exportToExcel(
        `source-patient-summary-${periodMode === 'DAY' ? dayFilter : monthFilter}`,
        'Source Summary',
        sourceDetailRows.map((r, idx) => ({ sl: idx + 1, ...r })),
        [
          { header: lang === 'bn' ? 'ক্রমিক' : 'SL', value: (r) => r.sl },
          { header: lang === 'bn' ? 'তারিখ' : 'Date', value: (r) => formatDisplayDate(r.date) },
          { header: lang === 'bn' ? 'ধরন' : 'Type', value: (r) => sourceLabel(r.sourceType) },
          { header: lang === 'bn' ? 'নাম' : 'Name', value: (r) => r.personName },
          { header: lang === 'bn' ? 'ডাক্তার' : 'Doctor', value: (r) => r.doctorName },
          { header: lang === 'bn' ? 'রোগী' : 'Patients', value: (r) => r.consultation },
          { header: lang === 'bn' ? 'রিপোর্ট' : 'Reports', value: (r) => r.reportShow },
          { header: lang === 'bn' ? 'মোট' : 'Total', value: (r) => r.total },
        ]
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Tabs & Period Controls */}
      <div className="no-print bg-white border border-orange-200/80 rounded-xl p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Tab Switcher */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-orange-50 border border-orange-200/70 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('doctors')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'doctors'
                  ? 'bg-[#F26722] text-white shadow-2xs'
                  : 'text-[#5C1F05] hover:bg-orange-100'
              }`}
            >
              <Stethoscope className="w-3.5 h-3.5" />
              {lang === 'bn' ? 'ডাক্তার ভিত্তিক সিরিয়াল' : 'Doctor-wise Serials'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sources')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === 'sources'
                  ? 'bg-[#F26722] text-white shadow-2xs'
                  : 'text-[#5C1F05] hover:bg-orange-100'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              {lang === 'bn'
                ? 'মার্কেটিং / স্টাফ / পিসি ডাক্তার'
                : 'Marketing / Staff / PC Doctor'}
            </button>
          </div>

          {/* Export & Print */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {t.common.exportExcel}
            </button>
            <button
              type="button"
              onClick={() => {
                if (printPreview) {
                  setPrintPreview(false);
                } else {
                  setPrintPreview(true);
                  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F26722] hover:bg-[#D95616] text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? (lang === 'bn' ? 'তালিকায় ফিরুন' : 'Back') : (lang === 'bn' ? 'প্রিন্ট (A4)' : 'Print (A4)')}
            </button>
          </div>
        </div>

        {/* Period + Filter Controls */}
        <div className="flex flex-wrap items-end gap-3 pt-1">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPeriodMode('DAY')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                periodMode === 'DAY' ? 'bg-white text-[#F26722] shadow-2xs' : 'text-slate-600'
              }`}
            >
              {lang === 'bn' ? 'দৈনিক' : 'Daily'}
            </button>
            <button
              type="button"
              onClick={() => setPeriodMode('MONTH')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                periodMode === 'MONTH' ? 'bg-white text-[#F26722] shadow-2xs' : 'text-slate-600'
              }`}
            >
              {lang === 'bn' ? 'মাসিক' : 'Monthly'}
            </button>
          </div>

          {periodMode === 'DAY' ? (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                {lang === 'bn' ? 'তারিখ' : 'Date'}
              </label>
              <DateInput
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                className="min-w-[130px] px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
                {lang === 'bn' ? 'মাস' : 'Month'}
              </label>
              <MonthInput value={monthFilter} onChange={setMonthFilter} />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-0.5">
              {lang === 'bn' ? 'ডাক্তার' : 'Doctor'}
            </label>
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white max-w-[240px]"
            >
              <option value="ALL">{lang === 'bn' ? 'সব ডাক্তার' : 'All Doctors'}</option>
              {activeDoctorsList.map((d) => (
                <option key={d.doctorId} value={d.doctorId}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {activeTab === 'sources' && (
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'PC Doctor', 'Internal Staff', 'Marketing Personnel'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSourceFilter(s)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                    sourceFilter === s ? 'bg-white text-[#5C1F05] shadow-2xs' : 'text-slate-600'
                  }`}
                >
                  {s === 'ALL' ? (lang === 'bn' ? 'সব' : 'All') : sourceLabel(s)}
                </button>
              ))}
            </div>
          )}

          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={lang === 'bn' ? 'নাম দিয়ে খুঁজুন...' : 'Search name...'}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="no-print grid grid-cols-2 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'মোট সিরিয়াল' : 'Total Serials'}
          </p>
          <p className="text-2xl font-bold tabular-nums text-[#5C1F05] mt-0.5">
            {activeTab === 'doctors' ? doctorTotals.total : sourceTotals.total}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'রোগী (নতুন/দেখানো)' : 'Consultation Patients'}
          </p>
          <p className="text-2xl font-bold tabular-nums text-[#F26722] mt-0.5">
            {activeTab === 'doctors' ? doctorTotals.consultation : sourceTotals.consultation}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 col-span-2 sm:col-span-1">
          <p className="text-xs text-slate-500">
            {lang === 'bn' ? 'রিপোর্ট দেখানো' : 'Report Showing'}
          </p>
          <p className="text-2xl font-bold tabular-nums text-emerald-700 mt-0.5">
            {activeTab === 'doctors' ? doctorTotals.reportShow : sourceTotals.reportShow}
          </p>
        </div>
      </div>

      {/* PRINT VIEW */}
      {printPreview ? (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}
            </button>
          </div>
          <PrintReportLayout
            title={
              activeTab === 'doctors'
                ? lang === 'bn'
                  ? 'ডাক্তার ভিত্তিক সিরিয়াল সামারি'
                  : 'DOCTOR-WISE SERIAL SUMMARY'
                : lang === 'bn'
                ? 'মার্কেটিং / স্টাফ / পিসি ডাক্তার রোগী সামারি'
                : 'MARKETING / STAFF / PC DOCTOR PATIENT SUMMARY'
            }
            subtitle={`${periodLabel} (${periodMode === 'DAY' ? (lang === 'bn' ? 'দৈনিক' : 'Daily') : (lang === 'bn' ? 'মাসিক' : 'Monthly')})`}
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone || '01711-488344'}
            preparedBy={userAccount?.fullName}
            statementDate={periodMode === 'DAY' ? dayFilter : today}
          >
            {activeTab === 'doctors' ? (
              <table className="w-full text-left border-collapse text-xs border border-slate-500">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-900">
                    <th className="py-2 px-2.5 w-14 text-center border-r border-slate-400">
                      {lang === 'bn' ? 'ক্রমিক' : 'SL'}
                    </th>
                    <th className="py-2 px-2.5 border-r border-slate-400">
                      {lang === 'bn' ? 'ডাক্তারের নাম' : 'Doctor Name'}
                    </th>
                    <th className="py-2 px-2.5 text-center border-r border-slate-400 w-24">
                      {lang === 'bn' ? 'রোগী' : 'Patients'}
                    </th>
                    <th className="py-2 px-2.5 text-center border-r border-slate-400 w-24">
                      {lang === 'bn' ? 'রিপোর্ট' : 'Reports'}
                    </th>
                    <th className="py-2 px-2.5 text-center w-24">
                      {lang === 'bn' ? 'মোট সিরিয়াল' : 'Total'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {doctorSummaryRows.map((r, idx) => (
                    <tr key={r.doctorId || idx} className="border-b border-slate-300">
                      <td className="py-1.5 px-2.5 text-center tabular-nums border-r border-slate-300">
                        {idx + 1}
                      </td>
                      <td className="py-1.5 px-2.5 font-semibold border-r border-slate-300">
                        {r.doctorName}
                      </td>
                      <td className="py-1.5 px-2.5 text-center tabular-nums border-r border-slate-300">
                        {r.consultation}
                      </td>
                      <td className="py-1.5 px-2.5 text-center tabular-nums border-r border-slate-300">
                        {r.reportShow}
                      </td>
                      <td className="py-1.5 px-2.5 text-center font-bold tabular-nums">
                        {r.total}
                      </td>
                    </tr>
                  ))}
                  {doctorSummaryRows.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        {t.common.noRecords}
                      </td>
                    </tr>
                  )}
                </tbody>
                {doctorSummaryRows.length > 0 && (
                  <tfoot>
                    <tr className="bg-slate-100 border-t-2 border-slate-900 font-bold">
                      <td colSpan={2} className="py-2 px-2.5 text-right border-r border-slate-400">
                        {lang === 'bn' ? 'সর্বমোট:' : 'Grand Total:'}
                      </td>
                      <td className="py-2 px-2.5 text-center tabular-nums border-r border-slate-400">
                        {doctorTotals.consultation}
                      </td>
                      <td className="py-2 px-2.5 text-center tabular-nums border-r border-slate-400">
                        {doctorTotals.reportShow}
                      </td>
                      <td className="py-2 px-2.5 text-center tabular-nums">
                        {doctorTotals.total}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            ) : (
              <div className="space-y-5">
                <div>
                  <h4 className="text-xs font-bold mb-1.5 text-slate-900">
                    {lang === 'bn'
                      ? '১। ব্যক্তিভিত্তিক মোট সারাংশ'
                      : '1. Person-wise Total Summary'}
                  </h4>
                  <table className="w-full text-left border-collapse text-xs border border-slate-500">
                    <thead>
                      <tr className="bg-slate-100 border-b-2 border-slate-900">
                        <th className="py-1.5 px-2 w-10 text-center border-r border-slate-400">#</th>
                        <th className="py-1.5 px-2 border-r border-slate-400 w-24">
                          {lang === 'bn' ? 'ধরন' : 'Type'}
                        </th>
                        <th className="py-1.5 px-2 border-r border-slate-400">
                          {lang === 'bn' ? 'নাম' : 'Name'}
                        </th>
                        <th className="py-1.5 px-2 border-r border-slate-400">
                          {lang === 'bn' ? 'কোন ডাক্তার (সংখ্যা)' : 'Doctors (Count)'}
                        </th>
                        <th className="py-1.5 px-2 text-center border-r border-slate-400 w-16">
                          {lang === 'bn' ? 'রোগী' : 'Pt'}
                        </th>
                        <th className="py-1.5 px-2 text-center border-r border-slate-400 w-16">
                          {lang === 'bn' ? 'রিপোর্ট' : 'Rpt'}
                        </th>
                        <th className="py-1.5 px-2 text-center w-16">
                          {lang === 'bn' ? 'মোট' : 'Total'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {personTotalRows.map((p, idx) => (
                        <tr key={p.key} className="border-b border-slate-300">
                          <td className="py-1.5 px-2 text-center tabular-nums border-r border-slate-300">
                            {idx + 1}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-300">
                            {sourceLabel(p.sourceType)}
                          </td>
                          <td className="py-1.5 px-2 font-semibold border-r border-slate-300">
                            {p.personName}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-300">
                            {Array.from(p.doctorsBreakdown.entries())
                              .map(([docName, count]) => `${docName} (${count})`)
                              .join(', ')}
                          </td>
                          <td className="py-1.5 px-2 text-center tabular-nums border-r border-slate-300">
                            {p.consultation}
                          </td>
                          <td className="py-1.5 px-2 text-center tabular-nums border-r border-slate-300">
                            {p.reportShow}
                          </td>
                          <td className="py-1.5 px-2 text-center font-bold tabular-nums">
                            {p.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h4 className="text-xs font-bold mb-1.5 text-slate-900">
                    {lang === 'bn'
                      ? '২। দিন ও ডাক্তার অনুযায়ী বিস্তারিত'
                      : '2. Day & Doctor-wise Detail'}
                  </h4>
                  <table className="w-full text-left border-collapse text-xs border border-slate-500">
                    <thead>
                      <tr className="bg-slate-100 border-b-2 border-slate-900">
                        <th className="py-1.5 px-2 border-r border-slate-400 w-24">
                          {lang === 'bn' ? 'তারিখ' : 'Date'}
                        </th>
                        <th className="py-1.5 px-2 border-r border-slate-400 w-24">
                          {lang === 'bn' ? 'ধরন' : 'Type'}
                        </th>
                        <th className="py-1.5 px-2 border-r border-slate-400">
                          {lang === 'bn' ? 'নাম' : 'Name'}
                        </th>
                        <th className="py-1.5 px-2 border-r border-slate-400">
                          {lang === 'bn' ? 'ডাক্তারের নাম' : 'Doctor'}
                        </th>
                        <th className="py-1.5 px-2 text-center border-r border-slate-400 w-16">
                          {lang === 'bn' ? 'রোগী' : 'Pt'}
                        </th>
                        <th className="py-1.5 px-2 text-center border-r border-slate-400 w-16">
                          {lang === 'bn' ? 'রিপোর্ট' : 'Rpt'}
                        </th>
                        <th className="py-1.5 px-2 text-center w-16">
                          {lang === 'bn' ? 'মোট' : 'Total'}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {sourceDetailRows.map((row) => (
                        <tr key={row.key} className="border-b border-slate-300">
                          <td className="py-1.5 px-2 tabular-nums border-r border-slate-300">
                            {formatDisplayDate(row.date)}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-300">
                            {sourceLabel(row.sourceType)}
                          </td>
                          <td className="py-1.5 px-2 font-semibold border-r border-slate-300">
                            {row.personName}
                          </td>
                          <td className="py-1.5 px-2 border-r border-slate-300">
                            {row.doctorName}
                          </td>
                          <td className="py-1.5 px-2 text-center tabular-nums border-r border-slate-300">
                            {row.consultation}
                          </td>
                          <td className="py-1.5 px-2 text-center tabular-nums border-r border-slate-300">
                            {row.reportShow}
                          </td>
                          <td className="py-1.5 px-2 text-center font-bold tabular-nums">
                            {row.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </PrintReportLayout>
        </div>
      ) : activeTab === 'doctors' ? (
        /* SCREEN: Doctor-wise Serial Summary */
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-orange-50/70 border-b border-orange-200 text-xs text-[#5C1F05]">
                  <th className="py-3 px-4 w-16 text-center font-bold">
                    {lang === 'bn' ? 'ক্রমিক' : 'SL'}
                  </th>
                  <th className="py-3 px-4 font-bold">
                    {lang === 'bn' ? 'ডাক্তারের নাম' : 'Doctor Name'}
                  </th>
                  <th className="py-3 px-4 text-center font-bold w-28">
                    {lang === 'bn' ? 'রোগী' : 'Patients'}
                  </th>
                  <th className="py-3 px-4 text-center font-bold w-28">
                    {lang === 'bn' ? 'রিপোর্ট' : 'Reports'}
                  </th>
                  <th className="py-3 px-4 text-center font-bold w-32">
                    {lang === 'bn' ? 'মোট সিরিয়াল' : 'Total Serials'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doctorSummaryRows.map((r, idx) => (
                  <tr key={r.doctorId || idx} className="hover:bg-orange-50/35">
                    <td className="py-3 px-4 text-center font-semibold text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {r.doctorName}
                      {r.cancelled > 0 && (
                        <span className="ml-2 text-[11px] font-normal text-rose-600">
                          ({lang === 'bn' ? `বাতিল: ${r.cancelled}` : `Cancelled: ${r.cancelled}`})
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-[#F26722] tabular-nums">
                      {r.consultation}
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-emerald-700 tabular-nums">
                      {r.reportShow}
                    </td>
                    <td className="py-3 px-4 text-center font-extrabold text-[#5C1F05] tabular-nums">
                      {r.total}
                    </td>
                  </tr>
                ))}
                {doctorSummaryRows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      {t.common.noRecords}
                    </td>
                  </tr>
                )}
              </tbody>
              {doctorSummaryRows.length > 0 && (
                <tfoot>
                  <tr className="bg-orange-50 border-t-2 border-orange-300 font-bold text-[#5C1F05]">
                    <td colSpan={2} className="py-3 px-4 text-right">
                      {lang === 'bn' ? 'সর্বমোট:' : 'Grand Total:'}
                    </td>
                    <td className="py-3 px-4 text-center tabular-nums text-[#F26722]">
                      {doctorTotals.consultation}
                    </td>
                    <td className="py-3 px-4 text-center tabular-nums text-emerald-700">
                      {doctorTotals.reportShow}
                    </td>
                    <td className="py-3 px-4 text-center tabular-nums">{doctorTotals.total}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      ) : (
        /* SCREEN: Source-wise Summary (Marketing / Staff / PC Doctor) */
        <div className="space-y-4">
          {/* Person-wise Summary Card */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-4 py-3 bg-orange-50/70 border-b border-orange-200">
              <h3 className="text-xs font-bold text-[#5C1F05]">
                {lang === 'bn'
                  ? '১। ব্যক্তিভিত্তিক মোট সারাংশ (কোন ডাক্তারে কতটি)'
                  : '1. Person-wise Summary (Doctor Breakdown)'}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="py-2.5 px-3 w-12 text-center font-semibold">#</th>
                    <th className="py-2.5 px-3 font-semibold w-28">
                      {lang === 'bn' ? 'ধরন' : 'Type'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">{lang === 'bn' ? 'নাম' : 'Name'}</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {lang === 'bn' ? 'কোন ডাক্তার (সংখ্যা)' : 'Doctors (Count)'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-20">
                      {lang === 'bn' ? 'রোগী' : 'Patients'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-20">
                      {lang === 'bn' ? 'রিপোর্ট' : 'Reports'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-20">
                      {lang === 'bn' ? 'মোট' : 'Total'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {personTotalRows.map((p, idx) => (
                    <tr key={p.key} className="hover:bg-orange-50/35">
                      <td className="py-2.5 px-3 text-center text-xs text-slate-500 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {sourceLabel(p.sourceType)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{p.personName}</td>
                      <td className="py-2.5 px-3 text-xs text-slate-700">
                        {Array.from(p.doctorsBreakdown.entries())
                          .map(([docName, count]) => `${docName} (${count})`)
                          .join(', ')}
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-[#F26722] tabular-nums">
                        {p.consultation}
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-emerald-700 tabular-nums">
                        {p.reportShow}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-[#5C1F05] tabular-nums">
                        {p.total}
                      </td>
                    </tr>
                  ))}
                  {personTotalRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                        {t.common.noRecords}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Day & Doctor Detailed Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
            <div className="px-4 py-3 bg-orange-50/70 border-b border-orange-200">
              <h3 className="text-xs font-bold text-[#5C1F05]">
                {lang === 'bn'
                  ? '২। দিন ও ডাক্তার অনুযায়ী বিস্তারিত তালিকা'
                  : '2. Day & Doctor-wise Detailed List'}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                    <th className="py-2.5 px-3 font-semibold w-28">
                      {lang === 'bn' ? 'তারিখ' : 'Date'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold w-28">
                      {lang === 'bn' ? 'ধরন' : 'Type'}
                    </th>
                    <th className="py-2.5 px-3 font-semibold">{lang === 'bn' ? 'নাম' : 'Name'}</th>
                    <th className="py-2.5 px-3 font-semibold">
                      {lang === 'bn' ? 'কোন ডাক্তারের' : 'Doctor'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-20">
                      {lang === 'bn' ? 'রোগী' : 'Patients'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-20">
                      {lang === 'bn' ? 'রিপোর্ট' : 'Reports'}
                    </th>
                    <th className="py-2.5 px-3 text-center font-semibold w-20">
                      {lang === 'bn' ? 'মোট' : 'Total'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sourceDetailRows.map((row) => (
                    <tr key={row.key} className="hover:bg-orange-50/35">
                      <td className="py-2.5 px-3 text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {formatDisplayDate(row.date)}
                      </td>
                      <td className="py-2.5 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                        {sourceLabel(row.sourceType)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">{row.personName}</td>
                      <td className="py-2.5 px-3 text-slate-800">{row.doctorName}</td>
                      <td className="py-2.5 px-3 text-center font-semibold text-[#F26722] tabular-nums">
                        {row.consultation}
                      </td>
                      <td className="py-2.5 px-3 text-center font-semibold text-emerald-700 tabular-nums">
                        {row.reportShow}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-[#5C1F05] tabular-nums">
                        {row.total}
                      </td>
                    </tr>
                  ))}
                  {sourceDetailRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                        {t.common.noRecords}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
