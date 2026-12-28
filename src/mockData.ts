/**
 * Modelo de domínio e dados de demonstração.
 *
 * Nota: os dados de demonstração só são usados em memória no tenant demo.
 * Não há persistência local: a fonte de verdade é o Supabase.
 * Ver `src/lib/appState.ts` e `src/store/hr.tsx`.
 */

import { countDays, workingDaysBetween } from './lib/dates';
import type { PayrollCalculationResult } from './lib/payroll/types';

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
  department: string;
  role: string;
  /** Salário base mensal em kwanzas (AOA). Alimenta a folha de pagamento. */
  salary: number;
  status: 'Ativo' | 'Inativo';
  joinDate: string;
  contract: 'Efetivo' | 'Contrato' | 'Estágio';
  notes: string;
  /** Conta Supabase ligada ao portal do colaborador, quando ativada. */
  accountUserId?: string;
  /** Foto de perfil: caminho de ficheiro no desktop ou data URL no browser. */
  photoUrl?: string;

  // Mapa de caracterização / RENT
  birthDate?: string;
  gender?: Gender;
  maritalStatus?: MaritalStatus;
  nationality?: string;
  birthPlace?: string;
  niss?: string;
  documentType?: DocumentType;
  documentNumber?: string;
  documentIssuedAt?: string;
  documentExpiresAt?: string;
  address?: string;
  educationLevel?: EducationLevel;
  professionalCategory?: string;
  workCenter?: string;
  professionalSituation?: ProfessionalSituation;
  dailyHours?: number;
  weeklyHours?: number;
  contractEndDate?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  iban?: string;
  /** Subsídio mensal fixo (AOA) da ficha; entra automaticamente na folha. */
  allowance?: number;
  /** Bónus mensal fixo (AOA) da ficha; entra automaticamente na folha. */
  bonus?: number;
  /** Subsídios extras com nome livre (ex.: Transporte 150.000). Entram na folha. */
  extraAllowances?: NamedAmount[];
}

/** Valor mensal com nome livre, definido na ficha do funcionário. */
export interface NamedAmount {
  id: string;
  label: string;
  amount: number;
}

/** Soma dos subsídios extras da ficha (AOA). */
export const extraAllowancesTotal = (employee: Pick<Employee, 'extraAllowances'>): number =>
  (employee.extraAllowances ?? []).reduce((sum, item) => sum + (item.amount || 0), 0);

/** Total que a ficha entrega à folha: subsídio + bónus + extras. */
export const employeeAllowancesTotal = (
  employee: Pick<Employee, 'allowance' | 'bonus' | 'extraAllowances'>
): number =>
  (employee.allowance ?? 0) + (employee.bonus ?? 0) + extraAllowancesTotal(employee);

export const GENDERS = ['Masculino', 'Feminino', 'Outro'] as const;
export type Gender = (typeof GENDERS)[number];

export const MARITAL_STATUSES = [
  'Solteiro(a)',
  'Casado(a)',
  'Divorciado(a)',
  'Viúvo(a)',
  'União de facto',
] as const;
export type MaritalStatus = (typeof MARITAL_STATUSES)[number];

export const DOCUMENT_TYPES = [
  'Bilhete de Identidade',
  'Passaporte',
  'Cartão de Residente',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const EDUCATION_LEVELS = [
  'Nenhum',
  'Ensino Primário',
  'I Ciclo',
  'II Ciclo',
  'Ensino Médio',
  'Licenciatura',
  'Mestrado',
  'Doutoramento',
] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];

export const PROFESSIONAL_SITUATIONS = ['Ativo', 'Suspenso', 'Licença', 'Cessado'] as const;
export type ProfessionalSituation = (typeof PROFESSIONAL_SITUATIONS)[number];

