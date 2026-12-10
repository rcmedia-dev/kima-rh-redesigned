import { AppwriteException, Query } from 'appwrite';
import type {
  AttendanceRecord,
  CalendarEvent,
  LeaveRequest,
  Shift,
  ShiftAssignment,
} from '../../mockData';
import { getDeviceId } from '../device';
import { APPWRITE_DATABASE_ID, databases } from './client';
import { getRemoteTenant } from './tenantContext';
import { buildDocumentPermissions } from './permissions';

const DB = APPWRITE_DATABASE_ID;

const nowIso = () => new Date().toISOString();
const dateOnly = (value: unknown) => String(value ?? '').slice(0, 10);

type RemoteDocument = Record<string, unknown> & {
  $id: string;
  $updatedAt?: string;
  deletedAt?: string | null;
};

export interface JornadaSnapshot {
  attendance: AttendanceRecord[];
  leaveRequests: LeaveRequest[];
  shifts: Shift[];
  shiftAssignments: ShiftAssignment[];
  events: CalendarEvent[];
}

export type JornadaCollection =
  | 'attendance_records'
  | 'leave_requests'
  | 'shifts'
  | 'shift_assignments'
  | 'events';

type JornadaRecord =
  | AttendanceRecord
  | LeaveRequest
  | Shift
  | ShiftAssignment
  | CalendarEvent;

const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const stringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

const toAttendance = (doc: RemoteDocument): AttendanceRecord => ({
  id: doc.$id,
  employeeId: str(doc.employeeId),
  employee: str(doc.employee),
  department: str(doc.department),
  date: dateOnly(doc.date),
  entry: str(doc.entry),
  exit: str(doc.exit),
  status:
    doc.status === 'Atraso' || doc.status === 'Ausente' || doc.status === 'Férias'
      ? doc.status
      : 'Presente',
  notes: str(doc.notes),
});

const toLeave = (doc: RemoteDocument): LeaveRequest => ({
  id: doc.$id,
  employeeId: str(doc.employeeId),
  employee: str(doc.employee),
  department: str(doc.department),
  type:
    doc.type === 'Médica' ||
    doc.type === 'Maternidade' ||
    doc.type === 'Pessoal' ||
    doc.type === 'Sem vencimento'
      ? doc.type
      : 'Férias',
  startDate: dateOnly(doc.startDate),
  endDate: dateOnly(doc.endDate),
  days: num(doc.days),
  workingDays: num(doc.workingDays),
  status:
    doc.status === 'Aprovada' || doc.status === 'Rejeitada' ? doc.status : 'Pendente',
  reason: str(doc.reason),
  attachmentName: str(doc.attachmentName),
  decidedAt: str(doc.decidedAt) || undefined,
  decisionNote: str(doc.decisionNote) || undefined,
});

const toShift = (doc: RemoteDocument): Shift => {
  const employeeIds = stringArray(doc.employeeIds);

  return {
    id: doc.$id,
    name: str(doc.name),
    shift: doc.shift === 'Tarde' || doc.shift === 'Noite' ? doc.shift : 'Manhã',
    days: stringArray(doc.days),
    department: str(doc.department),
    startTime: str(doc.startTime, '08:00'),
    endTime: str(doc.endTime, '17:00'),
    breakMinutes: num(doc.breakMinutes, 60),
    toleranceMinutes: num(doc.toleranceMinutes, 10),
    requiredHeadcount: Math.max(1, num(doc.requiredHeadcount, 1)),
    employeeIds,
    employees: employeeIds.length,
    status: doc.status === 'Inativa' ? 'Inativa' : 'Ativa',
    notes: str(doc.notes),
  };
};

const toShiftAssignment = (doc: RemoteDocument): ShiftAssignment => ({
  id: doc.$id,
  shiftId: str(doc.shiftId),
  employeeId: str(doc.employeeId),
  date: dateOnly(doc.date),
});

const toEvent = (doc: RemoteDocument): CalendarEvent => ({
  id: doc.$id,
  title: str(doc.title),
  type:
    doc.type === 'Formação' ||
    doc.type === 'Reunião' ||
    doc.type === 'Entrevista' ||
    doc.type === 'Avaliação'
      ? doc.type
      : 'Evento interno',
  date: dateOnly(doc.date),
  startTime: str(doc.startTime),
  endTime: str(doc.endTime),
  location: str(doc.location),
  responsible: str(doc.responsible),
  participantIds: stringArray(doc.participantIds),
  participants: num(doc.participants),
  status:
    doc.status === 'Pendente' || doc.status === 'Cancelado' ? doc.status : 'Confirmado',
  description: str(doc.description),
});

const syncData = () => ({
  version: 1,
  clientUpdatedAt: nowIso(),
  originDevice: getDeviceId(),
  deletedAt: null,
});

const attendanceData = (record: AttendanceRecord) => ({
  tenantId: getRemoteTenant(),
  employeeId: record.employeeId,
  employee: record.employee,
  department: record.department,
  date: record.date,
  entry: record.entry,
  exit: record.exit,
  status: record.status,
  notes: record.notes,
  ...syncData(),
});

