import { AppwriteException, ID, Permission, Query, Role } from 'appwrite';
import type {
  AttendancePointSettings,
  AttendanceRecord,
  CalendarEvent,
  Circular,
  Employee,
  LeaveRequest,
  PayrollEntry,
  PayrollStatus,
  Shift,
  ShiftAssignment,
} from '../types';
import { DEFAULT_ATTENDANCE_POINT_SETTINGS } from '../types';
import { DATABASE_ID, databases } from './client';
import { getTenantId } from './tenantContext';

const DB = DATABASE_ID;

const documentPermissions = () => [
  Permission.read(Role.team(getTenantId())),
  Permission.update(Role.team(getTenantId())),
  Permission.delete(Role.team(getTenantId())),
];

type RemoteDocument = Record<string, unknown> & { $id: string; $updatedAt?: string };

const str = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;
const num = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const dateOnly = (value: unknown) => str(value).slice(0, 10);
const nowIso = () => new Date().toISOString();

const toAttendanceStatus = (value: unknown): AttendanceRecord['status'] => {
  switch (value) {
    case 'Atraso':
    case 'Ausente':
    case 'Férias':
      return value;
    default:
      return 'Presente';
  }
};

const toPayrollStatus = (value: unknown): PayrollStatus => {
  switch (value) {
    case 'Aprovado':
    case 'Fechado':
    case 'Pago':
    case 'Em revisão':
      return value;
    default:
      return 'Rascunho';
  }
};

export const toEmployee = (doc: RemoteDocument): Employee => ({
  id: doc.$id,
  employeeNumber: str(doc.employeeNumber),
  nif: str(doc.nif),
  name: str(doc.name),
  email: str(doc.email),
  phone: str(doc.phone),
  location: str(doc.location),
  department: str(doc.department),
  role: str(doc.role),
  salary: num(doc.salary),
  status: doc.status === 'Inativo' ? 'Inativo' : 'Ativo',
  joinDate: dateOnly(doc.joinDate),
  contract:
    doc.contract === 'Contrato' || doc.contract === 'Estágio' ? doc.contract : 'Efetivo',
  notes: str(doc.notes),
  accountUserId: str(doc.accountUserId) || undefined,
  photoUrl: str(doc.photoUrl) || undefined,
});

export const toAttendance = (doc: RemoteDocument): AttendanceRecord => ({
  id: doc.$id,
  employeeId: str(doc.employeeId),
  employee: str(doc.employee),
  department: str(doc.department),
  date: dateOnly(doc.date),
  entry: str(doc.entry),
  exit: str(doc.exit),
  status: toAttendanceStatus(doc.status),
  notes: str(doc.notes),
});

export const toPayroll = (doc: RemoteDocument): PayrollEntry => ({
  id: doc.$id,
  employeeId: str(doc.employeeId),
  period: str(doc.period, nowIso().slice(0, 7)),
  employee: str(doc.employee),
  role: str(doc.role),
  department: str(doc.department),
  salary: num(doc.salary),
  allowances: num(doc.allowances),
  deductions: num(doc.deductions),
  overtime: num(doc.overtime),
  absenceDeductions: num(doc.absenceDeductions),
  status: toPayrollStatus(doc.status),
  notes: str(doc.notes),
  approvedAt: str(doc.approvedAt) || undefined,
  paidAt: str(doc.paidAt) || undefined,
  lockedAt: str(doc.lockedAt) || undefined,
});

