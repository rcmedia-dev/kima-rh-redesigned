/**
 * Modelo de domínio e dados de demonstração.
 *
 * Nota: os dados de demonstração só são usados para semear a primeira execução.
 * A partir daí, a fonte de verdade é o snapshot persistido (localStorage no web,
 * SQLite + snapshot no desktop). Ver `src/store/hr.tsx`.
 */

import { countDays, workingDaysBetween } from './lib/dates';

/** Período de folha corrente no formato AAAA-MM. */
export const CURRENT_PERIOD = new Date().toISOString().slice(0, 7);

export interface Employee {
  id: string;
  /** Número legível do colaborador (ex.: RH-0001). Nunca mostramos UUIDs. */
  employeeNumber: string;
  /** Número de identificação fiscal angolano (9 dígitos). */
  nif: string;
  name: string;
  email: string;
  phone: string;
  location: string;
  department: string;
  role: string;
  /** Salário base mensal em kwanzas (AOA). Alimenta a folha de pagamento. */
  salary: number;
  status: 'Ativo' | 'Inativo';
  joinDate: string;
  contract: 'Efetivo' | 'Contrato' | 'Estágio';
  notes: string;
}

export interface Role {
  id: string;
  name: string;
  department: string;
  level: 'Júnior' | 'Pleno' | 'Sénior';
  /** Derivado dos funcionários; nunca é guardado como verdade. */
  employees: number;
  status: 'Ativo' | 'Inativo';
  salary: number;
  description: string;
}

export interface Department {
  id: string;
  name: string;
  manager: string;
  /** Derivados dos funcionários/cargos; nunca guardados como verdade. */
  employees: number;
  roles: number;
  budget: number;
  status: 'Ativo' | 'Inativo';
  description: string;
}

export const DEPARTMENTS = ['Engenharia', 'Marketing', 'Vendas', 'RH', 'Design'];

export const ROLE_LEVELS: Role['level'][] = ['Júnior', 'Pleno', 'Sénior'];

export const CONTRACT_TYPES: Employee['contract'][] = ['Efetivo', 'Contrato', 'Estágio'];

export const MOCK_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    employeeNumber: 'RH-0001',
    nif: '004123456',
    name: 'João Silva',
    email: 'joao.silva@empresa.com',
    phone: '+244 923 111 222',
    location: 'Luanda, Angola',
    department: 'Engenharia',
    role: 'Engenheiro de Software',
    salary: 480000,
    status: 'Ativo',
    joinDate: '2023-01-15',
    contract: 'Efetivo',
    notes: ''
  },
  {
    id: 'emp-2',
    employeeNumber: 'RH-0002',
    nif: '004234567',
    name: 'Maria Santos',
    email: 'maria.santos@empresa.com',
    phone: '+244 923 333 444',
    location: 'Luanda, Angola',
    department: 'Marketing',
    role: 'Gerente de Marketing',
    salary: 650000,
    status: 'Ativo',
    joinDate: '2022-11-20',
    contract: 'Efetivo',
    notes: ''
  },
  {
    id: 'emp-3',
    employeeNumber: 'RH-0003',
    nif: '004345678',
    name: 'Roberto Oliveira',
    email: 'roberto.oliveira@empresa.com',
    phone: '',
    location: 'Benguela, Angola',
    department: 'Vendas',
    role: 'Representante de Vendas',
    salary: 320000,
    status: 'Ativo',
    joinDate: '2023-03-10',
    contract: 'Contrato',
    notes: ''
  },
  {
    id: 'emp-4',
    employeeNumber: 'RH-0004',
    nif: '004456789',
    name: 'Aline Costa',
    email: 'aline.costa@empresa.com',
    phone: '+244 923 555 666',
    location: 'Luanda, Angola',
    department: 'RH',
    role: 'Especialista de RH',
    salary: 410000,
    status: 'Ativo',
    joinDate: '2022-08-05',
    contract: 'Efetivo',
    notes: ''
  },
  {
    id: 'emp-5',
    employeeNumber: 'RH-0005',
    nif: '004567890',
    name: 'Carlos Souza',
    email: 'carlos.souza@empresa.com',
    phone: '',
    location: 'Luanda, Angola',
    department: 'Design',
    role: 'Designer de UI',
    salary: 390000,
    status: 'Inativo',
    joinDate: '2023-05-22',
    contract: 'Contrato',
    notes: ''
  },
  {
    id: 'emp-6',
    employeeNumber: 'RH-0006',
    nif: '004678901',
    name: 'Diana Lima',
    email: 'diana.lima@empresa.com',
    phone: '+244 923 777 888',
    location: 'Huambo, Angola',
    department: 'Engenharia',
    role: 'Engenheira DevOps',
    salary: 720000,
    status: 'Ativo',
    joinDate: '2023-02-14',
    contract: 'Estágio',
    notes: ''
  }
];

