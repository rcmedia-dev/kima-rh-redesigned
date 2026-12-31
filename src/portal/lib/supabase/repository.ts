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
import { requireSupabase } from './client';
import { newId } from '../../../lib/id';
import { getTenantId } from './tenantContext';

type RowData = Record<string, unknown>;

interface TableRow {
  id: string;
  tenant_id: string;
  data: RowData;
  client_updated_at?: string | null;
  deleted_at?: string | null;
  origin_device?: string | null;
  version?: number | null;
  created_at?: string;
}

type RemoteDocument = RowData & { $id: string };

/** Linha da BD → documento camelCase com `$id` (igual ao modelo anterior). */
const rowToDoc = (row: TableRow): RemoteDocument => ({
  ...(row.data ?? {}),
  $id: row.id,
  $createdAt: row.created_at ?? '',
});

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

interface ListOptions {
  filters?: Record<string, string>;
  orderBy?: string;
  ascending?: boolean;
  limit?: number;
}

/** Lista linhas do tenant ativo, com filtros por campos de `data`. */
async function listRows(table: string, options: ListOptions = {}): Promise<RemoteDocument[]> {
  const supabase = requireSupabase();
  const { filters = {}, orderBy, ascending = false, limit = 500 } = options;

  let query = supabase
    .from(table)
    .select('*')
    .eq('tenant_id', getTenantId())
    .is('deleted_at', null);

  for (const [key, value] of Object.entries(filters)) {
    query = query.filter(`data->>${key}`, 'eq', value);
  }

  if (orderBy) {
    query = query.order(`data->>${orderBy}`, { ascending });
  }

  const { data, error } = await query.limit(limit);
  if (error) throw error;

  return ((data ?? []) as unknown as TableRow[]).map(rowToDoc);
}

function assertTenant(): string {
  const tenantId = getTenantId();
  if (!tenantId) throw new Error('A conta não está ligada a nenhuma empresa.');
  return tenantId;
}

async function insertRow(
  table: string,
  data: RowData
): Promise<RemoteDocument> {
  const supabase = requireSupabase();
  const tenantId = assertTenant();
  const now = nowIso();

  const { data: row, error } = await supabase
    .from(table)
    .insert({
      id: newId(),
      tenant_id: tenantId,
      data,
      client_updated_at: now,
      origin_device: 'mobile',
      version: 1,
    })
    .select('*')
    .single();
  if (error) throw error;

  return rowToDoc(row as unknown as TableRow);
}

export interface CompanyBranding {
  name: string;
  logoUrl: string;
}

/** Nome e logótipo publicados pelo desktop no documento do tenant. */
export async function getCompanyBranding(): Promise<CompanyBranding> {
  try {
    const tenantId = getTenantId();
    if (!tenantId) return { name: 'Kima RH', logoUrl: '' };

    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('tenants')
      .select('*')
      .eq('id', tenantId)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .maybeSingle();
    if (error || !data) return { name: 'Kima RH', logoUrl: '' };

    const doc = rowToDoc(data as unknown as TableRow);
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
    const docs = await listRows('employees', {
      filters: { [attempt.field]: attempt.value },
      limit: 1,
    });
    if (docs[0]) return toEmployee(docs[0]);
  }

  return null;
}

/** Registo de ponto do colaborador (mais recentes primeiro). */
export async function listAttendance(employeeId: string): Promise<AttendanceRecord[]> {
  const docs = await listRows('attendance_records', {
    filters: { employeeId },
    orderBy: 'date',
    ascending: false,
    limit: 200,
  });

  return docs.map(toAttendance).filter((record) => record.date);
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
  const doc = await insertRow('attendance_records', { ...draft });
  return toAttendance(doc);
}