export const toLeave = (doc: RemoteDocument): LeaveRequest => ({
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

export const toEvent = (doc: RemoteDocument): CalendarEvent => ({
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
  participantIds: Array.isArray(doc.participantIds)
    ? doc.participantIds.filter((id): id is string => typeof id === 'string')
    : [],
  participants: num(doc.participants),
  status:
    doc.status === 'Pendente' || doc.status === 'Cancelado' ? doc.status : 'Confirmado',
  description: str(doc.description),
});

export const toCircular = (doc: RemoteDocument): Circular => ({
  id: doc.$id,
  title: str(doc.title),
  category:
    doc.category === 'Salários' ||
    doc.category === 'Manutenção' ||
    doc.category === 'RH' ||
    doc.category === 'Urgente'
      ? doc.category
      : 'Geral',
  summary: str(doc.summary),
  bodyHtml: str(doc.bodyHtml),
  bodyText: str(doc.bodyText),
  audienceType:
    doc.audienceType === 'Departamentos' || doc.audienceType === 'Colaboradores'
      ? doc.audienceType
      : 'Todos',
  audienceDepartments: Array.isArray(doc.audienceDepartments)
    ? doc.audienceDepartments.filter((item): item is string => typeof item === 'string')
    : [],
  audienceEmployeeIds: Array.isArray(doc.audienceEmployeeIds)
    ? doc.audienceEmployeeIds.filter((item): item is string => typeof item === 'string')
    : [],
  status:
    doc.status === 'Rascunho' || doc.status === 'Arquivado' ? doc.status : 'Publicado',
  pinned: doc.pinned === true,
  publishedAt: str(doc.publishedAt) || undefined,
  expiresAt: str(doc.expiresAt) || undefined,
  authorId: str(doc.authorId),
  authorName: str(doc.authorName),
  createdAt: str(doc.createdAt) || str(doc.$createdAt) || nowIso(),
});

export const toShift = (doc: RemoteDocument): Shift => {
  const employeeIds = Array.isArray(doc.employeeIds)
    ? doc.employeeIds.filter((id): id is string => typeof id === 'string')
    : [];

  return {
    id: doc.$id,
    name: str(doc.name),
    shift: doc.shift === 'Tarde' || doc.shift === 'Noite' ? doc.shift : 'Manhã',
    days: Array.isArray(doc.days)
      ? doc.days.filter((day): day is string => typeof day === 'string')
      : [],
    department: str(doc.department),
    startTime: str(doc.startTime, '08:00'),
    endTime: str(doc.endTime, '17:00'),
    breakMinutes: num(doc.breakMinutes, 60),
    toleranceMinutes: num(doc.toleranceMinutes, 10),
    requiredHeadcount: Math.max(1, num(doc.requiredHeadcount, 1)),
    employeeIds,
    status: doc.status === 'Inativa' ? 'Inativa' : 'Ativa',
    notes: str(doc.notes),
  };
};

export const toShiftAssignment = (doc: RemoteDocument): ShiftAssignment => ({
  id: doc.$id,
  shiftId: str(doc.shiftId),
  employeeId: str(doc.employeeId),
  date: dateOnly(doc.date),
});

const tenantQueries = () => [Query.equal('tenantId', getTenantId())];

export interface CompanyBranding {
  name: string;
  logoUrl: string;
}

/** Nome e logótipo publicados pelo desktop no documento do tenant. */
export async function getCompanyBranding(): Promise<CompanyBranding> {
  try {
    const doc = (await databases.getDocument(
      DB,
      'tenants',
      `tenant-${getTenantId()}`
    )) as unknown as RemoteDocument;

    return { name: str(doc.name, 'Kima RH'), logoUrl: str(doc.logoUrl) };
  } catch {
    return { name: 'Kima RH', logoUrl: '' };
  }
}

/**
 * Colaborador ligado à conta que iniciou sessão.
 * Procura pelo `accountUserId` (vinculação do convite), depois pelo e-mail
 * da conta e, por retrocompatibilidade, pelo nome.
 */
export async function findEmployee(session: {
  userId?: string;
  email: string;
  name: string;
}): Promise<Employee | null> {
  const email = session.email.trim().toLowerCase();
  const name = session.name.trim();
  const attempts: { field: string; value: string }[] = [];

  if (session.userId) attempts.push({ field: 'accountUserId', value: session.userId });
  if (email) attempts.push({ field: 'email', value: email });
  if (name) attempts.push({ field: 'name', value: name });

  for (const attempt of attempts) {
    try {
      const response = await databases.listDocuments(DB, 'employees', [
        ...tenantQueries(),
        Query.equal(attempt.field, attempt.value),
        Query.limit(1),
      ]);

      const doc = response.documents[0] as unknown as RemoteDocument | undefined;
      if (doc) return toEmployee(doc);
    } catch (error) {
      // `accountUserId` pode ainda não existir em bases de dados antigas;
      // nesse caso continua para o fallback por e-mail/nome.
      if (error instanceof AppwriteException && error.code === 400) continue;
      throw error;
    }
  }

  return null;
}

/** Registo de ponto do colaborador (mais recentes primeiro). */
export async function listAttendance(employeeId: string): Promise<AttendanceRecord[]> {
  const response = await databases.listDocuments(DB, 'attendance_records', [
    ...tenantQueries(),
    Query.equal('employeeId', employeeId),
    Query.orderDesc('date'),
    Query.limit(200),
  ]);

  return (response.documents as unknown as RemoteDocument[])
    .map(toAttendance)
    .filter((record) => record.date);
}

export interface AttendanceDraft {
  employeeId: string;
  employee: string;
  department: string;
  date: string;
  entry: string;
  exit: string;
  status: AttendanceRecord['status'];
  notes: string;
}

/** Cria o registo de ponto do dia na BD partilhada. */
export async function createAttendance(draft: AttendanceDraft): Promise<AttendanceRecord> {
  const doc = await databases.createDocument(
    DB,
    'attendance_records',
    ID.unique(),
    {
      tenantId: getTenantId(),
      ...draft,
      version: 1,
      clientUpdatedAt: nowIso(),
      originDevice: 'mobile',
    },
    documentPermissions()
  );

  return toAttendance(doc as unknown as RemoteDocument);
}

/** Fecha o registo de ponto (saída). */
export async function closeAttendance(
  id: string,
  exit: string,
  status: AttendanceRecord['status']
): Promise<AttendanceRecord> {
  const doc = await databases.updateDocument(DB, 'attendance_records', id, {
    exit,
    status,
    clientUpdatedAt: nowIso(),
    originDevice: 'mobile',
  });

  return toAttendance(doc as unknown as RemoteDocument);
}

/** Pedidos de férias/licença do colaborador (mais recentes primeiro). */
export async function listLeave(employeeId: string): Promise<LeaveRequest[]> {
  const response = await databases.listDocuments(DB, 'leave_requests', [
    ...tenantQueries(),
    Query.equal('employeeId', employeeId),
    Query.orderDesc('startDate'),
    Query.limit(200),
  ]);

  return (response.documents as unknown as RemoteDocument[])
    .map(toLeave)
    .filter((request) => request.startDate);
}

export interface LeaveDraft {
  employeeId: string;
  employee: string;
  department: string;
  type: LeaveRequest['type'];
  startDate: string;
  endDate: string;
  days: number;
  workingDays: number;
  status: LeaveRequest['status'];
  reason: string;
  attachmentName: string;
}

/** Cria um pedido de férias na BD partilhada (para o RH aprovar). */
export async function createLeave(draft: LeaveDraft): Promise<LeaveRequest> {
  const doc = await databases.createDocument(
    DB,
    'leave_requests',
    ID.unique(),
    {
      tenantId: getTenantId(),
      ...draft,
      version: 1,
      clientUpdatedAt: nowIso(),
      originDevice: 'mobile',
    },
    documentPermissions()
  );

  return toLeave(doc as unknown as RemoteDocument);
}

/** Recibos de vencimento do colaborador. */
export async function listPayroll(employeeId: string): Promise<PayrollEntry[]> {
  const response = await databases.listDocuments(DB, 'payroll_entries', [
    ...tenantQueries(),
    Query.equal('employeeId', employeeId),
    Query.orderDesc('period'),
    Query.limit(200),
  ]);

  return (response.documents as unknown as RemoteDocument[])
    .map(toPayroll)
    .filter((entry) => entry.period);
}

/** Escalas ativas partilhadas com o desktop. */
export async function listShifts(): Promise<Shift[]> {
  try {
    const response = await databases.listDocuments(DB, 'shifts', [
      ...tenantQueries(),
      Query.limit(200),
    ]);

    return (response.documents as unknown as RemoteDocument[])
      .map(toShift)
      .filter((shift) => shift.name && shift.status === 'Ativa')
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    // A coleção pode ainda não existir em bases de dados antigas.
    if (error instanceof AppwriteException && error.code === 404) return [];
    throw error;
  }
}

/** Atribuições de escala do colaborador (roster). */
export async function listShiftAssignments(employeeId: string): Promise<ShiftAssignment[]> {
  try {
    const response = await databases.listDocuments(DB, 'shift_assignments', [
      ...tenantQueries(),
      Query.equal('employeeId', employeeId),
      Query.orderAsc('date'),
      Query.limit(500),
    ]);

    return (response.documents as unknown as RemoteDocument[])
      .map(toShiftAssignment)
      .filter((assignment) => assignment.date);
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 404) return [];
    throw error;
  }
}

/** Metadados dos comunicados publicados (o HTML é carregado ao abrir). */
export async function listCirculars(): Promise<Circular[]> {
  try {
    const response = await databases.listDocuments(DB, 'circulars', [
      ...tenantQueries(),
      Query.equal('status', 'Publicado'),
      Query.select([
        'tenantId',
        'title',
        'category',
        'summary',
        'audienceType',
        'audienceDepartments',
        'audienceEmployeeIds',
        'status',
        'pinned',
        'publishedAt',
        'expiresAt',
        'authorId',
        'authorName',
        'deletedAt',
      ]),
      Query.orderDesc('publishedAt'),
      Query.limit(60),
    ]);

    return (response.documents as unknown as RemoteDocument[])
      .filter((doc) => !doc.deletedAt)
      .map(toCircular)
      .filter((circular) => circular.title && circular.publishedAt);
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 404) return [];
    throw error;
  }
}