export const PROVINCES = [
  'Bengo',
  'Benguela',
  'Bié',
  'Cabinda',
  'Cuando Cubango',
  'Cuanza Norte',
  'Cuanza Sul',
  'Cunene',
  'Huambo',
  'Huíla',
  'Luanda',
  'Lunda Norte',
  'Lunda Sul',
  'Malanje',
  'Moxico',
  'Namibe',
  'Uíge',
  'Zaire',
] as const;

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
    nif: '001234567LA012',
    name: 'João Silva',
    email: 'joao.silva@empresa.com',
    phone: '+244 923 111 222',
    department: 'Engenharia',
    role: 'Engenheiro de Software',
    salary: 480000,
    status: 'Ativo',
    joinDate: '2023-01-15',
    contract: 'Efetivo',
    birthDate: '1992-04-12',
    gender: 'Masculino',
    maritalStatus: 'Solteiro(a)',
    nationality: 'Angolano',
    birthPlace: 'Luanda',
    niss: '123456789',
    documentType: 'Bilhete de Identidade',
    documentNumber: '001234567LA012',
    documentIssuedAt: '2018-06-01',
    documentExpiresAt: '2028-06-01',
    address: 'Rua da Liberdade, 12, Ingombota',
    educationLevel: 'Licenciatura',
    workCenter: 'Sede - Luanda',
    dailyHours: 8,
    weeklyHours: 40,
    emergencyContactRelation: 'Cônjuge',
    emergencyContactPhone: '+244 923 000 111',
    iban: 'AO06000600000123456789101',
    notes: ''
  },
  {
    id: 'emp-2',
    employeeNumber: 'RH-0002',
    nif: '002345678LA023',
    name: 'Maria Santos',
    email: 'maria.santos@empresa.com',
    phone: '+244 923 333 444',
    department: 'Marketing',
    role: 'Gerente de Marketing',
    salary: 650000,
    status: 'Ativo',
    joinDate: '2022-11-20',
    contract: 'Efetivo',
    birthDate: '1988-09-23',
    gender: 'Feminino',
    maritalStatus: 'Casado(a)',
    nationality: 'Angolana',
    birthPlace: 'Benguela',
    niss: '234567890',
    documentType: 'Bilhete de Identidade',
    documentNumber: '002345678LA023',
    documentIssuedAt: '2017-03-15',
    documentExpiresAt: '2027-03-15',
    address: 'Avenida 4 de Fevereiro, 45, Maianga',
    educationLevel: 'Mestrado',
    workCenter: 'Sede - Luanda',
    dailyHours: 8,
    weeklyHours: 40,
    emergencyContactRelation: 'Cônjuge',
    emergencyContactPhone: '+244 923 000 222',
    iban: 'AO06000600000234567890102',
    notes: ''
  },
  {
    id: 'emp-3',
    employeeNumber: 'RH-0003',
    nif: '003456789LA034',
    name: 'Roberto Oliveira',
    email: 'roberto.oliveira@empresa.com',
    phone: '',
    department: 'Vendas',
    role: 'Representante de Vendas',
    salary: 320000,
    status: 'Ativo',
    joinDate: '2023-03-10',
    contract: 'Contrato',
    birthDate: '1995-01-30',
    gender: 'Masculino',
    maritalStatus: 'Solteiro(a)',
    nationality: 'Angolano',
    birthPlace: 'Benguela',
    niss: '345678901',
    documentType: 'Bilhete de Identidade',
    documentNumber: '003456789LA034',
    documentIssuedAt: '2020-08-10',
    documentExpiresAt: '2030-08-10',
    address: 'Rua Comandante Cassanje, 8',
    educationLevel: 'Ensino Médio',
    workCenter: 'Delegação - Benguela',
    dailyHours: 8,
    weeklyHours: 40,
    contractEndDate: '2026-12-31',
    emergencyContactRelation: 'Mãe',
    emergencyContactPhone: '+244 923 000 333',
    iban: 'AO06000600000345678901103',
    notes: ''
  },
  {
    id: 'emp-4',
    employeeNumber: 'RH-0004',
    nif: '004567890LA045',
    name: 'Aline Costa',
    email: 'aline.costa@empresa.com',
    phone: '+244 923 555 666',
    department: 'RH',
    role: 'Especialista de RH',
    salary: 410000,
    status: 'Ativo',
    joinDate: '2022-08-05',
    contract: 'Efetivo',
    birthDate: '1990-07-08',
    gender: 'Feminino',
    maritalStatus: 'Casado(a)',
    nationality: 'Angolana',
    birthPlace: 'Luanda',
    niss: '456789012',
    documentType: 'Bilhete de Identidade',
    documentNumber: '004567890LA045',
    documentIssuedAt: '2019-02-20',
    documentExpiresAt: '2029-02-20',
    address: 'Rua Amílcar Cabral, 21, Rangel',
    educationLevel: 'Licenciatura',
    workCenter: 'Sede - Luanda',
    dailyHours: 8,
    weeklyHours: 40,
    emergencyContactRelation: 'Cônjuge',
    emergencyContactPhone: '+244 923 000 444',
    iban: 'AO06000600000456789011104',
    notes: ''
  },
  {
    id: 'emp-5',
    employeeNumber: 'RH-0005',
    nif: '005678901LA056',
    name: 'Carlos Souza',
    email: 'carlos.souza@empresa.com',
    phone: '',
    department: 'Design',
    role: 'Designer de UI',
    salary: 390000,
    status: 'Inativo',
    joinDate: '2023-05-22',
    contract: 'Contrato',
    birthDate: '1993-11-02',
    gender: 'Masculino',
    maritalStatus: 'União de facto',
    nationality: 'Angolano',
    birthPlace: 'Huambo',
    niss: '567890123',
    documentType: 'Bilhete de Identidade',
    documentNumber: '005678901LA056',
    documentIssuedAt: '2021-05-05',
    documentExpiresAt: '2031-05-05',
    address: 'Rua dos Coqueiros, 3, Talatona',
    educationLevel: 'Licenciatura',
    workCenter: 'Sede - Luanda',
    dailyHours: 8,
    weeklyHours: 40,
    contractEndDate: '2025-05-21',
    emergencyContactRelation: 'Companheira',
    emergencyContactPhone: '+244 923 000 555',
    iban: 'AO06000600000567890121105',
    notes: ''
  },
  {
    id: 'emp-6',
    employeeNumber: 'RH-0006',
    nif: '006789012LA067',
    name: 'Diana Lima',
    email: 'diana.lima@empresa.com',
    phone: '+244 923 777 888',
    department: 'Engenharia',
    role: 'Engenheira DevOps',
    salary: 720000,
    status: 'Ativo',
    joinDate: '2023-02-14',
    contract: 'Estágio',
    birthDate: '1994-05-17',
    gender: 'Feminino',
    maritalStatus: 'Solteiro(a)',
    nationality: 'Angolana',
    birthPlace: 'Huambo',
    niss: '678901234',
    documentType: 'Bilhete de Identidade',
    documentNumber: '006789012LA067',
    documentIssuedAt: '2022-01-18',
    documentExpiresAt: '2032-01-18',
    address: 'Rua do Comércio, 17',
    educationLevel: 'Licenciatura',
    workCenter: 'Sede - Luanda',
    dailyHours: 8,
    weeklyHours: 40,
    contractEndDate: '2026-02-13',
    emergencyContactRelation: 'Irmã',
    emergencyContactPhone: '+244 923 000 666',
    iban: 'AO06000600000678901231106',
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
  /** Origem do registo: manual ou importado do relógio de ponto. */
  source?: 'manual' | 'importado';
  /** Motivo da justificação de falta (doença, férias, licença, outro). */
  justification?: string;
}

