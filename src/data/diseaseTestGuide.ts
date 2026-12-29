/**
 * Official LB Hospital & Diagnostic Center — Disease-wise Diagnostic Test Guide
 * Transcribed from the official poster (TEST_NAME_18230bff.png), items 01–25.
 */

export interface DiseaseTestGuideItem {
  sl: number;
  diseaseBn: string;
  diseaseEn: string;
  testsSummary: string;
  testsList: string[];
  keywords: string;
}

export const DISEASE_TEST_GUIDE: DiseaseTestGuideItem[] = [
  {
    sl: 1,
    diseaseBn: 'রুটিন টেস্ট',
    diseaseEn: 'Routine Checkup Test',
    testsSummary: 'Blood For CBC/CP (Auto Machine)',
    testsList: ['Blood For CBC/CP (Auto Machine)'],
    keywords: 'routine blood checkup cbc cp auto machine সাধারণ রক্ত',
  },
  {
    sl: 2,
    diseaseBn: 'ডায়াবেটিক',
    diseaseEn: 'Diabetes Screening',
    testsSummary: 'PPBS, FBS, RBS, GTT, INSULIN',
    testsList: ['PPBS', 'FBS', 'RBS', 'GTT', 'INSULIN'],
    keywords: 'diabetes sugar blood glucose ppbs fbs rbs gtt insulin ডায়াবেটিস সুগার',
  },
  {
    sl: 3,
    diseaseBn: 'টাইফয়েড',
    diseaseEn: 'Typhoid Fever',
    testsSummary: 'Blood For WIDAL Test, Triple Antigen',
    testsList: ['Blood For WIDAL Test', 'Triple Antigen'],
    keywords: 'typhoid fever widal triple antigen জ্বর টাইফয়েড',
  },
  {
    sl: 4,
    diseaseBn: 'যৌন রোগ',
    diseaseEn: 'Sexually Transmitted Diseases (STD)',
    testsSummary: 'VDRL, HIV, TPHA, P/S For Gram Stain',
    testsList: ['VDRL', 'HIV', 'TPHA', 'P/S For Gram Stain'],
    keywords: 'std sti sexual disease vdrl hiv tpha gram stain যৌনরোগ',
  },
  {
    sl: 5,
    diseaseBn: 'রিমেউটিক ফিবার',
    diseaseEn: 'Rheumatic Fever',
    testsSummary: 'ASO Titer, RA, Anti CCP',
    testsList: ['ASO Titer', 'RA', 'Anti CCP'],
    keywords: 'rheumatic fever aso titer ra anti ccp বাতজ্বর',
  },
  {
    sl: 6,
    diseaseBn: 'হেপাটাইটিস বি / লিভার পরীক্ষা',
    diseaseEn: 'Hepatitis B / Liver Function Test',
    testsSummary: 'HBsAg, LFT',
    testsList: ['HBsAg', 'LFT'],
    keywords: 'hepatitis b liver hbsag lft লিভার জন্ডিস',
  },
  {
    sl: 7,
    diseaseBn: 'কিডনী পরীক্ষা',
    diseaseEn: 'Kidney Function Test',
    testsSummary: 'Urea, Creatinine, Electrolytes, KFT, Total Protein, Albumin',
    testsList: ['Urea', 'Creatinine', 'Electrolytes', 'KFT', 'Total Protein', 'Albumin'],
    keywords: 'kidney renal urea creatinine electrolytes kft total protein albumin কিডনি',
  },
  {
    sl: 8,
    diseaseBn: 'জন্ডিস',
    diseaseEn: 'Jaundice',
    testsSummary: 'Total Bilirubin, Direct & Indirect Bilirubin',
    testsList: ['Total Bilirubin', 'Direct Bilirubin', 'Indirect Bilirubin'],
    keywords: 'jaundice bilirubin direct indirect জন্ডিস বিলিরুবিন',
  },
  {
    sl: 9,
    diseaseBn: 'টিবির পরীক্ষা',
    diseaseEn: 'Tuberculosis (TB)',
    testsSummary: 'Blood For HEXAGON TB, Chest X-RAY, MT Test, CBC, Sputum For AFB',
    testsList: ['Blood For HEXAGON TB', 'Chest X-RAY', 'MT Test', 'CBC', 'Sputum For AFB'],
    keywords: 'tb tuberculosis hexagon chest xray cxr mt test cbc sputum afb যক্ষ্মা',
  },
  {
    sl: 10,
    diseaseBn: 'রক্তের গ্রুপ',
    diseaseEn: 'Blood Grouping',
    testsSummary: 'Blood Grouping',
    testsList: ['Blood Grouping'],
    keywords: 'blood group grouping rh factor রক্তের গ্রুপ',
  },
  {
    sl: 11,
    diseaseBn: 'ম্যালেরিয়া',
    diseaseEn: 'Malaria',
    testsSummary: 'Malaria Parasite (MP), ICT For Malaria IgG, IgM',
    testsList: ['Malaria Parasite (MP)', 'ICT For Malaria IgG, IgM'],
    keywords: 'malaria parasite mp ict igg igm ম্যালেরিয়া',
  },
  {
    sl: 12,
    diseaseBn: 'গর্ভবতী',
    diseaseEn: 'Pregnancy Test',
    testsSummary: 'PT / Pregnancy Test',
    testsList: ['PT / Pregnancy Test'],
    keywords: 'pregnancy pregnant pt গর্ভাবস্থা',
  },
  {
    sl: 13,
    diseaseBn: 'প্রসাবের রুটিন',
    diseaseEn: 'Urine Routine Examination',
    testsSummary: 'Urine For R/M/E',
    testsList: ['Urine For R/M/E'],
    keywords: 'urine routine rme প্রস্রাব প্রসাব',
  },
  {
    sl: 14,
    diseaseBn: 'এলার্জী',
    diseaseEn: 'Allergy Test',
    testsSummary: 'TCE Count / IgE Level',
    testsList: ['TCE Count', 'IgE Level'],
    keywords: 'allergy tce count ige level অ্যালার্জি',
  },
  {
    sl: 15,
    diseaseBn: 'বাতের পরীক্ষা',
    diseaseEn: 'Arthritis / Joint Pain Test',
    testsSummary: 'CRP, RA, Uric Acid, ASO Titre',
    testsList: ['CRP', 'RA', 'Uric Acid', 'ASO Titre'],
    keywords: 'arthritis joint pain uric acid crp ra aso বাত ব্যথা',
  },
  {
    sl: 16,
    diseaseBn: 'ডেঙ্গু জ্বরের রক্তের পরীক্ষা',
    diseaseEn: 'Dengue Fever Blood Test',
    testsSummary: 'Platelet Count P/C, ICT For Dengue IgG, IgM',
    testsList: ['Platelet Count P/C', 'ICT For Dengue IgG, IgM'],
    keywords: 'dengue fever platelet pc ict igg igm ডেঙ্গু জ্বর প্লাটিলেট',
  },
  {
    sl: 17,
    diseaseBn: 'অ্যালবুমিন পরীক্ষা প্রোটিন',
    diseaseEn: 'Serum Albumin / Protein Test',
    testsSummary: 'S. Albumin',
    testsList: ['S. Albumin'],
    keywords: 'albumin protein serum s. albumin প্রোটিন',
  },
  {
    sl: 18,
    diseaseBn: 'বিবাহিত মহিলাদের বাচ্চা কনসেপ না করলে তার জন্য স্বামী-স্ত্রীর উভয় পরীক্ষা',
    diseaseEn: 'Infertility Workup (Wife & Husband)',
    testsSummary:
      'RBS, CBC, T3, T4, TSH, LH, FSH, Prolactin, Testosterone, TVS SCAN; For Husband: Semen Analysis',
    testsList: [
      'RBS',
      'CBC',
      'T3',
      'T4',
      'TSH',
      'LH',
      'FSH',
      'Prolactin',
      'Testosterone',
      'TVS SCAN',
      'For Husband: Semen Analysis',
    ],
    keywords:
      'infertility conceive baby husband wife hormone tvs semen analysis prolactin lh fsh testosterone বন্ধ্যাত্ব বাচ্চা',
  },
  {
    sl: 19,
    diseaseBn: 'থাইরয়েড পরীক্ষা',
    diseaseEn: 'Thyroid Profile',
    testsSummary: 'T3, T4, TSH, FT3, FT4',
    testsList: ['T3', 'T4', 'TSH', 'FT3', 'FT4'],
    keywords: 'thyroid hormone t3 t4 tsh ft3 ft4 থাইরয়েড',
  },
  {
    sl: 20,
    diseaseBn: 'গায়ে জ্বালা পোড়া হলে পরীক্ষা',
    diseaseEn: 'Body Burning Sensation Test',
    testsSummary: 'Blood For CBC, Calcium, Electrolytes, Vit-B12',
    testsList: ['Blood For CBC', 'Calcium', 'Electrolytes', 'Vit-B12'],
    keywords: 'burning sensation cbc calcium electrolytes vitamin b12 vit-b12 জ্বালাপোড়া',
  },
  {
    sl: 21,
    diseaseBn: 'ক্যান্সার রোগ নির্ণয় পরীক্ষা',
    diseaseEn: 'Cancer Tumor Marker Screening',
    testsSummary: 'PSA, AFP, CEA, CA-125, CA-19.9, CA-15.3',
    testsList: ['PSA', 'AFP', 'CEA', 'CA-125', 'CA-19.9', 'CA-15.3'],
    keywords: 'cancer tumor marker psa afp cea ca-125 ca-19.9 ca-15.3 ক্যান্সার',
  },
  {
    sl: 22,
    diseaseBn: 'রক্তশুন্যতা এবং রক্ত তৈরী না হবার কারণ জানার জন্য পরীক্ষা',
    diseaseEn: 'Anemia & Low Blood Cause Workup',
    testsSummary: 'S. Ferritin Level, S. Iron, HB%, Folate Acid, HB% Electrophoresis',
    testsList: [
      'S. Ferritin Level',
      'S. Iron',
      'HB%',
      'Folate Acid',
      'HB% Electrophoresis',
    ],
    keywords: 'anemia iron ferritin hb folate electrophoresis রক্তশূন্যতা থ্যালাসেমিয়া',
  },
  {
    sl: 23,
    diseaseBn: 'ব্রেস্টে কোন প্রকার সমস্যার জন্য পরীক্ষা',
    diseaseEn: 'Breast Problem Investigation',
    testsSummary: 'USG of Breast, FNAC',
    testsList: ['USG of Breast', 'FNAC'],
    keywords: 'breast lump problem usg fnac স্তন ব্রেস্ট',
  },
  {
    sl: 24,
    diseaseBn: 'হার্টের অসুখ জানার জন্য পরীক্ষা',
    diseaseEn: 'Heart / Cardiac Investigation',
    testsSummary: 'ECG, CXR, Lipid Profile, ECHO-3D/M-Mode, Troponin I, CKMB',
    testsList: ['ECG', 'CXR', 'Lipid Profile', 'ECHO-3D/M-Mode', 'Troponin I', 'CKMB'],
    keywords: 'heart cardiac chest pain ecg cxr lipid profile echo troponin ckmb হৃদরোগ হার্ট',
  },
  {
    sl: 25,
    diseaseBn: 'তিন মাসের গড় ডায়াবেটিক পরীক্ষা',
    diseaseEn: '3-Month Average Diabetes Test',
    testsSummary: 'HbA1c',
    testsList: ['HbA1c'],
    keywords: 'diabetes 3 month average hba1c ডায়াবেটিস গড়',
  },
];

export const POSTER_CONTACT_INFO = {
  phone: '০২-৪২১৪-৪৪৪৬',
  mobile: '০১৯৫৯-৯০২৬০৯-১০, ০১৭৭৬-৫০০৮৮৮',
  email: 'lbdiagonostic@yahoo.com',
  web: 'www.lbhospital.com',
};