/** Comunicado completo, incluindo o HTML do corpo. */
export async function getCircular(id: string): Promise<Circular | null> {
  try {
    const doc = await databases.getDocument(DB, 'circulars', id);
    return toCircular(doc as unknown as RemoteDocument);
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 404) return null;
    throw error;
  }
}

/** Eventos e comunicados da empresa (fonte partilhada com o desktop). */
export async function listEvents(): Promise<CalendarEvent[]> {
  try {
    const response = await databases.listDocuments(DB, 'events', [
      ...tenantQueries(),
      Query.orderAsc('date'),
      Query.limit(100),
    ]);

    return (response.documents as unknown as RemoteDocument[])
      .map(toEvent)
      .filter((event) => event.date);
  } catch (error) {
    // A coleção de eventos é opcional: sem ela o portal mostra a agenda vazia.
    if (error instanceof AppwriteException && error.code === 404) return [];
    throw error;
  }
}

/** Configuração de ponto publicada pelo RH (método e descontos automáticos). */
export async function getAttendancePointSettings(): Promise<AttendancePointSettings> {
  try {
    const response = await databases.listDocuments(DB, 'attendance_settings', [
      ...tenantQueries(),
      Query.limit(1),
    ]);

    const doc = response.documents[0] as unknown as RemoteDocument | undefined;
    if (!doc) return DEFAULT_ATTENDANCE_POINT_SETTINGS;

    return {
      method: doc.method === 'Biométrico' ? 'Biométrico' : 'QR Code',
      qrValiditySeconds: Math.max(15, num(doc.qrValiditySeconds, 60)),
      autoDeductions: doc.autoDeductions !== false,
    };
  } catch (error) {
    // Coleção ainda não provisionada: assume o método por omissão.
    if (error instanceof AppwriteException && (error.code === 404 || error.code === 400)) {
      return DEFAULT_ATTENDANCE_POINT_SETTINGS;
    }
    throw error;
  }
}

/** Mensagem amigável para falhas de leitura/escrita na BD. */
export function describeDbError(error: unknown): string {
  if (error instanceof AppwriteException) {
    if (error.code === 401 || error.code === 403) {
      return 'Sessão expirada. Volte a iniciar sessão.';
    }
    if (error.code === 404) {
      return 'Base de dados incompleta. Peça ao RH para preparar a empresa no Kima RH.';
    }
    return error.message || 'Não foi possível concluir a operação.';
  }

  if (error instanceof TypeError) {
    return 'Sem ligação ao servidor. Verifique os dados móveis ou o Wi-Fi.';
  }

  return error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
}