export const MOCK_ROLES: Role[] = [
  {
    id: 'role-1',
    name: 'Engenheiro de Software',
    department: 'Engenharia',
    level: 'Pleno',
    employees: 5,
    status: 'Ativo',
    salary: 480000,
    description: 'Desenvolvimento de APIs e aplicações internas.'
  },
  {
    id: 'role-2',
    name: 'Gerente de Marketing',
    department: 'Marketing',
    level: 'Sénior',
    employees: 2,
    status: 'Ativo',
    salary: 650000,
    description: 'Planeamento de campanhas e posicionamento da marca.'
  },
  {
    id: 'role-3',
    name: 'Representante de Vendas',
    department: 'Vendas',
    level: 'Júnior',
    employees: 4,
    status: 'Ativo',
    salary: 320000,
    description: 'Prospeção de clientes e acompanhamento de propostas.'
  },
  {
    id: 'role-4',
    name: 'Especialista de RH',
    department: 'RH',
    level: 'Pleno',
    employees: 2,
    status: 'Ativo',
    salary: 410000,
    description: 'Recrutamento, integração e apoio ao colaborador.'
  },
  {
    id: 'role-5',
    name: 'Designer de UI',
    department: 'Design',
    level: 'Pleno',
    employees: 1,
    status: 'Inativo',
    salary: 390000,
    description: 'Desenho de interfaces e manutenção do design system.'
  },
  {
    id: 'role-6',
    name: 'Engenheira DevOps',
    department: 'Engenharia',
    level: 'Sénior',
    employees: 2,
    status: 'Ativo',
    salary: 720000,
    description: 'Infraestrutura, CI/CD e observabilidade.'
  }
];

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

export const MOCK_ATTENDANCE: AttendanceRecord[] = [
  { id: 'att-1', employeeId: 'emp-1', employee: 'João Silva', department: 'Engenharia', date: '2026-11-25', entry: '08:02', exit: '17:05', status: 'Presente', notes: '' },
  { id: 'att-2', employeeId: 'emp-2', employee: 'Maria Santos', department: 'Marketing', date: '2026-11-25', entry: '08:15', exit: '17:10', status: 'Atraso', notes: 'Trânsito na via expressa.' },
  { id: 'att-3', employeeId: 'emp-3', employee: 'Roberto Oliveira', department: 'Vendas', date: '2026-11-25', entry: '08:00', exit: '17:00', status: 'Presente', notes: '' },
  { id: 'att-4', employeeId: 'emp-4', employee: 'Aline Costa', department: 'RH', date: '2026-11-25', entry: '', exit: '', status: 'Ausente', notes: 'Consulta médica.' },
  { id: 'att-5', employeeId: 'emp-6', employee: 'Diana Lima', department: 'Engenharia', date: '2026-11-25', entry: '08:05', exit: '16:58', status: 'Presente', notes: '' },
  { id: 'att-6', employeeId: 'emp-5', employee: 'Carlos Souza', department: 'Design', date: '2026-11-24', entry: '08:00', exit: '17:00', status: 'Presente', notes: '' },
  { id: 'att-7', employeeId: 'emp-1', employee: 'João Silva', department: 'Engenharia', date: '2026-11-24', entry: '08:00', exit: '17:00', status: 'Presente', notes: '' },
  { id: 'att-8', employeeId: 'emp-2', employee: 'Maria Santos', department: 'Marketing', date: '2026-11-24', entry: '08:10', exit: '17:00', status: 'Atraso', notes: '' }
];

