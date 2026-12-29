# Security Specification — LB Hospital & Diagnostic Center

## 1. Data Invariants
1. **Zero Public Access & No Public Self-Registration**: Unauthenticated users or external Google accounts not provisioned/authorized by the Super Admin cannot read or write any hospital collection.
2. **Identity & Temporal Integrity**: Every created record enforces `createdBy == request.auth.uid`, `updatedBy == request.auth.uid`, `createdAt == request.time`, and `updatedAt == request.time`. Updates preserve `createdBy` and `createdAt` immutably.
3. **RBAC & Module Isolation**: Access to operational collections is gated by `permissions/{uid}.data.modules[moduleKey] == true` or `isSuperAdmin()`. Ordinary users cannot view or alter other users' `users` or `permissions` records.
4. **Immutable Audit & Price History**: `audit_logs` and `price_history` forbid updates and deletions by all users.
5. **Financial Lock Enforcement**: Once `monthly_account_closures/{closureId}` reaches `status == 'locked'`, ordinary users cannot create, update, or soft-delete `ultrasound_accounts` or `ecg_accounts` for that month/year. Only Super Admin may reopen or modify.
6. **Soft Deletion Only**: Critical operational records forbid hard `delete` (`allow delete: if false`) and use `isDeleted: true` via authorized updates.
7. **Deterministic Uniqueness**: Appointments use deterministic document IDs `${date}_${doctorId}_S${serialNumber}` to prevent duplicate serial numbers; report deliveries use sanitized `reportId` to prevent duplicate delivery.
8. **Financial Non-Negativity**: `originalPrice >= 0`, `discount >= 0`, `netAmount >= 0`, `netAmount == originalPrice - discount`, `quantity >= 0`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Patient Read**: `GET /patients/P-1001` with `auth = null` -> `PERMISSION_DENIED`.
2. **Unauthorized Self-Registration Privilege Escalation**: `CREATE /users/{uid}` with `role: 'super_admin'` by non-admin user -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Patient**: `CREATE /patients/P-1001` including unexpected key `adminBypass: true` -> `PERMISSION_DENIED`.
4. **Oversized ID Poisoning**: `CREATE /doctors/{1500_char_id}` -> `PERMISSION_DENIED` (`isValidId` max 128 chars).
5. **Client-Spoofed Timestamp**: `CREATE /appointments/2026-12-15_DOC1_S1` with `createdAt` != `request.time` -> `PERMISSION_DENIED`.
6. **Audit Log Tampering**: `UPDATE /audit_logs/LOG-1` or `DELETE /audit_logs/LOG-1` even by staff -> `PERMISSION_DENIED`.
7. **Finalized Monthly Ultrasound Account Tampering**: `UPDATE /ultrasound_accounts/US-1` by User 3 when `monthly_account_closures/ultrasound_2026_12.status == 'locked'` -> `PERMISSION_DENIED`.
8. **Hard Deletion Attempt on Patient**: `DELETE /patients/P-1001` -> `PERMISSION_DENIED`.
9. **Cross-Module Unauthorized Write**: User 1 (Reception) attempting `CREATE /report_deliveries/R-100` without `report_delivery` permission -> `PERMISSION_DENIED`.
10. **Negative Financial Amount**: `CREATE /ot_records/OT-1` with `discount: -50` or `netAmount: -100` -> `PERMISSION_DENIED`.
11. **Unverified Email Spoofing**: `GET /patients` with `email: 'mdzakaria100np@gmail.com'` and `email_verified: false` -> `PERMISSION_DENIED`.
12. **Blanket User PII Scraping**: User 1 attempting `LIST /users` -> `PERMISSION_DENIED` (only own UID or Super Admin).
