import {
  handleSupabaseError,
  OperationType,
  sbGetDoc,
  sbListCollection,
  sbListWhereJson,
  sbSetDoc,
  sbUpdateDoc,
  supabase,
} from './supabase';

export { handleSupabaseError as handleFirestoreError, OperationType };
export const db = supabase;

export interface DocRef {
  kind: 'doc';
  col: string;
  id: string;
}

export interface CollectionRef {
  kind: 'collection';
  col: string;
}

export interface QueryConstraint {
  kind: 'where' | 'orderBy' | 'limit';
  field?: string;
  op?: string;
  value?: unknown;
  dir?: 'asc' | 'desc';
  limitCount?: number;
}

export interface QueryRef {
  kind: 'query';
  col: string;
  constraints: QueryConstraint[];
}

export type CompatDocData = Record<string, any>;

export interface DocSnap {
  id: string;
  exists: () => boolean;
  data: () => CompatDocData;
}

export interface QuerySnap {
  empty: boolean;
  docs: DocSnap[];
}

const SERVER_TS_SENTINEL = '__SUPABASE_SERVER_TS__';

export function serverTimestamp(): string {
  return SERVER_TS_SENTINEL;
}

export function doc(_db: unknown, col: string, id: string): DocRef {
  return { kind: 'doc', col, id };
}

export function collection(_db: unknown, col: string): CollectionRef {
  return { kind: 'collection', col };
}

export function where(field: string, op: string, value: unknown): QueryConstraint {
  return { kind: 'where', field, op, value };
}

export function orderBy(field: string, dir: 'asc' | 'desc' = 'desc'): QueryConstraint {
  return { kind: 'orderBy', field, dir };
}

export function limit(limitCount: number): QueryConstraint {
  return { kind: 'limit', limitCount };
}

export function query(colRef: CollectionRef, ...constraints: QueryConstraint[]): QueryRef {
  return { kind: 'query', col: colRef.col, constraints };
}

function stripSentinels(data: CompatDocData): CompatDocData {
  const out: CompatDocData = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === SERVER_TS_SENTINEL) continue;
    out[k] = v;
  }
  return out;
}

function makeDocSnap(id: string, record: CompatDocData | null): DocSnap {
  return {
    id,
    exists: () => record !== null,
    data: () => (record || {}) as CompatDocData,
  };
}

export async function getDoc(ref: DocRef): Promise<DocSnap> {
  const record = await sbGetDoc<CompatDocData>(ref.col, ref.id);
  return makeDocSnap(ref.id, record);
}

export async function setDoc(ref: DocRef, data: CompatDocData): Promise<void> {
  await sbSetDoc(ref.col, ref.id, stripSentinels(data));
}

export async function updateDoc(ref: DocRef, data: CompatDocData): Promise<void> {
  await sbUpdateDoc(ref.col, ref.id, stripSentinels(data));
}

export async function getDocs(q: QueryRef | CollectionRef): Promise<QuerySnap> {
  const col = q.col;
  const constraints = q.kind === 'query' ? q.constraints : [];
  const limitC = constraints.find((c) => c.kind === 'limit');
  const maxDocs = limitC?.limitCount ?? 300;
  const whereC = constraints.find((c) => c.kind === 'where' && c.op === '==');
  const orderC = constraints.find((c) => c.kind === 'orderBy');

  let rows: Record<string, unknown>[];
  if (whereC && whereC.field) {
    rows = await sbListWhereJson<Record<string, unknown>>(
      col,
      whereC.field,
      String(whereC.value ?? ''),
      maxDocs
    );
  } else {
    const orderCol = orderC?.field === 'updatedAt' ? 'updated_at' : 'created_at';
    rows = await sbListCollection<Record<string, unknown>>(col, maxDocs, orderCol);
  }

  const docs: DocSnap[] = rows.map((row) =>
    makeDocSnap(String(row.docId ?? row.id ?? ''), row)
  );
  return { empty: docs.length === 0, docs };
}

interface QueuedOp {
  type: 'set' | 'update';
  ref: DocRef;
  data: CompatDocData;
}

export interface CompatTx {
  get: (ref: DocRef) => Promise<DocSnap>;
  set: (ref: DocRef, data: CompatDocData) => void;
  update: (ref: DocRef, data: CompatDocData) => void;
}

export async function runTransaction<T>(
  _db: unknown,
  fn: (tx: CompatTx) => Promise<T>
): Promise<T> {
  const ops: QueuedOp[] = [];
  const tx: CompatTx = {
    get: (ref) => getDoc(ref),
    set: (ref, data) => {
      ops.push({ type: 'set', ref, data });
    },
    update: (ref, data) => {
      ops.push({ type: 'update', ref, data });
    },
  };
  const result = await fn(tx);
  for (const op of ops) {
    if (op.type === 'set') {
      await setDoc(op.ref, op.data);
    } else {
      await updateDoc(op.ref, op.data);
    }
  }
  return result;
}

export function writeBatch(_db: unknown) {
  const ops: QueuedOp[] = [];
  return {
    set(ref: DocRef, data: CompatDocData) {
      ops.push({ type: 'set', ref, data });
    },
    update(ref: DocRef, data: CompatDocData) {
      ops.push({ type: 'update', ref, data });
    },
    async commit() {
      for (const op of ops) {
        if (op.type === 'set') {
          await setDoc(op.ref, op.data);
        } else {
          await updateDoc(op.ref, op.data);
        }
      }
    },
  };
}