const leaveData = (request: LeaveRequest) => ({
  tenantId: getRemoteTenant(),
  employeeId: request.employeeId,
  employee: request.employee,
  department: request.department,
  type: request.type,
  startDate: request.startDate,
  endDate: request.endDate,
  days: request.days,
  workingDays: request.workingDays,
  status: request.status,
  reason: request.reason,
  attachmentName: request.attachmentName,
  decidedAt: request.decidedAt ?? null,
  decisionNote: request.decisionNote ?? null,
  ...syncData(),
});

const shiftData = (shift: Shift) => ({
  tenantId: getRemoteTenant(),
  name: shift.name,
  shift: shift.shift,
  days: shift.days,
  department: shift.department,
  startTime: shift.startTime,
  endTime: shift.endTime,
  breakMinutes: shift.breakMinutes,
  toleranceMinutes: shift.toleranceMinutes,
  requiredHeadcount: shift.requiredHeadcount,
  employeeIds: shift.employeeIds,
  status: shift.status,
  notes: shift.notes,
  ...syncData(),
});

const assignmentData = (assignment: ShiftAssignment) => ({
  tenantId: getRemoteTenant(),
  shiftId: assignment.shiftId,
  employeeId: assignment.employeeId,
  date: assignment.date,
  ...syncData(),
});

const eventData = (event: CalendarEvent) => ({
  tenantId: getRemoteTenant(),
  title: event.title,
  type: event.type,
  date: event.date,
  startTime: event.startTime,
  endTime: event.endTime,
  location: event.location,
  responsible: event.responsible,
  participantIds: event.participantIds,
  participants: event.participants,
  status: event.status,
  description: event.description,
  ...syncData(),
});

const isNotFound = (error: unknown) =>
  error instanceof AppwriteException && error.code === 404;

async function listCollection(collection: JornadaCollection): Promise<RemoteDocument[]> {
  try {
    const response = await databases.listDocuments(DB, collection, [
      Query.equal('tenantId', getRemoteTenant()),
      Query.limit(500),
    ]);
    return response.documents as unknown as RemoteDocument[];
  } catch (error) {
    if (isNotFound(error)) return [];
    throw error;
  }
}

async function upsertDocument(
  collection: JornadaCollection,
  id: string,
  data: Record<string, unknown>
) {
  const permissions = await buildDocumentPermissions();

  try {
    await databases.updateDocument(DB, collection, id, data, permissions);
  } catch (error) {
    if (!isNotFound(error)) throw error;
    await databases.createDocument(DB, collection, id, data, permissions);
  }
}

/** Carrega toda a jornada partilhada (frequência, licenças, escalas e eventos). */
export async function loadJornadaSnapshot(): Promise<JornadaSnapshot> {
  const [attendance, leave, shifts, assignments, events] = await Promise.all([
    listCollection('attendance_records'),
    listCollection('leave_requests'),
    listCollection('shifts'),
    listCollection('shift_assignments'),
    listCollection('events'),
  ]);

  return {
    attendance: attendance.filter((doc) => !doc.deletedAt).map(toAttendance),
    leaveRequests: leave.filter((doc) => !doc.deletedAt).map(toLeave),
    shifts: shifts.filter((doc) => !doc.deletedAt).map(toShift),
    shiftAssignments: assignments.filter((doc) => !doc.deletedAt).map(toShiftAssignment),
    events: events.filter((doc) => !doc.deletedAt).map(toEvent),
  };
}

export async function pushAttendance(record: AttendanceRecord) {
  await upsertDocument('attendance_records', record.id, attendanceData(record));
}

export async function pushLeaveRequest(request: LeaveRequest) {
  await upsertDocument('leave_requests', request.id, leaveData(request));
}

export async function pushShift(shift: Shift) {
  await upsertDocument('shifts', shift.id, shiftData(shift));
}

export async function pushShiftAssignment(assignment: ShiftAssignment) {
  await upsertDocument('shift_assignments', assignment.id, assignmentData(assignment));
}

export async function pushEvent(event: CalendarEvent) {
  await upsertDocument('events', event.id, eventData(event));
}

export async function pushJornadaRecord(
  collection: JornadaCollection,
  record: JornadaRecord
) {
  switch (collection) {
    case 'attendance_records':
      return pushAttendance(record as AttendanceRecord);
    case 'leave_requests':
      return pushLeaveRequest(record as LeaveRequest);
    case 'shifts':
      return pushShift(record as Shift);
    case 'shift_assignments':
      return pushShiftAssignment(record as ShiftAssignment);
    case 'events':
      return pushEvent(record as CalendarEvent);
  }
}

export async function softDeleteJornada(collection: JornadaCollection, id: string) {
  try {
    await databases.updateDocument(
      DB,
      collection,
      id,
      { deletedAt: nowIso(), clientUpdatedAt: nowIso(), originDevice: getDeviceId() },
      await buildDocumentPermissions()
    );
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
}
