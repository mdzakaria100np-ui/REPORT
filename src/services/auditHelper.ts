import { doc, setDoc, serverTimestamp, db, handleFirestoreError, OperationType } from '../lib/supabaseCompat';
import { AuditActionType, BLUEPRINT_LIMITS } from '../types/hospital';
import { generateRecordId, getDhakaDateString, getDhakaTimeString, clampStr } from '../utils/timezone';

export async function recordAuditLog(params: {
  actorUid: string;
  username: string;
  actionType: AuditActionType;
  moduleName: string;
  recordId: string;
  previousValue: unknown;
  newValue: unknown;
}): Promise<void> {
  const logId = generateRecordId('AUD');
  const serialize = (val: unknown) => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'string') return clampStr(val, BLUEPRINT_LIMITS.AUDIT_VALUE_MAX);
    try {
      return clampStr(JSON.stringify(val), BLUEPRINT_LIMITS.AUDIT_VALUE_MAX);
    } catch {
      return String(val).slice(0, BLUEPRINT_LIMITS.AUDIT_VALUE_MAX);
    }
  };

  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      logId,
      actorUid: params.actorUid,
      username: clampStr(params.username || 'System', 120),
      actionType: params.actionType,
      moduleName: clampStr(params.moduleName, 80),
      recordId: clampStr(params.recordId, 128),
      previousValue: serialize(params.previousValue),
      newValue: serialize(params.newValue),
      date: getDhakaDateString(),
      time: getDhakaTimeString(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `audit_logs/${logId}`);
  }
}
