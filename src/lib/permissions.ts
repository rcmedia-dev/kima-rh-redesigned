/**
 * Permissões de acesso aos módulos do Kima RH.
 *
 * Papéis (`memberRole`):
 * - `owner`: conta principal; todas as permissões, sempre.
 * - `rh`: conta convidada; só vê e edita o que estiver atribuído.
 * - `colaborador`: portal do colaborador (não usa estes módulos).
 *
 * Níveis por módulo:
 * - `none`: sem acesso.
 * - `view`: apenas ver (botões de escrita desactivados).
 * - `edit`: pode editar (ou aprovar, nos módulos de decisão).
 */

export type PermissionLevel = 'none' | 'view' | 'edit';

export type ModuleId =
  | 'dashboard'
  | 'approvals'
  | 'employees'
  | 'roles'
  | 'departments'
  | 'attendance'
  | 'shifts'
  | 'leave'
  | 'events'
  | 'payroll'
  | 'settings';

export type MemberRole = 'owner' | 'rh' | 'colaborador';

export type Permissions = Record<ModuleId, PermissionLevel>;

export interface ModuleDef {
  id: ModuleId;
  group: string;
  label: string;
  description: string;
  /** Só admite Sem acesso / Apenas ver. */
  viewOnly?: boolean;
  /** Dá acesso a dados sensíveis (valores salariais, segurança). */
  sensitive?: boolean;
  /** Rótulo do nível de edição, quando não é "Pode editar". */
  editLabel?: string;
}

export const MODULES: ModuleDef[] = [
  {
    id: 'dashboard',
    group: 'Geral',
    label: 'Visão Geral',
    description: 'Indicadores e atividade recente da empresa.',
    viewOnly: true,
  },
  {
    id: 'approvals',
    group: 'Geral',
    label: 'Aprovações',
    description: 'Pedidos à espera de decisão.',
    editLabel: 'Pode aprovar',
  },
  {
    id: 'employees',
    group: 'Pessoas',
    label: 'Funcionários',
    description: 'Fichas, contratos e documentos.',
  },
  {
    id: 'roles',
    group: 'Pessoas',
    label: 'Cargos',
    description: 'Cargos e categorias internas.',
  },
  {
    id: 'departments',
    group: 'Pessoas',
    label: 'Departamentos',
    description: 'Equipas e centros de trabalho.',
  },
  {
    id: 'attendance',
    group: 'Jornada',
    label: 'Frequência',
    description: 'Presenças, ausências e importação.',
  },
  {
    id: 'shifts',
    group: 'Jornada',
    label: 'Escalas',
    description: 'Turnos e horários das equipas.',
  },
  {
    id: 'leave',
    group: 'Jornada',
    label: 'Licenças e Férias',
    description: 'Pedidos de licença e férias.',
  },
  {
    id: 'events',
    group: 'Jornada',
    label: 'Eventos e Agenda',
    description: 'Agenda interna e formações.',
  },
  {
    id: 'payroll',
    group: 'Administração',
    label: 'Folha de Pagamento',
    description: 'Processamento salarial e recibos. Dá acesso a valores salariais.',
    sensitive: true,
  },
  {
    id: 'settings',
    group: 'Sistema',
    label: 'Configurações',
    description: 'Dados da empresa, políticas e segurança.',
    sensitive: true,
  },
];

export const MODULE_BY_ID: Record<ModuleId, ModuleDef> = Object.fromEntries(
  MODULES.map((module) => [module.id, module])
) as Record<ModuleId, ModuleDef>;

const MODULE_IDS = MODULES.map((module) => module.id);

const build = (levels: Partial<Record<ModuleId, PermissionLevel>>): Permissions => {
  const out = {} as Permissions;
  for (const id of MODULE_IDS) out[id] = levels[id] ?? 'none';
  return out;
};

export const NO_PERMISSIONS: Permissions = build({});

export const ALL_PERMISSIONS: Permissions = build(
  Object.fromEntries(MODULE_IDS.map((id) => [id, 'edit' as PermissionLevel]))
);

export type PresetKey = 'rh' | 'read' | 'full';

