import {
  type ActivityEntry,
  type CalendarEvent,
  type Circular,
  type Employee,
  type LeaveRequest,
  type PayrollEntry,
  type Shift,
  payrollNet,
} from '../../mockData';
import { formatDateHuman, formatDateRange, formatDateShort, formatPeriod, periodRange, weekdayLabel } from '../dates';
import { formatMoney } from '../money';
import { resolveRules } from '../payroll/rulesEngine';
import { calculateEntry, employeeAllowanceLines } from '../payroll/calculateEntry';
import { canView, MODULE_BY_ID, type ModuleId } from '../permissions';
import type {
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
  AssistantResult,
  AssistantTableData,
} from './engine';

const isoToday = () => new Date().toISOString().slice(0, 10);

const addDaysIso = (iso: string, days: number): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const weekBounds = (refIso = isoToday()) => {
  const date = new Date(`${refIso}T00:00:00Z`);
  const day = date.getUTCDay(); // 0=Dom..6=Sáb
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = addDaysIso(refIso, diffToMon);
  const end = addDaysIso(start, 6);
  return { start, end };
};

const nextMonthPeriod = (period: string): string => {
  const [y, m] = period.split('-').map(Number);
  const next = new Date(Date.UTC(y, m, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
};

const prevMonthPeriod = (period: string): string => {
  const [y, m] = period.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
};

const parseHHMM = (time: string): number | null => {
  const match = (time || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
};

const shiftIntervals = (shift: Shift): [number, number][] => {
  const start = parseHHMM(shift.startTime);
  const end = parseHHMM(shift.endTime);
  if (start === null || end === null) return [];
  if (end > start) return [[start, end]];
  // Turno noturno atravessa a meia-noite.
  return [
    [start, 1440],
    [0, end],
  ];
};

const shiftsOverlap = (a: Shift, b: Shift): boolean => {
  const commonDays = a.days.filter((d) => b.days.includes(d));
  if (commonDays.length === 0) return false;
  const ia = shiftIntervals(a);
  const ib = shiftIntervals(b);
  return ia.some(([as, ae]) => ib.some(([bs, be]) => as < be && bs < ae));
};

const rangesOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  Boolean(aStart && aEnd && bStart && bEnd && aStart <= bEnd && bStart <= aEnd);

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar o módulo **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

const ANGOLA_HOLIDAYS: { mmdd: string; label: string }[] = [
  { mmdd: '01-01', label: 'Dia de Ano Novo' },
  { mmdd: '02-04', label: 'Dia do Início da Luta Armada' },
  { mmdd: '03-08', label: 'Dia Internacional da Mulher' },
  { mmdd: '03-23', label: 'Dia da Libertação da África Austral' },
  { mmdd: '04-04', label: 'Dia da Paz e Reconciliação Nacional' },
  { mmdd: '05-01', label: 'Dia Internacional do Trabalhador' },
  { mmdd: '09-17', label: 'Dia do Herói Nacional' },
  { mmdd: '11-02', label: 'Dia dos Finados' },
  { mmdd: '11-11', label: 'Dia da Independência Nacional' },
  { mmdd: '12-25', label: 'Dia de Natal e da Família' },
];

/** Classificação adicional para todas as sugestões contextuais das 12 telas. */
export function classifyExtendedIntent(
  n: string,
  hasEmployee: boolean
): { intent: AssistantIntent; label: string } | null {
  // ── Visão Geral ──────────────────────────────────────────────────────────
  if (/(alerta|principais)/.test(n) && /(rh|semana|resum)/.test(n)) {
    return { intent: 'overview.alerts', label: 'Alertas de RH' };
  }

  // ── Atividade da equipa (verificar antes de folha/funcionários/config) ───
  if (/(quem fez|alteracoes na folha|fez alteracoes)/.test(n) && /folha/.test(n)) {
    return { intent: 'activity.payroll', label: 'Atividade na folha' };
  }
  if (/(acoes|acao).*(hoje)/.test(n) && /(equipa|rh|feitas)/.test(n)) {
    return { intent: 'activity.today', label: 'Atividade de hoje' };
  }
  if (/(aprovacoes|rejeicoes).*(registad|semana)/.test(n)) {
    return { intent: 'activity.approvals', label: 'Aprovações recentes' };
  }
  if (/(eliminou|editou).*(ficha|colaborador|funcionario)/.test(n)) {
    return { intent: 'activity.employees', label: 'Alterações em fichas' };
  }
  if (/(houve alteracoes|alteracoes).*(configurac|regras fisca)/.test(n)) {
    return { intent: 'activity.settings', label: 'Alterações de configuração' };
  }
  if (/atividade por utilizador|resume a atividade/.test(n)) {
    return { intent: 'activity.byActor', label: 'Atividade por utilizador' };
  }

  // ── Configurações ────────────────────────────────────────────────────────
  if (/(regras fisca|inss\/irt|inss e irt).*(ativ|momento)/.test(n)) {
    return { intent: 'settings.tax', label: 'Regras fiscais ativas' };
  }
  if (/(tolerancia de atraso|horario padrao)/.test(n)) {
    return { intent: 'settings.attendance', label: 'Política de ponto' };
  }
  if (/(dias anuais de ferias|configurados na politica)/.test(n)) {
    return { intent: 'settings.vacation', label: 'Política de férias' };
  }
  if (/(utilizadores|quem).*(acesso).*(folha)/.test(n)) {
    return { intent: 'settings.payrollAccess', label: 'Acesso à folha' };
  }
  if (/(dados obrigatorios da empresa|empresa.*por preencher)/.test(n)) {
    return { intent: 'settings.company', label: 'Dados da empresa' };
  }
  if (/(modulos).*(portal do colaborador|visiveis no portal)/.test(n)) {
    return { intent: 'settings.portal', label: 'Módulos do portal' };
  }

  // ── Folha de Pagamento (consultas específicas) ───────────────────────────
  if (/total de inss|inss.*trabalhador.*empresa/.test(n)) {
    return { intent: 'payroll.inss', label: 'Totais de INSS' };
  }
  if (/total de irt|irt apurado/.test(n)) {
    return { intent: 'payroll.irt', label: 'Total de IRT' };
  }
  if (/(lancamentos|folha).*(rascunho|sem iban)|rascunho ou sem iban/.test(n)) {
    return { intent: 'payroll.drafts', label: 'Lançamentos pendentes / IBAN' };
  }

  // ── Eventos e Comunicados ────────────────────────────────────────────────
  if (/(comunicados|circulares).*(confirmacao|leitura|nao leram|por ler)/.test(n)) {
    return { intent: 'circulars.unread', label: 'Leitura de comunicados' };
  }
  if (/(resum|lista|mostra).*(comunicados|circulares)|comunicados publicados/.test(n)) {
    return { intent: 'circulars.summary', label: 'Comunicados publicados' };
  }
  if (/(feriados|datas importantes)/.test(n)) {
    return { intent: 'events.holidays', label: 'Feriados e datas' };
  }
  if (/(faz anos|aniversari)/.test(n)) {
    return { intent: 'events.birthdays', label: 'Aniversariantes do mês' };
  }
  if (/(reunioes|formacoes|eventos).*(hoje)/.test(n)) {
    return { intent: 'events.today', label: 'Agenda de hoje' };
  }
  if (/(eventos).*(esta semana|semana)/.test(n)) {
    return { intent: 'events.week', label: 'Eventos da semana' };
  }

  // ── Escalas e Turnos ─────────────────────────────────────────────────────
  if (/(sem escala|escala.*atribuid)/.test(n) && /(colaborador|funcionario|quem)/.test(n)) {
    return { intent: 'shifts.unassigned', label: 'Sem escala atribuída' };
  }
  if (/(escalado|escala).*(hoje)/.test(n)) {
    return { intent: 'shifts.today', label: 'Escalados hoje' };
  }
  if (/(turnos|escalas).*(sobreposicao|conflito)/.test(n)) {
    return { intent: 'shifts.conflicts', label: 'Conflitos de escalas' };
  }
  if (/(quantas pessoas|alocad).*(turno|escala)/.test(n)) {
    return { intent: 'shifts.headcount', label: 'Alocação por turno' };
  }
  if (/(ferias ou licenca).*(turno|escala)|(turno|escala).*(ferias|licenca)/.test(n)) {
    return { intent: 'shifts.onLeave', label: 'Ausentes em turno ativo' };
  }
  if (/(escalas|turnos).*(atraso)/.test(n)) {
    return { intent: 'shifts.late', label: 'Atrasos por escala' };
  }

  // ── Aprovações ───────────────────────────────────────────────────────────
  if (/pendentes? ha mais de \d+ dias?/.test(n)) {
    return { intent: 'approvals.stale', label: 'Pedidos pendentes antigos' };
  }
  if (/justificac.*(falta|ausenc)|aguardam decisao.*falta/.test(n)) {
    return { intent: 'attendance.justifications', label: 'Justificações de falta' };
  }
  if (/(resume tudo|tudo o que esta).*(aprovac)/.test(n)) {
    return { intent: 'approvals.summary', label: 'Resumo de aprovações' };
  }
  if (/(maior prioridade|prioridade).*(pedido|semana)/.test(n)) {
    return { intent: 'approvals.priority', label: 'Pedidos prioritários' };
  }

  // ── Licenças e Férias (específicas) ──────────────────────────────────────
  if (/(conflito|sobreposicao).*(ferias|ausenc)/.test(n)) {
    return { intent: 'leave.conflicts', label: 'Sobreposição de férias' };
  }
  if (/(de ferias|em ferias).*(esta semana|semana)/.test(n)) {
    return { intent: 'leave.currentWeek', label: 'De férias esta semana' };
  }
  if (/(mais dias de ferias|ferias disponiveis|saldo de ferias)/.test(n)) {
    return { intent: 'leave.balances', label: 'Saldo de férias' };
  }
  if (/(licencas medicas|justificadas).*(ativ)/.test(n)) {
    return { intent: 'leave.medical', label: 'Licenças médicas / ativas' };
  }
  if (/(aprovados|ferias).*(proximo mes|mes seguinte)/.test(n)) {
    return { intent: 'leave.nextMonth', label: 'Aprovados próximo mês' };
  }

  // ── Departamentos (métricas) ─────────────────────────────────────────────
  if (/(custo salarial|massa salarial).*(departamento)/.test(n)) {
    return { intent: 'departments.cost', label: 'Custo salarial por departamento' };
  }
  if (/(departamento).*(mais faltas|mais ausenc)/.test(n)) {
    return { intent: 'departments.absences', label: 'Ausências por departamento' };
  }
  if (/(ativos e inativos).*(departamento)/.test(n)) {
    return { intent: 'departments.headcount', label: 'Efetivo por departamento' };
  }
  if (/(departamento).*(ferias pendentes|pedidos.*pendentes)/.test(n)) {
    return { intent: 'departments.pendingLeave', label: 'Férias pendentes por depto.' };
  }
  if (/(departamento).*(sem responsavel|nao tem responsavel)/.test(n)) {
    return { intent: 'departments.noManager', label: 'Departamentos sem responsável' };
  }

  // ── Cargos ───────────────────────────────────────────────────────────────
  if (/(quantos colaboradores|existem).*(cada cargo|por cargo)/.test(n)) {
    return { intent: 'roles.headcount', label: 'Efetivo por cargo' };
  }
  if (/(cargos).*(nenhum colaborador|sem colaborador|vazios)/.test(n)) {
    return { intent: 'roles.empty', label: 'Cargos sem colaborador' };
  }
  if (/(salario base medio|variacao salarial).*(cargo)|cargo.*(salario|variacao)/.test(n)) {
    return { intent: 'roles.salaryStats', label: 'Estatísticas salariais por cargo' };
  }

  // ── Funcionários (alertas e completude) ──────────────────────────────────
  if (/(contrato).*(terminar|expirar|vencer|30 dias)/.test(n)) {
    return { intent: 'employees.expiringContracts', label: 'Contratos a terminar' };
  }
  if (/(documentos|bi\/nif|niss\/iban|iban).*(falta|incomplet|preencher)/.test(n)) {
    return { intent: 'employees.missingDocs', label: 'Documentos em falta' };
  }
  if (/(entrou|admitid|contratad).*(90 dias|recentemente|ultimos)/.test(n)) {
    return { intent: 'employees.recentHires', label: 'Admissões recentes' };
  }
  if (/(categoria profissional).*(preencher|falta|vazi)/.test(n)) {
    return { intent: 'employees.missingCategory', label: 'Categoria profissional em falta' };
  }

  // ── Frequência (específicas) ─────────────────────────────────────────────
  if (/(atrasad|atraso)/.test(n) && /(mais de|acima de|quem chegou|vezes)/.test(n) && !hasEmployee) {
    return { intent: 'attendance.late', label: 'Análise de atrasos' };
  }
  if (/(nao registou saida|sem saida|sem registo de saida)/.test(n)) {
    return { intent: 'attendance.missingExit', label: 'Sem registo de saída' };
  }
  if (/(compara).*(faltas|ausenc).*(mes passado|anterior)/.test(n)) {
    return { intent: 'attendance.compareMonth', label: 'Comparação mensal de faltas' };
  }
  if (!hasEmployee && /(quantos dias).*(cada colaborador|todos|equipa).*(trabalhou)/.test(n)) {
    return { intent: 'attendance.allSummary', label: 'Dias trabalhados por colaborador' };
  }

  return null;
}

const getMissingDocs = (emp: Employee): string[] => {
  const missing: string[] = [];
  if (!emp.documentNumber?.trim()) missing.push('BI/Doc.');
  if (!emp.nif?.trim()) missing.push('NIF');
  if (!emp.niss?.trim()) missing.push('NISS');
  if (!emp.iban?.trim()) missing.push('IBAN');
  return missing;
};

/** Resolve todas as intenções estendidas com dados reais do HrStore. */
export function runExtendedQuery(
  c: AssistantClassification,
  data: AssistantDataContext
): AssistantResult | null {
  const today = isoToday();
  const { start: wkStart, end: wkEnd } = weekBounds(today);
  const activeEmployees = data.employees.filter((e) => e.status === 'Ativo');
  const roles = data.roles ?? [];
  const events: CalendarEvent[] = data.events ?? [];
  const circulars: Circular[] = data.circulars ?? [];
  const payroll: PayrollEntry[] = data.payroll ?? [];
  const activity: ActivityEntry[] = data.activity ?? [];
  const can = (mod: ModuleId) => canView(data.permissions, mod);

  const empCell = (emp: Employee): AssistantCell => ({
    text: emp.name,
    sub: `${emp.employeeNumber || '—'} · ${emp.department || 'Sem depto.'}`,
    csv: emp.name,
  });

  switch (c.intent) {
    // ── Visão Geral ────────────────────────────────────────────────────────
    case 'overview.alerts': {
      const alerts: Record<string, AssistantCell>[] = [];
      const metrics: { label: string; value: string }[] = [];

      if (can('leave')) {
        const pend = data.leaveRequests.filter((r) => r.status === 'Pendente').length;
        metrics.push({ label: 'Férias pendentes', value: String(pend) });
        if (pend > 0) {
          alerts.push({
            area: { text: 'Licenças e Férias' },
            detail: { text: `${pend} pedido(s) à espera de decisão` },
            level: { text: 'Atenção', badgeTone: 'warning' },
          });
        }
      }
      if (can('attendance')) {
        const abs = data.attendance.filter(
          (r) => r.date.startsWith(c.period) && r.status === 'Ausente'
        ).length;
        metrics.push({ label: 'Faltas no mês', value: String(abs) });
        if (abs > 0) {
          alerts.push({
            area: { text: 'Frequência' },
            detail: { text: `${abs} falta(s) registada(s) em ${c.periodLabel}` },
            level: { text: abs >= 5 ? 'Crítico' : 'Acompanhar', badgeTone: abs >= 5 ? 'danger' : 'warning' },
          });
        }
      }
      if (can('employees')) {
        const limitDate = addDaysIso(today, 30);
        const expiring = activeEmployees.filter(
          (e) => e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limitDate
        ).length;
        const missingDocs = activeEmployees.filter((e) => getMissingDocs(e).length > 0).length;
        metrics.push({ label: 'Contratos (30d)', value: String(expiring) });
        metrics.push({ label: 'Docs. incompletos', value: String(missingDocs) });
        if (expiring > 0) {
          alerts.push({
            area: { text: 'Contratos' },
            detail: { text: `${expiring} contrato(s) terminam nos próximos 30 dias` },
            level: { text: 'Atenção', badgeTone: 'warning' },
          });
        }
        if (missingDocs > 0) {
          alerts.push({
            area: { text: 'Fichas' },
            detail: { text: `${missingDocs} colaborador(es) com BI/NIF/NISS/IBAN em falta` },
            level: { text: 'Regularizar', badgeTone: 'info' },
          });
        }
      }
      if (can('payroll')) {
        const drafts = payroll.filter(
          (e) => e.period === c.period && e.status === 'Rascunho'
        ).length;
        if (drafts > 0) {
          alerts.push({
            area: { text: 'Folha de Pagamento' },
            detail: { text: `${drafts} lançamento(s) em rascunho em ${c.periodLabel}` },
            level: { text: 'Pendente', badgeTone: 'warning' },
          });
        }
      }

      return {
        intent: c.intent,
        source: `Visão Geral · ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead:
          alerts.length === 0
            ? 'Tudo está sob controlo neste momento — **não há alertas urgentes** nos módulos a que tem acesso.'
            : `Encontrei **${alerts.length} ${alerts.length === 1 ? 'alerta' : 'alertas'}** para acompanhar esta semana.`,
        metrics: metrics.length > 0 ? metrics.slice(0, 4) : undefined,
        table:
          alerts.length > 0
            ? {
                title: 'Resumo de alertas de RH',
                subtitle: `Consolidado até ${formatDateShort(today)}`,
                filename: `assistente-alertas-${today}`,
                columns: [
                  { key: 'area', label: 'Área', strong: true },
                  { key: 'detail', label: 'Situação' },
                  { key: 'level', label: 'Prioridade' },
                ],
                rows: alerts,
              }
            : undefined,
        followUps: ['Que pedidos de férias estão pendentes?', 'Quem faltou mais de 3 vezes este mês?'],
      };
    }

    // ── Aprovações ─────────────────────────────────────────────────────────
    case 'approvals.summary':
    case 'approvals.priority':
    case 'approvals.stale': {
      if (!can('approvals') && !can('leave')) return denied('Aprovações', c.intent);
      const pendingLeave = data.leaveRequests
        .filter((r) => r.status === 'Pendente')
        .sort((a, b) => a.startDate.localeCompare(b.startDate));
      const unjustAbs = can('attendance')
        ? data.attendance.filter(
            (r) => r.date.startsWith(c.period) && r.status === 'Ausente' && !r.justification?.trim()
          )
        : [];

      const rows: Record<string, AssistantCell>[] = pendingLeave.map((req) => {
        const soon = req.startDate <= addDaysIso(today, 7);
        return {
          name: { text: req.employee, sub: `${req.department || '—'} · ${req.type}`, csv: req.employee },
          period: { text: formatDateRange(req.startDate, req.endDate) },
          days: { text: `${req.workingDays} d` },
          priority: soon
            ? { text: req.startDate < today ? 'Em atraso' : 'Urgente', badgeTone: 'danger' }
            : { text: 'Normal', badgeTone: 'warning' },
        };
      });

      const lead =
        c.intent === 'approvals.stale'
          ? `Há **${pendingLeave.length} pedido(s) pendente(s)** de decisão. O registo atual não guarda data de submissão, por isso a lista está ordenada pela data de início mais próxima.`
          : `Existem **${pendingLeave.length} pedido(s) de férias/licença** pendentes${
              unjustAbs.length > 0 ? ` e **${unjustAbs.length} falta(s) sem justificação** em ${c.periodLabel}` : ''
            }.`;

      return {
        intent: c.intent,
        source: `Aprovações · ${formatDateShort(today)}`,
        sourceModule: 'Aprovações',
        lead,
        metrics: [
          { label: 'Férias pendentes', value: String(pendingLeave.length) },
          { label: 'Começam em ≤ 7d', value: String(pendingLeave.filter((r) => r.startDate <= addDaysIso(today, 7)).length) },
          { label: 'Faltas s/ justif.', value: String(unjustAbs.length) },
        ],
        table:
          rows.length > 0
            ? {
                title: c.intent === 'approvals.priority' ? 'Pedidos por prioridade' : 'Pedidos à espera de aprovação',
                subtitle: `${pendingLeave.length} pendente(s) · ordenado por data de início`,
                filename: `assistente-aprovacoes-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'period', label: 'Período' },
                  { key: 'days', label: 'Dias úteis', num: true },
                  { key: 'priority', label: 'Prioridade' },
                ],
                rows,
                note: 'O Assistente não aprova nem rejeita — use Aprovações para decidir.',
              }
            : undefined,
        followUps: ['Existe algum conflito de férias na mesma equipa?', 'Que justificações de falta aguardam decisão?'],
      };
    }

    // ── Funcionários ───────────────────────────────────────────────────────
    case 'employees.expiringContracts': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const limitDate = addDaysIso(today, 30);
      const list = activeEmployees
        .filter((e) => e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limitDate)
        .sort((a, b) => (a.contractEndDate ?? '').localeCompare(b.contractEndDate ?? ''));

      return {
        intent: c.intent,
        source: `Funcionários · contratos até ${formatDateShort(limitDate)}`,
        sourceModule: 'Funcionários',
        lead:
          list.length === 0
            ? 'Nenhum colaborador ativo tem o contrato a terminar nos próximos **30 dias**.'
            : `Encontrei **${list.length} ${list.length === 1 ? 'contrato' : 'contratos'}** a terminar até ${formatDateShort(limitDate)}.`,
        table:
          list.length > 0
            ? {
                title: 'Contratos a terminar (próximos 30 dias)',
                subtitle: `Referência: ${formatDateShort(today)}`,
                filename: `assistente-contratos-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'contract', label: 'Tipo' },
                  { key: 'endDate', label: 'Fim do contrato' },
                ],
                rows: list.map((e) => ({
                  name: empCell(e),
                  contract: { text: e.contract },
                  endDate: { text: formatDateShort(e.contractEndDate ?? ''), badgeTone: 'warning' },
                })),
              }
            : undefined,
        followUps: ['Que colaboradores estão com documentos (BI/NIF/NISS/IBAN) em falta?', 'Mostra os funcionários ativos'],
      };
    }

    case 'employees.missingDocs': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const items = activeEmployees
        .map((e) => ({ emp: e, missing: getMissingDocs(e) }))
        .filter((x) => x.missing.length > 0)
        .sort((a, b) => b.missing.length - a.missing.length);

      return {
        intent: c.intent,
        source: `Funcionários · documentação`,
        sourceModule: 'Funcionários',
        lead:
          items.length === 0
            ? 'Todos os colaboradores ativos têm **BI/Documento, NIF, NISS e IBAN** preenchidos.'
            : `**${items.length} ${items.length === 1 ? 'colaborador ativo tem' : 'colaboradores ativos têm'}** pelo menos um campo documental em falta (BI, NIF, NISS ou IBAN).`,
        table:
          items.length > 0
            ? {
                title: 'Documentação em falta',
                subtitle: `${items.length} de ${activeEmployees.length} colaboradores ativos`,
                filename: `assistente-docs-falta-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'missing', label: 'Campos em falta' },
                  { key: 'count', label: 'Total', num: true },
                ],
                rows: items.map(({ emp, missing }) => ({
                  name: empCell(emp),
                  missing: { text: missing.join(', ') },
                  count: { text: String(missing.length), badgeTone: missing.length >= 3 ? 'danger' : 'warning' },
                })),
              }
            : undefined,
        followUps: ['Quem tem o contrato a terminar nos próximos 30 dias?', 'Que colaboradores têm categoria profissional por preencher?'],
      };
    }

    case 'employees.recentHires': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const cutoff = addDaysIso(today, -90);
      const list = activeEmployees
        .filter((e) => e.joinDate && e.joinDate >= cutoff && e.joinDate <= today)
        .sort((a, b) => b.joinDate.localeCompare(a.joinDate));

      return {
        intent: c.intent,
        source: `Funcionários · admissões desde ${formatDateShort(cutoff)}`,
        sourceModule: 'Funcionários',
        lead:
          list.length === 0
            ? `Não há registos de admissão nos últimos **90 dias** (desde ${formatDateShort(cutoff)}).`
            : `**${list.length} ${list.length === 1 ? 'colaborador entrou' : 'colaboradores entraram'}** nos últimos 90 dias.`,
        table:
          list.length > 0
            ? {
                title: 'Admissões recentes (90 dias)',
                subtitle: `Desde ${formatDateShort(cutoff)}`,
                filename: `assistente-admissoes-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'role', label: 'Cargo' },
                  { key: 'joinDate', label: 'Admissão' },
                ],
                rows: list.map((e) => ({
                  name: empCell(e),
                  role: { text: e.role || '—' },
                  joinDate: { text: formatDateShort(e.joinDate), badgeTone: 'info' },
                })),
              }
            : undefined,
        followUps: ['Mostra os funcionários ativos', 'Que colaboradores estão sem escala atribuída?'],
      };
    }

    case 'employees.missingCategory': {
      if (!can('employees') && !can('roles')) return denied('Cargos', c.intent);
      const list = activeEmployees.filter((e) => !e.professionalCategory?.trim());
      return {
        intent: c.intent,
        source: `Funcionários · categoria profissional (RENT)`,
        sourceModule: 'Cargos',
        lead:
          list.length === 0
            ? 'Todos os colaboradores ativos têm **categoria profissional** preenchida.'
            : `**${list.length} ${list.length === 1 ? 'colaborador ativo não tem' : 'colaboradores ativos não têm'}** categoria profissional preenchida.`,
        table:
          list.length > 0
            ? {
                title: 'Categoria profissional por preencher',
                subtitle: `${list.length} colaborador(es) ativo(s)`,
                filename: `assistente-sem-categoria-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'role', label: 'Cargo' },
                  { key: 'state', label: 'Situação' },
                ],
                rows: list.slice(0, 30).map((e) => ({
                  name: empCell(e),
                  role: { text: e.role || '—' },
                  state: { text: 'Em falta', badgeTone: 'warning' },
                })),
              }
            : undefined,
        followUps: ['Quantos colaboradores existem em cada cargo?', 'Que colaboradores estão com documentos (BI/NIF/NISS/IBAN) em falta?'],
      };
    }

    // ── Cargos ─────────────────────────────────────────────────────────────
    case 'roles.headcount':
    case 'roles.empty':
    case 'roles.salaryStats': {
      if (!can('roles')) return denied('Cargos', c.intent);
      const byRole = new Map<string, Employee[]>();
      for (const emp of activeEmployees) {
        const key = emp.role || 'Sem cargo';
        const list = byRole.get(key) ?? [];
        list.push(emp);
        byRole.set(key, list);
      }

      if (c.intent === 'roles.empty') {
        const emptyRoles = roles.filter((r) => (byRole.get(r.name)?.length ?? 0) === 0);
        return {
          intent: c.intent,
          source: 'Cargos · sem alocação',
          sourceModule: 'Cargos',
          lead:
            emptyRoles.length === 0
              ? 'Todos os cargos registados têm pelo menos **1 colaborador ativo** associado.'
              : `Encontrei **${emptyRoles.length} ${emptyRoles.length === 1 ? 'cargo sem' : 'cargos sem'}** colaborador ativo associado.`,
          table:
            emptyRoles.length > 0
              ? {
                  title: 'Cargos sem colaborador associado',
                  subtitle: `${emptyRoles.length} de ${roles.length} cargo(s)`,
                  filename: `assistente-cargos-vazios-${today}`,
                  columns: [
                    { key: 'name', label: 'Cargo', strong: true },
                    { key: 'dept', label: 'Departamento' },
                    { key: 'level', label: 'Nível' },
                  ],
                  rows: emptyRoles.map((r) => ({
                    name: { text: r.name },
                    dept: { text: r.department || '—' },
                    level: { text: r.level },
                  })),
                }
              : undefined,
          followUps: ['Quantos colaboradores existem em cada cargo?', 'Qual é o salário base médio por cargo?'],
        };
      }

      const names = new Set<string>([...roles.map((r) => r.name), ...byRole.keys()]);
      const stats = [...names].map((name) => {
        const list = byRole.get(name) ?? [];
        const salaries = list.map((e) => e.salary || 0);
        const avg = salaries.length > 0 ? Math.round(salaries.reduce((a, b) => a + b, 0) / salaries.length) : 0;
        const min = salaries.length > 0 ? Math.min(...salaries) : 0;
        const max = salaries.length > 0 ? Math.max(...salaries) : 0;
        return { name, count: list.length, avg, spread: max - min, min, max };
      });

      if (c.intent === 'roles.salaryStats') {
        stats.sort((a, b) => b.spread - a.spread || b.avg - a.avg);
        return {
          intent: c.intent,
          source: 'Cargos · análise salarial',
          sourceModule: 'Cargos',
          lead: `Análise salarial baseada nos **${activeEmployees.length} colaboradores ativos** distribuídos por **${stats.length} cargos**.`,
          table: {
            title: 'Salário base médio e variação por cargo',
            subtitle: 'Valores em kwanzas (AOA)',
            filename: `assistente-cargos-salarios-${today}`,
            columns: [
              { key: 'name', label: 'Cargo', strong: true },
              { key: 'count', label: 'Colab.', num: true },
              { key: 'avg', label: 'Médio', num: true },
              { key: 'spread', label: 'Variação', num: true },
            ],
            rows: stats.map((s) => ({
              name: { text: s.name },
              count: { text: String(s.count) },
              avg: { text: s.count > 0 ? `${formatMoney(s.avg)} AOA` : '—' },
              spread: { text: s.count > 1 ? `${formatMoney(s.spread)} AOA` : '0 AOA' },
            })),
          },
          followUps: ['Quantos colaboradores existem em cada cargo?', 'Que cargos não têm nenhum colaborador associado?'],
        };
      }

      stats.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt'));
      return {
        intent: c.intent,
        source: 'Cargos · efetivo',
        sourceModule: 'Cargos',
        lead: `Há **${activeEmployees.length} colaboradores ativos** distribuídos por **${stats.filter((s) => s.count > 0).length} cargo(s)** com alocação.`,
        table: {
          title: 'Colaboradores por cargo',
          subtitle: `${roles.length} cargo(s) registado(s)`,
          filename: `assistente-cargos-efetivo-${today}`,
          columns: [
            { key: 'name', label: 'Cargo', strong: true },
            { key: 'count', label: 'Ativos', num: true },
          ],
          rows: stats.map((s) => ({
            name: { text: s.name },
            count: { text: String(s.count), badgeTone: s.count === 0 ? 'neutral' : 'brand' },
          })),
        },
        followUps: ['Que cargos não têm nenhum colaborador associado?', 'Qual é o salário base médio por cargo?'],
      };
    }

    // ── Departamentos ──────────────────────────────────────────────────────
    case 'departments.cost':
    case 'departments.headcount':
    case 'departments.noManager':
    case 'departments.absences':
    case 'departments.pendingLeave': {
      if (c.intent === 'departments.absences' && !can('attendance')) return denied('Frequência', c.intent);
      if (c.intent === 'departments.pendingLeave' && !can('leave')) return denied('Licenças e Férias', c.intent);
      if (!can('departments') && c.intent !== 'departments.absences' && c.intent !== 'departments.pendingLeave') {
        return denied('Departamentos', c.intent);
      }

      const deptNames = new Set<string>([
        ...data.departments.map((d) => d.name),
        ...data.employees.map((e) => e.department).filter(Boolean),
      ]);

      if (c.intent === 'departments.noManager') {
        const noMgr = data.departments.filter((d) => !d.manager?.trim());
        return {
          intent: c.intent,
          source: 'Departamentos · responsáveis',
          sourceModule: 'Departamentos',
          lead:
            noMgr.length === 0
              ? 'Todos os departamentos registados têm **responsável definido**.'
              : `**${noMgr.length} ${noMgr.length === 1 ? 'departamento não tem' : 'departamentos não têm'}** responsável definido.`,
          table:
            noMgr.length > 0
              ? {
                  title: 'Departamentos sem responsável',
                  subtitle: `${noMgr.length} de ${data.departments.length}`,
                  filename: `assistente-deptos-sem-gestor-${today}`,
                  columns: [
                    { key: 'name', label: 'Departamento', strong: true },
                    { key: 'status', label: 'Estado' },
                  ],
                  rows: noMgr.map((d) => ({
                    name: { text: d.name },
                    status: { text: 'Sem responsável', badgeTone: 'warning' },
                  })),
                }
              : undefined,
          followUps: ['Quantos colaboradores ativos e inativos há em cada departamento?', 'Qual é o custo salarial mensal por departamento?'],
        };
      }

      if (c.intent === 'departments.absences') {
        const counts = new Map<string, { abs: number; late: number }>();
        for (const rec of data.attendance) {
          if (!rec.date.startsWith(c.period)) continue;
          const dept = rec.department || 'Sem departamento';
          const curr = counts.get(dept) ?? { abs: 0, late: 0 };
          if (rec.status === 'Ausente') curr.abs += 1;
          else if (rec.status === 'Atraso') curr.late += 1;
          counts.set(dept, curr);
        }
        const rows = [...counts.entries()]
          .sort((a, b) => b[1].abs - a[1].abs || b[1].late - a[1].late)
          .map(([dept, v]) => ({
            dept: { text: dept },
            abs: { text: String(v.abs), badgeTone: v.abs > 0 ? ('danger' as const) : ('success' as const) },
            late: { text: String(v.late) },
          }));
        const top = rows[0];
        return {
          intent: c.intent,
          source: `Frequência · ${c.periodLabel}`,
          sourceModule: 'Departamentos',
          lead: top
            ? `Em **${c.periodLabel}**, **${top.dept.text}** lidera em ausências (${top.abs.text} falta(s) e ${top.late.text} atraso(s)).`
            : `Não há registos de ausência em **${c.periodLabel}**.`,
          table:
            rows.length > 0
              ? {
                  title: `Ausências por departamento — ${c.periodLabel}`,
                  subtitle: 'Faltas e atrasos registados no período',
                  filename: `assistente-deptos-faltas-${c.period}`,
                  columns: [
                    { key: 'dept', label: 'Departamento', strong: true },
                    { key: 'abs', label: 'Faltas', num: true },
                    { key: 'late', label: 'Atrasos', num: true },
                  ],
                  rows,
                }
              : undefined,
          followUps: ['Quem faltou mais de 3 vezes este mês?', 'Compara as faltas deste mês com o mês passado'],
        };
      }

      if (c.intent === 'departments.pendingLeave') {
        const map = new Map<string, number>();
        for (const req of data.leaveRequests) {
          if (req.status !== 'Pendente') continue;
          const dept = req.department || 'Sem departamento';
          map.set(dept, (map.get(dept) ?? 0) + 1);
        }
        const rows = [...map.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([dept, count]) => ({
            dept: { text: dept },
            count: { text: String(count), badgeTone: 'warning' as const },
          }));
        const total = rows.reduce((s, r) => s + Number(r.count.text), 0);
        return {
          intent: c.intent,
          source: 'Licenças e Férias · por departamento',
          sourceModule: 'Departamentos',
          lead:
            total === 0
              ? 'Nenhum departamento tem pedidos de férias pendentes neste momento.'
              : `Existem **${total} pedido(s) pendente(s)** distribuídos por **${rows.length} departamento(s)**. `,
          table:
            rows.length > 0
              ? {
                  title: 'Pedidos pendentes por departamento',
                  subtitle: `${total} no total`,
                  filename: `assistente-deptos-ferias-${today}`,
                  columns: [
                    { key: 'dept', label: 'Departamento', strong: true },
                    { key: 'count', label: 'Pendentes', num: true },
                  ],
                  rows,
                }
              : undefined,
          followUps: ['Que pedidos de férias estão pendentes?', 'Existe algum departamento com sobreposição de férias?'],
        };
      }

      if (c.intent === 'departments.cost') {
        const list = [...deptNames].map((name) => {
          const emps = activeEmployees.filter((e) => (e.department || 'Sem departamento') === name);
          const total = emps.reduce((s, e) => s + (e.salary || 0), 0);
          return { name, count: emps.length, total };
        });
        list.sort((a, b) => b.total - a.total);
        const grandTotal = list.reduce((s, x) => s + x.total, 0);
        return {
          intent: c.intent,
          source: 'Departamentos · massa salarial base',
          sourceModule: 'Departamentos',
          lead: `A massa salarial base mensal total dos colaboradores ativos é **${formatMoney(grandTotal)} AOA** em **${list.length} departamento(s)**.`,
          table: {
            title: 'Custo salarial base mensal por departamento',
            subtitle: 'Apenas salário base dos colaboradores ativos (sem subsídios/encargos)',
            filename: `assistente-deptos-custo-${today}`,
            columns: [
              { key: 'name', label: 'Departamento', strong: true },
              { key: 'count', label: 'Ativos', num: true },
              { key: 'total', label: 'Salário base', num: true },
            ],
            rows: list.map((d) => ({
              name: { text: d.name },
              count: { text: String(d.count) },
              total: { text: `${formatMoney(d.total)} AOA` },
            })),
          },
          followUps: ['Simula a folha deste mês', 'Quantos colaboradores ativos e inativos há em cada departamento?'],
        };
      }

      // departments.headcount
      const list = [...deptNames].map((name) => {
        const active = data.employees.filter((e) => e.department === name && e.status === 'Ativo').length;
        const inactive = data.employees.filter((e) => e.department === name && e.status !== 'Ativo').length;
        return { name, active, inactive, total: active + inactive };
      });
      list.sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, 'pt'));
      return {
        intent: c.intent,
        source: 'Departamentos · efetivo',
        sourceModule: 'Departamentos',
        lead: `Existem **${activeEmployees.length} colaboradores ativos** e **${data.employees.length - activeEmployees.length} inativos** em **${list.length} departamento(s)**.`,
        table: {
          title: 'Ativos e inativos por departamento',
          subtitle: `${data.employees.length} colaboradores no total`,
          filename: `assistente-deptos-efetivo-${today}`,
          columns: [
            { key: 'name', label: 'Departamento', strong: true },
            { key: 'active', label: 'Ativos', num: true },
            { key: 'inactive', label: 'Inativos', num: true },
            { key: 'total', label: 'Total', num: true },
          ],
          rows: list.map((d) => ({
            name: { text: d.name },
            active: { text: String(d.active) },
            inactive: { text: String(d.inactive) },
            total: { text: String(d.total) },
          })),
        },
        followUps: ['Qual é o custo salarial mensal por departamento?', 'Que departamentos não têm responsável definido?'],
      };
    }

    // ── Frequência estendida ───────────────────────────────────────────────
    case 'attendance.late': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const limit = c.threshold ?? 3;
      const counts = activeEmployees
        .map((emp) => ({
          emp,
          late: data.attendance.filter(
            (r) => r.employeeId === emp.id && r.date.startsWith(c.period) && r.status === 'Atraso'
          ).length,
        }))
        .sort((a, b) => b.late - a.late);
      const over = counts.filter((x) => x.late > limit);
      return {
        intent: c.intent,
        source: `Frequência · atrasos · ${c.periodLabel}`,
        sourceModule: 'Frequência',
        lead: `Em **${c.periodLabel}**, há **${over.length} ${over.length === 1 ? 'colaborador acima' : 'colaboradores acima'} de ${limit} atraso(s)**.`,
        table:
          counts.length > 0
            ? {
                title: `Atrasos — ${c.periodLabel}`,
                subtitle: `Limite analisado: > ${limit} atraso(s)`,
                filename: `assistente-atrasos-${c.period}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'late', label: 'Atrasos', num: true },
                  { key: 'state', label: 'Estado' },
                ],
                rows: counts.slice(0, 25).map((item) => ({
                  name: empCell(item.emp),
                  late: { text: String(item.late) },
                  state:
                    item.late > limit
                      ? { text: 'Analisar', badgeTone: 'warning' }
                      : { text: 'OK', badgeTone: 'success' },
                })),
              }
            : undefined,
        followUps: ['Quem faltou mais de 3 vezes este mês?', 'Quem não registou saída hoje?'],
      };
    }

    case 'attendance.missingExit': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const recs = data.attendance.filter(
        (r) => r.date === today && Boolean(r.entry?.trim()) && !r.exit?.trim() && r.status !== 'Ausente'
      );
      return {
        intent: c.intent,
        source: `Frequência · ${formatDateShort(today)}`,
        sourceModule: 'Frequência',
        lead:
          recs.length === 0
            ? `Nenhum colaborador tem entrada sem registo de saída hoje (${formatDateShort(today)}).`
            : `**${recs.length} ${recs.length === 1 ? 'colaborador tem' : 'colaboradores têm'}** entrada registada sem saída hoje.`,
        table:
          recs.length > 0
            ? {
                title: `Sem registo de saída — ${formatDateShort(today)}`,
                subtitle: 'Registos com hora de entrada e saída em aberto',
                filename: `assistente-sem-saida-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'entry', label: 'Entrada', num: true },
                  { key: 'state', label: 'Estado' },
                ],
                rows: recs.map((r) => ({
                  name: { text: r.employee, sub: r.department || '—', csv: r.employee },
                  entry: { text: r.entry },
                  state: { text: 'Sem saída', badgeTone: 'warning' },
                })),
              }
            : undefined,
        followUps: ['Quem chegou atrasado mais de 3 vezes este mês?', 'Compara as faltas deste mês com o mês passado'],
      };
    }

    case 'attendance.compareMonth': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const prev = prevMonthPeriod(c.period);
      const currAbs = data.attendance.filter((r) => r.date.startsWith(c.period) && r.status === 'Ausente').length;
      const prevAbs = data.attendance.filter((r) => r.date.startsWith(prev) && r.status === 'Ausente').length;
      const currLate = data.attendance.filter((r) => r.date.startsWith(c.period) && r.status === 'Atraso').length;
      const prevLate = data.attendance.filter((r) => r.date.startsWith(prev) && r.status === 'Atraso').length;
      const diff = currAbs - prevAbs;
      const trend = diff === 0 ? 'igual ao' : diff > 0 ? `+${diff} face ao` : `${diff} face ao`;
      return {
        intent: c.intent,
        source: `Frequência · ${formatPeriod(prev)} vs ${c.periodLabel}`,
        sourceModule: 'Frequência',
        lead: `Em **${c.periodLabel}** houve **${currAbs} falta(s)** (${trend} mês anterior: **${prevAbs}** em ${formatPeriod(prev)}).`,
        metrics: [
          { label: `Faltas ${c.periodLabel.split(' ')[0]}`, value: String(currAbs) },
          { label: `Faltas ${formatPeriod(prev).split(' ')[0]}`, value: String(prevAbs) },
          { label: `Atrasos ${c.periodLabel.split(' ')[0]}`, value: String(currLate) },
          { label: `Atrasos ${formatPeriod(prev).split(' ')[0]}`, value: String(prevLate) },
        ],
        followUps: ['Quem faltou mais de 3 vezes este mês?', 'Qual é o departamento com mais faltas este mês?'],
      };
    }

    case 'attendance.justifications': {
      if (!can('attendance') && !can('approvals')) return denied('Frequência', c.intent);
      const recs = data.attendance
        .filter((r) => r.date.startsWith(c.period) && r.status === 'Ausente')
        .sort((a, b) => b.date.localeCompare(a.date));
      const pending = recs.filter((r) => !r.justification?.trim());
      return {
        intent: c.intent,
        source: `Frequência · justificações · ${c.periodLabel}`,
        sourceModule: 'Frequência',
        lead:
          pending.length === 0
            ? `Não há faltas sem justificação em **${c.periodLabel}** (total de faltas registadas: ${recs.length}).`
            : `Há **${pending.length} falta(s) sem justificação** em **${c.periodLabel}** (de ${recs.length} falta(s) registadas).`,
        table:
          pending.length > 0
            ? {
                title: `Faltas sem justificação — ${c.periodLabel}`,
                subtitle: 'Registos marcados como Ausente sem texto de justificação',
                filename: `assistente-justificacoes-${c.period}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'date', label: 'Data', num: true },
                  { key: 'state', label: 'Estado' },
                ],
                rows: pending.slice(0, 30).map((r) => ({
                  name: { text: r.employee, sub: r.department || '—', csv: r.employee },
                  date: { text: formatDateShort(r.date) },
                  state: { text: 'Por justificar', badgeTone: 'danger' },
                })),
              }
            : undefined,
        followUps: ['Quem faltou mais de 1 vez este mês?', 'Resume tudo o que está à espera de aprovação'],
      };
    }

    case 'attendance.allSummary': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const rows = activeEmployees.map((emp) => {
        const recs = data.attendance.filter((r) => r.employeeId === emp.id && r.date.startsWith(c.period));
        const worked = recs.filter((r) => r.status === 'Presente' || r.status === 'Atraso').length;
        const abs = recs.filter((r) => r.status === 'Ausente').length;
        const late = recs.filter((r) => r.status === 'Atraso').length;
        return { emp, worked, abs, late };
      });
      rows.sort((a, b) => b.worked - a.worked || b.abs - a.abs);
      return {
        intent: c.intent,
        source: `Frequência · ${c.periodLabel}`,
        sourceModule: 'Frequência',
        lead: `Resumo de dias trabalhados em **${c.periodLabel}** para **${activeEmployees.length} colaboradores ativos**.`,
        table: {
          title: `Dias trabalhados — ${c.periodLabel}`,
          subtitle: 'Inclui presenças e dias com atraso',
          filename: `assistente-dias-trabalhados-${c.period}`,
          columns: [
            { key: 'name', label: 'Colaborador', strong: true },
            { key: 'worked', label: 'Trabalhados', num: true },
            { key: 'late', label: 'Atrasos', num: true },
            { key: 'abs', label: 'Faltas', num: true },
          ],
          rows: rows.slice(0, 30).map((x) => ({
            name: empCell(x.emp),
            worked: { text: String(x.worked) },
            late: { text: String(x.late) },
            abs: { text: String(x.abs) },
          })),
        },
        followUps: ['Quem faltou mais de 3 vezes este mês?', 'Compara as faltas deste mês com o mês passado'],
      };
    }

    // ── Escalas e Turnos ───────────────────────────────────────────────────
    case 'shifts.unassigned': {
      if (!can('shifts')) return denied('Escalas', c.intent);
      const activeShifts = data.shifts.filter((s) => s.status === 'Ativa');
      const assignedIds = new Set<string>();
      for (const s of activeShifts) for (const id of s.employeeIds) assignedIds.add(id);
      for (const a of data.shiftAssignments) assignedIds.add(a.employeeId);
      const unassigned = activeEmployees.filter((e) => !assignedIds.has(e.id));
      return {
        intent: c.intent,
        source: 'Escalas · atribuições',
        sourceModule: 'Escalas',
        lead:
          unassigned.length === 0
            ? 'Todos os colaboradores ativos têm pelo menos uma **escala atribuída**.'
            : `**${unassigned.length} ${unassigned.length === 1 ? 'colaborador ativo está' : 'colaboradores ativos estão'}** sem escala atribuída.`,
        table:
          unassigned.length > 0
            ? {
                title: 'Colaboradores sem escala atribuída',
                subtitle: `${unassigned.length} de ${activeEmployees.length} ativos`,
                filename: `assistente-sem-escala-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'role', label: 'Cargo' },
                  { key: 'state', label: 'Situação' },
                ],
                rows: unassigned.map((e) => ({
                  name: empCell(e),
                  role: { text: e.role || '—' },
                  state: { text: 'Sem escala', badgeTone: 'warning' },
                })),
              }
            : undefined,
        followUps: ['Quantas pessoas estão alocadas em cada turno?', 'Quem está escalado para hoje?'],
      };
    }

    case 'shifts.today': {
      if (!can('shifts')) return denied('Escalas', c.intent);
      const dayLabel = weekdayLabel(today);
      const byId = new Map(data.employees.map((e) => [e.id, e]));
      const rows: Record<string, AssistantCell>[] = [];
      for (const shift of data.shifts.filter((s) => s.status === 'Ativa')) {
        const scheduledIds = new Set<string>();
        if (shift.days.includes(dayLabel)) {
          for (const id of shift.employeeIds) scheduledIds.add(id);
        }
        for (const a of data.shiftAssignments) {
          if (a.shiftId === shift.id && a.date === today) scheduledIds.add(a.employeeId);
        }
        for (const id of scheduledIds) {
          const emp = byId.get(id);
          if (!emp || emp.status !== 'Ativo') continue;
          rows.push({
            name: empCell(emp),
            shift: { text: shift.name, sub: `${shift.startTime}–${shift.endTime}` },
            type: { text: shift.shift, badgeTone: 'info' },
          });
        }
      }
      return {
        intent: c.intent,
        source: `Escalas · hoje (${dayLabel}, ${formatDateShort(today)})`,
        sourceModule: 'Escalas',
        lead:
          rows.length === 0
            ? `Não existem colaboradores escalados para hoje (**${dayLabel}**, ${formatDateShort(today)}).`
            : `Estão escalados **${rows.length}** registo(s) de turno para hoje (**${dayLabel}**, ${formatDateShort(today)}).`,
        table:
          rows.length > 0
            ? {
                title: `Escalados hoje (${formatDateShort(today)})`,
                subtitle: `${dayLabel} · escalas ativas e atribuições do dia`,
                filename: `assistente-escalados-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'shift', label: 'Escala' },
                  { key: 'type', label: 'Turno' },
                ],
                rows,
              }
            : undefined,
        followUps: ['Quem está de férias ou licença durante um turno ativo?', 'Que turnos têm sobreposição ou conflito de horário?'],
      };
    }

    case 'shifts.conflicts': {
      if (!can('shifts')) return denied('Escalas', c.intent);
      const activeShifts = data.shifts.filter((s) => s.status === 'Ativa');
      const byId = new Map(data.employees.map((e) => [e.id, e]));
      const conflicts: Record<string, AssistantCell>[] = [];
      for (let i = 0; i < activeShifts.length; i += 1) {
        for (let j = i + 1; j < activeShifts.length; j += 1) {
          const a = activeShifts[i];
          const b = activeShifts[j];
          if (!shiftsOverlap(a, b)) continue;
          const shared = a.employeeIds.filter((id) => b.employeeIds.includes(id));
          if (shared.length === 0) continue;
          for (const id of shared) {
            const emp = byId.get(id);
            if (!emp) continue;
            conflicts.push({
              name: empCell(emp),
              pair: { text: `${a.name} × ${b.name}`, sub: `${a.startTime}–${a.endTime} / ${b.startTime}–${b.endTime}` },
              state: { text: 'Conflito', badgeTone: 'danger' },
            });
          }
        }
      }
      return {
        intent: c.intent,
        source: 'Escalas · verificação de conflitos',
        sourceModule: 'Escalas',
        lead:
          conflicts.length === 0
            ? 'Não detetei **nenhuma sobreposição de horário** para colaboradores em escalas ativas.'
            : `Detetei **${conflicts.length} conflito(s)** de horário entre turnos ativos.`,
        table:
          conflicts.length > 0
            ? {
                title: 'Conflitos de horário entre turnos',
                subtitle: 'Mesmo colaborador em escalas com dias e horas sobrepostos',
                filename: `assistente-conflitos-escalas-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'pair', label: 'Escalas em conflito' },
                  { key: 'state', label: 'Estado' },
                ],
                rows: conflicts,
              }
            : undefined,
        followUps: ['Que colaboradores estão sem escala atribuída?', 'Quantas pessoas estão alocadas em cada turno?'],
      };
    }

    case 'shifts.headcount': {
      if (!can('shifts')) return denied('Escalas', c.intent);
      const rows = data.shifts.map((s) => ({
        name: { text: s.name, sub: `${s.shift} · ${s.startTime}–${s.endTime}` },
        dept: { text: s.department || '—' },
        count: { text: `${s.employeeIds.length} / ${s.requiredHeadcount || '—'}` },
        state:
          s.status !== 'Ativa'
            ? { text: 'Inativa', badgeTone: 'neutral' as const }
            : s.employeeIds.length < s.requiredHeadcount
              ? { text: 'Abaixo', badgeTone: 'warning' as const }
              : { text: 'Coberta', badgeTone: 'success' as const },
      }));
      return {
        intent: c.intent,
        source: 'Escalas · lotação',
        sourceModule: 'Escalas',
        lead:
          data.shifts.length === 0
            ? 'Ainda não existem escalas configuradas.'
            : `Existem **${data.shifts.length} escala(s)** configurada(s) (${data.shifts.filter((s) => s.status === 'Ativa').length} ativa(s)).`,
        table:
          rows.length > 0
            ? {
                title: 'Alocação por turno',
                subtitle: 'Colaboradores alocados vs. necessário por dia',
                filename: `assistente-escalas-lotacao-${today}`,
                columns: [
                  { key: 'name', label: 'Escala', strong: true },
                  { key: 'dept', label: 'Departamento' },
                  { key: 'count', label: 'Alocados', num: true },
                  { key: 'state', label: 'Cobertura' },
                ],
                rows,
              }
            : undefined,
        followUps: ['Que colaboradores estão sem escala atribuída?', 'Quem está escalado para hoje?'],
      };
    }

    case 'shifts.onLeave': {
      if (!can('shifts') || !can('leave')) return denied('Escalas', c.intent);
      const approvedNow = data.leaveRequests.filter(
        (r) => r.status === 'Aprovada' && r.startDate <= wkEnd && r.endDate >= wkStart
      );
      const rows: Record<string, AssistantCell>[] = [];
      for (const req of approvedNow) {
        const shift = data.shifts.find((s) => s.status === 'Ativa' && s.employeeIds.includes(req.employeeId));
        if (!shift) continue;
        rows.push({
          name: { text: req.employee, sub: req.department || '—', csv: req.employee },
          shift: { text: shift.name, sub: `${shift.startTime}–${shift.endTime}` },
          period: { text: formatDateRange(req.startDate, req.endDate) },
          type: { text: req.type, badgeTone: 'warning' },
        });
      }
      return {
        intent: c.intent,
        source: `Escalas & Férias · semana de ${formatDateShort(wkStart)}`,
        sourceModule: 'Escalas',
        lead:
          rows.length === 0
            ? 'Nenhum colaborador em turno ativo tem férias ou licença aprovada nesta semana.'
            : `**${rows.length} colaborador(es)** em turno ativo estão ausentes esta semana.`,
        table:
          rows.length > 0
            ? {
                title: 'Ausências em turnos ativos esta semana',
                subtitle: `${formatDateRange(wkStart, wkEnd)}`,
                filename: `assistente-escalas-ferias-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'shift', label: 'Escala' },
                  { key: 'period', label: 'Ausência' },
                  { key: 'type', label: 'Tipo' },
                ],
                rows,
              }
            : undefined,
        followUps: ['Quem está escalado para hoje?', 'Quem está de férias esta semana?'],
      };
    }

    case 'shifts.late': {
      if (!can('shifts') || !can('attendance')) return denied('Escalas', c.intent);
      const lateMap = new Map<string, number>();
      for (const rec of data.attendance) {
        if (!rec.date.startsWith(c.period) || rec.status !== 'Atraso') continue;
        const shift = data.shifts.find((s) => s.employeeIds.includes(rec.employeeId));
        const key = shift ? shift.name : 'Sem escala';
        lateMap.set(key, (lateMap.get(key) ?? 0) + 1);
      }
      const rows = [...lateMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([name, late]) => ({
          name: { text: name },
          late: { text: String(late), badgeTone: late > 0 ? ('warning' as const) : ('success' as const) },
        }));
      return {
        intent: c.intent,
        source: `Escalas & Frequência · ${c.periodLabel}`,
        sourceModule: 'Escalas',
        lead:
          rows.length === 0
            ? `Não há atrasos registados em **${c.periodLabel}**.`
            : `A escala com mais atrasos em **${c.periodLabel}** é **${rows[0].name.text}** (${rows[0].late.text} atraso(s)).`,
        table:
          rows.length > 0
            ? {
                title: `Atrasos por escala — ${c.periodLabel}`,
                subtitle: 'Agrupado pelo template de escala ativo do colaborador',
                filename: `assistente-escalas-atrasos-${c.period}`,
                columns: [
                  { key: 'name', label: 'Escala', strong: true },
                  { key: 'late', label: 'Atrasos', num: true },
                ],
                rows,
              }
            : undefined,
        followUps: ['Quem chegou atrasado mais de 3 vezes este mês?', 'Quantas pessoas estão alocadas em cada turno?'],
      };
    }

    // ── Licenças e Férias estendidas ───────────────────────────────────────
    case 'leave.currentWeek': {
      if (!can('leave')) return denied('Licenças e Férias', c.intent);
      const list = data.leaveRequests.filter(
        (r) => r.status === 'Aprovada' && r.startDate <= wkEnd && r.endDate >= wkStart
      );
      return {
        intent: c.intent,
        source: `Licenças e Férias · ${formatDateRange(wkStart, wkEnd)}`,
        sourceModule: 'Licenças e Férias',
        lead:
          list.length === 0
            ? `Não há férias ou licenças aprovadas para esta semana (${formatDateRange(wkStart, wkEnd)}).`
            : `**${list.length} ${list.length === 1 ? 'colaborador está' : 'colaboradores estão'}** de férias ou licença aprovada esta semana.`,
        table:
          list.length > 0
            ? {
                title: 'Ausências aprovadas esta semana',
                subtitle: formatDateRange(wkStart, wkEnd),
                filename: `assistente-ferias-semana-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'type', label: 'Tipo' },
                  { key: 'period', label: 'Período' },
                ],
                rows: list.map((r) => ({
                  name: { text: r.employee, sub: r.department || '—', csv: r.employee },
                  type: { text: r.type, badgeTone: 'info' },
                  period: { text: formatDateRange(r.startDate, r.endDate) },
                })),
              }
            : undefined,
        followUps: ['Que pedidos de férias estão pendentes?', 'Quais os pedidos aprovados para o próximo mês?'],
      };
    }

    case 'leave.balances': {
      if (!can('leave')) return denied('Licenças e Férias', c.intent);
      const year = Number(c.period.slice(0, 4)) || new Date().getFullYear();
      const rows = activeEmployees
        .map((emp) => ({ emp, bal: data.leaveBalance(emp.id, year) }))
        .sort((a, b) => b.bal.available - a.bal.available);
      return {
        intent: c.intent,
        source: `Licenças e Férias · saldos ${year}`,
        sourceModule: 'Licenças e Férias',
        lead: `Saldos de férias disponíveis para **${year}** (política anual: **${data.settings.vacationDaysPerYear} dias**).`,
        table:
          rows.length > 0
            ? {
                title: `Saldo de férias — ${year}`,
                subtitle: 'Ordenado por dias disponíveis',
                filename: `assistente-saldos-ferias-${year}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'approved', label: 'Aprov.', num: true },
                  { key: 'pending', label: 'Pend.', num: true },
                  { key: 'available', label: 'Disp.', num: true },
                ],
                rows: rows.slice(0, 25).map(({ emp, bal }) => ({
                  name: empCell(emp),
                  approved: { text: `${bal.approved} d` },
                  pending: { text: `${bal.pending} d` },
                  available: { text: `${bal.available} d`, badgeTone: bal.available > 15 ? 'brand' : 'success' },
                })),
              }
            : undefined,
        followUps: ['Quem está de férias esta semana?', 'Que pedidos de férias estão pendentes?'],
      };
    }

    case 'leave.conflicts': {
      if (!can('leave')) return denied('Licenças e Férias', c.intent);
      const active: LeaveRequest[] = data.leaveRequests.filter(
        (r) => r.status !== 'Rejeitada' && r.endDate >= today
      );
      const conflicts: Record<string, AssistantCell>[] = [];
      for (let i = 0; i < active.length; i += 1) {
        for (let j = i + 1; j < active.length; j += 1) {
          const a = active[i];
          const b = active[j];
          if (a.department !== b.department || a.employeeId === b.employeeId) continue;
          if (!rangesOverlap(a.startDate, a.endDate, b.startDate, b.endDate)) continue;
          conflicts.push({
            dept: { text: a.department || '—' },
            pair: { text: `${a.employee} × ${b.employee}` },
            period: { text: `${formatDateShort(a.startDate)}–${formatDateShort(a.endDate)}` },
            state: { text: 'Sobreposição', badgeTone: 'warning' },
          });
        }
      }
      return {
        intent: c.intent,
        source: 'Licenças e Férias · conflitos',
        sourceModule: 'Licenças e Férias',
        lead:
          conflicts.length === 0
            ? 'Não existem **sobreposições de férias/licenças** dentro do mesmo departamento.'
            : `Encontrei **${conflicts.length} sobreposição(ões)** de férias/licenças no mesmo departamento.`,
        table:
          conflicts.length > 0
            ? {
                title: 'Sobreposições na mesma equipa',
                subtitle: 'Inclui pedidos aprovados e pendentes futuros',
                filename: `assistente-conflitos-ferias-${today}`,
                columns: [
                  { key: 'dept', label: 'Departamento', strong: true },
                  { key: 'pair', label: 'Colaboradores' },
                  { key: 'period', label: 'Referência' },
                  { key: 'state', label: 'Estado' },
                ],
                rows: conflicts,
              }
            : undefined,
        followUps: ['Que pedidos de férias estão pendentes?', 'Quem está de férias esta semana?'],
      };
    }

    case 'leave.medical': {
      if (!can('leave')) return denied('Licenças e Férias', c.intent);
      const list = data.leaveRequests.filter(
        (r) =>
          (r.type === 'Médica' || r.type === 'Maternidade') &&
          r.status !== 'Rejeitada' &&
          r.endDate >= today
      );
      return {
        intent: c.intent,
        source: 'Licenças e Férias · médicas / maternidade',
        sourceModule: 'Licenças e Férias',
        lead:
          list.length === 0
            ? 'Não há licenças médicas ou de maternidade ativas/futuras neste momento.'
            : `Há **${list.length} licença(s)** médica(s) ou de maternidade ativa(s)/futura(s).`,
        table:
          list.length > 0
            ? {
                title: 'Licenças médicas e justificadas',
                subtitle: 'Ativas ou agendadas',
                filename: `assistente-licencas-medicas-${today}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'type', label: 'Tipo' },
                  { key: 'period', label: 'Período' },
                  { key: 'state', label: 'Estado' },
                ],
                rows: list.map((r) => ({
                  name: { text: r.employee, sub: r.department || '—', csv: r.employee },
                  type: { text: r.type },
                  period: { text: formatDateRange(r.startDate, r.endDate) },
                  state: { text: r.status, badgeTone: r.status === 'Aprovada' ? 'success' : 'warning' },
                })),
              }
            : undefined,
        followUps: ['Que pedidos de férias estão pendentes?', 'Quem está de férias esta semana?'],
      };
    }

    case 'leave.nextMonth': {
      if (!can('leave')) return denied('Licenças e Férias', c.intent);
      const next = nextMonthPeriod(c.period);
      const range = periodRange(next);
      const list = range
        ? data.leaveRequests.filter(
            (r) => r.status === 'Aprovada' && rangesOverlap(r.startDate, r.endDate, range.start, range.end)
          )
        : [];
      return {
        intent: c.intent,
        source: `Licenças e Férias · ${formatPeriod(next)}`,
        sourceModule: 'Licenças e Férias',
        lead:
          list.length === 0
            ? `Não há férias ou licenças aprovadas para **${formatPeriod(next)}**.`
            : `Há **${list.length} pedido(s) aprovado(s)** em **${formatPeriod(next)}**.`,
        table:
          list.length > 0
            ? {
                title: `Aprovados — ${formatPeriod(next)}`,
                subtitle: `${list.length} pedido(s)`,
                filename: `assistente-ferias-${next}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'type', label: 'Tipo' },
                  { key: 'period', label: 'Período' },
                ],
                rows: list.map((r) => ({
                  name: { text: r.employee, sub: r.department || '—', csv: r.employee },
                  type: { text: r.type },
                  period: { text: formatDateRange(r.startDate, r.endDate) },
                })),
              }
            : undefined,
        followUps: ['Existe algum departamento com sobreposição de férias?', 'Quem tem mais dias de férias disponíveis este ano?'],
      };
    }

    // ── Eventos e Comunicados ──────────────────────────────────────────────
    case 'events.week':
    case 'events.today': {
      if (!can('events')) return denied('Eventos e Agenda', c.intent);
      const isToday = c.intent === 'events.today';
      const list = events
        .filter((e) =>
          isToday ? e.date === today && e.status !== 'Cancelado' : e.date >= wkStart && e.date <= wkEnd && e.status !== 'Cancelado'
        )
        .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
      return {
        intent: c.intent,
        source: `Eventos e Agenda · ${isToday ? formatDateShort(today) : formatDateRange(wkStart, wkEnd)}`,
        sourceModule: 'Eventos e Agenda',
        lead:
          list.length === 0
            ? `Não há eventos agendados para ${isToday ? 'hoje' : 'esta semana'}.`
            : `Encontrei **${list.length} evento(s)** ${isToday ? 'para hoje' : 'para esta semana'}.`,
        table:
          list.length > 0
            ? {
                title: isToday ? `Agenda de hoje (${formatDateShort(today)})` : `Eventos da semana`,
                subtitle: isToday ? 'Reuniões, formações e outros eventos' : formatDateRange(wkStart, wkEnd),
                filename: `assistente-eventos-${today}`,
                columns: [
                  { key: 'title', label: 'Evento', strong: true },
                  { key: 'type', label: 'Tipo' },
                  { key: 'when', label: 'Quando' },
                  { key: 'state', label: 'Estado' },
                ],
                rows: list.map((e) => ({
                  title: { text: e.title, sub: e.location || e.responsible || undefined },
                  type: { text: e.type },
                  when: { text: `${formatDateShort(e.date)} · ${e.startTime}` },
                  state: { text: e.status, badgeTone: e.status === 'Confirmado' ? 'success' : 'warning' },
                })),
              }
            : undefined,
        followUps: ['Quais são os próximos feriados ou datas importantes?', 'Quem faz anos este mês?'],
      };
    }

    case 'events.holidays': {
      const year = Number(today.slice(0, 4));
      const candidates = [
        ...ANGOLA_HOLIDAYS.map((h) => ({ date: `${year}-${h.mmdd}`, label: h.label })),
        ...ANGOLA_HOLIDAYS.map((h) => ({ date: `${year + 1}-${h.mmdd}`, label: h.label })),
      ]
        .filter((h) => h.date >= today)
        .slice(0, 5);
      return {
        intent: c.intent,
        source: 'Calendário nacional (Angola)',
        sourceModule: 'Eventos e Agenda',
        lead: `Os próximos **${candidates.length} feriados nacionais** em Angola a partir de hoje (${formatDateShort(today)}) são:`,
        table: {
          title: 'Próximos feriados nacionais (Angola)',
          subtitle: 'Datas oficiais de referência',
          filename: `assistente-feriados-${year}`,
          columns: [
            { key: 'date', label: 'Data', num: true },
            { key: 'holiday', label: 'Feriado', strong: true },
            { key: 'day', label: 'Dia' },
          ],
          rows: candidates.map((h) => ({
            date: { text: formatDateShort(h.date) },
            holiday: { text: h.label },
            day: { text: weekdayLabel(h.date) },
          })),
        },
        followUps: ['Que eventos estão marcados para esta semana?', 'Quem faz anos este mês?'],
      };
    }

    case 'events.birthdays': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const mm = c.period.slice(5, 7);
      const list = activeEmployees
        .filter((e) => e.birthDate && e.birthDate.slice(5, 7) === mm)
        .sort((a, b) => (a.birthDate ?? '').slice(8, 10).localeCompare((b.birthDate ?? '').slice(8, 10)));
      return {
        intent: c.intent,
        source: `Funcionários · aniversários em ${c.periodLabel}`,
        sourceModule: 'Eventos e Agenda',
        lead:
          list.length === 0
            ? `Nenhum colaborador ativo faz anos em **${c.periodLabel}**.`
            : `Há **${list.length} aniversariante(s)** em **${c.periodLabel}**.`,
        table:
          list.length > 0
            ? {
                title: `Aniversariantes — ${c.periodLabel}`,
                subtitle: 'Colaboradores ativos com data de nascimento preenchida',
                filename: `assistente-aniversariantes-${c.period}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'day', label: 'Dia', num: true },
                  { key: 'dept', label: 'Departamento' },
                ],
                rows: list.map((e) => ({
                  name: empCell(e),
                  day: { text: `${(e.birthDate ?? '').slice(8, 10)}/${mm}`, badgeTone: 'brand' },
                  dept: { text: e.department || '—' },
                })),
              }
            : undefined,
        followUps: ['Que eventos estão marcados para esta semana?', 'Resume os comunicados publicados este mês'],
      };
    }

    case 'circulars.unread':
    case 'circulars.summary': {
      if (!can('events')) return denied('Eventos e Agenda', c.intent);
      const list = circulars
        .filter((circ) =>
          c.intent === 'circulars.summary'
            ? (circ.publishedAt ?? circ.createdAt).startsWith(c.period)
            : circ.status === 'Publicado'
        )
        .sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));

      const note =
        c.intent === 'circulars.unread'
          ? 'O registo atual de comunicados ainda não armazena confirmações individuais de leitura. A lista mostra todos os comunicados publicados.'
          : undefined;

      return {
        intent: c.intent,
        source: `Comunicados · ${c.periodLabel}`,
        sourceModule: 'Eventos e Agenda',
        lead:
          list.length === 0
            ? `Não existem comunicados publicados ${c.intent === 'circulars.summary' ? `em **${c.periodLabel}**` : 'neste momento'}.`
            : c.intent === 'circulars.unread'
              ? `Existem **${list.length} comunicado(s) publicado(s)**. Ainda não há registo de confirmação individual de leitura na base atual.`
              : `Foram registados **${list.length} comunicado(s)** em **${c.periodLabel}**.`,
        table:
          list.length > 0
            ? {
                title: c.intent === 'circulars.unread' ? 'Comunicados publicados' : `Comunicados — ${c.periodLabel}`,
                subtitle: `${list.length} comunicado(s)`,
                filename: `assistente-comunicados-${c.period}`,
                columns: [
                  { key: 'title', label: 'Título', strong: true },
                  { key: 'category', label: 'Categoria' },
                  { key: 'audience', label: 'Público' },
                  { key: 'state', label: 'Estado' },
                ],
                rows: list.map((circ) => ({
                  title: { text: circ.title, sub: circ.authorName || undefined },
                  category: { text: circ.category },
                  audience: { text: circ.audienceType },
                  state: { text: circ.status, badgeTone: circ.status === 'Publicado' ? 'success' : 'neutral' },
                })),
                note,
              }
            : undefined,
        followUps: ['Que eventos estão marcados para esta semana?', 'Quais são os próximos feriados ou datas importantes?'],
      };
    }

    // ── Folha de Pagamento estendida ───────────────────────────────────────
    case 'payroll.inss':
    case 'payroll.irt': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      const entries = payroll.filter((e) => e.period === c.period);
      let inssEmp = 0;
      let inssCorp = 0;
      let irt = 0;
      let gross = 0;
      const isEstimated = entries.length === 0;

      if (!isEstimated) {
        for (const e of entries) {
          if (e.calculation) {
            inssEmp += e.calculation.inssEmployee;
            inssCorp += e.calculation.inssEmployer;
            irt += e.calculation.irt;
            gross += e.calculation.gross;
          }
        }
      } else {
        for (const emp of activeEmployees) {
          const resolved = resolveRules({
            config: data.payrollRules,
            period: c.period,
            category: emp.professionalCategory,
            employeeId: emp.id,
          });
          if (!resolved) continue;
          const calc = calculateEntry({
            employee: emp,
            period: c.period,
            salary: emp.salary || 0,
            allowanceLines: employeeAllowanceLines(emp),
            rules: resolved.rules,
            ruleSetId: resolved.globalVersion.id,
            ruleVersion: resolved.globalVersion.version,
            attendance: data.attendance,
            shifts: data.shifts,
            shiftAssignments: data.shiftAssignments,
            attendanceAutoDeductions: data.settings.attendanceAutoDeductions !== false,
          });
          if (calc) {
            inssEmp += calc.calculation.inssEmployee;
            inssCorp += calc.calculation.inssEmployer;
            irt += calc.calculation.irt;
            gross += calc.calculation.gross;
          }
        }
      }

      const sourceLabel = isEstimated ? 'estimativa em memória' : `${entries.length} lançamento(s)`;
      return {
        intent: c.intent,
        source: `Folha de Pagamento · ${c.periodLabel} (${sourceLabel})`,
        sourceModule: 'Folha de Pagamento',
        lead:
          c.intent === 'payroll.inss'
            ? `Em **${c.periodLabel}** (${sourceLabel}), o **INSS trabalhador** soma **${formatMoney(inssEmp)} AOA** e o **INSS empresa** soma **${formatMoney(inssCorp)} AOA** (total: **${formatMoney(inssEmp + inssCorp)} AOA**).`
            : `Em **${c.periodLabel}** (${sourceLabel}), o **IRT total apurado** é de **${formatMoney(irt)} AOA**.`,
        metrics: [
          { label: 'INSS trabalhador', value: `${formatMoney(inssEmp)} AOA` },
          { label: 'INSS empresa', value: `${formatMoney(inssCorp)} AOA` },
          { label: 'IRT total', value: `${formatMoney(irt)} AOA` },
          { label: 'Bruto base', value: `${formatMoney(gross)} AOA` },
        ],
        simulationNote: isEstimated
          ? 'Ainda não existem lançamentos gravados neste período — os valores acima foram calculados em memória pelo motor salarial oficial.'
          : undefined,
        followUps: ['Simula a folha deste mês', 'Que lançamentos ainda estão em rascunho ou sem IBAN?'],
      };
    }

    case 'payroll.drafts': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      const empById = new Map(data.employees.map((e) => [e.id, e]));
      const entries = payroll.filter((e) => e.period === c.period);
      const drafts = entries.filter((e) => e.status === 'Rascunho');
      const noIban = entries.filter((e) => !empById.get(e.employeeId)?.iban?.trim());
      const combined = new Set([...drafts.map((e) => e.id), ...noIban.map((e) => e.id)]);
      const list = entries.filter((e) => combined.has(e.id));

      return {
        intent: c.intent,
        source: `Folha de Pagamento · ${c.periodLabel}`,
        sourceModule: 'Folha de Pagamento',
        lead:
          entries.length === 0
            ? `Ainda não existem lançamentos gravados em **${c.periodLabel}**.`
            : list.length === 0
              ? `Todos os **${entries.length} lançamento(s)** de **${c.periodLabel}** estão aprovados/pagos e com IBAN preenchido.`
              : `Em **${c.periodLabel}**, há **${drafts.length} rascunho(s)** e **${noIban.length} lançamento(s) sem IBAN**.`,
        table:
          list.length > 0
            ? {
                title: `Rascunhos e IBAN em falta — ${c.periodLabel}`,
                subtitle: `${list.length} lançamento(s) a verificar`,
                filename: `assistente-folha-pendencias-${c.period}`,
                columns: [
                  { key: 'name', label: 'Colaborador', strong: true },
                  { key: 'net', label: 'Líquido', num: true },
                  { key: 'iban', label: 'IBAN' },
                  { key: 'state', label: 'Estado' },
                ],
                rows: list.map((e) => {
                  const hasIban = Boolean(empById.get(e.employeeId)?.iban?.trim());
                  return {
                    name: { text: e.employee, sub: e.department || '—', csv: e.employee },
                    net: { text: `${formatMoney(payrollNet(e))} AOA` },
                    iban: hasIban
                      ? { text: 'OK', badgeTone: 'success' }
                      : { text: 'Em falta', badgeTone: 'danger' },
                    state: { text: e.status, badgeTone: e.status === 'Rascunho' ? 'warning' : 'success' },
                  };
                }),
              }
            : undefined,
        followUps: ['Qual é o total de INSS (trabalhador e empresa) deste mês?', 'Qual é o total de IRT apurado neste período?'],
      };
    }

    // ── Atividade da equipa ────────────────────────────────────────────────
    case 'activity.payroll':
    case 'activity.today':
    case 'activity.approvals':
    case 'activity.employees':
    case 'activity.settings':
    case 'activity.byActor': {
      let filtered = activity;
      let title = 'Atividade recente';
      if (c.intent === 'activity.payroll') {
        filtered = activity.filter((a) => a.kind === 'payroll' && a.at.startsWith(c.period));
        title = `Alterações na folha — ${c.periodLabel}`;
      } else if (c.intent === 'activity.today') {
        filtered = activity.filter((a) => a.at.startsWith(today));
        title = `Ações de hoje (${formatDateShort(today)})`;
      } else if (c.intent === 'activity.approvals') {
        filtered = activity.filter(
          (a) =>
            a.at.slice(0, 10) >= wkStart &&
            (a.kind === 'leave' || /(aprov|rejeit)/i.test(a.message))
        );
        title = 'Aprovações e rejeições esta semana';
      } else if (c.intent === 'activity.employees') {
        filtered = activity.filter((a) => a.kind === 'employee');
        title = 'Alterações em fichas de colaboradores';
      } else if (c.intent === 'activity.settings') {
        filtered = activity.filter(
          (a) => a.kind === 'settings' || /(regra|fiscal|inss|irt|config)/i.test(a.message)
        );
        title = 'Alterações em configurações e regras';
      } else {
        // activity.byActor
        const byActor = new Map<string, number>();
        for (const a of activity) {
          if (a.at.slice(0, 10) < wkStart) continue;
          const name = a.actor || 'Sistema';
          byActor.set(name, (byActor.get(name) ?? 0) + 1);
        }
        const rows = [...byActor.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([actor, count]) => ({
            actor: { text: actor },
            count: { text: String(count), badgeTone: 'brand' as const },
          }));
        return {
          intent: c.intent,
          source: `Atividade da equipa · semana de ${formatDateShort(wkStart)}`,
          sourceModule: 'Atividade da equipa',
          lead:
            rows.length === 0
              ? 'Não há registos de atividade nesta semana.'
              : `Resumo da atividade por utilizador desde **${formatDateShort(wkStart)}** (**${rows.reduce((s, r) => s + Number(r.count.text), 0)}** ações).`,
          table:
            rows.length > 0
              ? {
                  title: 'Atividade por utilizador esta semana',
                  subtitle: `Desde ${formatDateShort(wkStart)}`,
                  filename: `assistente-atividade-utilizador-${today}`,
                  columns: [
                    { key: 'actor', label: 'Utilizador', strong: true },
                    { key: 'count', label: 'Ações', num: true },
                  ],
                  rows,
                }
              : undefined,
          followUps: ['Que ações foram feitas hoje pela equipa de RH?', 'Quem fez alterações na folha de pagamento este mês?'],
        };
      }

      return {
        intent: c.intent,
        source: 'Atividade da equipa',
        sourceModule: 'Atividade da equipa',
        lead:
          filtered.length === 0
            ? `Não encontrei registos de auditoria para **${title.toLowerCase()}**.`
            : `Encontrei **${filtered.length} registo(s)** em **${title}**.`,
        table:
          filtered.length > 0
            ? {
                title,
                subtitle: 'Registos mais recentes primeiro',
                filename: `assistente-atividade-${today}`,
                columns: [
                  { key: 'actor', label: 'Utilizador', strong: true },
                  { key: 'message', label: 'Ação' },
                  { key: 'when', label: 'Data', num: true },
                ],
                rows: filtered.slice(0, 25).map((a) => ({
                  actor: { text: a.actor || 'Sistema' },
                  message: { text: a.message },
                  when: { text: formatDateShort(a.at.slice(0, 10)) },
                })),
              }
            : undefined,
        followUps: ['Resume a atividade por utilizador esta semana', 'Que ações foram feitas hoje pela equipa de RH?'],
      };
    }

    // ── Configurações ──────────────────────────────────────────────────────
    case 'settings.tax': {
      if (!can('settings') && !can('payroll')) return denied('Configurações', c.intent);
      const resolved = resolveRules({ config: data.payrollRules, period: c.period });
      if (!resolved) {
        return {
          intent: c.intent,
          source: 'Configurações · regras fiscais',
          sourceModule: 'Configurações',
          lead: `Não há nenhuma versão de regras fiscais publicada para **${c.periodLabel}**.`,
          followUps: ['Qual é a tolerância de atraso e o horário padrão definidos?', 'Quantos dias anuais de férias estão configurados na política?'],
        };
      }
      const r = resolved.rules;
      return {
        intent: c.intent,
        source: `Configurações · regra v${resolved.globalVersion.version}`,
        sourceModule: 'Configurações',
        lead: `Regras fiscais ativas para **${c.periodLabel}**: **${resolved.globalVersion.name}** (vigente desde ${formatDateHuman(resolved.globalVersion.effectiveFrom)}).`,
        metrics: [
          { label: 'INSS trabalhador', value: `${r.inss.employeeRate}%` },
          { label: 'INSS empresa', value: `${r.inss.employerRate}%` },
          { label: 'Escalões IRT', value: String(r.irt.brackets.length) },
          { label: 'Versão ativa', value: `v${resolved.globalVersion.version}` },
        ],
        followUps: ['Simula a folha deste mês', 'Qual é o total de INSS (trabalhador e empresa) deste mês?'],
      };
    }

    case 'settings.attendance': {
      if (!can('settings') && !can('attendance')) return denied('Configurações', c.intent);
      const firstShift = data.shifts.find((s) => s.status === 'Ativa') ?? data.shifts[0];
      return {
        intent: c.intent,
        source: 'Configurações · ponto e frequência',
        sourceModule: 'Configurações',
        lead: `O registo de ponto está **${data.settings.attendancePointEnabled ? 'ativo' : 'inativo'}** (método: **${data.settings.attendanceMethod}**). Descontos automáticos por falta/atraso: **${data.settings.attendanceAutoDeductions ? 'ativos' : 'desativados'}**.`,
        metrics: [
          { label: 'Método de ponto', value: data.settings.attendanceMethod },
          { label: 'Validade QR', value: `${data.settings.attendanceQrValiditySeconds}s` },
          { label: 'Tolerância (escala)', value: firstShift ? `${firstShift.toleranceMinutes} min` : '—' },
          { label: 'Horário padrão', value: firstShift ? `${firstShift.startTime}–${firstShift.endTime}` : '—' },
        ],
        followUps: ['Quantos dias anuais de férias estão configurados na política?', 'Que regras fiscais (INSS/IRT) estão ativas neste momento?'],
      };
    }

    case 'settings.vacation': {
      if (!can('settings') && !can('leave')) return denied('Configurações', c.intent);
      return {
        intent: c.intent,
        source: 'Configurações · política de férias',
        sourceModule: 'Configurações',
        lead: `A política atual da empresa atribui **${data.settings.vacationDaysPerYear} dias úteis de férias por ano** a cada colaborador.`,
        metrics: [
          { label: 'Dias anuais', value: `${data.settings.vacationDaysPerYear} dias` },
          { label: 'Moeda', value: data.settings.currency },
          { label: 'Fuso horário', value: data.settings.timezone },
        ],
        followUps: ['Quem tem mais dias de férias disponíveis este ano?', 'Que regras fiscais (INSS/IRT) estão ativas neste momento?'],
      };
    }

    case 'settings.payrollAccess': {
      if (!can('settings') && !can('payroll')) return denied('Configurações', c.intent);
      const level = data.permissions.payroll;
      const levelText = level === 'edit' ? 'Editar e gerir' : level === 'view' ? 'Apenas ver' : 'Sem acesso';
      return {
        intent: c.intent,
        source: 'Configurações · permissões',
        sourceModule: 'Configurações',
        lead: `A sua conta atual tem nível **${levelText}** no módulo **Folha de Pagamento**. A lista completa de utilizadores convidados e os respetivos níveis de acesso é gerida em **Configurações → Equipa**.`,
        followUps: ['Que regras fiscais (INSS/IRT) estão ativas neste momento?', 'Quais dados obrigatórios da empresa ainda estão por preencher?'],
      };
    }

    case 'settings.company': {
      if (!can('settings')) return denied('Configurações', c.intent);
      const s = data.settings;
      const checks: { label: string; ok: boolean }[] = [
        { label: 'Nome da empresa', ok: Boolean(s.name?.trim()) },
        { label: 'NIF', ok: Boolean(s.nif?.trim()) },
        { label: 'Morada', ok: Boolean(s.address?.trim()) },
        { label: 'Cidade', ok: Boolean(s.city?.trim()) },
        { label: 'E-mail', ok: Boolean(s.email?.trim()) },
        { label: 'Telefone', ok: Boolean(s.phone?.trim()) },
        { label: 'Logótipo', ok: Boolean(s.logoUrl?.trim()) },
      ];
      const missing = checks.filter((x) => !x.ok);
      return {
        intent: c.intent,
        source: 'Configurações · perfil da empresa',
        sourceModule: 'Configurações',
        lead:
          missing.length === 0
            ? 'Todos os dados principais da empresa (**nome, NIF, morada, contactos e logótipo**) estão preenchidos.'
            : `Faltam preencher **${missing.length} campo(s)** no perfil da empresa.`,
        table: {
          title: 'Estado dos dados da empresa',
          subtitle: `${checks.length - missing.length} de ${checks.length} preenchidos`,
          filename: `assistente-dados-empresa-${today}`,
          columns: [
            { key: 'field', label: 'Campo', strong: true },
            { key: 'state', label: 'Estado' },
          ],
          rows: checks.map((ch) => ({
            field: { text: ch.label },
            state: ch.ok
              ? { text: 'Preenchido', badgeTone: 'success' }
              : { text: 'Em falta', badgeTone: 'warning' },
          })),
        },
        followUps: ['Que módulos estão visíveis no portal do colaborador?', 'Que regras fiscais (INSS/IRT) estão ativas neste momento?'],
      };
    }

    case 'settings.portal': {
      if (!can('settings')) return denied('Configurações', c.intent);
      const portalModules = [
        { name: 'Início', active: true },
        { name: 'Ponto', active: data.settings.attendancePointEnabled },
        { name: 'Escalas', active: true },
        { name: 'Férias', active: true },
        { name: 'Recibos', active: true },
        { name: 'Perfil', active: true },
      ];
      const rows: AssistantTableData['rows'] = portalModules.map((m) => ({
        mod: { text: m.name },
        state: m.active
          ? { text: 'Visível', badgeTone: 'success' }
          : { text: 'Oculto', badgeTone: 'neutral' },
      }));
      return {
        intent: c.intent,
        source: 'Configurações · portal do colaborador',
        sourceModule: 'Configurações',
        lead: `No portal do colaborador estão visíveis **${portalModules.filter((m) => m.active).length} de ${portalModules.length} módulos**${
          !data.settings.attendancePointEnabled ? ' (o módulo **Ponto** está desativado nas configurações)' : ''
        }.`,
        table: {
          title: 'Módulos do portal do colaborador',
          subtitle: `Baseado nas definições de ${MODULE_BY_ID.settings.label}`,
          filename: `assistente-modulos-portal-${today}`,
          columns: [
            { key: 'mod', label: 'Módulo', strong: true },
            { key: 'state', label: 'Estado' },
          ],
          rows,
        },
        followUps: ['Qual é a tolerância de atraso e o horário padrão definidos?', 'Quais dados obrigatórios da empresa ainda estão por preencher?'],
      };
    }

    default:
      return null;
  }
}