/** Importação do ficheiro de assiduidade do relógio de ponto. */
export interface PunchImport {
  id: string;
  fileName: string;
  importedAt: string;
  /** Dias presentes no ficheiro (AAAA-MM-DD). */
  dates: string[];
  /** Funcionários do app abrangidos pela importação. */
  employeeIds: string[];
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

/** Valor de `department` que marca uma escala como abrangendo toda a empresa. */
export const COMPANY_WIDE_DEPARTMENT = 'Toda a empresa';

export const SHIFT_TIMES: Record<Shift['shift'], string> = {
  'Manhã': '08:00–17:00',
  'Tarde': '14:00–22:00',
  'Noite': '22:00–06:00',
};

const SHIFT_DEFAULTS: Record<
  Shift['shift'],
  Pick<Shift, 'startTime' | 'endTime' | 'breakMinutes' | 'toleranceMinutes'>
> = {
  'Manhã': { startTime: '08:00', endTime: '17:00', breakMinutes: 60, toleranceMinutes: 15 },
  'Tarde': { startTime: '14:00', endTime: '22:00', breakMinutes: 60, toleranceMinutes: 15 },
  'Noite': { startTime: '22:00', endTime: '06:00', breakMinutes: 60, toleranceMinutes: 15 },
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

export type CircularCategory = 'Geral' | 'Salários' | 'Manutenção' | 'RH' | 'Urgente';
export type CircularAudienceType = 'Todos' | 'Departamentos' | 'Colaboradores';
export type CircularStatus = 'Rascunho' | 'Publicado' | 'Arquivado';

/** Comunicado/circular publicado pelo RH e lido no portal do colaborador. */
export interface Circular {
  id: string;
  title: string;
  category: CircularCategory;
  summary: string;
  /** HTML já sanitizado, produzido pelo editor rich-text. */
  bodyHtml: string;
  /** Texto simples para pesquisa, listagem e pré-visualização. */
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

export const CIRCULAR_CATEGORIES: CircularCategory[] = [
  'Geral',
  'Salários',
  'Manutenção',
  'RH',
  'Urgente',
];

export const CIRCULAR_AUDIENCES: CircularAudienceType[] = [
  'Todos',
  'Departamentos',
  'Colaboradores',
];

export const CIRCULAR_STATUSES: CircularStatus[] = ['Rascunho', 'Publicado', 'Arquivado'];

export const MOCK_CIRCULARS: Circular[] = [
  {
    id: 'circular-1',
    title: 'Manutenção do escritório no próximo sábado',
    category: 'Manutenção',
    summary: 'O escritório estará fechado no sábado para manutenção elétrica.',
    bodyHtml:
      '<p><strong>Informamos</strong> que o escritório estará <em>fechado</em> no próximo sábado para manutenção elétrica.</p><p style="text-align: center;"><strong>Pedimos a todos que guardem os equipamentos na sexta-feira.</strong></p>',
    bodyText:
      'Informamos que o escritório estará fechado no próximo sábado para manutenção elétrica. Pedimos a todos que guardem os equipamentos na sexta-feira.',
    audienceType: 'Todos',
    audienceDepartments: [],
    audienceEmployeeIds: [],
    status: 'Publicado',
    pinned: true,
    publishedAt: '2026-12-02T09:00:00.000Z',
    authorId: 'rh@kima.ao',
    authorName: 'Equipa de RH',
    createdAt: '2026-12-02T08:45:00.000Z',
  },
  {
    id: 'circular-2',
    title: 'Atualização do calendário de pagamentos',
    category: 'Salários',
    summary: 'O processamento dos salários de dezembro será antecipado.',
    bodyHtml:
      '<p>O processamento dos salários de dezembro será <strong>antecipado para o dia 20</strong>.</p><p>Qualquer dúvida, contacte o departamento de RH.</p>',
    bodyText:
      'O processamento dos salários de dezembro será antecipado para o dia 20. Qualquer dúvida, contacte o departamento de RH.',
    audienceType: 'Todos',
    audienceDepartments: [],
    audienceEmployeeIds: [],
    status: 'Publicado',
    pinned: false,
    publishedAt: '2026-12-01T10:30:00.000Z',
    authorId: 'rh@kima.ao',
    authorName: 'Equipa de RH',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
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
  /** Data em que o lançamento passou a Pago. */
  paidAt?: string;
  /** Campo legado de fecho de período, mantido para compatibilidade. */
  lockedAt?: string;
  /** Resultado detalhado do motor; ausente em lançamentos antigos/manuais. */
  calculation?: PayrollCalculationResult;
}

/** Rascunho → Aprovado → Pago. Um lançamento pago pode ser reaberto para edição. */
export type PayrollStatus = 'Rascunho' | 'Aprovado' | 'Pago';

export const PAYROLL_STATUSES: PayrollStatus[] = ['Rascunho', 'Aprovado', 'Pago'];

/** Converte estados de folha legados (qualquer representação guardada no Supabase). */
export const normalizePayrollStatus = (value: unknown): PayrollStatus => {
  switch (value) {
    case 'Pago':
    case 'Fechado':
      return 'Pago';
    case 'Aprovado':
      return 'Aprovado';
    case 'Rascunho':
    case 'Em revisão':
    case 'Processado':
    default:
      return 'Rascunho';
  }
};

/** Próximo passo do fluxo de folha (null quando já está pago). */
export const nextPayrollStatus = (status: PayrollStatus): PayrollStatus | null => {
  switch (status) {
    case 'Rascunho':
      return 'Aprovado';
    case 'Aprovado':
      return 'Pago';
    default:
      return null;
  }
};

/** Só rascunhos podem ser editados ou eliminados. */
export const isPayrollEditable = (status: PayrollStatus) => status === 'Rascunho';

/** Lançamentos aprovados ou pagos podem voltar a rascunho para correção. */
export const canReopenPayroll = (status: PayrollStatus) =>
  status === 'Aprovado' || status === 'Pago';

/** Valor líquido: usa o motor quando existe; senão mantém a fórmula legada. */
export const payrollNet = (entry: {
  salary: number;
  allowances: number;
  deductions: number;
  overtime: number;
  absenceDeductions: number;
  calculation?: PayrollCalculationResult;
}) => {
  const legacy = Math.max(
    entry.salary + entry.allowances + entry.overtime - entry.deductions - entry.absenceDeductions,
    0
  );
  const calculation = entry.calculation;
  if (!calculation) return legacy;
  // Cálculo anterior a uma edição de salário/subsídios/horas extra: o líquido
  // guardado já não corresponde ao lançamento, usa-se a fórmula legada.
  const stale =
    Math.abs(calculation.gross - (entry.salary + entry.allowances + entry.overtime)) > 1;
  return stale ? legacy : calculation.net;
};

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
    status: 'Rascunho',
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
    status: 'Rascunho',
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
  kind: 'employee' | 'leave' | 'attendance' | 'payroll' | 'org' | 'event' | 'circular' | 'settings';
  /** Conta que fez a ação (para auditoria da equipa). */
  actorId?: string;
  actorRole?: 'owner' | 'rh' | 'colaborador' | string;
  /** Módulo ou área da ação. */
  module?: string;
}

/** Método de registo de ponto configurado pelo RH. */
export type AttendanceMethod = 'Biométrico' | 'QR Code';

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
  /** Referência do logótipo: caminho de ficheiro no desktop ou data URL no browser. */
  logoUrl: string;
  /** Dias de férias anuais por colaborador (política da empresa). */
  vacationDaysPerYear: number;
  /** Registo de ponto ativo (mostra a aba Ponto a colaboradores e RH). */
  attendancePointEnabled: boolean;
  /** Método usado pelos colaboradores para registar o ponto. */
  attendanceMethod: AttendanceMethod;
  /** Segundos de validade de cada código QR mostrado no desktop. */
  attendanceQrValiditySeconds: number;
  /** Descontar faltas e atrasos automaticamente na geração da folha. */
  attendanceAutoDeductions: boolean;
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
  logoUrl: '',
  vacationDaysPerYear: 22,
  attendancePointEnabled: true,
  attendanceMethod: 'QR Code',
  attendanceQrValiditySeconds: 60,
  attendanceAutoDeductions: true,
};