export const PRESETS: Record<
  PresetKey,
  { label: string; description: string; permissions: Permissions }
> = {
  rh: {
    label: 'Gestão de pessoas',
    description: 'Aprovações, funcionários, frequência, escalas e licenças.',
    permissions: build({
      dashboard: 'view',
      approvals: 'edit',
      employees: 'edit',
      roles: 'view',
      departments: 'view',
      attendance: 'edit',
      shifts: 'edit',
      leave: 'edit',
      events: 'view',
    }),
  },
  read: {
    label: 'Só leitura',
    description: 'Vê todos os módulos, sem alterar nada.',
    permissions: build({
      dashboard: 'view',
      approvals: 'view',
      employees: 'view',
      roles: 'view',
      departments: 'view',
      attendance: 'view',
      shifts: 'view',
      leave: 'view',
      events: 'view',
      payroll: 'view',
      settings: 'view',
    }),
  },
  full: {
    label: 'Completo (sem Configurações)',
    description: 'Gere tudo, incluindo a folha. Não altera configurações nem a equipa.',
    permissions: build({
      dashboard: 'edit',
      approvals: 'edit',
      employees: 'edit',
      roles: 'edit',
      departments: 'edit',
      attendance: 'edit',
      shifts: 'edit',
      leave: 'edit',
      events: 'edit',
      payroll: 'edit',
    }),
  },
};

/** Aba do menu → módulo de permissão. */
export const TAB_MODULE: Record<string, ModuleId> = {
  dashboard: 'dashboard',
  approvals: 'approvals',
  employees: 'employees',
  'add-employee': 'employees',
  roles: 'roles',
  departments: 'departments',
  attendance: 'attendance',
  shift: 'shifts',
  leave: 'leave',
  'events-schedule': 'events',
  payroll: 'payroll',
  settings: 'settings',
};

export const moduleForTab = (tab: string): ModuleId | null => TAB_MODULE[tab] ?? null;

const LEVELS: PermissionLevel[] = ['none', 'view', 'edit'];

/** Converte dados vindos da BD num mapa completo e seguro. */
export function normalizePermissions(input: unknown): Permissions {
  const raw =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const out = {} as Permissions;
  for (const id of MODULE_IDS) {
    const value = raw[id];
    const level = LEVELS.includes(value as PermissionLevel) ? (value as PermissionLevel) : 'none';
    const def = MODULE_BY_ID[id];
    out[id] = def.viewOnly && level === 'edit' ? 'view' : level;
  }
  return out;
}

/** Permissões efetivas de um papel. `owner` tem sempre tudo. */
export function permissionsForRole(role: MemberRole, raw?: unknown): Permissions {
  if (role === 'owner') return ALL_PERMISSIONS;
  if (role === 'rh') return normalizePermissions(raw);
  return NO_PERMISSIONS;
}

export function levelOf(permissions: Permissions | undefined | null, module: ModuleId | null): PermissionLevel {
  if (!module || !permissions) return 'none';
  return permissions[module] ?? 'none';
}

export function canView(permissions: Permissions | undefined | null, module: ModuleId | null): boolean {
  return levelOf(permissions, module) !== 'none';
}

export function canEdit(permissions: Permissions | undefined | null, module: ModuleId | null): boolean {
  return levelOf(permissions, module) === 'edit';
}

/** Aba inicial de um colaborador: primeiro módulo visível, pela ordem do menu. */
export function firstAllowedTab(permissions: Permissions | undefined | null): string {
  const order: string[] = [
    'dashboard',
    'approvals',
    'employees',
    'roles',
    'departments',
    'attendance',
    'shift',
    'leave',
    'events-schedule',
    'payroll',
    'settings',
  ];
  return order.find((tab) => canView(permissions, moduleForTab(tab))) ?? '';
}

/** Compara duas listas de permissões (para evitar gravações repetidas). */
export function samePermissions(a: Permissions, b: Permissions): boolean {
  return MODULE_IDS.every((id) => a[id] === b[id]);
}

export const ALL_MODULE_IDS = MODULE_IDS;
