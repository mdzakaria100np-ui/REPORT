import {
  collection,
  db,
  doc,
  getDoc,
  getDocs,
  handleFirestoreError,
  limit,
  OperationType,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from '../lib/supabaseCompat';
import { sbNextAppointmentSerial } from '../lib/supabase';
import {
  Appointment,
  AuditActionType,
  BLUEPRINT_LIMITS,
  DailyModalityAccount,
  DailyNotice,
  DiagnosticTest,
  Doctor,
  getReportCategoryLabel,
  HospitalSettings,
  MarketingPerson,
  MonthlyAccountClosure,
  OtRecord,
  Patient,
  PhoneCall,
  PriceHistory,
  Referral,
  ReportCategory,
  ReportDelivery,
  ReportEntry,
  RpRecord,
  StaffMember,
} from '../types/hospital';
import {
  clampStr,
  formatDisplayDate,
  generateRecordId,
  getClosureDocId,
  getDhakaDateString,
  roundMoney,
  sanitizeId,
} from '../utils/timezone';
import { recordAuditLog } from './auditHelper';

export interface ActorContext {
  uid: string;
  username: string;
}

/**
 * Generic bounded collection fetch with soft-delete awareness.
 */
export async function fetchCollectionRecords<T>(
  collectionName: string,
  maxDocs = 0,
  orderField = 'createdAt'
): Promise<T[]> {
  try {
    const q =
      maxDocs > 0
        ? query(collection(db, collectionName), orderBy(orderField, 'desc'), limit(maxDocs))
        : query(collection(db, collectionName), orderBy(orderField, 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ ...(d.data() as T), docId: d.id }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
  }
}

export async function fetchDoctorById(doctorId: string): Promise<Doctor | null> {
  try {
    const snap = await getDoc(doc(db, 'doctors', doctorId));
    return snap.exists() ? (snap.data() as Doctor) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `doctors/${doctorId}`);
  }
}

export async function saveDoctor(
  actor: ActorContext,
  data: Omit<Doctor, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: Doctor | null
): Promise<void> {
  const doctorId = sanitizeId(data.doctorId);
  const path = `doctors/${doctorId}`;
  const payload = {
    doctorId,
    name: clampStr(data.name, BLUEPRINT_LIMITS.NAME_MAX),
    specialty: clampStr(data.specialty, 120),
    degree: clampStr(data.degree, 160),
    designation: clampStr(data.designation, 120),
    mobile: clampStr(data.mobile, BLUEPRINT_LIMITS.MOBILE_MAX),
    chamberDays: data.chamberDays.slice(0, 7),
    extraChamberDates: Array.from(
      new Set((data.extraChamberDates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
    )
      .sort()
      .slice(0, 120),
    unavailableDates: Array.from(
      new Set((data.unavailableDates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)))
    )
      .sort()
      .slice(0, 120),
    chamberStartTime: clampStr(data.chamberStartTime, 20),
    chamberEndTime: clampStr(data.chamberEndTime, 20),
    appointmentFee: roundMoney(Math.max(0, Number(data.appointmentFee) || 0)),
    status: data.status,
    notes: clampStr(data.notes, BLUEPRINT_LIMITS.NOTES_MAX),
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const docRef = doc(db, 'doctors', doctorId);
    let existsInDb = false;
    if (isEdit) {
      const snap = await getDoc(docRef);
      existsInDb = snap.exists();
    }

    if (isEdit && existsInDb) {
      await updateDoc(docRef, payload);
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Edit',
        moduleName: 'doctors',
        recordId: doctorId,
        previousValue: previous ?? null,
        newValue: payload,
      });
    } else {
      await setDoc(docRef, {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: isEdit ? 'Edit' : 'Create',
        moduleName: 'doctors',
        recordId: doctorId,
        previousValue: isEdit ? (previous ?? null) : null,
        newValue: payload,
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveStaffMember(
  actor: ActorContext,
  data: Omit<StaffMember, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: StaffMember | null
): Promise<void> {
  const staffId = sanitizeId(data.staffId);
  const path = `staff/${staffId}`;
  const payload = {
    staffId,
    staffNumber: Math.max(1, Math.trunc(Number(data.staffNumber) || 1)),
    name: clampStr(data.name, BLUEPRINT_LIMITS.NAME_MAX),
    mobile: clampStr(data.mobile, BLUEPRINT_LIMITS.MOBILE_MAX),
    address: clampStr(data.address, BLUEPRINT_LIMITS.ADDRESS_MAX),
    designation: clampStr(data.designation, 120),
    joiningDate: clampStr(data.joiningDate, 20),
    status: data.status,
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'staff', staffId), payload);
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Edit',
        moduleName: 'staff',
        recordId: staffId,
        previousValue: previous ?? null,
        newValue: payload,
      });
    } else {
      await setDoc(doc(db, 'staff', staffId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Create',
        moduleName: 'staff',
        recordId: staffId,
        previousValue: null,
        newValue: payload,
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveMarketingPerson(
  actor: ActorContext,
  data: Omit<MarketingPerson, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: MarketingPerson | null
): Promise<void> {
  const marketingId = sanitizeId(data.marketingId);
  const path = `marketing_persons/${marketingId}`;
  const payload = {
    marketingId,
    name: clampStr(data.name, BLUEPRINT_LIMITS.NAME_MAX),
    mobile: clampStr(data.mobile, BLUEPRINT_LIMITS.MOBILE_MAX),
    address: clampStr(data.address, BLUEPRINT_LIMITS.ADDRESS_MAX),
    joiningDate: clampStr(data.joiningDate, 20),
    status: data.status,
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      await updateDoc(doc(db, 'marketing_persons', marketingId), payload);
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Edit',
        moduleName: 'marketing_persons',
        recordId: marketingId,
        previousValue: previous ?? null,
        newValue: payload,
      });
    } else {
      await setDoc(doc(db, 'marketing_persons', marketingId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Create',
        moduleName: 'marketing_persons',
        recordId: marketingId,
        previousValue: null,
        newValue: payload,
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function savePatient(
  actor: ActorContext,
  data: Omit<Patient, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: Patient | null,
  allowDateEdit = false
): Promise<Patient> {
  const patientId = sanitizeId(data.patientId || generateRecordId('LB-P'));
  const path = `patients/${patientId}`;
  const payload = {
    patientId,
    name: clampStr(data.name, BLUEPRINT_LIMITS.NAME_MAX),
    age: clampStr(data.age, 20),
    gender: data.gender,
    mobile: clampStr(data.mobile, BLUEPRINT_LIMITS.MOBILE_MAX),
    address: clampStr(data.address, BLUEPRINT_LIMITS.ADDRESS_MAX),
    registrationDate: clampStr(data.registrationDate || getDhakaDateString(), 20),
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      const updatePayload: Record<string, unknown> = {
        name: payload.name,
        age: payload.age,
        gender: payload.gender,
        mobile: payload.mobile,
        address: payload.address,
        isDeleted: false,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };
      if (allowDateEdit && payload.registrationDate) {
        updatePayload.registrationDate = payload.registrationDate;
      }
      await updateDoc(doc(db, 'patients', patientId), updatePayload);
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Edit',
        moduleName: 'patients',
        recordId: patientId,
        previousValue: previous ?? null,
        newValue: payload,
      });
    } else {
      await setDoc(doc(db, 'patients', patientId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Create',
        moduleName: 'patients',
        recordId: patientId,
        previousValue: null,
        newValue: payload,
      });
    }
    return { ...payload, createdBy: actor.uid, updatedBy: actor.uid } as Patient;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

/**
 * Transaction-safe appointment creation with duplicate serial prevention per doctor & date.
 */
export async function createAppointmentSafe(
  actor: ActorContext,
  data: Omit<Appointment, 'docId' | 'appointmentId' | 'serialNumber' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'> & {
    requestedSerial?: number;
  }
): Promise<Appointment> {
  const dateStr = clampStr(data.date, 10);
  const doctorId = sanitizeId(data.doctorId);

  try {
    const serialType = data.serialType === 'ReportShow' ? 'ReportShow' : 'Consultation';
    const docPrefix = serialType === 'ReportShow' ? 'R' : 'S';
    const maxAttempts = data.requestedSerial && data.requestedSerial > 0 ? 1 : 5;
    let lastError: unknown = null;
    let result: Appointment | null = null;
    let finalDocId = '';
    let finalSerialNumber = 1;
    const appointmentId = generateRecordId('APT');

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const serialNumber =
        data.requestedSerial && data.requestedSerial > 0
          ? Math.trunc(data.requestedSerial)
          : await sbNextAppointmentSerial(dateStr, doctorId, serialType);
      const docId = `${dateStr}_${doctorId}_${docPrefix}${serialNumber}`;

      try {
        result = await runTransaction(db, async (tx) => {
          const aptRef = doc(db, 'appointments', docId);
          const existingDoc = await tx.get(aptRef);
          if (existingDoc.exists()) {
            const label = serialType === 'ReportShow' ? `R-${serialNumber}` : `#${serialNumber}`;
            throw new Error(`SERIAL_DUPLICATE: Serial ${label} already exists for this doctor on ${formatDisplayDate(dateStr)}.`);
          }

          const payload = {
            appointmentId,
            date: dateStr,
            serialNumber,
            serialType,
            doctorId,
            doctorName: clampStr(data.doctorName, BLUEPRINT_LIMITS.NAME_MAX),
            patientId: sanitizeId(data.patientId),
            patientName: clampStr(data.patientName, BLUEPRINT_LIMITS.NAME_MAX),
            patientMobile: clampStr(data.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX),
            patientAddress: clampStr(data.patientAddress, BLUEPRINT_LIMITS.ADDRESS_MAX),
            pcDoctorName: clampStr(data.pcDoctorName, BLUEPRINT_LIMITS.NAME_MAX),
            staffId: clampStr(data.staffId, 64),
            staffName: clampStr(data.staffName, BLUEPRINT_LIMITS.NAME_MAX),
            marketingId: clampStr(data.marketingId, 64),
            marketingPersonName: clampStr(data.marketingPersonName, BLUEPRINT_LIMITS.NAME_MAX),
            referralSource: data.referralSource,
            appointmentFee: roundMoney(Math.max(0, Number(data.appointmentFee) || 0)),
            appointmentStatus: data.appointmentStatus,
            attendanceStatus: data.attendanceStatus,
            notes: clampStr(data.notes, BLUEPRINT_LIMITS.NOTES_MAX),
            isDeleted: false,
            createdBy: actor.uid,
            updatedBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          tx.set(aptRef, payload);
          return { ...payload, docId } as unknown as Appointment;
        });
        finalDocId = docId;
        finalSerialNumber = serialNumber;
        break;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isDuplicate =
          msg.startsWith('SERIAL_DUPLICATE:') ||
          msg.includes('23505') ||
          msg.toLowerCase().includes('duplicate key');
        if (isDuplicate && attempt + 1 < maxAttempts) {
          lastError = err;
          continue;
        }
        throw err;
      }
    }

    if (!result) {
      throw lastError || new Error('Failed to allocate a unique sequential serial number.');
    }

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Create',
      moduleName: 'appointments',
      recordId: finalDocId,
      previousValue: null,
      newValue: {
        appointmentId,
        date: dateStr,
        serialNumber: finalSerialNumber,
        serialType,
        doctorName: data.doctorName,
        patientName: data.patientName,
        staffName: data.staffName,
        pcDoctorName: data.pcDoctorName,
      },
    });

    return result;
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('SERIAL_DUPLICATE:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, 'appointments');
  }
}

export async function updateAppointmentFields(
  actor: ActorContext,
  docId: string,
  updates: Partial<Appointment>,
  previous: Appointment,
  allowAdminFields = false
): Promise<void> {
  const path = `appointments/${docId}`;
  try {
    const cleanUpdates: Record<string, unknown> = {
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    };
    const nextDate = updates.date !== undefined ? clampStr(updates.date, 10) : previous.date;
    const nextDoctorId = updates.doctorId !== undefined ? sanitizeId(updates.doctorId) : previous.doctorId;
    const nextSerialType =
      updates.serialType !== undefined
        ? updates.serialType === 'ReportShow'
          ? 'ReportShow'
          : 'Consultation'
        : previous.serialType === 'ReportShow'
        ? 'ReportShow'
        : 'Consultation';
    const prevSerialType = previous.serialType === 'ReportShow' ? 'ReportShow' : 'Consultation';
    const slotChanged =
      nextDate !== previous.date ||
      nextDoctorId !== previous.doctorId ||
      nextSerialType !== prevSerialType;

    // Allow staff with appointments permission to edit core patient/doctor/date details
    if (updates.date !== undefined) cleanUpdates.date = nextDate;
    if (updates.doctorId !== undefined) cleanUpdates.doctorId = nextDoctorId;
    if (updates.doctorName !== undefined) cleanUpdates.doctorName = clampStr(updates.doctorName, BLUEPRINT_LIMITS.NAME_MAX);
    if (updates.patientName !== undefined) cleanUpdates.patientName = clampStr(updates.patientName, BLUEPRINT_LIMITS.NAME_MAX);
    if (updates.patientMobile !== undefined) cleanUpdates.patientMobile = clampStr(updates.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX);
    if (updates.patientAddress !== undefined) cleanUpdates.patientAddress = clampStr(updates.patientAddress, BLUEPRINT_LIMITS.ADDRESS_MAX);

    if (allowAdminFields && updates.serialNumber !== undefined) {
      cleanUpdates.serialNumber = Math.max(1, Math.trunc(Number(updates.serialNumber) || 1));
    } else if (slotChanged) {
      cleanUpdates.serialNumber = await sbNextAppointmentSerial(
        nextDate,
        nextDoctorId,
        nextSerialType
      );
    }

    if (updates.serialType !== undefined) {
      cleanUpdates.serialType = nextSerialType;
    }
    if (updates.appointmentStatus !== undefined) cleanUpdates.appointmentStatus = updates.appointmentStatus;
    if (updates.attendanceStatus !== undefined) cleanUpdates.attendanceStatus = updates.attendanceStatus;
    if (updates.notes !== undefined) cleanUpdates.notes = clampStr(updates.notes, BLUEPRINT_LIMITS.NOTES_MAX);
    if (updates.pcDoctorName !== undefined) cleanUpdates.pcDoctorName = clampStr(updates.pcDoctorName, BLUEPRINT_LIMITS.NAME_MAX);
    if (updates.staffId !== undefined) cleanUpdates.staffId = clampStr(updates.staffId, 64);
    if (updates.staffName !== undefined) cleanUpdates.staffName = clampStr(updates.staffName, BLUEPRINT_LIMITS.NAME_MAX);
    if (updates.marketingId !== undefined) cleanUpdates.marketingId = clampStr(updates.marketingId, 64);
    if (updates.marketingPersonName !== undefined) cleanUpdates.marketingPersonName = clampStr(updates.marketingPersonName, BLUEPRINT_LIMITS.NAME_MAX);
    if (updates.referralSource !== undefined) cleanUpdates.referralSource = updates.referralSource;
    if (updates.appointmentFee !== undefined) cleanUpdates.appointmentFee = roundMoney(Math.max(0, Number(updates.appointmentFee) || 0));
    if (updates.isDeleted !== undefined) cleanUpdates.isDeleted = updates.isDeleted;

    await updateDoc(doc(db, 'appointments', docId), cleanUpdates);
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: updates.isDeleted ? 'Archive' : 'Edit',
      moduleName: 'appointments',
      recordId: docId,
      previousValue: {
        date: previous.date,
        serialNumber: previous.serialNumber,
        serialType: previous.serialType || 'Consultation',
        doctorName: previous.doctorName,
        patientName: previous.patientName,
        appointmentStatus: previous.appointmentStatus,
        attendanceStatus: previous.attendanceStatus,
        notes: previous.notes,
      },
      newValue: cleanUpdates,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Transaction-safe Report Entry creation/update synchronized with Report Delivery Counter.
 */
export async function upsertReportEntrySynced(
  actor: ActorContext,
  data: Omit<ReportEntry, 'docId' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: ReportEntry | null,
  allowDeliveredOverride = false,
  docIdOverride?: string
): Promise<void> {
  const safeReportId = sanitizeId(data.reportId);
  const safeDocId = sanitizeId(docIdOverride || previous?.docId || safeReportId);
  const path = `report_entries/${safeDocId}`;

  try {
    await runTransaction(db, async (tx) => {
      const entryRef = doc(db, 'report_entries', safeDocId);
      const deliveryRef = doc(db, 'report_deliveries', safeDocId);
      const existingEntry = await tx.get(entryRef);
      const existingDelivery = await tx.get(deliveryRef);

      if (!isEdit && existingEntry.exists()) {
        throw new Error(`DUPLICATE_REPORT_ID: Report ID "${safeReportId}" already exists in the register.`);
      }

      if (isEdit && existingEntry.exists()) {
        if (existingEntry.data().currentStatus === 'Delivered' && !allowDeliveredOverride) {
          throw new Error(`DELIVERED_LOCKED: Report "${safeReportId}" is already delivered and cannot be modified.`);
        }

        const nextCategory = data.reportCategory;
        const nextType = clampStr(data.reportType, 160);
        const nextReceivedBy = clampStr(data.receivedBy, BLUEPRINT_LIMITS.NAME_MAX);
        const nextDeliveredBy = clampStr(data.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX);
        const nextRemarks = clampStr(data.remarks, BLUEPRINT_LIMITS.NOTES_MAX);

        const entryUpdates: Record<string, unknown> = {
          date: clampStr(data.date, 10),
          reportCategory: nextCategory,
          reportType: nextType,
          receivedBy: nextReceivedBy,
          deliveredBy: nextDeliveredBy,
          currentStatus: data.currentStatus,
          remarks: nextRemarks,
          isDeleted: false,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        };
        if (allowDeliveredOverride) {
          entryUpdates.patientName = clampStr(data.patientName, BLUEPRINT_LIMITS.NAME_MAX);
          entryUpdates.patientMobile = clampStr(data.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX);
        }
        tx.update(entryRef, entryUpdates);

        if (existingDelivery.exists() && (existingDelivery.data().deliveryStatus !== 'Delivered' || allowDeliveredOverride)) {
          const deliveryUpdates: Record<string, unknown> = {
            reportCategory: nextCategory,
            reportType: nextType,
            receivedBy: nextReceivedBy,
            notes: nextRemarks,
            updatedBy: actor.uid,
            updatedAt: serverTimestamp(),
          };
          if (allowDeliveredOverride) {
            deliveryUpdates.patientName = clampStr(data.patientName, BLUEPRINT_LIMITS.NAME_MAX);
            deliveryUpdates.patientMobile = clampStr(data.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX);
            if (data.currentStatus !== 'Delivered') {
              deliveryUpdates.deliveryStatus = data.currentStatus === 'Cancelled' ? 'Cancelled' : 'Pending';
            }
          } else {
            deliveryUpdates.deliveryStatus = data.currentStatus === 'Cancelled' ? 'Cancelled' : 'Pending';
          }
          tx.update(deliveryRef, deliveryUpdates);
        }
      } else {
        const entryId = sanitizeId(data.entryId || generateRecordId('ENT'));
        const deliveryId = generateRecordId('DEL');
        const entryDoc = {
          entryId,
          date: clampStr(data.date, 10),
          reportId: safeReportId,
          patientId: sanitizeId(data.patientId),
          patientName: clampStr(data.patientName, BLUEPRINT_LIMITS.NAME_MAX),
          patientMobile: clampStr(data.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX),
          reportCategory: data.reportCategory,
          reportType: clampStr(data.reportType, 160),
          receivedBy: clampStr(data.receivedBy, BLUEPRINT_LIMITS.NAME_MAX),
          deliveredBy: clampStr(data.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX),
          currentStatus: data.currentStatus,
          remarks: clampStr(data.remarks, BLUEPRINT_LIMITS.NOTES_MAX),
          isDeleted: false,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        tx.set(entryRef, entryDoc);

        if (!existingDelivery.exists()) {
          tx.set(deliveryRef, {
            deliveryId,
            deliveryDate: '',
            deliveryTime: '',
            reportId: safeReportId,
            patientId: entryDoc.patientId,
            patientName: entryDoc.patientName,
            patientMobile: entryDoc.patientMobile,
            reportCategory: entryDoc.reportCategory,
            reportType: entryDoc.reportType,
            receivedBy: entryDoc.receivedBy,
            deliveredBy: '',
            deliveryMethod: 'Direct Counter Delivery',
            whatsappRecipient: entryDoc.patientMobile,
            whatsappConfirmationStatus: 'Not Applicable',
            deliveryStatus: data.currentStatus === 'Cancelled' ? 'Cancelled' : 'Pending',
            notes: entryDoc.remarks,
            isDeleted: false,
            createdBy: actor.uid,
            updatedBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'report_entries',
      recordId: safeDocId,
      previousValue: previous ?? null,
      newValue: data,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('DUPLICATE_REPORT_ID:') ||
        error.message.startsWith('DELIVERED_LOCKED:'))
    ) {
      throw error;
    }
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

/**
 * Create one or more report categories under the same given Report ID (synced with Delivery Counter).
 * Uses composite docIds `${reportId}__${category}` so Blood, X-Ray, ECG, Ultrasound etc. can coexist under one ID.
 */
export async function createMultiCategoryReportEntriesSafe(
  actor: ActorContext,
  params: {
    date: string;
    reportId: string;
    categories: ReportCategory[];
    receivedBy: string;
  }
): Promise<{ created: ReportCategory[]; skipped: ReportCategory[] }> {
  const safeReportId = sanitizeId(params.reportId);
  const uniqueCategories = Array.from(new Set(params.categories));
  if (safeReportId.length < 1 || uniqueCategories.length === 0) {
    throw new Error('VALIDATION: Report ID and at least one category are required.');
  }

  const created: ReportCategory[] = [];
  const skipped: ReportCategory[] = [];
  const safeDate = clampStr(params.date, 10);
  const safeReceivedBy = clampStr(params.receivedBy || actor.username || 'Staff', BLUEPRINT_LIMITS.NAME_MAX);

  try {
    await runTransaction(db, async (tx) => {
      for (const cat of uniqueCategories) {
        const catKey = sanitizeId(cat);
        const docId = sanitizeId(`${safeReportId}__${catKey}`);
        const entryRef = doc(db, 'report_entries', docId);
        const deliveryRef = doc(db, 'report_deliveries', docId);
        const existingEntry = await tx.get(entryRef);

        if (existingEntry.exists() && !existingEntry.data().isDeleted) {
          skipped.push(cat);
          continue;
        }

        const entryId = generateRecordId('ENT');
        const deliveryId = generateRecordId('DEL');
        const catLabel = getReportCategoryLabel(cat, 'bn');

        tx.set(entryRef, {
          entryId,
          date: safeDate,
          reportId: safeReportId,
          patientId: 'WALKIN',
          patientName: '-',
          patientMobile: '',
          reportCategory: cat,
          reportType: catLabel,
          receivedBy: safeReceivedBy,
          deliveredBy: '',
          currentStatus: 'Received',
          remarks: '',
          isDeleted: false,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        tx.set(deliveryRef, {
          deliveryId,
          deliveryDate: '',
          deliveryTime: '',
          reportId: safeReportId,
          patientId: 'WALKIN',
          patientName: '-',
          patientMobile: '',
          reportCategory: cat,
          reportType: catLabel,
          receivedBy: safeReceivedBy,
          deliveredBy: '',
          deliveryMethod: 'Direct Counter Delivery',
          whatsappRecipient: '',
          whatsappConfirmationStatus: 'Not Applicable',
          deliveryStatus: 'Pending',
          notes: '',
          isDeleted: false,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        created.push(cat);
      }
    });

    if (created.length > 0) {
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Create',
        moduleName: 'report_entries',
        recordId: safeReportId,
        previousValue: null,
        newValue: {
          date: safeDate,
          reportId: safeReportId,
          categories: created,
          receivedBy: safeReceivedBy,
        },
      });
    }

    return { created, skipped };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `report_entries/${safeReportId}`);
    return { created: [], skipped: [] };
  }
}

/**
 * Transaction-safe Report Delivery preventing duplicate delivery and requiring authorized staff & time.
 */
export async function completeReportDeliverySafe(
  actor: ActorContext,
  params: {
    docId?: string;
    reportId: string;
    deliveryDate: string;
    deliveryTime: string;
    deliveredBy: string;
    deliveryMethod: ReportDelivery['deliveryMethod'];
    whatsappRecipient: string;
    whatsappConfirmationStatus: ReportDelivery['whatsappConfirmationStatus'];
    notes: string;
  }
): Promise<void> {
  const safeReportId = sanitizeId(params.reportId);
  const safeDocId = sanitizeId(params.docId || safeReportId);
  const path = `report_deliveries/${safeDocId}`;

  if (params.deliveredBy.trim().length < 2 || params.deliveryTime.trim().length < 3) {
    throw new Error('DELIVERY_VALIDATION: Authorized delivery person name and delivery time are required.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const deliveryRef = doc(db, 'report_deliveries', safeDocId);
      const entryRef = doc(db, 'report_entries', safeDocId);
      const deliverySnap = await tx.get(deliveryRef);
      const entrySnap = await tx.get(entryRef);

      if (!deliverySnap.exists()) {
        throw new Error(`REPORT_NOT_FOUND: No report delivery record found for Report ID "${safeReportId}".`);
      }

      const current = deliverySnap.data() as ReportDelivery;
      if (current.deliveryStatus === 'Delivered') {
        throw new Error(`DUPLICATE_DELIVERY: Report "${safeReportId}" was already delivered on ${formatDisplayDate(current.deliveryDate)} at ${current.deliveryTime} by ${current.deliveredBy}.`);
      }
      if (current.deliveryStatus === 'Cancelled') {
        throw new Error(`CANCELLED_REPORT: Report "${safeReportId}" is marked as Cancelled and cannot be delivered.`);
      }

      tx.update(deliveryRef, {
        deliveryDate: clampStr(params.deliveryDate, 20),
        deliveryTime: clampStr(params.deliveryTime, 20),
        deliveredBy: clampStr(params.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX),
        deliveryMethod: params.deliveryMethod,
        whatsappRecipient: clampStr(params.whatsappRecipient, BLUEPRINT_LIMITS.MOBILE_MAX),
        whatsappConfirmationStatus: params.whatsappConfirmationStatus,
        deliveryStatus: 'Delivered',
        notes: clampStr(params.notes, BLUEPRINT_LIMITS.NOTES_MAX),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });

      if (entrySnap.exists()) {
        tx.update(entryRef, {
          deliveredBy: clampStr(params.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX),
          currentStatus: 'Delivered',
          remarks: clampStr(params.notes, BLUEPRINT_LIMITS.NOTES_MAX),
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Edit',
      moduleName: 'report_deliveries',
      recordId: safeReportId,
      previousValue: { deliveryStatus: 'Pending', docId: safeDocId },
      newValue: {
        deliveryStatus: 'Delivered',
        deliveredBy: params.deliveredBy,
        deliveryDate: params.deliveryDate,
        deliveryTime: params.deliveryTime,
        deliveryMethod: params.deliveryMethod,
      },
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('DELIVERY_VALIDATION:') ||
        error.message.startsWith('REPORT_NOT_FOUND:') ||
        error.message.startsWith('DUPLICATE_DELIVERY:') ||
        error.message.startsWith('CANCELLED_REPORT:'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Bulk deliver multiple pending report categories under one Report ID in a single action.
 */
export async function completeReportDeliveriesBatchSafe(
  actor: ActorContext,
  params: {
    reportId: string;
    items: Array<{ docId: string; reportCategory: ReportCategory }>;
    deliveryDate: string;
    deliveryTime: string;
    deliveredBy: string;
    deliveryMethod: ReportDelivery['deliveryMethod'];
    whatsappRecipient: string;
    whatsappConfirmationStatus: ReportDelivery['whatsappConfirmationStatus'];
    notes: string;
  }
): Promise<{ deliveredCount: number; skippedCount: number }> {
  const safeReportId = sanitizeId(params.reportId);
  if (params.deliveredBy.trim().length < 2 || params.deliveryTime.trim().length < 3) {
    throw new Error('DELIVERY_VALIDATION: Authorized delivery person name and delivery time are required.');
  }
  if (!params.items || params.items.length === 0) {
    throw new Error('DELIVERY_VALIDATION: Please select at least one pending report to deliver.');
  }

  let deliveredCount = 0;
  let skippedCount = 0;
  const deliveredCategories: ReportCategory[] = [];

  try {
    await runTransaction(db, async (tx) => {
      for (const item of params.items) {
        const safeDocId = sanitizeId(item.docId || safeReportId);
        const deliveryRef = doc(db, 'report_deliveries', safeDocId);
        const entryRef = doc(db, 'report_entries', safeDocId);
        const deliverySnap = await tx.get(deliveryRef);
        const entrySnap = await tx.get(entryRef);

        if (!deliverySnap.exists()) {
          skippedCount += 1;
          continue;
        }
        const current = deliverySnap.data() as ReportDelivery;
        if (current.deliveryStatus !== 'Pending') {
          skippedCount += 1;
          continue;
        }

        tx.update(deliveryRef, {
          deliveryDate: clampStr(params.deliveryDate, 20),
          deliveryTime: clampStr(params.deliveryTime, 20),
          deliveredBy: clampStr(params.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX),
          deliveryMethod: params.deliveryMethod,
          whatsappRecipient: clampStr(params.whatsappRecipient, BLUEPRINT_LIMITS.MOBILE_MAX),
          whatsappConfirmationStatus: params.whatsappConfirmationStatus,
          deliveryStatus: 'Delivered',
          notes: clampStr(params.notes, BLUEPRINT_LIMITS.NOTES_MAX),
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });

        if (entrySnap.exists()) {
          tx.update(entryRef, {
            deliveredBy: clampStr(params.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX),
            currentStatus: 'Delivered',
            remarks: clampStr(params.notes, BLUEPRINT_LIMITS.NOTES_MAX),
            updatedBy: actor.uid,
            updatedAt: serverTimestamp(),
          });
        }

        deliveredCount += 1;
        deliveredCategories.push(item.reportCategory);
      }
    });

    if (deliveredCount > 0) {
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Edit',
        moduleName: 'report_deliveries',
        recordId: safeReportId,
        previousValue: { deliveryStatus: 'Pending', count: deliveredCount },
        newValue: {
          deliveryStatus: 'Delivered',
          categories: deliveredCategories,
          deliveredBy: params.deliveredBy,
          deliveryDate: params.deliveryDate,
          deliveryTime: params.deliveryTime,
          deliveryMethod: params.deliveryMethod,
        },
      });
    }

    return { deliveredCount, skippedCount };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DELIVERY_VALIDATION:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `report_deliveries/${safeReportId}`);
    return { deliveredCount: 0, skippedCount: 0 };
  }
}

/**
 * Direct Report Delivery Counter action:
 * For each selected category under one Report ID, delivers existing pending records OR creates+delivers
 * missing records in both report_entries and report_deliveries in sync.
 */
export async function quickCreateAndDeliverBatchSafe(
  actor: ActorContext,
  params: {
    date: string;
    reportId: string;
    categories: ReportCategory[];
    existingDocIdsByCategory?: Partial<Record<ReportCategory, string>>;
    deliveryTime: string;
    deliveredBy: string;
    receivedBy?: string;
    deliveryMethod: ReportDelivery['deliveryMethod'];
    whatsappRecipient: string;
    whatsappConfirmationStatus: ReportDelivery['whatsappConfirmationStatus'];
    notes: string;
  }
): Promise<{ deliveredCount: number; skippedCount: number }> {
  const safeReportId = sanitizeId(params.reportId);
  const uniqueCategories = Array.from(new Set(params.categories));
  if (!safeReportId || uniqueCategories.length === 0) {
    throw new Error('DELIVERY_VALIDATION: Report ID and at least one category are required.');
  }
  if (params.deliveredBy.trim().length < 2 || params.deliveryTime.trim().length < 3) {
    throw new Error('DELIVERY_VALIDATION: Authorized delivery person name and delivery time are required.');
  }

  const safeDate = clampStr(params.date, 10);
  const safeTime = clampStr(params.deliveryTime, 20);
  const safeDeliveredBy = clampStr(params.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX);
  const safeReceivedBy = clampStr((params.receivedBy || '').trim(), BLUEPRINT_LIMITS.NAME_MAX);
  const safeNotes = clampStr(params.notes, BLUEPRINT_LIMITS.NOTES_MAX);
  const safeWhatsapp = clampStr(params.whatsappRecipient, BLUEPRINT_LIMITS.MOBILE_MAX);

  let deliveredCount = 0;
  let skippedCount = 0;
  const deliveredCategories: ReportCategory[] = [];

  try {
    await runTransaction(db, async (tx) => {
      for (const cat of uniqueCategories) {
        const mappedDocId = params.existingDocIdsByCategory?.[cat];
        const docId = sanitizeId(mappedDocId || `${safeReportId}__${sanitizeId(cat)}`);
        const deliveryRef = doc(db, 'report_deliveries', docId);
        const entryRef = doc(db, 'report_entries', docId);
        const deliverySnap = await tx.get(deliveryRef);
        const entrySnap = await tx.get(entryRef);
        const catLabel = getReportCategoryLabel(cat, 'bn');

        if (deliverySnap.exists() && !deliverySnap.data().isDeleted) {
          const current = deliverySnap.data() as ReportDelivery;
          if (current.deliveryStatus === 'Delivered' || current.deliveryStatus === 'Cancelled') {
            skippedCount += 1;
            continue;
          }

          tx.update(deliveryRef, {
            deliveryDate: safeDate,
            deliveryTime: safeTime,
            deliveredBy: safeDeliveredBy,
            ...(safeReceivedBy ? { receivedBy: safeReceivedBy } : {}),
            deliveryMethod: params.deliveryMethod,
            whatsappRecipient: safeWhatsapp,
            whatsappConfirmationStatus: params.whatsappConfirmationStatus,
            deliveryStatus: 'Delivered',
            notes: safeNotes,
            updatedBy: actor.uid,
            updatedAt: serverTimestamp(),
          });

          if (entrySnap.exists()) {
            tx.update(entryRef, {
              deliveredBy: safeDeliveredBy,
              ...(safeReceivedBy ? { receivedBy: safeReceivedBy } : {}),
              currentStatus: 'Delivered',
              remarks: safeNotes,
              updatedBy: actor.uid,
              updatedAt: serverTimestamp(),
            });
          } else {
            tx.set(entryRef, {
              entryId: generateRecordId('ENT'),
              date: safeDate,
              reportId: safeReportId,
              patientId: current.patientId || 'WALKIN',
              patientName: current.patientName || '-',
              patientMobile: current.patientMobile || '',
              reportCategory: cat,
              reportType: catLabel,
              receivedBy: safeReceivedBy || current.receivedBy || '',
              deliveredBy: safeDeliveredBy,
              currentStatus: 'Delivered',
              remarks: safeNotes,
              isDeleted: false,
              createdBy: actor.uid,
              updatedBy: actor.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } else {
          tx.set(entryRef, {
            entryId: generateRecordId('ENT'),
            date: safeDate,
            reportId: safeReportId,
            patientId: 'WALKIN',
            patientName: '-',
            patientMobile: '',
            reportCategory: cat,
            reportType: catLabel,
            receivedBy: safeReceivedBy,
            deliveredBy: safeDeliveredBy,
            currentStatus: 'Delivered',
            remarks: safeNotes,
            isDeleted: false,
            createdBy: actor.uid,
            updatedBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          tx.set(deliveryRef, {
            deliveryId: generateRecordId('DEL'),
            deliveryDate: safeDate,
            deliveryTime: safeTime,
            reportId: safeReportId,
            patientId: 'WALKIN',
            patientName: '-',
            patientMobile: '',
            reportCategory: cat,
            reportType: catLabel,
            receivedBy: safeReceivedBy,
            deliveredBy: safeDeliveredBy,
            deliveryMethod: params.deliveryMethod,
            whatsappRecipient: safeWhatsapp,
            whatsappConfirmationStatus: params.whatsappConfirmationStatus,
            deliveryStatus: 'Delivered',
            notes: safeNotes,
            isDeleted: false,
            createdBy: actor.uid,
            updatedBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        deliveredCount += 1;
        deliveredCategories.push(cat);
      }
    });

    if (deliveredCount > 0) {
      await recordAuditLog({
        actorUid: actor.uid,
        username: actor.username,
        actionType: 'Create',
        moduleName: 'report_deliveries',
        recordId: safeReportId,
        previousValue: null,
        newValue: {
          deliveryStatus: 'Delivered',
          categories: deliveredCategories,
          deliveredBy: safeDeliveredBy,
          deliveryDate: safeDate,
          deliveryTime: safeTime,
          deliveryMethod: params.deliveryMethod,
        },
      });
    }

    return { deliveredCount, skippedCount };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DELIVERY_VALIDATION:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, `report_deliveries/${safeReportId}`);
    return { deliveredCount: 0, skippedCount: 0 };
  }
}

export async function updateWhatsappConfirmation(
  actor: ActorContext,
  reportId: string,
  status: ReportDelivery['whatsappConfirmationStatus'],
  notes: string
): Promise<void> {
  const safeId = sanitizeId(reportId);
  try {
    await updateDoc(doc(db, 'report_deliveries', safeId), {
      whatsappConfirmationStatus: status,
      notes: clampStr(notes, BLUEPRINT_LIMITS.NOTES_MAX),
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Edit',
      moduleName: 'report_deliveries',
      recordId: safeId,
      previousValue: null,
      newValue: { whatsappConfirmationStatus: status, notes },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `report_deliveries/${safeId}`);
  }
}

export async function updateReportDeliveryAdmin(
  actor: ActorContext,
  reportId: string,
  updates: {
    patientName: string;
    patientMobile: string;
    reportCategory: ReportDelivery['reportCategory'];
    reportType: string;
    receivedBy: string;
    deliveredBy: string;
    deliveryDate: string;
    deliveryTime: string;
    deliveryMethod: ReportDelivery['deliveryMethod'];
    whatsappRecipient: string;
    whatsappConfirmationStatus: ReportDelivery['whatsappConfirmationStatus'];
    deliveryStatus: ReportDelivery['deliveryStatus'];
    notes: string;
  },
  previous: ReportDelivery
): Promise<void> {
  const safeReportId = sanitizeId(previous.docId || reportId);
  const path = `report_deliveries/${safeReportId}`;
  if (
    updates.deliveryStatus === 'Delivered' &&
    (updates.deliveredBy.trim().length < 2 || updates.deliveryTime.trim().length < 3)
  ) {
    throw new Error('DELIVERY_VALIDATION: Delivered By and Delivery Time are required when status is Delivered.');
  }

  const cleanDelivery = {
    patientName: clampStr(updates.patientName, BLUEPRINT_LIMITS.NAME_MAX),
    patientMobile: clampStr(updates.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX),
    reportCategory: updates.reportCategory,
    reportType: clampStr(updates.reportType, 160),
    receivedBy: clampStr(updates.receivedBy, BLUEPRINT_LIMITS.NAME_MAX),
    deliveredBy: clampStr(updates.deliveredBy, BLUEPRINT_LIMITS.NAME_MAX),
    deliveryDate: clampStr(updates.deliveryDate, 20),
    deliveryTime: clampStr(updates.deliveryTime, 20),
    deliveryMethod: updates.deliveryMethod,
    whatsappRecipient: clampStr(updates.whatsappRecipient, BLUEPRINT_LIMITS.MOBILE_MAX),
    whatsappConfirmationStatus: updates.whatsappConfirmationStatus,
    deliveryStatus: updates.deliveryStatus,
    notes: clampStr(updates.notes, BLUEPRINT_LIMITS.NOTES_MAX),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const deliveryRef = doc(db, 'report_deliveries', safeReportId);
      const entryRef = doc(db, 'report_entries', safeReportId);
      const entrySnap = await tx.get(entryRef);

      tx.update(deliveryRef, cleanDelivery);
      if (entrySnap.exists()) {
        tx.update(entryRef, {
          patientName: cleanDelivery.patientName,
          patientMobile: cleanDelivery.patientMobile,
          reportCategory: cleanDelivery.reportCategory,
          reportType: cleanDelivery.reportType,
          receivedBy: cleanDelivery.receivedBy,
          deliveredBy: cleanDelivery.deliveredBy,
          currentStatus:
            cleanDelivery.deliveryStatus === 'Delivered'
              ? 'Delivered'
              : cleanDelivery.deliveryStatus === 'Cancelled'
              ? 'Cancelled'
              : 'Pending',
          remarks: cleanDelivery.notes,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Edit',
      moduleName: 'report_deliveries',
      recordId: safeReportId,
      previousValue: {
        deliveryStatus: previous.deliveryStatus,
        deliveredBy: previous.deliveredBy,
        deliveryDate: previous.deliveryDate,
        deliveryTime: previous.deliveryTime,
        patientName: previous.patientName,
      },
      newValue: cleanDelivery,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DELIVERY_VALIDATION:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function savePhoneCall(
  actor: ActorContext,
  data: Omit<PhoneCall, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: PhoneCall | null,
  allowDateEdit = false
): Promise<void> {
  const callId = sanitizeId(data.callId || generateRecordId('CALL'));
  const path = `phone_calls/${callId}`;
  const payload = {
    callId,
    date: clampStr(data.date, 10),
    time: clampStr(data.time, 20),
    callerName: clampStr(data.callerName, BLUEPRINT_LIMITS.NAME_MAX),
    mobile: clampStr(data.mobile, BLUEPRINT_LIMITS.MOBILE_MAX),
    subject: clampStr(data.subject, 200),
    doctorName: clampStr(data.doctorName, BLUEPRINT_LIMITS.NAME_MAX),
    reportId: clampStr(data.reportId, 64),
    handledBy: clampStr(data.handledBy, BLUEPRINT_LIMITS.NAME_MAX),
    details: clampStr(data.details, BLUEPRINT_LIMITS.DETAILS_MAX),
    followUpRequired: Boolean(data.followUpRequired),
    followUpDate: clampStr(data.followUpDate, 20),
    callStatus: data.callStatus,
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      const updatePayload: Record<string, unknown> = {
        callerName: payload.callerName,
        mobile: payload.mobile,
        subject: payload.subject,
        doctorName: payload.doctorName,
        reportId: payload.reportId,
        handledBy: payload.handledBy,
        details: payload.details,
        followUpRequired: payload.followUpRequired,
        followUpDate: payload.followUpDate,
        callStatus: payload.callStatus,
        isDeleted: false,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };
      if (allowDateEdit) {
        updatePayload.date = payload.date;
        updatePayload.time = payload.time;
      }
      await updateDoc(doc(db, 'phone_calls', callId), updatePayload);
    } else {
      await setDoc(doc(db, 'phone_calls', callId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'phone_calls',
      recordId: callId,
      previousValue: previous ?? null,
      newValue: payload,
    });
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function saveReferralWithRpSync(
  actor: ActorContext,
  data: Omit<Referral, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: Referral | null,
  allowVerifiedOverride = false
): Promise<void> {
  const referralId = sanitizeId(data.referralId || generateRecordId('REF'));
  const rpId = `RP-${referralId}`;
  const sourcePersonName =
    data.referralSourceType === 'PC Doctor'
      ? data.pcDoctorName
      : data.referralSourceType === 'Internal Staff'
      ? data.staffName
      : data.referralSourceType === 'Marketing Personnel'
      ? data.marketingPersonName
      : 'General/Direct';

  const cleanAptId = clampStr(data.relatedAppointmentId, 64);
  const cleanPatientId = sanitizeId(data.patientId);

  try {
    if (!isEdit) {
      if (cleanAptId) {
        const aptDupSnap = await getDocs(
          query(
            collection(db, 'referrals'),
            where('relatedAppointmentId', '==', cleanAptId),
            limit(5)
          )
        );
        const activeAptDup = aptDupSnap.docs.find((d) => {
          const item = d.data() as Referral;
          return !item.isDeleted && item.submissionStatus !== 'Cancelled';
        });
        if (activeAptDup) {
          throw new Error(
            `DUPLICATE_REFERRAL: Appointment "${cleanAptId}" already has an active referral (${activeAptDup.id}).`
          );
        }
      }

      const ptDupSnap = await getDocs(
        query(
          collection(db, 'referrals'),
          where('patientId', '==', cleanPatientId),
          limit(25)
        )
      );
      const normTests = clampStr(data.diagnosticTests, BLUEPRINT_LIMITS.TESTS_MAX).toLowerCase();
      const normSource = sourcePersonName.trim().toLowerCase();
      const activeSameDayDup = ptDupSnap.docs.find((d) => {
        const item = d.data() as Referral;
        if (item.isDeleted || item.submissionStatus === 'Cancelled') return false;
        if (item.date !== data.date || item.referralSourceType !== data.referralSourceType) return false;
        const itemSource = (
          item.referralSourceType === 'PC Doctor'
            ? item.pcDoctorName
            : item.referralSourceType === 'Internal Staff'
            ? item.staffName
            : item.referralSourceType === 'Marketing Personnel'
            ? item.marketingPersonName
            : 'General/Direct'
        ).trim().toLowerCase();
        return itemSource === normSource && (item.diagnosticTests || '').trim().toLowerCase() === normTests;
      });
      if (activeSameDayDup) {
        throw new Error(
          `DUPLICATE_REFERRAL: An identical active referral (${activeSameDayDup.id}) already exists for this patient on ${formatDisplayDate(data.date)}.`
        );
      }
    }

    await runTransaction(db, async (tx) => {
      const refRef = doc(db, 'referrals', referralId);
      const rpRef = doc(db, 'rp_records', rpId);
      const refSnap = await tx.get(refRef);
      const rpSnap = await tx.get(rpRef);

      if (!isEdit && refSnap.exists()) {
        throw new Error(`DUPLICATE_REFERRAL: Referral ID "${referralId}" already exists.`);
      }

      if (isEdit && rpSnap.exists() && rpSnap.data().rpStatus === 'Verified' && !allowVerifiedOverride) {
        throw new Error('RP_VERIFIED_LOCKED: Verified RP referrals can only be modified by Super Admin.');
      }

      const refPayload = {
        referralId,
        date: clampStr(data.date, 10),
        patientId: cleanPatientId,
        patientName: clampStr(data.patientName, BLUEPRINT_LIMITS.NAME_MAX),
        patientMobile: clampStr(data.patientMobile, BLUEPRINT_LIMITS.MOBILE_MAX),
        doctorName: clampStr(data.doctorName, BLUEPRINT_LIMITS.NAME_MAX),
        pcDoctorName: clampStr(data.pcDoctorName, BLUEPRINT_LIMITS.NAME_MAX),
        staffId: clampStr(data.staffId, 64),
        staffName: clampStr(data.staffName, BLUEPRINT_LIMITS.NAME_MAX),
        marketingId: clampStr(data.marketingId, 64),
        marketingPersonName: clampStr(data.marketingPersonName, BLUEPRINT_LIMITS.NAME_MAX),
        referralSourceType: data.referralSourceType,
        diagnosticTests: clampStr(data.diagnosticTests, BLUEPRINT_LIMITS.TESTS_MAX),
        relatedAppointmentId: cleanAptId,
        notes: clampStr(data.notes, BLUEPRINT_LIMITS.NOTES_MAX),
        submissionStatus: data.submissionStatus,
        isDeleted: false,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };

      if (isEdit) {
        const refUpdates: Record<string, unknown> = {
          doctorName: refPayload.doctorName,
          pcDoctorName: refPayload.pcDoctorName,
          staffId: refPayload.staffId,
          staffName: refPayload.staffName,
          marketingId: refPayload.marketingId,
          marketingPersonName: refPayload.marketingPersonName,
          referralSourceType: refPayload.referralSourceType,
          diagnosticTests: refPayload.diagnosticTests,
          notes: refPayload.notes,
          submissionStatus: refPayload.submissionStatus,
          isDeleted: false,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        };
        if (allowVerifiedOverride) {
          refUpdates.date = refPayload.date;
          refUpdates.patientName = refPayload.patientName;
          refUpdates.patientMobile = refPayload.patientMobile;
          refUpdates.relatedAppointmentId = refPayload.relatedAppointmentId;
        }
        tx.update(refRef, refUpdates);
        if (rpSnap.exists()) {
          const prevRp = rpSnap.data() as RpRecord;
          const rpUpdates: Record<string, unknown> = {
            referralSourceType: refPayload.referralSourceType,
            sourcePersonName: clampStr(sourcePersonName, BLUEPRINT_LIMITS.NAME_MAX),
            diagnosticTests: refPayload.diagnosticTests,
            rpStatus: refPayload.submissionStatus,
            submittedBy:
              refPayload.submissionStatus === 'Submitted' || refPayload.submissionStatus === 'Verified'
                ? prevRp.submittedBy || actor.username
                : refPayload.submissionStatus === 'Not Submitted'
                ? ''
                : prevRp.submittedBy,
            verifiedBy:
              refPayload.submissionStatus === 'Verified'
                ? prevRp.verifiedBy || actor.username
                : refPayload.submissionStatus === 'Not Submitted' || refPayload.submissionStatus === 'Submitted'
                ? ''
                : prevRp.verifiedBy,
            notes: refPayload.notes,
            isDeleted: false,
            updatedBy: actor.uid,
            updatedAt: serverTimestamp(),
          };
          if (allowVerifiedOverride) {
            rpUpdates.date = refPayload.date;
            rpUpdates.patientName = refPayload.patientName;
            rpUpdates.patientMobile = refPayload.patientMobile;
          }
          tx.update(rpRef, rpUpdates);
        }
      } else {
        tx.set(refRef, {
          ...refPayload,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        });
        tx.set(rpRef, {
          rpId,
          referralId,
          date: refPayload.date,
          patientId: refPayload.patientId,
          patientName: refPayload.patientName,
          patientMobile: refPayload.patientMobile,
          referralSourceType: refPayload.referralSourceType,
          sourcePersonName: clampStr(sourcePersonName, BLUEPRINT_LIMITS.NAME_MAX),
          diagnosticTests: refPayload.diagnosticTests,
          rpStatus: refPayload.submissionStatus,
          submittedBy:
            refPayload.submissionStatus === 'Submitted' || refPayload.submissionStatus === 'Verified'
              ? actor.username
              : '',
          verifiedBy: refPayload.submissionStatus === 'Verified' ? actor.username : '',
          notes: refPayload.notes,
          isDeleted: false,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'referrals',
      recordId: referralId,
      previousValue: previous ?? null,
      newValue: data,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith('DUPLICATE_REFERRAL:') || error.message.startsWith('RP_VERIFIED_LOCKED:'))
    ) {
      throw error;
    }
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `referrals/${referralId}`);
  }
}

export async function updateRpStatusSynced(
  actor: ActorContext,
  rp: RpRecord,
  newStatus: RpRecord['rpStatus'],
  notes: string,
  allowVerifiedOverride = false
): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const rpRef = doc(db, 'rp_records', rp.rpId);
      const refRef = doc(db, 'referrals', rp.referralId);
      const rpSnap = await tx.get(rpRef);
      const refSnap = await tx.get(refRef);

      if (rpSnap.exists() && rpSnap.data().rpStatus === 'Verified' && !allowVerifiedOverride) {
        throw new Error('RP_VERIFIED_LOCKED: Verified RP records can only be reopened or modified by Super Admin.');
      }

      const nextSubmittedBy =
        newStatus === 'Submitted' || newStatus === 'Verified'
          ? rp.submittedBy || actor.username
          : newStatus === 'Not Submitted'
          ? ''
          : rp.submittedBy;

      const nextVerifiedBy =
        newStatus === 'Verified'
          ? actor.username
          : newStatus === 'Not Submitted' || newStatus === 'Submitted'
          ? ''
          : rp.verifiedBy;

      tx.update(rpRef, {
        rpStatus: newStatus,
        submittedBy: nextSubmittedBy,
        verifiedBy: nextVerifiedBy,
        notes: clampStr(notes, BLUEPRINT_LIMITS.NOTES_MAX),
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });

      if (refSnap.exists()) {
        tx.update(refRef, {
          submissionStatus: newStatus,
          notes: clampStr(notes, BLUEPRINT_LIMITS.NOTES_MAX),
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: newStatus === 'Verified' ? 'Approve' : 'Edit',
      moduleName: 'rp_records',
      recordId: rp.rpId,
      previousValue: { rpStatus: rp.rpStatus, notes: rp.notes },
      newValue: { rpStatus: newStatus, notes },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('RP_VERIFIED_LOCKED:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `rp_records/${rp.rpId}`);
  }
}

export async function saveSimpleRpRecord(
  actor: ActorContext,
  data: {
    rpId?: string;
    date?: string;
    patientName: string;
    pcDoctorName: string;
    referralId?: string;
  },
  isEdit: boolean,
  previous?: RpRecord | null
): Promise<RpRecord> {
  const rpId = sanitizeId(data.rpId || previous?.rpId || generateRecordId('RP'));
  const dateStr = clampStr(data.date || previous?.date || getDhakaDateString(), 20);
  const patientName = clampStr(data.patientName.trim(), BLUEPRINT_LIMITS.NAME_MAX);
  const pcDoctorName = clampStr(data.pcDoctorName.trim(), BLUEPRINT_LIMITS.NAME_MAX);
  const referralId = previous?.referralId || data.referralId || '';

  try {
    let saved!: RpRecord;
    await runTransaction(db, async (tx) => {
      const rpRef = doc(db, 'rp_records', rpId);
      const rpSnap = isEdit ? await tx.get(rpRef) : null;
      const refRef = referralId ? doc(db, 'referrals', referralId) : null;
      const refSnap = refRef ? await tx.get(refRef) : null;

      if (isEdit && rpSnap?.exists()) {
        const current = rpSnap.data() as RpRecord;
        const updates = {
          patientName,
          sourcePersonName: pcDoctorName,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        };
        tx.update(rpRef, updates);
        if (refRef && refSnap?.exists()) {
          tx.update(refRef, {
            patientName,
            referrerName: pcDoctorName,
            pcDoctorName,
            updatedBy: actor.uid,
            updatedAt: serverTimestamp(),
          });
        }
        saved = { ...current, patientName, sourcePersonName: pcDoctorName };
      } else {
        const payload = {
          rpId,
          referralId,
          date: dateStr,
          patientId: '',
          patientName,
          patientMobile: '',
          referralSourceType: 'PC Doctor' as const,
          sourcePersonName: pcDoctorName,
          diagnosticTests: '',
          rpStatus: 'Submitted' as const,
          submittedBy: actor.username,
          verifiedBy: '',
          notes: '',
          isDeleted: false,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        tx.set(rpRef, payload);
        saved = payload as unknown as RpRecord;
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'rp_records',
      recordId: rpId,
      previousValue: previous
        ? { patientName: previous.patientName, sourcePersonName: previous.sourcePersonName }
        : null,
      newValue: { patientName, sourcePersonName: pcDoctorName },
    });

    return saved;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `rp_records/${rpId}`);
    throw error;
  }
}

export async function saveTestWithPriceHistory(
  actor: ActorContext,
  data: Omit<DiagnosticTest, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: DiagnosticTest | null
): Promise<void> {
  const testId = sanitizeId(data.testId || generateRecordId('TST'));
  const standardPrice = roundMoney(Math.max(0, Number(data.standardPrice) || 0));
  const discountAllowance = roundMoney(Math.max(0, Number(data.discountAllowance) || 0));

  try {
    await runTransaction(db, async (tx) => {
      const testRef = doc(db, 'tests', testId);
      const existingSnap = isEdit ? await tx.get(testRef) : null;
      const docExists = Boolean(isEdit && existingSnap?.exists());

      const payload = {
        testId,
        testName: clampStr(data.testName, 160),
        category: data.category,
        standardPrice,
        discountAllowance,
        effectiveDate: clampStr(data.effectiveDate || getDhakaDateString(), 20),
        status: data.status,
        notes: clampStr(data.notes, BLUEPRINT_LIMITS.NOTES_MAX),
        isDeleted: false,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };

      if (docExists) {
        tx.update(testRef, payload);
      } else {
        tx.set(testRef, {
          ...payload,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (isEdit) {
        if (
          previous &&
          (previous.standardPrice !== standardPrice || previous.discountAllowance !== discountAllowance)
        ) {
          const historyId = generateRecordId('PH');
          tx.set(doc(db, 'price_history', historyId), {
            historyId,
            testId,
            testName: payload.testName,
            category: payload.category,
            previousPrice: previous.standardPrice,
            newPrice: standardPrice,
            previousDiscountAllowance: previous.discountAllowance,
            newDiscountAllowance: discountAllowance,
            effectiveDate: payload.effectiveDate,
            changedBy: actor.username,
            createdBy: actor.uid,
            updatedBy: actor.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          } satisfies PriceHistory);
        }
      } else {
        const historyId = generateRecordId('PH');
        tx.set(doc(db, 'price_history', historyId), {
          historyId,
          testId,
          testName: payload.testName,
          category: payload.category,
          previousPrice: standardPrice,
          newPrice: standardPrice,
          previousDiscountAllowance: discountAllowance,
          newDiscountAllowance: discountAllowance,
          effectiveDate: payload.effectiveDate,
          changedBy: actor.username,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'tests',
      recordId: testId,
      previousValue: previous ?? null,
      newValue: { testName: data.testName, standardPrice, discountAllowance },
    });
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `tests/${testId}`);
  }
}

export async function saveOtRecord(
  actor: ActorContext,
  data: Omit<OtRecord, 'netAmount' | 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted'>,
  isEdit: boolean,
  previous?: OtRecord | null,
  allowDateEdit = false
): Promise<void> {
  const otRecordId = sanitizeId(data.otRecordId || generateRecordId('OT'));
  const originalPrice = roundMoney(Math.max(0, Number(data.originalPrice) || 0));
  const discount = roundMoney(Math.max(0, Number(data.discount) || 0));
  if (discount > originalPrice) {
    throw new Error('Discount cannot exceed original price.');
  }
  const netAmount = roundMoney(originalPrice - discount);

  const payload = {
    otRecordId,
    date: clampStr(data.date, 10),
    patientId: clampStr(data.patientId, 64),
    patientName: clampStr(data.patientName, BLUEPRINT_LIMITS.NAME_MAX),
    otName: clampStr(data.otName, 160),
    doctorId: clampStr(data.doctorId, 64),
    doctorName: clampStr(data.doctorName, BLUEPRINT_LIMITS.NAME_MAX),
    originalPrice,
    discount,
    netAmount,
    notes: clampStr(data.notes, BLUEPRINT_LIMITS.NOTES_MAX),
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isEdit) {
      const updatePayload: Record<string, unknown> = {
        patientId: payload.patientId,
        patientName: payload.patientName,
        otName: payload.otName,
        doctorId: payload.doctorId,
        doctorName: payload.doctorName,
        originalPrice: payload.originalPrice,
        discount: payload.discount,
        netAmount: payload.netAmount,
        notes: payload.notes,
        isDeleted: false,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };
      if (allowDateEdit) {
        updatePayload.date = payload.date;
      }
      await updateDoc(doc(db, 'ot_records', otRecordId), updatePayload);
    } else {
      await setDoc(doc(db, 'ot_records', otRecordId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'ot_records',
      recordId: otRecordId,
      previousValue: previous ?? null,
      newValue: payload,
    });
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `ot_records/${otRecordId}`);
  }
}

export async function saveModalityAccountEntry(
  actor: ActorContext,
  accountType: 'ultrasound' | 'ecg',
  data: {
    entryId?: string;
    date: string;
    quantity: number;
    originalAmount: number;
    discount: number;
    notes: string;
    isDeleted?: boolean;
  },
  isEdit: boolean,
  previous?: DailyModalityAccount | null,
  allowLockedOverride = false
): Promise<void> {
  const collectionName = accountType === 'ultrasound' ? 'ultrasound_accounts' : 'ecg_accounts';
  const entryId = sanitizeId(data.entryId || generateRecordId(accountType === 'ultrasound' ? 'US' : 'ECG'));
  const dateStr = clampStr(data.date, 10);
  const [year, month] = dateStr.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error('Invalid accounting date.');
  }
  const closureDocId = getClosureDocId(accountType, year, month);
  const quantity = Math.max(0, Math.trunc(Number(data.quantity) || 0));
  const originalAmount = roundMoney(Math.max(0, Number(data.originalAmount) || 0));
  const discount = roundMoney(Math.max(0, Number(data.discount) || 0));
  if (discount > originalAmount) {
    throw new Error('Discount cannot exceed original amount.');
  }
  const netTotal = roundMoney(originalAmount - discount);

  const payload = {
    entryId,
    date: dateStr,
    year,
    month,
    closureDocId,
    quantity,
    originalAmount,
    discount,
    netTotal,
    notes: clampStr(data.notes, BLUEPRINT_LIMITS.NOTES_MAX),
    isDeleted: Boolean(data.isDeleted),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      const targetClosureSnap = await tx.get(doc(db, 'monthly_account_closures', closureDocId));
      const targetLocked = targetClosureSnap.exists() && targetClosureSnap.data().status === 'locked';

      let existingLocked = false;
      const entryRef = doc(db, collectionName, entryId);
      const entrySnap = await tx.get(entryRef);

      if (isEdit && entrySnap.exists()) {
        const prevClosureId = entrySnap.data().closureDocId as string | undefined;
        if (prevClosureId && prevClosureId !== closureDocId) {
          const prevClosureSnap = await tx.get(doc(db, 'monthly_account_closures', prevClosureId));
          existingLocked = prevClosureSnap.exists() && prevClosureSnap.data().status === 'locked';
        }
      }

      if ((targetLocked || existingLocked) && !allowLockedOverride) {
        throw new Error(
          'MONTH_LOCKED: This monthly account is finalized and locked. Only Super Admin can modify finalized records.'
        );
      }

      if (isEdit) {
        tx.update(entryRef, payload);
      } else {
        tx.set(entryRef, {
          ...payload,
          createdBy: actor.uid,
          createdAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: data.isDeleted ? 'Archive' : isEdit ? 'Edit' : 'Create',
      moduleName: collectionName,
      recordId: entryId,
      previousValue: previous ?? null,
      newValue: payload,
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('MONTH_LOCKED:')) {
      throw error;
    }
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `${collectionName}/${entryId}`);
  }
}

export async function softArchiveModalityEntry(
  actor: ActorContext,
  accountType: 'ultrasound' | 'ecg',
  entry: DailyModalityAccount,
  allowLockedOverride = false
): Promise<void> {
  const collectionName = accountType === 'ultrasound' ? 'ultrasound_accounts' : 'ecg_accounts';
  try {
    await runTransaction(db, async (tx) => {
      const closureSnap = await tx.get(doc(db, 'monthly_account_closures', entry.closureDocId));
      const isLocked = closureSnap.exists() && closureSnap.data().status === 'locked';
      if (isLocked && !allowLockedOverride) {
        throw new Error(
          'MONTH_LOCKED: Finalized monthly records cannot be archived or deleted by unauthorized users.'
        );
      }
      tx.update(doc(db, collectionName, entry.entryId), {
        isDeleted: true,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Archive',
      moduleName: collectionName,
      recordId: entry.entryId,
      previousValue: entry,
      newValue: { isDeleted: true },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('MONTH_LOCKED:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${entry.entryId}`);
  }
}

export async function setMonthlyClosureStatus(
  actor: ActorContext,
  params: {
    accountType: 'ultrasound' | 'ecg';
    year: number;
    month: number;
    status: 'open' | 'locked';
    preparedBy: string;
    inChargeName: string;
    totalQuantity: number;
    totalOriginalAmount: number;
    totalDiscount: number;
    totalNetAmount: number;
  },
  previous?: MonthlyAccountClosure | null
): Promise<void> {
  const closureId = getClosureDocId(params.accountType, params.year, params.month);
  const path = `monthly_account_closures/${closureId}`;
  const payload = {
    closureId,
    accountType: params.accountType,
    year: params.year,
    month: params.month,
    status: params.status,
    preparedBy: clampStr(params.preparedBy, 120),
    inChargeName: clampStr(params.inChargeName, 120),
    approvedBy: params.status === 'locked' ? actor.username : '',
    approvedDate: params.status === 'locked' ? getDhakaDateString() : '',
    totalQuantity: Math.max(0, Math.trunc(params.totalQuantity)),
    totalOriginalAmount: roundMoney(params.totalOriginalAmount),
    totalDiscount: roundMoney(params.totalDiscount),
    totalNetAmount: roundMoney(params.totalNetAmount),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };

  try {
    const snap = await getDoc(doc(db, 'monthly_account_closures', closureId));
    if (snap.exists()) {
      await updateDoc(doc(db, 'monthly_account_closures', closureId), {
        status: payload.status,
        preparedBy: payload.preparedBy,
        inChargeName: payload.inChargeName,
        approvedBy: payload.approvedBy,
        approvedDate: payload.approvedDate,
        totalQuantity: payload.totalQuantity,
        totalOriginalAmount: payload.totalOriginalAmount,
        totalDiscount: payload.totalDiscount,
        totalNetAmount: payload.totalNetAmount,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'monthly_account_closures', closureId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    const actionType: AuditActionType = params.status === 'locked' ? 'Finalize' : 'Reopen';
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType,
      moduleName: 'monthly_account_closures',
      recordId: closureId,
      previousValue: previous ?? null,
      newValue: payload,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function softArchiveRecord(
  actor: ActorContext,
  collectionName: string,
  docId: string,
  moduleName: string,
  previous: unknown
): Promise<void> {
  try {
    const docRef = doc(db, collectionName, docId);
    if (collectionName === 'tests') {
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        await updateDoc(docRef, {
          isDeleted: true,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      } else if (previous && typeof previous === 'object') {
        const prevTest = previous as DiagnosticTest;
        await setDoc(docRef, {
          testId: sanitizeId(docId),
          testName: clampStr(prevTest.testName, 160),
          category: prevTest.category,
          standardPrice: roundMoney(Math.max(0, Number(prevTest.standardPrice) || 0)),
          discountAllowance: roundMoney(Math.max(0, Number(prevTest.discountAllowance) || 0)),
          effectiveDate: clampStr(prevTest.effectiveDate || getDhakaDateString(), 20),
          status: prevTest.status,
          notes: clampStr(prevTest.notes, BLUEPRINT_LIMITS.NOTES_MAX),
          isDeleted: true,
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        throw new Error(`Test record "${docId}" not found.`);
      }
    } else {
      await updateDoc(docRef, {
        isDeleted: true,
        updatedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Archive',
      moduleName,
      recordId: docId,
      previousValue: previous,
      newValue: { isDeleted: true },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${collectionName}/${docId}`);
  }
}

export async function softArchiveReportPair(
  actor: ActorContext,
  reportId: string,
  previousEntry?: ReportEntry | null,
  previousDelivery?: ReportDelivery | null,
  allowDeliveredOverride = false
): Promise<void> {
  const safeId = sanitizeId(previousEntry?.docId || previousDelivery?.docId || reportId);
  try {
    await runTransaction(db, async (tx) => {
      const entryRef = doc(db, 'report_entries', safeId);
      const deliveryRef = doc(db, 'report_deliveries', safeId);
      const entrySnap = await tx.get(entryRef);
      const deliverySnap = await tx.get(deliveryRef);

      const entryDelivered = entrySnap.exists() && entrySnap.data().currentStatus === 'Delivered';
      const deliveryDelivered = deliverySnap.exists() && deliverySnap.data().deliveryStatus === 'Delivered';
      if ((entryDelivered || deliveryDelivered) && !allowDeliveredOverride) {
        throw new Error(`DELIVERED_LOCKED: Report "${safeId}" is already delivered and cannot be archived by staff.`);
      }

      if (entrySnap.exists()) {
        tx.update(entryRef, {
          isDeleted: true,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
      if (deliverySnap.exists()) {
        tx.update(deliveryRef, {
          isDeleted: true,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Archive',
      moduleName: 'report_entries',
      recordId: safeId,
      previousValue: previousEntry ?? previousDelivery ?? null,
      newValue: { isDeleted: true, syncedPair: true },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('DELIVERED_LOCKED:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `report_entries/${safeId}`);
  }
}

export async function softArchiveReferralAndRpPair(
  actor: ActorContext,
  referralId: string,
  rpId: string,
  previousReferral?: Referral | null,
  previousRp?: RpRecord | null,
  allowVerifiedOverride = false
): Promise<void> {
  const hasRef = Boolean(referralId && referralId.trim());
  const safeRefId = hasRef ? sanitizeId(referralId) : '';
  const safeRpId = sanitizeId(rpId || (safeRefId ? `RP-${safeRefId}` : ''));
  try {
    await runTransaction(db, async (tx) => {
      const refRef = safeRefId ? doc(db, 'referrals', safeRefId) : null;
      const rpRef = doc(db, 'rp_records', safeRpId);
      const refSnap = refRef ? await tx.get(refRef) : null;
      const rpSnap = await tx.get(rpRef);

      if (rpSnap.exists() && rpSnap.data().rpStatus === 'Verified' && !allowVerifiedOverride) {
        throw new Error('RP_VERIFIED_LOCKED: Verified RP referrals can only be archived by Super Admin.');
      }

      if (refRef && refSnap?.exists()) {
        tx.update(refRef, {
          isDeleted: true,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
      if (rpSnap.exists()) {
        tx.update(rpRef, {
          isDeleted: true,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
      }
    });

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Archive',
      moduleName: 'referrals',
      recordId: safeRefId,
      previousValue: previousReferral ?? previousRp ?? null,
      newValue: { isDeleted: true, rpId: safeRpId, syncedPair: true },
    });
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('RP_VERIFIED_LOCKED:')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `referrals/${safeRefId}`);
  }
}

export async function saveHospitalSettings(
  actor: ActorContext,
  data: Omit<HospitalSettings, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  previous?: HospitalSettings | null
): Promise<void> {
  const path = 'settings/hospital_config';
  try {
    const snap = await getDoc(doc(db, 'settings', 'hospital_config'));
    const payload = {
      hospitalNameEn: clampStr(data.hospitalNameEn, 160),
      hospitalNameBn: clampStr(data.hospitalNameBn, 200),
      softwareTitleEn: clampStr(data.softwareTitleEn, 160),
      softwareTitleBn: clampStr(data.softwareTitleBn, 200),
      addressEn: clampStr(data.addressEn, 250),
      addressBn: clampStr(data.addressBn, 300),
      phone: clampStr(data.phone, 40),
      defaultLanguage: data.defaultLanguage,
      inChargeDefaultName: clampStr(data.inChargeDefaultName, 120),
      whatsappIntegrationNote: clampStr(data.whatsappIntegrationNote, 300),
      lastBackupExportAt: clampStr(data.lastBackupExportAt, 40),
      lastBackupExportBy: clampStr(data.lastBackupExportBy, 120),
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(doc(db, 'settings', 'hospital_config'), payload);
    } else {
      await setDoc(doc(db, 'settings', 'hospital_config'), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Edit',
      moduleName: 'settings',
      recordId: 'hospital_config',
      previousValue: previous ?? null,
      newValue: payload,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveDailyNotice(
  actor: ActorContext,
  data: Omit<DailyNotice, 'createdBy' | 'updatedBy' | 'createdAt' | 'updatedAt' | 'isDeleted' | 'docId'>,
  isEdit: boolean,
  previous?: DailyNotice | null
): Promise<string> {
  const noticeId = sanitizeId(data.noticeId || generateRecordId('NTC'));
  const path = `daily_notices/${noticeId}`;
  const payload = {
    noticeId,
    date: clampStr(data.date || getDhakaDateString(), 10),
    priority: data.priority,
    title: clampStr(data.title, BLUEPRINT_LIMITS.NAME_MAX),
    message: clampStr(data.message, BLUEPRINT_LIMITS.NOTES_MAX),
    shift: data.shift,
    authorName: clampStr(data.authorName || actor.username, BLUEPRINT_LIMITS.NAME_MAX),
    isActive: Boolean(data.isActive),
    isDeleted: false,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    if (isEdit) {
      await updateDoc(doc(db, 'daily_notices', noticeId), payload);
    } else {
      await setDoc(doc(db, 'daily_notices', noticeId), {
        ...payload,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
      });
    }
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: isEdit ? 'Edit' : 'Create',
      moduleName: 'daily_notices',
      recordId: noticeId,
      previousValue: previous ?? null,
      newValue: payload,
    });
    return noticeId;
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function toggleDailyNoticeActive(
  actor: ActorContext,
  noticeId: string,
  isActive: boolean
): Promise<void> {
  const safeId = sanitizeId(noticeId);
  try {
    await updateDoc(doc(db, 'daily_notices', safeId), {
      isActive,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Edit',
      moduleName: 'daily_notices',
      recordId: safeId,
      previousValue: { isActive: !isActive },
      newValue: { isActive },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `daily_notices/${safeId}`);
  }
}

export async function archiveDailyNotice(
  actor: ActorContext,
  noticeId: string
): Promise<void> {
  const safeId = sanitizeId(noticeId);
  try {
    await updateDoc(doc(db, 'daily_notices', safeId), {
      isActive: false,
      isDeleted: true,
      updatedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Archive',
      moduleName: 'daily_notices',
      recordId: safeId,
      previousValue: { isDeleted: false },
      newValue: { isDeleted: true, isActive: false },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `daily_notices/${safeId}`);
  }
}

/**
 * Super Admin baseline setup: Creates the 8 standard diagnostic test categories
 * and default role definitions if they do not exist yet.
 * No fake/placeholder staff names or phone numbers are seeded in production.
 */
export async function initializeHospitalBaseline(actor: ActorContext): Promise<{ staffAdded: number; categoriesAdded: number }> {
  const staffAdded = 0;
  let categoriesAdded = 0;

  try {
    const existingCats = await getDocs(query(collection(db, 'test_categories'), limit(10)));
    if (existingCats.empty) {
      const cats = [
        { id: 'CAT-LAB', nameEn: 'Lab', nameBn: 'ল্যাব', order: 1 },
        { id: 'CAT-XRAY', nameEn: 'X-Ray', nameBn: 'এক্সরে', order: 2 },
        { id: 'CAT-ECG', nameEn: 'ECG', nameBn: 'ইসিজি', order: 3 },
        { id: 'CAT-USG', nameEn: 'Ultrasound', nameBn: 'আল্ট্রাসনো', order: 4 },
        { id: 'CAT-ECHO', nameEn: 'Echo', nameBn: 'ইকো কার্ডিওগ্রাম', order: 5 },
        { id: 'CAT-CT', nameEn: 'CT Scan', nameBn: 'সিটি স্ক্যান', order: 6 },
        { id: 'CAT-OPG', nameEn: 'OPG', nameBn: 'ওপিজি', order: 7 },
        { id: 'CAT-HOSPITAL', nameEn: 'Hospital', nameBn: 'হাসপাতাল', order: 8 },
      ];
      const batch = writeBatch(db);
      for (const c of cats) {
        batch.set(doc(db, 'test_categories', c.id), {
          categoryId: c.id,
          nameEn: c.nameEn,
          nameBn: c.nameBn,
          sortOrder: c.order,
          status: 'Active',
          createdBy: actor.uid,
          updatedBy: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        categoriesAdded++;
      }
      await batch.commit();
    }

    await seedDefaultRoleDefinitions(actor);

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Create',
      moduleName: 'settings',
      recordId: 'baseline_init',
      previousValue: null,
      newValue: { staffAdded, categoriesAdded },
    });

    return { staffAdded, categoriesAdded };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'staff/test_categories');
  }
}

/**
 * Seeds default role definitions (super_admin, user_1, user_2, user_3, custom) in Firestore if empty.
 */
export async function seedDefaultRoleDefinitions(actor: ActorContext): Promise<void> {
  try {
    const existing = await getDocs(query(collection(db, 'roles'), limit(10)));
    if (!existing.empty) return;

    const { ROLE_PERMISSION_PRESETS } = await import('../types/hospital');
    const defs = [
      {
        roleId: 'super_admin',
        nameEn: 'Super Admin',
        nameBn: 'সুপার অ্যাডমিন',
        description: 'Full access to all modules, monthly locks, users, permissions, and backups.',
        defaultModules: ROLE_PERMISSION_PRESETS.super_admin,
      },
      {
        roleId: 'user_1',
        nameEn: 'User 1: Full Operations',
        nameBn: 'ইউজার ১: সম্পূর্ণ কার্যক্রম',
        description: 'Full access to all operational hospital modules (admin controls stay Super Admin only).',
        defaultModules: ROLE_PERMISSION_PRESETS.user_1,
      },
      {
        roleId: 'user_2',
        nameEn: 'User 2: Full Operations',
        nameBn: 'ইউজার ২: সম্পূর্ণ কার্যক্রম',
        description: 'Full access to all operational hospital modules (admin controls stay Super Admin only).',
        defaultModules: ROLE_PERMISSION_PRESETS.user_2,
      },
      {
        roleId: 'user_3',
        nameEn: 'User 3: Full Operations',
        nameBn: 'ইউজার ৩: সম্পূর্ণ কার্যক্রম',
        description: 'Full access to all operational hospital modules (admin controls stay Super Admin only).',
        defaultModules: ROLE_PERMISSION_PRESETS.user_3,
      },
      {
        roleId: 'custom',
        nameEn: 'Custom Staff Role',
        nameBn: 'কাস্টম স্টাফ রোল',
        description: 'Customizable module permissions assigned by Super Admin.',
        defaultModules: ROLE_PERMISSION_PRESETS.custom,
      },
    ];

    const batch = writeBatch(db);
    for (const d of defs) {
      batch.set(doc(db, 'roles', d.roleId), {
        ...d,
        createdBy: actor.uid,
        updatedBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'roles');
  }
}

/**
 * Super Admin full database JSON backup across all operational collections.
 */
export async function gatherFullHospitalBackup(actor: ActorContext): Promise<Record<string, unknown>> {
  const collections = [
    'users',
    'authorized_emails',
    'roles',
    'permissions',
    'doctors',
    'staff',
    'marketing_persons',
    'patients',
    'appointments',
    'referrals',
    'rp_records',
    'report_entries',
    'report_deliveries',
    'phone_calls',
    'test_categories',
    'tests',
    'price_history',
    'ot_records',
    'ultrasound_accounts',
    'ecg_accounts',
    'monthly_account_closures',
    'daily_notices',
    'settings',
  ];

  const backupData: Record<string, unknown> = {
    exportedAt: new Date().toISOString(),
    exportedBy: actor.username,
    timezone: 'Asia/Dhaka',
    collections: {},
  };

  try {
    const colMap: Record<string, unknown[]> = {};
    for (const colName of collections) {
      const snap = await getDocs(query(collection(db, colName)));
      colMap[colName] = snap.docs.map((d) => ({ _docId: d.id, ...d.data() }));
    }
    backupData.collections = colMap;

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Export',
      moduleName: 'backup',
      recordId: `BKP-${getDhakaDateString()}`,
      previousValue: null,
      newValue: { collectionsCount: collections.length },
    });

    return backupData;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'backup_export');
  }
}

const RESTORABLE_COLLECTIONS = new Set([
  'roles',
  'doctors',
  'staff',
  'marketing_persons',
  'patients',
  'appointments',
  'referrals',
  'rp_records',
  'report_entries',
  'report_deliveries',
  'phone_calls',
  'test_categories',
  'tests',
  'price_history',
  'ot_records',
  'ultrasound_accounts',
  'ecg_accounts',
  'monthly_account_closures',
  'daily_notices',
  'settings',
]);

/**
 * Super Admin JSON backup restoration (safe upsert by _docId / known record ID).
 */
export async function restoreHospitalBackup(
  actor: ActorContext,
  collectionsData: Record<string, unknown[]>
): Promise<{ collectionsRestored: number; recordsRestored: number }> {
  let collectionsRestored = 0;
  let recordsRestored = 0;

  try {
    for (const [colName, docs] of Object.entries(collectionsData)) {
      if (!RESTORABLE_COLLECTIONS.has(colName) || !Array.isArray(docs) || docs.length === 0) {
        continue;
      }
      collectionsRestored += 1;
      for (const rawItem of docs) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = { ...(rawItem as Record<string, unknown>) };
        const explicitId =
          typeof item._docId === 'string' && item._docId.trim()
            ? item._docId.trim()
            : typeof item.docId === 'string' && item.docId.trim()
            ? item.docId.trim()
            : typeof item.id === 'string' && item.id.trim()
            ? item.id.trim()
            : typeof item.patientId === 'string' && item.patientId.trim()
            ? item.patientId.trim()
            : typeof item.doctorId === 'string' && item.doctorId.trim()
            ? item.doctorId.trim()
            : typeof item.staffId === 'string' && item.staffId.trim()
            ? item.staffId.trim()
            : typeof item.marketingId === 'string' && item.marketingId.trim()
            ? item.marketingId.trim()
            : typeof item.appointmentId === 'string' && item.appointmentId.trim()
            ? item.appointmentId.trim()
            : typeof item.referralId === 'string' && item.referralId.trim()
            ? item.referralId.trim()
            : typeof item.rpId === 'string' && item.rpId.trim()
            ? item.rpId.trim()
            : typeof item.reportId === 'string' && item.reportId.trim()
            ? item.reportId.trim()
            : typeof item.callId === 'string' && item.callId.trim()
            ? item.callId.trim()
            : typeof item.testId === 'string' && item.testId.trim()
            ? item.testId.trim()
            : typeof item.otRecordId === 'string' && item.otRecordId.trim()
            ? item.otRecordId.trim()
            : typeof item.entryId === 'string' && item.entryId.trim()
            ? item.entryId.trim()
            : typeof item.closureId === 'string' && item.closureId.trim()
            ? item.closureId.trim()
            : typeof item.noticeId === 'string' && item.noticeId.trim()
            ? item.noticeId.trim()
            : '';

        if (!explicitId) continue;
        delete item._docId;
        await setDoc(doc(db, colName, explicitId), {
          ...item,
          updatedBy: actor.uid,
          updatedAt: serverTimestamp(),
        });
        recordsRestored += 1;
      }
    }

    await recordAuditLog({
      actorUid: actor.uid,
      username: actor.username,
      actionType: 'Edit',
      moduleName: 'backup_restore',
      recordId: `RST-${getDhakaDateString()}`,
      previousValue: null,
      newValue: { collectionsRestored, recordsRestored },
    });

    return { collectionsRestored, recordsRestored };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'backup_restore');
  }
}
