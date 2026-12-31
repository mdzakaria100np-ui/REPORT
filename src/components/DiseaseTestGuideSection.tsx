import { useMemo, useState } from 'react';
import { Check, ClipboardList, Copy, FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DISEASE_TEST_GUIDE, DiseaseTestGuideItem, POSTER_CONTACT_INFO } from '../data/diseaseTestGuide';
import { exportToExcel } from '../utils/exportUtils';
import { getDhakaDateString } from '../utils/timezone';
import { PrintReportLayout } from './PrintReportLayout';

interface DiseaseTestGuideSectionProps {
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
  externalSearchTerm?: string;
  showSectionHeader?: boolean;
}

function toBnDigits(num: number | string): string {
  return String(num)
    .padStart(2, '0')
    .replace(/\d/g, (ch) => '০১২৩৪৫৬৭৮৯'[Number(ch)]);
}

export function DiseaseTestGuideSection({
  onToast,
  externalSearchTerm = '',
  showSectionHeader = false,
}: DiseaseTestGuideSectionProps) {
  const { lang, userAccount, settings } = useAuth();
  const [localSearch, setLocalSearch] = useState('');
  const [copiedSl, setCopiedSl] = useState<number | null>(null);
  const [printPreview, setPrintPreview] = useState(false);

  const effectiveSearch = (showSectionHeader ? externalSearchTerm || localSearch : localSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!effectiveSearch) return DISEASE_TEST_GUIDE;
    return DISEASE_TEST_GUIDE.filter(
      (item) =>
        item.diseaseBn.toLowerCase().includes(effectiveSearch) ||
        item.diseaseEn.toLowerCase().includes(effectiveSearch) ||
        item.testsSummary.toLowerCase().includes(effectiveSearch) ||
        item.keywords.toLowerCase().includes(effectiveSearch) ||
        String(item.sl).padStart(2, '0').includes(effectiveSearch)
    );
  }, [effectiveSearch]);

  const handleCopy = async (item: DiseaseTestGuideItem) => {
    const title = lang === 'bn' ? item.diseaseBn : item.diseaseEn;
    const text = `${title}: ${item.testsSummary}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSl(item.sl);
      onToast(
        'success',
        lang === 'bn' ? `"${item.diseaseBn}" এর টেস্ট তালিকা কপি হয়েছে।` : 'Test list copied.'
      );
      window.setTimeout(() => setCopiedSl((prev) => (prev === item.sl ? null : prev)), 2000);
    } catch {
      onToast('error', lang === 'bn' ? 'কপি করা যায়নি।' : 'Could not copy.');
    }
  };

  const handleExport = () => {
    exportToExcel(
      `disease-test-guide-${getDhakaDateString()}`,
      'Disease Test Guide',
      filtered,
      [
        { header: 'SL', value: (x) => String(x.sl).padStart(2, '0') },
        { header: 'রোগের নাম (Disease - BN)', value: (x) => x.diseaseBn },
        { header: 'Disease (EN)', value: (x) => x.diseaseEn },
        { header: 'পরীক্ষার বিষয় (Recommended Tests)', value: (x) => x.testsSummary },
      ]
    );
  };

  return (
    <div className="space-y-4">
      {showSectionHeader && (
        <div className="no-print bg-gradient-to-r from-[#FFF0E6] via-[#FFFAF4] to-[#FFF3EC] border border-[#F26722]/35 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#F26722] to-[#F7941D] text-white flex items-center justify-center shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-[#5C1F05]">
                {lang === 'bn'
                  ? `কোন রোগের জন্য কোন টেস্ট (${filtered.length})`
                  : `Disease-wise Diagnostic Test Guide (${filtered.length})`}
              </h3>
              <p className="text-[11.5px] text-[#7A2B06]">
                {lang === 'bn'
                  ? 'এলবি হাসপাতাল এন্ড ডায়াগনস্টিক সেন্টারের অফিসিয়াল গাইড — রোগ বা টেস্টের নাম দিয়ে দ্রুত খুঁজুন।'
                  : 'Official LB Hospital quick reference guide — search by condition or test name.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg bg-white hover:bg-orange-50 text-xs font-medium text-[#7A2B06] cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => setPrintPreview(!printPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 rounded-lg bg-white hover:bg-orange-50 text-xs font-medium text-[#7A2B06] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? (lang === 'bn' ? 'বন্ধ করুন' : 'Close') : lang === 'bn' ? 'প্রিন্ট গাইড' : 'Print Guide'}
            </button>
          </div>
        </div>
      )}

      {!showSectionHeader && (
        <div className="no-print bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder={
                lang === 'bn'
                  ? 'রোগ বা টেস্টের নাম লিখুন (যেমন: ডায়াবেটিক, ডেঙ্গু, CBC, ECG)...'
                  : 'Search disease or test (e.g., Diabetes, Dengue, CBC, ECG)...'
              }
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#F26722]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={() => setPrintPreview(!printPreview)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F26722] hover:bg-[#F26722] rounded-lg text-xs font-medium text-white cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {printPreview ? (lang === 'bn' ? 'প্রিন্ট বন্ধ' : 'Close Print') : lang === 'bn' ? 'প্রিন্ট / PDF' : 'Print / PDF'}
            </button>
          </div>
        </div>
      )}

      {printPreview ? (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#F26722] text-white text-xs font-medium rounded-lg cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              {lang === 'bn' ? 'এখন প্রিন্ট করুন / PDF' : 'Print Now / Save PDF'}
            </button>
          </div>
          <PrintReportLayout
            title={
              lang === 'bn'
                ? 'কোন রোগের জন্য কোন টেস্ট — ডায়াগনস্টিক গাইড'
                : 'DISEASE-WISE DIAGNOSTIC TEST GUIDE'
            }
            subtitle={
              lang === 'bn'
                ? `মোট রোগ/তালিকা: ${toBnDigits(filtered.length)} টি`
                : `Total Conditions: ${filtered.length}`
            }
            lang={lang}
            hospitalName={lang === 'bn' ? settings?.hospitalNameBn : settings?.hospitalNameEn}
            hospitalAddress={lang === 'bn' ? settings?.addressBn : settings?.addressEn}
            hospitalPhone={settings?.phone || POSTER_CONTACT_INFO.mobile}
            preparedBy={userAccount?.fullName}
            statementDate={getDhakaDateString()}
          >
            <table className="w-full text-left border-collapse text-xs border border-slate-400">
              <thead>
                <tr className="bg-slate-100 border-b-2 border-slate-800">
                  <th className="py-2 px-2.5 border-r border-slate-400 w-14 text-center">
                    {lang === 'bn' ? 'ক্রঃনং' : 'SL'}
                  </th>
                  <th className="py-2 px-3 border-r border-slate-400 w-2/5">
                    {lang === 'bn' ? 'রোগের নাম' : 'Condition / Disease'}
                  </th>
                  <th className="py-2 px-3">
                    {lang === 'bn' ? 'পরীক্ষার বিষয়' : 'Recommended Tests'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                {filtered.map((item) => (
                  <tr key={item.sl}>
                    <td className="py-1.5 px-2.5 border-r border-slate-300 text-center font-semibold tabular-nums">
                      {lang === 'bn' ? toBnDigits(item.sl) : String(item.sl).padStart(2, '0')}
                    </td>
                    <td className="py-1.5 px-3 border-r border-slate-300 font-semibold text-slate-900">
                      {lang === 'bn' ? item.diseaseBn : item.diseaseEn}
                    </td>
                    <td className="py-1.5 px-3 text-slate-800">{item.testsSummary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-[11.5px] text-slate-600 mt-3 text-center">
              {lang === 'bn'
                ? `সিরিয়ালের জন্য: ফোন ${POSTER_CONTACT_INFO.phone} · মোবাইল ${POSTER_CONTACT_INFO.mobile}`
                : `For Serial: Phone ${POSTER_CONTACT_INFO.phone} · Mobile ${POSTER_CONTACT_INFO.mobile}`}
            </p>
          </PrintReportLayout>
        </div>
      ) : (
        <div className="bg-white border border-orange-200/80 rounded-xl overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-gradient-to-r from-[#FFF0E6] to-[#FFF3EC] border-b border-slate-200 text-xs text-[#5C1F05]">
                  <th className="py-3 px-4 font-bold w-16 text-center">
                    {lang === 'bn' ? 'ক্রঃনং' : 'SL'}
                  </th>
                  <th className="py-3 px-4 font-bold min-w-[220px]">
                    {lang === 'bn' ? 'রোগের নাম' : 'Disease / Condition'}
                  </th>
                  <th className="py-3 px-4 font-bold min-w-[280px]">
                    {lang === 'bn' ? 'পরীক্ষার বিষয় (Recommended Tests)' : 'Recommended Tests'}
                  </th>
                  <th className="py-3 px-4 font-bold text-right w-24">
                    {lang === 'bn' ? 'কপি' : 'Copy'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.sl} className="hover:bg-orange-50/40 align-top">
                    <td className="py-3 px-4 text-center">
                      <span className="inline-flex items-center justify-center w-8 h-7 rounded-lg bg-orange-100 text-[#F26722] text-xs font-extrabold tabular-nums">
                        {lang === 'bn' ? toBnDigits(item.sl) : String(item.sl).padStart(2, '0')}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-bold text-slate-900 leading-snug">
                        {lang === 'bn' ? item.diseaseBn : item.diseaseEn}
                      </p>
                      <p className="text-[11.5px] text-slate-500 mt-0.5">
                        {lang === 'bn' ? item.diseaseEn : item.diseaseBn}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {item.testsList.map((testName) => (
                          <span
                            key={testName}
                            className="inline-block px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs font-semibold text-[#1E3A8A]"
                          >
                            {testName}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleCopy(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-orange-50 text-xs font-semibold text-[#7A2B06] transition-colors cursor-pointer"
                        title={lang === 'bn' ? 'টেস্টের নাম কপি করুন' : 'Copy tests'}
                      >
                        {copiedSl === item.sl ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{lang === 'bn' ? 'কপিড' : 'Copied'}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{lang === 'bn' ? 'কপি' : 'Copy'}</span>
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-slate-500">
                      {lang === 'bn'
                        ? 'খুঁজে পাওয়ার মতো কোনো রোগ বা টেস্ট নেই।'
                        : 'No matching disease or test found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="px-4 py-2.5 bg-orange-50/50 border-t border-orange-100 text-[11.5px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              {lang === 'bn'
                ? `সিরিয়ালের জন্য: ফোন ${POSTER_CONTACT_INFO.phone} · মোবাইল ${POSTER_CONTACT_INFO.mobile}`
                : `Serial Hotline: ${POSTER_CONTACT_INFO.phone} · ${POSTER_CONTACT_INFO.mobile}`}
            </span>
            <span className="font-mono text-slate-500">
              {POSTER_CONTACT_INFO.email} · {POSTER_CONTACT_INFO.web}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
