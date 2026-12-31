import { ReactNode } from 'react';
import { HospitalLogo } from './HospitalLogo';
import { Language } from '../types/hospital';
import { formatDisplayDate, getDhakaDisplayDate, getDhakaDisplayTime } from '../utils/timezone';
import { TRANSLATIONS } from '../i18n/translations';

interface PrintReportLayoutProps {
  title: string;
  subtitle?: string;
  lang: Language;
  hospitalName?: string;
  hospitalAddress?: string;
  hospitalPhone?: string;
  preparedBy?: string;
  inChargeName?: string;
  showInChargeSignature?: boolean;
  statementDate?: string;
  children: ReactNode;
}

export function PrintReportLayout({
  title,
  subtitle,
  lang,
  hospitalName,
  hospitalAddress,
  hospitalPhone,
  preparedBy = '',
  inChargeName = '',
  showInChargeSignature = false,
  statementDate,
  children,
}: PrintReportLayoutProps) {
  const t = TRANSLATIONS[lang];
  const nowDate = statementDate ? formatDisplayDate(statementDate) : getDhakaDisplayDate();
  const nowTime = getDhakaDisplayTime();

  return (
    <div className="print-sheet bg-white border border-orange-200/80 rounded-2xl overflow-hidden shadow-xs p-6 print:p-0 print:border-none print:rounded-none print:shadow-none print:overflow-visible">
      <div className="no-print h-1.5 -mx-6 -mt-6 mb-5 spectrum-bar" />
      {/* A4 Institutional Header */}
      <div className="flex items-start justify-between border-b-2 border-[#F26722] pb-3.5 mb-4 gap-4 print:border-slate-900">
        <div className="flex items-center gap-3">
          <HospitalLogo size="md" className="print:shadow-none print:border print:border-slate-700" />
          <div>
            <h1 className="text-lg font-bold text-[#5C1F05] print:text-black leading-tight">
              {hospitalName || t.hospitalName}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {hospitalAddress || (lang === 'bn' ? 'ডায়াগনস্টিক অ্যান্ড কনসালটেশন সেন্টার' : 'Diagnostic & Consultation Center')}
              {hospitalPhone ? ` · ${hospitalPhone}` : ''}
            </p>
          </div>
        </div>
        <div className="text-right text-xs text-slate-600 tabular-nums shrink-0">
          <p className="font-semibold text-slate-900 text-sm">{title}</p>
          {subtitle && <p className="text-slate-600 mt-0.5">{subtitle}</p>}
          <p className="mt-1">
            {t.common.date}: {nowDate} · {nowTime}
          </p>
        </div>
      </div>

      {/* Main Printable Body */}
      <div>{children}</div>

      {/* A4 Signature Footer */}
      <div className="mt-8 pt-6 border-t border-slate-200 text-xs text-slate-700">
        {showInChargeSignature ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-4 gap-6 pt-4">
            <div>
              <p className="text-slate-500 mb-6">{t.common.preparedBy}:</p>
              <div className="border-t border-slate-400 pt-1 font-medium text-slate-900">
                {preparedBy || '__________________'}
              </div>
            </div>
            <div>
              <p className="text-slate-500 mb-6">{t.common.inChargeName}:</p>
              <div className="border-t border-slate-400 pt-1 font-medium text-slate-900">
                {inChargeName || '__________________'}
              </div>
            </div>
            <div>
              <p className="text-slate-500 mb-6">{t.common.inChargeSignature}:</p>
              <div className="border-t border-slate-400 pt-1 text-slate-500">
                ______________________
              </div>
            </div>
            <div>
              <p className="text-slate-500 mb-6">{t.common.date}:</p>
              <div className="border-t border-slate-400 pt-1 font-medium text-slate-900 tabular-nums">
                {nowDate}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between pt-2">
            <div>
              <span>{t.common.preparedBy}: </span>
              <span className="font-medium text-slate-900">{preparedBy || '________________'}</span>
            </div>
            <div className="tabular-nums">
              {t.common.date}: {nowDate}
            </div>
          </div>
        )}
        <div className="mt-5 pt-2.5 border-t border-slate-200 text-center text-[11.5px] font-medium text-slate-600 print:text-slate-700 tracking-wide">
          Creative &amp; Design: Md Zakaria. Mobile- 01958-562821
        </div>
      </div>
    </div>
  );
}
