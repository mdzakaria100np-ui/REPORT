import { DiagnosticTest } from '../types/hospital';

/**
 * Official LB Hospital & Diagnostic Center — Pathological Test Chart with Price List
 * & Hospital Admission / Bed / Cabin / OT Charges.
 * Approved by Noapara Clinic & Diagnostic Owners' Association.
 * Transcribed directly from IMG-20261028-WA0003_7978ce01.jpg.
 *
 * Any test edited in Firestore with the same testId automatically overrides
 * the built-in entry (including price updates, status toggles, or soft-deletes).
 */

const EFFECTIVE_DATE = '2026-10-28';

function makeTest(
  id: string,
  testName: string,
  category: DiagnosticTest['category'],
  standardPrice: number,
  notes = ''
): DiagnosticTest {
  return {
    testId: id,
    testName,
    category,
    standardPrice,
    discountAllowance: 0,
    effectiveDate: EFFECTIVE_DATE,
    status: 'Active',
    notes,
    isDeleted: false,
    createdBy: 'system',
    updatedBy: 'system',
  };
}

export const OFFICIAL_TEST_PRICES: DiagnosticTest[] = [
  // ===== Pathological / Lab Tests (S.No 01–80; duplicate 81 LFT merged with 23) =====
  makeTest('TST-LB-001', 'Hb%', 'Lab', 200),
  makeTest('TST-LB-002', 'ESR', 'Lab', 200),
  makeTest('TST-LB-003', 'CBC With Platelet Count', 'Lab', 400),
  makeTest('TST-LB-004', 'Peripheral Blood Film (PBF)', 'Lab', 800),
  makeTest('TST-LB-005', 'Malarial Parasite (MP)', 'Lab', 400),
  makeTest('TST-LB-006', 'Circulating Eosinophil Count (CE)', 'Lab', 300),
  makeTest('TST-LB-007', 'Blood Grouping & Rh Factor', 'Lab', 150),
  makeTest('TST-LB-008', 'Bleeding Time (BT) Clotting Time (CT)', 'Lab', 400),
  makeTest('TST-LB-009', 'Prothrombin Time', 'Lab', 1500),
  makeTest('TST-LB-010', 'Fasting Blood Sugar (FBS)', 'Lab', 150),
  makeTest('TST-LB-011', 'PPBS (2 Hrs. After Breakfast)', 'Lab', 150),
  makeTest('TST-LB-012', '(RBS) Random Blood Sugar With CUS', 'Lab', 200),
  makeTest('TST-LB-013', 'Blood Sugar 2 Hr. After 75 Gm Glucose', 'Lab', 150),
  makeTest('TST-LB-014', 'OGTT (3 Sample)', 'Lab', 450),
  makeTest('TST-LB-015', 'Serum Urea', 'Lab', 600),
  makeTest('TST-LB-016', 'Serum Creatinine', 'Lab', 400),
  makeTest('TST-LB-017', 'Serum Uric Acid', 'Lab', 600),
  makeTest('TST-LB-018', 'Lipid Profile', 'Lab', 1200),
  makeTest('TST-LB-019', 'Serum Cholesterol (Total)', 'Lab', 400),
  makeTest('TST-LB-020', 'S. TG', 'Lab', 400),
  makeTest('TST-LB-021', 'Serum HDL Cholesterol', 'Lab', 400),
  makeTest('TST-LB-022', 'Serum LDL Cholesterol', 'Lab', 400),
  makeTest('TST-LB-023', 'LFT (Liver Function Test)', 'Lab', 1200),
  makeTest('TST-LB-024', 'Serum Bilirubin (Total)', 'Lab', 400),
  makeTest('TST-LB-025', 'SGOT (AST)', 'Lab', 500),
  makeTest('TST-LB-026', 'SGPT (ALT)', 'Lab', 500),
  makeTest('TST-LB-027', 'Serum Alkaline Phosphatase', 'Lab', 600),
  makeTest('TST-LB-028', 'S. Total Protein', 'Lab', 800),
  makeTest('TST-LB-029', 'Serum Albumin', 'Lab', 600),
  makeTest('TST-LB-030', 'Serum Amylase', 'Lab', 1200),
  makeTest('TST-LB-031', 'Serum Calcium', 'Lab', 800),
  makeTest('TST-LB-032', 'Serum Electrolytes', 'Lab', 1000),
  makeTest('TST-LB-033', 'HbA1C', 'Lab', 1200),
  makeTest('TST-LB-034', 'ASO Titer', 'Lab', 500),
  makeTest('TST-LB-035', 'RA/RF Test', 'Lab', 500),
  makeTest('TST-LB-036', 'CRP (ICT)', 'Lab', 600),
  makeTest('TST-LB-037', 'Febrile Antigen', 'Lab', 1200),
  makeTest('TST-LB-038', 'VDRL', 'Lab', 500),
  makeTest('TST-LB-039', 'TPHA', 'Lab', 600),
  makeTest('TST-LB-040', 'Widal Test', 'Lab', 500),
  makeTest('TST-LB-041', 'HBsAg (ICT)', 'Lab', 450),
  makeTest('TST-LB-042', 'HBsAg (ELISA)', 'Lab', 1200),
  makeTest('TST-LB-043', 'HBeAg', 'Lab', 500),
  makeTest('TST-LB-044', 'Mantoux Test (MT)', 'Lab', 600),
  makeTest('TST-LB-045', 'Urine Pregnancy Test', 'Lab', 200),
  makeTest('TST-LB-046', 'Thyroid Function Test (T3, T4, TSH)', 'Lab', 2000),
  makeTest('TST-LB-047', 'Urine For R/E, M/E', 'Lab', 200),
  makeTest('TST-LB-048', 'Urine For Sugar', 'Lab', 150),
  makeTest('TST-LB-049', 'ICT For Malaria', 'Lab', 600),
  makeTest('TST-LB-050', 'T3', 'Lab', 1000),
  makeTest('TST-LB-051', 'T4', 'Lab', 1000),
  makeTest('TST-LB-052', 'TSH (ELISA Method)', 'Lab', 800),
  makeTest('TST-LB-053', 'CRP (Quantitative)', 'Lab', 1200),
  makeTest('TST-LB-054', '(RBS) Random Blood Sugar', 'Lab', 150),
  makeTest('TST-LB-055', 'TROPONIN-I (ICT)', 'Lab', 600),
  makeTest('TST-LB-056', 'BT & CT', 'Lab', 400),
  makeTest('TST-LB-057', 'Serum Lipase', 'Lab', 1500),
  makeTest('TST-LB-058', 'Anti HCV (ICT)', 'Lab', 600),
  makeTest('TST-LB-059', 'IgE Level', 'Lab', 1200),
  makeTest('TST-LB-060', 'Vacuum', 'Lab', 50),
  makeTest('TST-LB-061', 'CRP LEVEL', 'Lab', 1200),
  makeTest('TST-LB-062', 'CHIKUNGUNYA IgM IgG', 'Lab', 1000),
  makeTest('TST-LB-063', 'Dengue NS1', 'Lab', 300),
  makeTest('TST-LB-064', 'ANTI HIV', 'Lab', 600),
  makeTest('TST-LB-065', 'Fasting Lipid Profile', 'Lab', 1200),
  makeTest('TST-LB-066', 'Anti CCP Antibody', 'Lab', 2000),
  makeTest('TST-LB-067', 'Serum Bilirubin (Direct)', 'Lab', 500),
  makeTest('TST-LB-068', 'Serum Bilirubin (Indirect)', 'Lab', 500),
  makeTest('TST-LB-069', 'Dengue IgM IgG', 'Lab', 300),
  makeTest('TST-LB-070', 'Prolactin', 'Lab', 1500),
  makeTest('TST-LB-071', 'Triple Antigen', 'Lab', 1200),
  makeTest('TST-LB-072', 'ICT For Syphilis', 'Lab', 700),
  makeTest('TST-LB-073', 'Troponin I (Quantitative)', 'Lab', 1200),
  makeTest('TST-LB-074', 'FT4', 'Lab', 1000),
  makeTest('TST-LB-075', 'Stool OBT', 'Lab', 600),
  makeTest('TST-LB-076', 'Stool R/M/E', 'Lab', 400),
  makeTest('TST-LB-077', 'Stool R/S', 'Lab', 300),
  makeTest('TST-LB-078', 'Skin Scraping For Fungus', 'Lab', 1200),
  makeTest('TST-LB-079', 'H. Pylori', 'Lab', 1200),
  makeTest('TST-LB-080', 'Phosphate', 'Lab', 1200),

  // ===== Ultrasound (S.No 82–99) =====
  makeTest('TST-LB-082', 'USG Of Whole Abdomen', 'Ultrasound', 800),
  makeTest('TST-LB-083', 'USG Of HBS (Hepatobiliary System)', 'Ultrasound', 800),
  makeTest('TST-LB-084', 'USG Of MCC WITH PVR', 'Ultrasound', 1200),
  makeTest('TST-LB-085', 'USG Of Lower Abdomen (F)', 'Ultrasound', 800),
  makeTest('TST-LB-086', 'USG Of K.U.B (Male)', 'Ultrasound', 1000),
  makeTest('TST-LB-087', 'USG Of KUB (Female)', 'Ultrasound', 1000),
  makeTest('TST-LB-088', 'USG Of KUB With MCC And PVR', 'Ultrasound', 1200),
  makeTest('TST-LB-089', 'USG Of Pregnancy Profile', 'Ultrasound', 700),
  makeTest('TST-LB-090', 'USG Of Chest', 'Ultrasound', 1800),
  makeTest('TST-LB-091', 'USG Of Thyroid Gland', 'Ultrasound', 1800),
  makeTest('TST-LB-092', 'USG Of Pelvic Organ', 'Ultrasound', 800),
  makeTest('TST-LB-093', 'USG Of Both Breast', 'Ultrasound', 2000),
  makeTest('TST-LB-094', 'USG Of Both Testis / Scrotum', 'Ultrasound', 1200),
  makeTest('TST-LB-095', 'USG Of TVS', 'Ultrasound', 2000),
  makeTest('TST-LB-096', 'USG Of Swelling', 'Ultrasound', 1500),
  makeTest('TST-LB-097', 'USG Of Uterus & Adnexae', 'Ultrasound', 700),
  makeTest('TST-LB-098', 'USG Of Inguinal Region', 'Ultrasound', 1200),
  makeTest('TST-LB-099', 'USG Of LT/RT Breast', 'Ultrasound', 1500),

  // ===== ECG (S.No 100–101) =====
  makeTest('TST-LB-100', 'ECG (12 Channel)', 'ECG', 400),
  makeTest('TST-LB-101', 'ECG (3 Channel)', 'ECG', 300),

  // ===== Echocardiography (S.No 102–103) =====
  makeTest('TST-LB-102', 'Echocardiography (4D Color Doppler)', 'Echo', 2500),
  makeTest('TST-LB-103', 'Echocardiography 2D', 'Echo', 1800),

  // ===== Digital X-Ray (S.No 106–150; duplicate 138 merged with 137) =====
  makeTest('TST-LB-106', 'Digital X-Ray PNS O/M View', 'X-Ray', 800),
  makeTest('TST-LB-107', 'Digital X-Ray Skull B/V', 'X-Ray', 800),
  makeTest('TST-LB-108', 'Digital X-Ray Chest P/A View (CXR)', 'X-Ray', 800),
  makeTest('TST-LB-109', 'Digital X-Ray Chest A/P View', 'X-Ray', 800),
  makeTest('TST-LB-110', 'Digital X-Ray Chest P/A View With Oblique View', 'X-Ray', 800),
  makeTest('TST-LB-111', 'Digital X-Ray K.U.B', 'X-Ray', 800),
  makeTest('TST-LB-112', 'Digital X-Ray Cervical Spine B/V', 'X-Ray', 800),
  makeTest('TST-LB-113', 'Digital X-Ray Dorso-Lumbar Spine (B/V)', 'X-Ray', 800),
  makeTest('TST-LB-114', 'Digital X-Ray L/S Spine B/V', 'X-Ray', 800),
  makeTest('TST-LB-115', 'Digital X-Ray Pelvis With Both Hip Joints A/P View', 'X-Ray', 800),
  makeTest('TST-LB-116', 'Digital X-Ray Pelvis A/P View', 'X-Ray', 800),
  makeTest('TST-LB-117', 'Digital X-Ray Pelvis Both S.I Joints A/P', 'X-Ray', 800),
  makeTest('TST-LB-118', 'Digital X-Ray Right/Left Leg B/V', 'X-Ray', 600),
  makeTest('TST-LB-119', 'Digital X-Ray Right/Left Femur (B/V)', 'X-Ray', 600),
  makeTest('TST-LB-120', 'Digital X-Ray Right/Left Thigh Hip (B/V)', 'X-Ray', 800),
  makeTest('TST-LB-121', 'Digital X-Ray Right/Left Knee Joint B/V', 'X-Ray', 600),
  makeTest('TST-LB-122', 'Digital X-Ray Right/Left Ankle Joint B/V', 'X-Ray', 600),
  makeTest('TST-LB-123', 'Digital X-Ray Right/Left Wrist Joint B/V', 'X-Ray', 600),
  makeTest('TST-LB-124', 'Digital X-Ray Right/Left Elbow Joint B/V', 'X-Ray', 600),
  makeTest('TST-LB-125', 'Digital X-Ray Right/Left Shoulder Joint (B/V)', 'X-Ray', 800),
  makeTest('TST-LB-126', 'Digital X-Ray Right/Left Hand (B/V)', 'X-Ray', 600),
  makeTest('TST-LB-127', 'Digital X-Ray Right/Left Forearm B/V', 'X-Ray', 600),
  makeTest('TST-LB-128', 'Digital X-Ray Right/Left Arm B/V', 'X-Ray', 600),
  makeTest('TST-LB-129', 'Digital X-Ray Abdomen E/P', 'X-Ray', 800),
  makeTest('TST-LB-130', 'Digital X-Ray Both Hip Joint B/V', 'X-Ray', 800),
  makeTest('TST-LB-131', 'Digital X-Ray Nasal Bone Lateral View', 'X-Ray', 800),
  makeTest('TST-LB-132', 'Digital X-Ray L/S Spine Both Oblique View', 'X-Ray', 800),
  makeTest('TST-LB-133', 'Digital X-Ray Left Radius Ulna', 'X-Ray', 800),
  makeTest('TST-LB-134', 'Digital X-Ray Right Radius Ulna', 'X-Ray', 800),
  makeTest('TST-LB-135', 'Digital X-Ray Lt Clavicle B/V', 'X-Ray', 800),
  makeTest('TST-LB-136', 'Digital X-Ray Rt Clavicle B/V', 'X-Ray', 800),
  makeTest('TST-LB-137', 'Digital X-Ray Right/Left Foot B/V', 'X-Ray', 600),
  makeTest('TST-LB-139', 'Digital X-Ray Mastoid B/V', 'X-Ray', 800),
  makeTest('TST-LB-140', 'Digital X-Ray Soft Tissue Neck', 'X-Ray', 800),
  makeTest('TST-LB-141', 'Digital X-Ray Thoracic SP B/V', 'X-Ray', 800),
  makeTest('TST-LB-142', 'Digital X-Ray Chest Lateral View', 'X-Ray', 800),
  makeTest('TST-LB-143', 'Digital X-Ray KUB Region', 'X-Ray', 800),
  makeTest('TST-LB-144', 'Digital X-Ray Cervical Spine B/V 1 Film', 'X-Ray', 800),
  makeTest('TST-LB-145', 'Digital X-Ray L/S A/P', 'X-Ray', 800),
  makeTest('TST-LB-146', 'Digital X-Ray Nasopharynx Lateral View', 'X-Ray', 800),
  makeTest('TST-LB-147', 'Digital X-Ray Knee-Right/Left (A/P)', 'X-Ray', 600),
  makeTest('TST-LB-148', 'Digital X-Ray Chest P/A 100%', 'X-Ray', 800),
  makeTest('TST-LB-149', 'X-Ray Pelvis With Hip Joint (100%)', 'X-Ray', 800),
  makeTest('TST-LB-150', 'X-Ray Of Bony Thorax', 'X-Ray', 800),

  // ===== L.B. Hospital Admission, Bed, Cabin, Round & OT Charges (01–09) =====
  makeTest('TST-LB-H01', 'ভর্তি ফি', 'Hospital', 200, 'L.B. হাসপাতাল ভর্তি ফি'),
  makeTest('TST-LB-H02', 'সাধারণ (বেড + সার্ভিস চার্জ)', 'Hospital', 500, 'প্রতিদিন'),
  makeTest('TST-LB-H03', 'কেবিন (নন এসি)', 'Hospital', 1000, 'প্রতিদিন'),
  makeTest('TST-LB-H04', 'কেবিন (এসি)', 'Hospital', 2000, 'প্রতিদিন'),
  makeTest('TST-LB-H05', 'কেবিন (সার্ভিস চার্জ)', 'Hospital', 300, 'সার্ভিস চার্জ'),
  makeTest('TST-LB-H06', 'সাধারণ বেড (সার্ভিস চার্জ)', 'Hospital', 200, 'সার্ভিস চার্জ'),
  makeTest('TST-LB-H07', 'মেডিকেল অফিসার রাউন্ড', 'Hospital', 300, 'প্রতি রাউন্ড'),
  makeTest(
    'TST-LB-H08',
    'ওটি চার্জ (GA বাদে) ১ম ঘণ্টা',
    'Hospital',
    1500,
    '১ম ঘণ্টা ১৫০০/- টাকা, পরে প্রতি ঘণ্টা ১০০০ টাকা'
  ),
  makeTest(
    'TST-LB-H09',
    'ওটি চার্জ (GA সহ) ১ম ঘণ্টা',
    'Hospital',
    2000,
    '১ম ঘণ্টা ২০০০/- টাকা, পরে প্রতি ঘণ্টা ১০০০ টাকা'
  ),
];

/**
 * Merges Firestore test records with the official 155-item LB Hospital rate chart.
 * Any Firestore record sharing the same testId overrides the built-in entry
 * (including price updates, status toggles, or soft-deletes).
 */
export function mergeOfficialTests(remoteTests: DiagnosticTest[]): DiagnosticTest[] {
  const remoteMap = new Map<string, DiagnosticTest>();
  for (const item of remoteTests) {
    remoteMap.set(item.testId, item);
  }

  const officialIds = new Set(OFFICIAL_TEST_PRICES.map((t) => t.testId));
  const merged: DiagnosticTest[] = [];

  // Show any custom-added Firestore tests first
  for (const item of remoteTests) {
    if (!officialIds.has(item.testId) && !item.isDeleted) {
      merged.push(item);
    }
  }

  // Then all official poster items (with Firestore overrides applied if present)
  for (const builtin of OFFICIAL_TEST_PRICES) {
    const override = remoteMap.get(builtin.testId);
    if (override) {
      if (!override.isDeleted) merged.push(override);
    } else {
      merged.push(builtin);
    }
  }

  return merged;
}
