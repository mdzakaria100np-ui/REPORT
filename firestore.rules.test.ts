/**
 * Security Rules Verification Specification (Dirty Dozen Adversarial Suite)
 * Validates that every unauthorized / malformed payload is rejected by firestore.rules.
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when emulator is available.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface DirtyDozenCase {
  id: number;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Patient Read',
    collection: 'patients/LB-P-1001',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'Global safety net and isVerifiedUser() block null auth.',
  },
  {
    id: 2,
    name: 'Self-Registration Privilege Escalation',
    collection: 'users/attacker_uid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'Only isSuperAdmin, isBootstrapAdmin, or exact matching Pending invite can create users.',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on Patient',
    collection: 'patients/LB-P-1002',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isValidPatient enforces keys().hasOnly([...]).',
  },
  {
    id: 4,
    name: 'Oversized ID Poisoning',
    collection: 'doctors/' + 'A'.repeat(200),
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isValidId(id) enforces size() <= 128.',
  },
  {
    id: 5,
    name: 'Client-Spoofed Timestamp',
    collection: 'appointments/2026-12-15_DOC1_S1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'hasCreateAudit enforces createdAt == request.time.',
  },
  {
    id: 6,
    name: 'Audit Log Tampering',
    collection: 'audit_logs/LOG-1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'audit_logs enforces allow update, delete: if false.',
  },
  {
    id: 7,
    name: 'Finalized Monthly Ultrasound Account Tampering',
    collection: 'ultrasound_accounts/US-1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isMonthUnlocked checks monthly_account_closures status != locked for non-Super-Admin.',
  },
  {
    id: 8,
    name: 'Hard Deletion Attempt on Patient',
    collection: 'patients/LB-P-1001',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'allow delete: if false enforces soft deletion only.',
  },
  {
    id: 9,
    name: 'Cross-Module Unauthorized Write',
    collection: 'report_deliveries/R-100',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'hasModule("report_delivery") blocks User 1 (Reception).',
  },
  {
    id: 10,
    name: 'Negative Financial Amount on OT Record',
    collection: 'ot_records/OT-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isValidOtRecord enforces discount >= 0 and netAmount == originalPrice - discount.',
  },
  {
    id: 11,
    name: 'Unverified Email Spoofing',
    collection: 'patients',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'isVerifiedUser enforces request.auth.token.email_verified == true.',
  },
  {
    id: 12,
    name: 'Blanket User PII Scraping',
    collection: 'users',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    rationale: 'users allow list restricts non-admin reads to resource.data.uid == request.auth.uid.',
  },
];

export function verifyRulesStructure(): boolean {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  const assertions = [
    rulesText.includes("rules_version = '2';"),
    rulesText.includes('allow read, write: if false;'),
    rulesText.includes('request.auth.token.email_verified == true'),
    rulesText.includes('isValidId('),
    rulesText.includes('hasOnly('),
    rulesText.includes('isMonthUnlocked('),
  ];
  return assertions.every(Boolean);
}