export interface Shift {
  id: string;
  name: string;
  shift: 'Manhã' | 'Tarde' | 'Noite';
  days: string[];
  department: string;
  /** Hora de início do turno (HH:MM). */
  startTime: string;
  /** Hora de fim do turno (HH:MM). Pode ser anterior ao início em turnos noturnos. */
  endTime: string;
  breakMinutes: number;
  /** Minutos de tolerância antes de marcar atraso. */
  toleranceMinutes: number;
  /** Pessoas necessárias por dia para a escala estar coberta. */
  requiredHeadcount: number;
  /** Colaboradores do template da escala (previstos em cada dia de trabalho). */
  employeeIds: string[];
  /** Derivado de `employeeIds` e das atribuições por dia. */
  employees: number;
  status: 'Ativa' | 'Inativa';
  notes: string;
}

/** Atribuição explícita de uma pessoa a uma escala num dia concreto. */
export interface ShiftAssignment {
  id: string;
  shiftId: string;
  employeeId: string;
  /** AAAA-MM-DD. */
  date: string;
}

export const SHIFT_DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

export const SHIFT_TIMES: Record<Shift['shift'], string> = {
  'Manhã': '08:00–17:00',
  'Tarde': '14:00–22:00',
  'Noite': '22:00–06:00',
};

const SHIFT_DEFAULTS: Record<
  Shift['shift'],
  Pick<Shift, 'startTime' | 'endTime' | 'breakMinutes' | 'toleranceMinutes'>
> = {
  'Manhã': { startTime: '08:00', endTime: '17:00', breakMinutes: 60, toleranceMinutes: 10 },
  'Tarde': { startTime: '14:00', endTime: '22:00', breakMinutes: 60, toleranceMinutes: 10 },
  'Noite': { startTime: '22:00', endTime: '06:00', breakMinutes: 60, toleranceMinutes: 10 },
};

/** Defaults partilhados pela migração de dados antigos e pelo formulário. */
export const shiftDefaults = (shift: Shift['shift']) => ({ ...SHIFT_DEFAULTS[shift] });

export const MOCK_SHIFTS: Shift[] = [
  {
    id: 'shift-1',
    name: 'Turno da Manhã',
    shift: 'Manhã',
    days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    department: 'Engenharia',
    ...shiftDefaults('Manhã'),
    requiredHeadcount: 2,
    employeeIds: ['emp-1', 'emp-6'],
    employees: 2,
    status: 'Ativa',
    notes: ''
  },
  {
    id: 'shift-2',
    name: 'Turno da Tarde',
    shift: 'Tarde',
    days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'],
    department: 'Vendas',
    ...shiftDefaults('Tarde'),
    requiredHeadcount: 2,
    employeeIds: ['emp-3'],
    employees: 1,
    status: 'Ativa',
    notes: 'Reforço no fecho de propostas.'
  },
  {
    id: 'shift-3',
    name: 'Turno da Noite',
    shift: 'Noite',
    days: ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'],
    department: 'Engenharia',
    ...shiftDefaults('Noite'),
    requiredHeadcount: 1,
    employeeIds: ['emp-6'],
    employees: 1,
    status: 'Ativa',
    notes: 'Cobertura de incidentes.'
  },
  {
    id: 'shift-4',
    name: 'Escala de Fim de Semana',
    shift: 'Manhã',
    days: ['Sáb', 'Dom'],
    department: 'Marketing',
    ...shiftDefaults('Manhã'),
    requiredHeadcount: 1,
    employeeIds: ['emp-2'],
    employees: 1,
    status: 'Inativa',
    notes: ''
  },
  {
    id: 'shift-5',
    name: 'Escala Flexível',
    shift: 'Manhã',
    days: ['Seg', 'Qua', 'Sex'],
    department: 'Design',
    ...shiftDefaults('Manhã'),
    requiredHeadcount: 1,
    employeeIds: ['emp-5'],
    employees: 1,
    status: 'Ativa',
    notes: 'Horário ajustado ao projeto.'
  }
];

