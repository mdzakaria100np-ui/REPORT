import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(
  rawUrl &&
    rawAnonKey &&
    rawUrl.startsWith('http') &&
    !rawUrl.includes('placeholder')
);

// Use safe placeholder origin when env vars are missing so the Login UI renders cleanly
// with a helpful setup notice instead of crashing with a blank screen.
const clientUrl = isSupabaseConfigured ? rawUrl : 'https://unconfigured.supabase.co';
const clientKey = isSupabaseConfigured ? rawAnonKey : 'unconfigured-anon-key';

export const supabase: SupabaseClient = createClient(clientUrl, clientKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface DbErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
}

export function handleSupabaseError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message: unknown }).message)
      : String(error);
  const info: DbErrorInfo = { error: message, operationType, path };
  console.error('Supabase Error:', JSON.stringify(info));
  throw new Error(message || JSON.stringify(info));
}

function ensureConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase এখনো কনফিগার করা হয়নি। Netlify বা .env ফাইলে VITE_SUPABASE_URL এবং VITE_SUPABASE_ANON_KEY যুক্ত করুন।'
    );
  }
}

export interface SbRow {
  id: string;
  data: Record<string, unknown>;
  is_deleted?: boolean;
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

function hydrateRow<T>(row: SbRow): T {
  const data = (row.data || {}) as Record<string, unknown>;
  return {
    ...data,
    docId: row.id,
    isDeleted: typeof row.is_deleted === 'boolean' ? row.is_deleted : Boolean(data.isDeleted),
    createdAt: row.created_at ?? data.createdAt,
    updatedAt: row.updated_at ?? data.updatedAt,
  } as T;
}

export async function sbGetDoc<T = Record<string, unknown>>(
  table: string,
  id: string
): Promise<T | null> {
  ensureConfigured();
  const { data, error } = await supabase
    .from(table)
    .select('id, data, is_deleted, created_by, updated_by, created_at, updated_at')
    .eq('id', id)
    .maybeSingle();

  if (error) handleSupabaseError(error, OperationType.GET, `${table}/${id}`);
  if (!data) return null;
  return hydrateRow<T>(data as SbRow);
}

export async function sbSetDoc(
  table: string,
  id: string,
  payload: Record<string, unknown>,
  actorUid?: string
): Promise<void> {
  ensureConfigured();
  const nowIso = new Date().toISOString();
  const cleanData = { ...payload };
  delete cleanData.createdAt;
  delete cleanData.updatedAt;
  delete cleanData.docId;

  const isDeleted = Boolean(cleanData.isDeleted);
  const createdBy = (cleanData.createdBy as string | undefined) || actorUid || null;
  const updatedBy = (cleanData.updatedBy as string | undefined) || actorUid || createdBy;

  const { error } = await supabase.from(table).upsert(
    {
      id,
      data: cleanData,
      is_deleted: isDeleted,
      created_by: createdBy,
      updated_by: updatedBy,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );

  if (error) handleSupabaseError(error, OperationType.WRITE, `${table}/${id}`);
}

export async function sbUpdateDoc(
  table: string,
  id: string,
  partial: Record<string, unknown>,
  actorUid?: string
): Promise<void> {
  ensureConfigured();
  const { data: existingRow, error: readErr } = await supabase
    .from(table)
    .select('id, data, is_deleted, created_by')
    .eq('id', id)
    .maybeSingle();

  if (readErr) handleSupabaseError(readErr, OperationType.GET, `${table}/${id}`);
  if (!existingRow) {
    throw new Error(`Record not found in ${table}: ${id}`);
  }

  const prevData = (existingRow.data || {}) as Record<string, unknown>;
  const cleanPartial = { ...partial };
  delete cleanPartial.createdAt;
  delete cleanPartial.updatedAt;
  delete cleanPartial.docId;

  const merged: Record<string, unknown> = { ...prevData, ...cleanPartial };
  const isDeleted =
    typeof cleanPartial.isDeleted === 'boolean'
      ? cleanPartial.isDeleted
      : Boolean(existingRow.is_deleted);
  const updatedBy = (cleanPartial.updatedBy as string | undefined) || actorUid || null;

  const { error: updErr } = await supabase
    .from(table)
    .update({
      data: merged,
      is_deleted: isDeleted,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (updErr) handleSupabaseError(updErr, OperationType.UPDATE, `${table}/${id}`);
}

const SB_PAGE_SIZE = 1000;

export async function sbListCollection<T>(
  table: string,
  maxDocs = 0,
  orderField: 'created_at' | 'updated_at' = 'created_at'
): Promise<T[]> {
  ensureConfigured();
  const unlimited = !maxDocs || maxDocs <= 0 || !Number.isFinite(maxDocs);
  const collected: SbRow[] = [];
  let offset = 0;

  while (true) {
    const batchSize = unlimited ? SB_PAGE_SIZE : Math.min(SB_PAGE_SIZE, maxDocs - collected.length);
    if (batchSize <= 0) break;

    const { data, error } = await supabase
      .from(table)
      .select('id, data, is_deleted, created_by, updated_by, created_at, updated_at')
      .order(orderField, { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) handleSupabaseError(error, OperationType.LIST, table);
    const rows = (data || []) as SbRow[];
    collected.push(...rows);
    if (rows.length < batchSize) break;
    offset += rows.length;
  }

  return collected.map((row) => hydrateRow<T>(row));
}

export async function sbListWhereJson<T>(
  table: string,
  jsonKey: string,
  value: string,
  maxDocs = 0
): Promise<T[]> {
  ensureConfigured();
  const unlimited = !maxDocs || maxDocs <= 0 || !Number.isFinite(maxDocs);
  const collected: SbRow[] = [];
  let offset = 0;

  while (true) {
    const batchSize = unlimited ? SB_PAGE_SIZE : Math.min(SB_PAGE_SIZE, maxDocs - collected.length);
    if (batchSize <= 0) break;

    const { data, error } = await supabase
      .from(table)
      .select('id, data, is_deleted, created_by, updated_by, created_at, updated_at')
      .filter(`data->>${jsonKey}`, 'eq', value)
      .range(offset, offset + batchSize - 1);

    if (error) handleSupabaseError(error, OperationType.LIST, `${table}?${jsonKey}=${value}`);
    const rows = (data || []) as SbRow[];
    collected.push(...rows);
    if (rows.length < batchSize) break;
    offset += rows.length;
  }

  return collected.map((row) => hydrateRow<T>(row));
}

export async function sbNextAppointmentSerial(
  dateStr: string,
  doctorId: string,
  serialType: 'Consultation' | 'ReportShow'
): Promise<number> {
  ensureConfigured();
  const { data, error } = await supabase.rpc('next_appointment_serial', {
    p_date: dateStr,
    p_doctor_id: doctorId,
    p_serial_type: serialType,
  });

  if (!error && typeof data === 'number' && data >= 1) {
    return data;
  }

  // Safe fallback if RPC isn't available yet
  const existing = await sbListWhereJson<{ doctorId?: string; serialType?: string; serialNumber?: number }>(
    'appointments',
    'date',
    dateStr,
    500
  );
  const maxSerial = existing.reduce((max, docData) => {
    if (docData.doctorId !== doctorId) return max;
    const docSerialType = docData.serialType === 'ReportShow' ? 'ReportShow' : 'Consultation';
    if (docSerialType !== serialType) return max;
    const s = Number(docData.serialNumber) || 0;
    return s > max ? s : max;
  }, 0);
  return maxSerial + 1;
}

/**
 * Provisions a new Supabase Auth Email/Password user using an isolated client
 * so the Super Admin session remains active.
 */
export async function provisionStaffEmailPasswordUser(
  email: string,
  password: string
): Promise<string> {
  ensureConfigured();
  const isolated = createClient(clientUrl, clientKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await isolated.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      emailRedirectTo: `${window.location.origin}/`,
    },
  });
  if (error) throw error;
  if (!data.user?.id) {
    throw new Error('Failed to create Supabase auth user.');
  }
  return data.user.id;
}

/**
 * Resends verification email for an unverified Email/Password account.
 */
export async function resendStaffVerificationEmail(
  email: string,
  _password: string
): Promise<void> {
  ensureConfigured();
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: {
      emailRedirectTo: `${window.location.origin}/`,
    },
  });
  if (error) throw error;
}
