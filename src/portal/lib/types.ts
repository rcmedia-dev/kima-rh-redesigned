/**
 * Modelo de domínio do app do colaborador.
 *
 * Este projeto é independente do desktop (HR): só partilha a base de dados
 * Supabase. Os tipos aqui definidos espelham os documentos dessas coleções.
 */

/** Dias de férias por ano, igual ao valor por omissão do desktop. */
export const VACATION_DAYS_PER_YEAR = 22;

/** Valor de `department` das escalas que abrangem toda a empresa. */
export const COMPANY_WIDE_DEPARTMENT = 'Toda a empresa';

/** Método de registo de ponto configurado pelo RH no desktop. */
export type AttendanceMethod = 'Biométrico' | 'QR Code';

export interface AttendancePointSettings {
  /** Registo de ponto ativo para colaboradores e RH. */
  enabled: boolean;
  method: AttendanceMethod;
  qrValiditySeconds: number;
  autoDeductions: boolean;
}

export const DEFAULT_ATTENDANCE_POINT_SETTINGS: AttendancePointSettings = {
  enabled: true,
  method: 'QR Code',
  qrValiditySeconds: 60,
  autoDeductions: true,
};

export interface Employee {
  id: string;
  employeeNumber: string;
  nif: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  department: string;
  role: string;
  salary: number;
  status: 'Ativo' | 'Inativo';
  joinDate: string;
  contract: 'Efetivo' | 'Contrato' | 'Estágio';
  notes: string;
  /** Conta Supabase ligada ao colaborador (definida ao aceitar o convite). */
  accountUserId?: string;
  /** URL da foto de perfil carregada pelo RH (bucket `media`). */
  photoUrl?: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employee: string;
  department: string;
  date: string;
  entry: string;
  exit: string;
  status: 'Presente' | 'Atraso' | 'Ausente' | 'Férias';
  notes: string;
}

export type PayrollStatus = 'Rascunho' | 'Em revisão' | 'Aprovado' | 'Fechado' | 'Pago';

export interface PayrollEntry {
  id: string;
  employeeId: string;
  period: string;
  employee: string;
  role: string;
  department: string;
  salary: number;
  allowances: number;
  deductions: number;
  overtime: number;
  absenceDeductions: number;
  status: PayrollStatus;
  notes: string;
  approvedAt?: string;
  paidAt?: string;
  lockedAt?: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employee: string;
  department: string;
  type: 'Férias' | 'Médica' | 'Maternidade' | 'Pessoal' | 'Sem vencimento';
  startDate: string;
  endDate: string;
  /** Dias de calendário entre início e fim (inclusive). */
  days: number;
  /** Dias úteis (segunda a sexta) do período, base do saldo de férias. */
  workingDays: number;
  status: 'Pendente' | 'Aprovada' | 'Rejeitada';
  reason: string;
  /** Nome do ficheiro de justificação anexado (sem upload nesta fase). */
  attachmentName: string;
  decidedAt?: string;
  decisionNote?: string;
}

export const LEAVE_TYPES: LeaveRequest['type'][] = [
  'Férias',
  'Médica',
  'Maternidade',
  'Pessoal',
  'Sem vencimento',
];

export interface Shift {
  id: string;
  name: string;
  shift: 'Manhã' | 'Tarde' | 'Noite';
  days: string[];
  department: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  toleranceMinutes: number;
  requiredHeadcount: number;
  employeeIds: string[];
  status: 'Ativa' | 'Inativa';
  notes: string;
}

/** Atribuição explícita de uma pessoa a uma escala num dia concreto. */
export interface ShiftAssignment {
  id: string;
  shiftId: string;
  employeeId: string;
  date: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  type: 'Formação' | 'Reunião' | 'Entrevista' | 'Evento interno' | 'Avaliação';
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  responsible: string;
  participantIds: string[];
  participants: number;
  status: 'Confirmado' | 'Pendente' | 'Cancelado';
  description: string;
}

/** Saldo de férias do colaborador num ano. */
export interface LeaveBalance {
  entitlement: number;
  approved: number;
  pending: number;
  available: number;
}

/** Valor líquido: salário + subsídios + horas extra − descontos − faltas. */
export const payrollNet = (entry: {
  salary: number;
  allowances: number;
  deductions: number;
  overtime: number;
  absenceDeductions: number;
}) =>
  Math.max(
    entry.salary + entry.allowances + entry.overtime - entry.deductions - entry.absenceDeductions,
    0
  );

export type CircularCategory = 'Geral' | 'Salários' | 'Manutenção' | 'RH' | 'Urgente';
export type CircularAudienceType = 'Todos' | 'Departamentos' | 'Colaboradores';
export type CircularStatus = 'Rascunho' | 'Publicado' | 'Arquivado';

/** Comunicado/circular publicado pelo RH e sincronizado a partir do desktop. */
export interface Circular {
  id: string;
  title: string;
  category: CircularCategory;
  summary: string;
  /** HTML sanitizado pelo editor do desktop. */
  bodyHtml: string;
  bodyText: string;
  audienceType: CircularAudienceType;
  audienceDepartments: string[];
  audienceEmployeeIds: string[];
  status: CircularStatus;
  pinned: boolean;
  publishedAt?: string;
  expiresAt?: string;
  authorId: string;
  authorName: string;
  createdAt: string;
}