export const MOCK_DEPARTMENTS: Department[] = [
  {
    id: 'dept-1',
    name: 'Engenharia',
    manager: 'João Silva',
    employees: 2,
    roles: 2,
    budget: 1200000,
    status: 'Ativo',
    description: 'Desenvolvimento de produto, infraestrutura e qualidade.'
  },
  {
    id: 'dept-2',
    name: 'Marketing',
    manager: 'Maria Santos',
    employees: 1,
    roles: 1,
    budget: 650000,
    status: 'Ativo',
    description: 'Comunicação, campanhas e posicionamento da marca.'
  },
  {
    id: 'dept-3',
    name: 'Vendas',
    manager: 'Roberto Oliveira',
    employees: 1,
    roles: 1,
    budget: 480000,
    status: 'Ativo',
    description: 'Prospeção, propostas e relação com clientes.'
  },
  {
    id: 'dept-4',
    name: 'RH',
    manager: 'Aline Costa',
    employees: 1,
    roles: 1,
    budget: 350000,
    status: 'Ativo',
    description: 'Recrutamento, integração e desenvolvimento de pessoas.'
  },
  {
    id: 'dept-5',
    name: 'Design',
    manager: 'Carlos Souza',
    employees: 1,
    roles: 1,
    budget: 300000,
    status: 'Inativo',
    description: 'Experiência do produto e design system.'
  }
];

export interface CalendarEvent {
  id: string;
  title: string;
  type: 'Formação' | 'Reunião' | 'Entrevista' | 'Evento interno' | 'Avaliação';
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  responsible: string;
  /** Colaboradores convidados (referência por ID). */
  participantIds: string[];
  /** Derivado de `participantIds` quando aplicável. */
  participants: number;
  status: 'Confirmado' | 'Pendente' | 'Cancelado';
  description: string;
}

export const EVENT_TYPES: CalendarEvent['type'][] = [
  'Formação',
  'Reunião',
  'Entrevista',
  'Evento interno',
  'Avaliação',
];

export const MOCK_EVENTS: CalendarEvent[] = [
  {
    id: 'event-1',
    title: 'Formação de Segurança',
    type: 'Formação',
    date: '2026-11-26',
    startTime: '09:00',
    endTime: '12:00',
    location: 'Sala 2',
    responsible: 'Aline Costa',
    participantIds: [],
    participants: 12,
    status: 'Confirmado',
    description: ''
  },
  {
    id: 'event-2',
    title: 'Reunião de Equipa',
    type: 'Reunião',
    date: '2026-11-25',
    startTime: '10:00',
    endTime: '11:00',
    location: 'Online',
    responsible: 'João Silva',
    participantIds: ['emp-1', 'emp-2', 'emp-3', 'emp-4', 'emp-5', 'emp-6'],
    participants: 6,
    status: 'Confirmado',
    description: ''
  },
  {
    id: 'event-3',
    title: 'Entrevista Técnica',
    type: 'Entrevista',
    date: '2026-11-27',
    startTime: '14:00',
    endTime: '15:00',
    location: 'Sala 1',
    responsible: 'Diana Lima',
    participantIds: [],
    participants: 2,
    status: 'Pendente',
    description: ''
  },
  {
    id: 'event-4',
    title: 'Apresentação de Resultados',
    type: 'Evento interno',
    date: '2026-12-02',
    startTime: '15:00',
    endTime: '16:30',
    location: 'Auditório',
    responsible: 'Maria Santos',
    participantIds: [],
    participants: 25,
    status: 'Confirmado',
    description: ''
  },
  {
    id: 'event-5',
    title: 'Avaliação de Desempenho',
    type: 'Avaliação',
    date: '2026-12-10',
    startTime: '09:00',
    endTime: '17:00',
    location: 'RH',
    responsible: 'Aline Costa',
    participantIds: [],
    participants: 8,
    status: 'Pendente',
    description: ''
  },
  {
    id: 'event-6',
    title: 'Festa de Fim de Ano',
    type: 'Evento interno',
    date: '2026-12-18',
    startTime: '19:00',
    endTime: '23:00',
    location: 'Terraço',
    responsible: 'Carlos Souza',
    participantIds: [],
    participants: 40,
    status: 'Confirmado',
    description: ''
  }
];

export interface PayrollEntry {
  id: string;
  /** Funcionário associado (fonte do salário base). */
  employeeId: string;
  /** Período da folha no formato AAAA-MM. Um lançamento por funcionário/período. */
  period: string;
  employee: string;
  role: string;
  department: string;
  salary: number;
  allowances: number;
  deductions: number;
  /** Horas extra pagas no período. */
  overtime: number;
  /** Descontos por faltas não justificadas, calculados na geração da folha. */
  absenceDeductions: number;
  status: PayrollStatus;
  notes: string;
  /** Data em que o lançamento passou a Aprovado. */
  approvedAt?: string;
  /** Data em que o lançamento passou a Pago (imutável a partir daí). */
  paidAt?: string;
  /** Data de fecho do período; a partir daí o lançamento é definitivo. */
  lockedAt?: string;
}