/** Fecha o registo de ponto (saída). */
export async function closeAttendance(
  id: string,
  exit: string,
  status: AttendanceRecord['status']
): Promise<AttendanceRecord> {
  const supabase = requireSupabase();
  const tenantId = assertTenant();

  const { data: existing, error: fetchError } = await supabase
    .from('attendance_records')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (fetchError) throw fetchError;
  if (!existing) throw new Error('Registo de ponto não encontrado.');

  const row = existing as unknown as TableRow;
  const { data: updated, error } = await supabase
    .from('attendance_records')
    .update({
      data: { ...(row.data ?? {}), exit, status },
      client_updated_at: nowIso(),
      origin_device: 'mobile',
      version: (row.version ?? 1) + 1,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId)
    .select('*')
    .single();
  if (error) throw error;

  return toAttendance(rowToDoc(updated as unknown as TableRow));
}

/** Pedidos de férias/licença do colaborador (mais recentes primeiro). */
export async function listLeave(employeeId: string): Promise<LeaveRequest[]> {
  const docs = await listRows('leave_requests', {
    filters: { employeeId },
    orderBy: 'startDate',
    ascending: false,
    limit: 200,
  });

  return docs.map(toLeave).filter((request) => request.startDate);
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
  const doc = await insertRow('leave_requests', { ...draft });
  return toLeave(doc);
}

/** Recibos de vencimento do colaborador. */
export async function listPayroll(employeeId: string): Promise<PayrollEntry[]> {
  const docs = await listRows('payroll_entries', {
    filters: { employeeId },
    orderBy: 'period',
    ascending: false,
    limit: 200,
  });

  return docs.map(toPayroll).filter((entry) => entry.period);
}

/** Escalas ativas partilhadas com o desktop. */
export async function listShifts(): Promise<Shift[]> {
  const docs = await listRows('shifts', { limit: 200 });
  return docs
    .map(toShift)
    .filter((shift) => shift.name && shift.status === 'Ativa')
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Atribuições de escala do colaborador (roster). */
export async function listShiftAssignments(employeeId: string): Promise<ShiftAssignment[]> {
  const docs = await listRows('shift_assignments', {
    filters: { employeeId },
    orderBy: 'date',
    ascending: true,
    limit: 500,
  });

  return docs.map(toShiftAssignment).filter((assignment) => assignment.date);
}

/** Comunicados publicados (o HTML é carregado ao abrir). */
export async function listCirculars(): Promise<Circular[]> {
  const docs = await listRows('circulars', {
    filters: { status: 'Publicado' },
    orderBy: 'publishedAt',
    ascending: false,
    limit: 60,
  });

  return docs
    .map(toCircular)
    .filter((circular) => circular.title && circular.publishedAt);
}

/** Comunicado completo, incluindo o HTML do corpo. */
export async function getCircular(id: string): Promise<Circular | null> {
  const supabase = requireSupabase();
  const { data, error } = await supabase
    .from('circulars')
    .select('*')
    .eq('id', id)
    .eq('tenant_id', getTenantId())
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return toCircular(rowToDoc(data as unknown as TableRow));
}

/** Eventos da empresa (fonte partilhada com o desktop). */
export async function listEvents(): Promise<CalendarEvent[]> {
  const docs = await listRows('events', {
    orderBy: 'date',
    ascending: true,
    limit: 100,
  });
  return docs.map(toEvent).filter((event) => event.date);
}

/** Configuração de ponto publicada pelo RH (ativado, método e descontos). */
export async function getAttendancePointSettings(): Promise<AttendancePointSettings> {
  try {
    const docs = await listRows('attendance_settings', { limit: 1 });
    const doc = docs[0];
    if (!doc) return DEFAULT_ATTENDANCE_POINT_SETTINGS;

    return {
      enabled: doc.enabled !== false,
      method: doc.method === 'Biométrico' ? 'Biométrico' : 'QR Code',
      qrValiditySeconds: Math.max(15, num(doc.qrValiditySeconds, 60)),
      autoDeductions: doc.autoDeductions !== false,
    };
  } catch {
    return DEFAULT_ATTENDANCE_POINT_SETTINGS;
  }
}

/** Registo de uma ação pessoal na auditoria da empresa (tolerante a falhas). */
export async function logPortalActivity(input: {
  actor: string;
  actorId?: string;
  actorRole?: string;
  message: string;
  kind: 'attendance' | 'leave';
}): Promise<void> {
  try {
    const tenantId = getTenantId();
    if (!tenantId) return;
    const supabase = requireSupabase();
    const now = nowIso();
    const { error } = await supabase.from('activity').insert({
      id: newId(),
      tenant_id: tenantId,
      data: {
        at: now,
        actor: input.actor,
        actorId: input.actorId,
        actorRole: input.actorRole,
        message: input.message,
        kind: input.kind,
      },
      client_updated_at: now,
      origin_device: 'portal',
      version: 1,
    });
    if (error) throw error;
  } catch {
    // A auditoria não pode impedir o registo de ponto nem o pedido de férias.
  }
}

const isNetworkFailure = (error: unknown): boolean =>
  error instanceof TypeError ||
  (error instanceof Error && /failed to fetch|networkerror|load failed/i.test(error.message)) ||
  (typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    /failed to fetch|networkerror|load failed/i.test(String((error as { message: unknown }).message)));

/** Mensagem amigável para falhas de leitura/escrita na BD. */
export function describeDbError(error: unknown): string {
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? (error as { status: unknown }).status
      : undefined;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : '';

  if (isNetworkFailure(error)) {
    return 'Sem ligação ao servidor. Verifique os dados móveis ou o Wi-Fi.';
  }
  if (status === 401 || /jwt|session|not authenticated/i.test(message)) {
    return 'Sessão expirada. Volte a iniciar sessão.';
  }
  if (status === 403 || code === '42501' || /row-level security|permission denied/i.test(message)) {
    return 'Sem permissão para esta operação. Contacte o RH.';
  }
  if (code === 'PGRST205' || code === '42P01' || /does not exist|schema cache/i.test(message)) {
    return 'Base de dados incompleta. Peça ao RH para preparar a empresa no Kima RH.';
  }
  return message || 'Não foi possível concluir a operação.';
}