/** Rascunho → Em revisão → Aprovado → Pago → Fechado. */
export type PayrollStatus = 'Rascunho' | 'Em revisão' | 'Aprovado' | 'Pago' | 'Fechado';

export const PAYROLL_STATUSES: PayrollStatus[] = [
  'Rascunho',
  'Em revisão',
  'Aprovado',
  'Pago',
  'Fechado',
];

/** Próximo passo do fluxo de folha (null quando já está fechado). */
export const nextPayrollStatus = (status: PayrollStatus): PayrollStatus | null => {
  switch (status) {
    case 'Rascunho':
      return 'Em revisão';
    case 'Em revisão':
      return 'Aprovado';
    case 'Aprovado':
      return 'Pago';
    case 'Pago':
      return 'Fechado';
    default:
      return null;
  }
};

/** Só rascunhos e lançamentos em revisão podem ser editados ou eliminados. */
export const isPayrollEditable = (status: PayrollStatus) =>
  status === 'Rascunho' || status === 'Em revisão';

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

export const MOCK_PAYROLL: PayrollEntry[] = [
  {
    id: 'pay-1',
    employeeId: 'emp-1',
    period: CURRENT_PERIOD,
    employee: 'João Silva',
    role: 'Engenheiro de Software',
    department: 'Engenharia',
    salary: 480000,
    allowances: 50000,
    deductions: 38400,
    overtime: 0,
    absenceDeductions: 0,
    status: 'Pago',
    paidAt: new Date().toISOString(),
    notes: ''
  },
  {
    id: 'pay-2',
    employeeId: 'emp-2',
    period: CURRENT_PERIOD,
    employee: 'Maria Santos',
    role: 'Gerente de Marketing',
    department: 'Marketing',
    salary: 650000,
    allowances: 60000,
    deductions: 52000,
    overtime: 0,
    absenceDeductions: 0,
    status: 'Pago',
    paidAt: new Date().toISOString(),
    notes: ''
  },
  {
    id: 'pay-3',
    employeeId: 'emp-3',
    period: CURRENT_PERIOD,
    employee: 'Roberto Oliveira',
    role: 'Representante de Vendas',
    department: 'Vendas',
    salary: 320000,
    allowances: 25000,
    deductions: 25600,
    overtime: 12000,
    absenceDeductions: 0,
    status: 'Em revisão',
    notes: ''
  },
  {
    id: 'pay-4',
    employeeId: 'emp-4',
    period: CURRENT_PERIOD,
    employee: 'Aline Costa',
    role: 'Especialista de RH',
    department: 'RH',
    salary: 410000,
    allowances: 30000,
    deductions: 32800,
    overtime: 0,
    absenceDeductions: 0,
    status: 'Pago',
    paidAt: new Date().toISOString(),
    notes: ''
  },
  {
    id: 'pay-5',
    employeeId: 'emp-5',
    period: CURRENT_PERIOD,
    employee: 'Carlos Souza',
    role: 'Designer de UI',
    department: 'Design',
    salary: 390000,
    allowances: 0,
    deductions: 31200,
    overtime: 0,
    absenceDeductions: 13000,
    status: 'Rascunho',
    notes: 'Aguarda validação do departamento.'
  },
  {
    id: 'pay-6',
    employeeId: 'emp-6',
    period: CURRENT_PERIOD,
    employee: 'Diana Lima',
    role: 'Engenheira DevOps',
    department: 'Engenharia',
    salary: 720000,
    allowances: 70000,
    deductions: 57600,
    overtime: 0,
    absenceDeductions: 0,
    status: 'Em revisão',
    notes: ''
  }
];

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

export const LEAVE_TYPES: LeaveRequest['type'][] = ['Férias', 'Médica', 'Maternidade', 'Pessoal', 'Sem vencimento'];

const withLeaveDays = (
  request: Omit<LeaveRequest, 'days' | 'workingDays' | 'attachmentName'> & {
    attachmentName?: string;
  }
): LeaveRequest => ({
  ...request,
  attachmentName: request.attachmentName ?? '',
  days: countDays(request.startDate, request.endDate) ?? 0,
  workingDays: workingDaysBetween(request.startDate, request.endDate),
});

export const MOCK_LEAVE_REQUESTS: LeaveRequest[] = [
  withLeaveDays({
    id: 'leave-1',
    employeeId: 'emp-4',
    employee: 'Aline Costa',
    department: 'RH',
    type: 'Férias',
    startDate: '2026-12-01',
    endDate: '2026-12-12',
    status: 'Aprovada',
    reason: 'Férias anuais.',
    attachmentName: 'pedido-ferias-aline.pdf',
    decidedAt: '2026-11-10T09:00:00.000Z',
    decisionNote: 'Período aprovado sem conflitos.',
  }),
  withLeaveDays({
    id: 'leave-2',
    employeeId: 'emp-1',
    employee: 'João Silva',
    department: 'Engenharia',
    type: 'Férias',
    startDate: '2027-01-05',
    endDate: '2027-01-16',
    status: 'Pendente',
    reason: '',
    attachmentName: '',
  }),
  withLeaveDays({
    id: 'leave-3',
    employeeId: 'emp-2',
    employee: 'Maria Santos',
    department: 'Marketing',
    type: 'Médica',
    startDate: '2026-11-20',
    endDate: '2026-11-21',
    status: 'Aprovada',
    reason: 'Atestado entregue.',
    attachmentName: 'atestado-maria.pdf',
    decidedAt: '2026-11-19T16:30:00.000Z',
    decisionNote: 'Atestado validado.',
  }),
  withLeaveDays({
    id: 'leave-4',
    employeeId: 'emp-3',
    employee: 'Roberto Oliveira',
    department: 'Vendas',
    type: 'Pessoal',
    startDate: '2026-11-28',
    endDate: '2026-11-28',
    status: 'Pendente',
    reason: 'Assunto pessoal.',
    attachmentName: '',
  }),
  withLeaveDays({
    id: 'leave-5',
    employeeId: 'emp-6',
    employee: 'Diana Lima',
    department: 'Engenharia',
    type: 'Maternidade',
    startDate: '2026-10-01',
    endDate: '2027-03-31',
    status: 'Aprovada',
    reason: 'Licença de maternidade.',
    attachmentName: 'declaracao-maternidade.pdf',
    decidedAt: '2026-09-25T10:00:00.000Z',
    decisionNote: 'Documentação completa.',
  }),
  withLeaveDays({
    id: 'leave-6',
    employeeId: 'emp-5',
    employee: 'Carlos Souza',
    department: 'Design',
    type: 'Sem vencimento',
    startDate: '2026-11-10',
    endDate: '2026-11-14',
    status: 'Rejeitada',
    reason: 'Período de maior procura.',
    attachmentName: '',
    decidedAt: '2026-11-05T11:15:00.000Z',
    decisionNote: 'Período de maior procura na equipa.',
  }),
];

/** Registo de atividade derivado das ações do utilizador (auditoria leve). */
export interface ActivityEntry {
  id: string;
  at: string;
  actor: string;
  message: string;
  kind: 'employee' | 'leave' | 'attendance' | 'payroll' | 'org' | 'event' | 'settings';
}

export interface CompanySettings {
  name: string;
  nif: string;
  /** Sector de atividade (usado no formulário de configurações). */
  sector: string;
  /** Dimensão da empresa (usado no formulário de configurações). */
  size: string;
  address: string;
  city: string;
  country: string;
  email: string;
  phone: string;
  currency: string;
  timezone: string;
  locale: string;
  logoDataUrl: string;
  /** Dias de férias anuais por colaborador (política da empresa). */
  vacationDaysPerYear: number;
}

export const DEFAULT_SETTINGS: CompanySettings = {
  name: 'Kima RH',
  nif: '',
  sector: 'tecnologia',
  size: '11-50',
  address: 'Luanda, Angola',
  city: 'Luanda',
  country: 'Angola',
  email: 'rh@kima.ao',
  phone: '+244 900 000 000',
  currency: 'AOA',
  timezone: 'Africa/Luanda',
  locale: 'pt-AO',
  logoDataUrl: '',
  vacationDaysPerYear: 22,
};
