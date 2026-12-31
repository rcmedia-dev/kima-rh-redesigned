import { formatDateShort, periodRange } from '../dates';
import { canView } from '../permissions';
import type {
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
  AssistantResult,
} from './engine';

const isoToday = () => new Date().toISOString().slice(0, 10);

const addDaysIso = (iso: string, days: number): string => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const weekBounds = (refIso: string) => {
  const d = new Date(`${refIso.slice(0, 10)}T00:00:00Z`);
  const day = d.getUTCDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = addDaysIso(refIso, diffToMon);
  return { start, end: addDaysIso(start, 6) };
};

const nextWeekBounds = (refIso: string) => {
  const thisWeek = weekBounds(refIso);
  return { start: addDaysIso(thisWeek.start, 7), end: addDaysIso(thisWeek.end, 7) };
};

const rangesOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  Boolean(aStart && aEnd && bStart && bEnd && aStart <= bEnd && bStart <= aEnd);

const LEAVE_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'leave.summary',
  'leave.pendingDays',
  'leave.approvedMonth',
  'leave.rejected',
  'leave.byType',
  'leave.byDepartment',
  'leave.employeeHistory',
  'leave.upcoming',
  'leave.startsNextWeek',
  'leave.returningWeek',
  'leave.longest',
  'leave.avgDuration',
  'leave.balanceTop',
  'leave.balanceZero',
  'leave.withoutAttachment',
  'leave.pendingUrgent',
  'leave.maternity',
  'leave.unpaid',
  'leave.coverageRisk',
  'leave.recentDecisions',
]);

export function classifyLeaveIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  // Preserva as intenções antigas da tela antes das novas regras.
  if (/(mais dias de ferias|ferias disponiveis)/.test(n)) return null;
  if (/saldo de ferias/.test(n) && !/(por gozar|maior saldo|esgotado|sem saldo)/.test(n)) return null;
  if (/(de ferias|em ferias).*(esta semana|semana)/.test(n) && !/(proxima semana|entra de ferias|comeca de ferias)/.test(n)) return null;
  if (/(conflito|sobreposicao).*(ferias|ausenc)/.test(n)) return null;
  if (/(licencas medicas|justificadas).*(ativ)/.test(n)) return null;
  if (/(aprovados|ferias).*(proximo mes|mes seguinte)/.test(n)) return null;

  // 1. Resumo geral
  if (/(resumo|panorama|visao geral)/.test(n) && /(ferias|licenca|ausencias)/.test(n)) {
    return { intent: 'leave.summary', label: 'Resumo de licenças e férias' };
  }

  // 2. Dias pendentes
  if (/(quantos dias)/.test(n) && /(pendente|por decidir)/.test(n) && /(ferias|licenca|pedido)/.test(n)) {
    return { intent: 'leave.pendingDays', label: 'Dias pendentes de decisão' };
  }

  // 3. Aprovados no mês
  if (/(aprovad)/.test(n) && /(este mes|deste mes|no mes)/.test(n) && !/(proximo mes|mes seguinte)/.test(n)) {
    return { intent: 'leave.approvedMonth', label: 'Pedidos aprovados no mês' };
  }

  // 4. Rejeitados e motivos
  if (/(rejeitad|recusad)/.test(n) && /(ferias|licenca|pedido)/.test(n)) {
    return { intent: 'leave.rejected', label: 'Pedidos rejeitados' };
  }

  // 5. Distribuição por tipo
  if (/(por tipo|tipos de licenca|distribuicao.*tipo)/.test(n) && /(ferias|licenca|ausencia|pedido)/.test(n)) {
    return { intent: 'leave.byType', label: 'Pedidos por tipo' };
  }

  // 6. Por departamento
  if (/(por departamento|em cada departamento)/.test(n) && /(ferias|licenca|ausenc)/.test(n)) {
    return { intent: 'leave.byDepartment', label: 'Licenças por departamento' };
  }

  // 7. Histórico de um colaborador
  if (/(historico).*(ferias|licenca)|(ferias|licencas).*(colaborador|funcionario)/.test(n)) {
    return { intent: 'leave.employeeHistory', label: 'Histórico de licenças' };
  }

  // 8. Próximas ausências
  if (/(proximas ausencias|proximos 30 dias|proximas ferias)/.test(n) && /(ausencia|ferias|licenca)/.test(n)) {
    return { intent: 'leave.upcoming', label: 'Próximas ausências' };
  }

  // 9. Entram de férias na próxima semana
  if (/(entra de ferias|comeca de ferias|comecam|iniciam).*(proxima semana)/.test(n)) {
    return { intent: 'leave.startsNextWeek', label: 'Férias na próxima semana' };
  }

  // 10. Regressos esta semana
  if (/(regressa|regressam|volta ao trabalho|termina.*esta semana)/.test(n)) {
    return { intent: 'leave.returningWeek', label: 'Regressos esta semana' };
  }

  // 11. Ausências mais longas
  if (/(mais longa|maior duracao|ausencias mais longas)/.test(n)) {
    return { intent: 'leave.longest', label: 'Ausências mais longas' };
  }

  // 12. Duração média
  if (/(duracao media|media de dias)/.test(n)) {
    return { intent: 'leave.avgDuration', label: 'Duração média das ausências' };
  }

  // 13. Maior saldo por gozar
  if (/(maior saldo|mais saldo|saldo por gozar)/.test(n)) {
    return { intent: 'leave.balanceTop', label: 'Maior saldo de férias' };
  }

  // 14. Saldo esgotado
  if (/(saldo.*esgotado|esgotado.*saldo|sem saldo|zero dias de ferias)/.test(n)) {
    return { intent: 'leave.balanceZero', label: 'Saldo de férias esgotado' };
  }

  // 15. Pedidos sem comprovativo
  if (/(sem anexo|sem comprovativo|sem justificativo)/.test(n) && /(ferias|licenca|pedido)/.test(n)) {
    return { intent: 'leave.withoutAttachment', label: 'Pedidos sem comprovativo' };
  }

  // 16. Pendentes urgentes
  if (/(pendente)/.test(n) && /(proximos \d+ dias|comecam|urgente)/.test(n)) {
    return { intent: 'leave.pendingUrgent', label: 'Pedidos pendentes urgentes' };
  }

  // 17. Licenças de maternidade
  if (/(maternidade|licenca matern)/.test(n)) {
    return { intent: 'leave.maternity', label: 'Licenças de maternidade' };
  }

  // 18. Licenças sem vencimento
  if (/(sem vencimento|nao remunerad)/.test(n)) {
    return { intent: 'leave.unpaid', label: 'Licenças sem vencimento' };
  }

  // 19. Risco de cobertura
  if (/(risco de cobertura|cobertura.*ferias|equipa.*ferias.*cobertura)/.test(n)) {
    return { intent: 'leave.coverageRisk', label: 'Risco de cobertura por férias' };
  }

  // 20. Decisões recentes
  if (/(decidid|decisoes)/.test(n) && /(ferias|licenca|pedido)/.test(n)) {
    return { intent: 'leave.recentDecisions', label: 'Decisões recentes de férias' };
  }

  return null;
}

const denied = (intent: AssistantIntent): AssistantResult => ({
  intent,
  source: 'Licenças e Férias · acesso restrito',
  sourceModule: 'Licenças e Férias',
  lead: 'Não tem permissão de leitura para consultar **Licenças e Férias**. Peça à conta principal para ajustar o seu acesso em Configurações.',
  denied: true,
  followUps: [],
});

const out = (
  c: AssistantClassification,
  source: string,
  lead: string,
  rest: Partial<AssistantResult> = {},
): AssistantResult => ({
  intent: c.intent,
  source,
  sourceModule: 'Licenças e Férias',
  lead,
  followUps: ['Que pedidos de férias estão pendentes?', 'Quem está de férias esta semana?'],
  ...rest,
});

export function runLeaveQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !LEAVE_INTENTS.has(c.intent)) return null;
  if (!canView(data.permissions, 'leave')) return denied(c.intent);

  const today = isoToday();
  const range = periodRange(c.period);
  const requests = data.leaveRequests ?? [];
  const periodRequests = range
    ? requests.filter((r) => rangesOverlap(r.startDate, r.endDate, range.start, range.end))
    : [];
  const year = Number(c.period.slice(0, 4)) || new Date().getFullYear();

  if (c.intent === 'leave.summary') {
    const pending = periodRequests.filter((r) => r.status === 'Pendente');
    const approved = periodRequests.filter((r) => r.status === 'Aprovada');
    const rejected = periodRequests.filter((r) => r.status === 'Rejeitada');
    return out(c, `Licenças e Férias · ${c.periodLabel}`, `Em **${c.periodLabel}** há **${periodRequests.length} pedido(s)**: **${pending.length} pendente(s)**, **${approved.length} aprovado(s)** e **${rejected.length} rejeitado(s)**.`, {
      metrics: [
        { label: 'Pendentes', value: String(pending.length) },
        { label: 'Aprovados', value: String(approved.length) },
        { label: 'Rejeitados', value: String(rejected.length) },
        { label: 'Dias pendentes', value: String(pending.reduce((s, r) => s + r.workingDays, 0)) },
      ],
    });
  }

  if (c.intent === 'leave.pendingDays') {
    const pending = requests.filter((r) => r.status === 'Pendente');
    const days = pending.reduce((s, r) => s + r.workingDays, 0);
    return out(c, 'Licenças e Férias · dias pendentes', `Há **${pending.length} pedido(s) pendente(s)** que somam **${days} dia(s) úteis** à espera de decisão.`, {
      metrics: [
        { label: 'Pedidos pendentes', value: String(pending.length) },
        { label: 'Dias úteis', value: String(days) },
      ],
    });
  }

  if (c.intent === 'leave.approvedMonth') {
    const approved = periodRequests.filter((r) => r.status === 'Aprovada');
    return out(c, `Licenças e Férias · aprovados ${c.periodLabel}`, `Há **${approved.length} pedido(s) aprovado(s)** em **${c.periodLabel}**, num total de **${approved.reduce((s, r) => s + r.workingDays, 0)} dia(s) úteis**.`, {
      table: approved.length
        ? {
            title: `Aprovados — ${c.periodLabel}`,
            subtitle: `${approved.length} pedido(s)`,
            filename: `assistente-ferias-aprovados-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'type', label: 'Tipo' },
              { key: 'days', label: 'Dias úteis', num: true },
            ],
            rows: approved.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              type: { text: r.type },
              days: { text: String(r.workingDays) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.rejected') {
    const rejected = requests.filter((r) => r.status === 'Rejeitada');
    return out(c, 'Licenças e Férias · rejeitados', rejected.length
      ? `Há **${rejected.length} pedido(s) rejeitado(s)**. O motivo fica registado na decisão.`
      : 'Não há pedidos rejeitados registados.', {
      table: rejected.length
        ? {
            title: 'Pedidos rejeitados',
            subtitle: `${rejected.length} pedido(s)`,
            filename: 'assistente-ferias-rejeitados',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'type', label: 'Tipo' },
              { key: 'reason', label: 'Motivo' },
            ],
            rows: rejected.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              type: { text: r.type },
              reason: { text: r.decisionNote || r.reason || 'Sem motivo registado' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.byType') {
    const map = new Map<string, number>();
    for (const r of periodRequests) map.set(r.type, (map.get(r.type) ?? 0) + 1);
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([type, count]) => ({
      type: { text: type },
      count: { text: String(count) },
    }));
    return out(c, `Licenças e Férias · tipos · ${c.periodLabel}`, `Distribuição dos **${periodRequests.length} pedido(s)** de **${c.periodLabel}** por tipo de licença.`, {
      table: { title: 'Pedidos por tipo', subtitle: c.periodLabel, filename: `assistente-ferias-tipos-${c.period}`, columns: [{ key: 'type', label: 'Tipo', strong: true }, { key: 'count', label: 'Pedidos', num: true }], rows },
    });
  }

  if (c.intent === 'leave.byDepartment') {
    const map = new Map<string, number>();
    for (const r of periodRequests) map.set(r.department || 'Sem departamento', (map.get(r.department || 'Sem departamento') ?? 0) + 1);
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([dept, count]) => ({
      dept: { text: dept },
      count: { text: String(count) },
    }));
    return out(c, `Licenças e Férias · departamentos · ${c.periodLabel}`, `Pedidos de **${c.periodLabel}** por departamento.`, {
      table: { title: 'Licenças por departamento', subtitle: c.periodLabel, filename: `assistente-ferias-departamentos-${c.period}`, columns: [{ key: 'dept', label: 'Departamento', strong: true }, { key: 'count', label: 'Pedidos', num: true }], rows },
    });
  }

  if (c.intent === 'leave.employeeHistory') {
    const emp = c.employee;
    const list = emp ? requests.filter((r) => r.employeeId === emp.id) : requests;
    const label = emp ? emp.name : 'todos os colaboradores';
    return out(c, `Licenças e Férias · histórico · ${label}`, `Histórico de **${list.length} pedido(s)** de **${label}**.`, {
      table: list.length
        ? {
            title: `Histórico de licenças — ${label}`,
            subtitle: `${list.length} pedido(s)`,
            filename: `assistente-ferias-historico-${emp?.id ?? 'todos'}`,
            columns: [
              { key: 'type', label: 'Tipo', strong: true },
              { key: 'period', label: 'Período' },
              { key: 'days', label: 'Dias', num: true },
              { key: 'state', label: 'Estado' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              type: { text: r.type },
              period: { text: `${formatDateShort(r.startDate)}–${formatDateShort(r.endDate)}` },
              days: { text: String(r.workingDays) },
              state: { text: r.status, badgeTone: r.status === 'Aprovada' ? 'success' : r.status === 'Pendente' ? 'warning' : 'danger' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.upcoming') {
    const limit = addDaysIso(today, 30);
    const list = requests
      .filter((r) => r.status !== 'Rejeitada' && r.startDate >= today && r.startDate <= limit)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    return out(c, 'Licenças e Férias · próximas ausências', `Há **${list.length} ausência(s)** a começar nos próximos 30 dias.`, {
      table: list.length
        ? {
            title: 'Próximas ausências (30 dias)',
            subtitle: `${list.length} pedido(s)`,
            filename: 'assistente-ferias-proximas',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'type', label: 'Tipo' },
              { key: 'start', label: 'Início' },
              { key: 'state', label: 'Estado' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              type: { text: r.type },
              start: { text: formatDateShort(r.startDate) },
              state: { text: r.status, badgeTone: r.status === 'Aprovada' ? 'success' : 'warning' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.startsNextWeek') {
    const next = nextWeekBounds(today);
    const list = requests.filter((r) => r.status !== 'Rejeitada' && r.startDate >= next.start && r.startDate <= next.end);
    return out(c, 'Licenças e Férias · próxima semana', `Há **${list.length} pedido(s)** a começar na próxima semana (${formatDateShort(next.start)}–${formatDateShort(next.end)}).`, {
      table: list.length
        ? {
            title: 'Férias na próxima semana',
            subtitle: `${list.length} pedido(s)`,
            filename: 'assistente-ferias-proxima-semana',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'type', label: 'Tipo' },
              { key: 'start', label: 'Início' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              type: { text: r.type },
              start: { text: formatDateShort(r.startDate) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.returningWeek') {
    const week = weekBounds(today);
    const list = requests.filter((r) => r.status === 'Aprovada' && r.endDate >= week.start && r.endDate <= week.end);
    return out(c, 'Licenças e Férias · regressos', `Há **${list.length} regresso(s)** ao trabalho esta semana.`, {
      table: list.length
        ? {
            title: 'Regressos esta semana',
            subtitle: `${list.length} pedido(s)`,
            filename: 'assistente-ferias-regressos',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'end', label: 'Fim' },
              { key: 'type', label: 'Tipo' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              end: { text: formatDateShort(r.endDate) },
              type: { text: r.type },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.longest') {
    const list = [...periodRequests].sort((a, b) => b.workingDays - a.workingDays).slice(0, 10);
    return out(c, `Licenças e Férias · mais longas · ${c.periodLabel}`, `As ausências mais longas de **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: 'Ausências mais longas',
            subtitle: c.periodLabel,
            filename: `assistente-ferias-longas-${c.period}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'type', label: 'Tipo' },
              { key: 'days', label: 'Dias úteis', num: true },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              type: { text: r.type },
              days: { text: String(r.workingDays) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.avgDuration') {
    const approved = requests.filter((r) => r.status === 'Aprovada');
    const avg = approved.length ? Math.round((approved.reduce((s, r) => s + r.workingDays, 0) / approved.length) * 10) / 10 : 0;
    return out(c, 'Licenças e Férias · duração média', `A duração média dos pedidos aprovados é de **${avg} dia(s) úteis** (${approved.length} pedido(s)).`);
  }

  if (c.intent === 'leave.balanceTop') {
    const rows: Record<string, AssistantCell>[] = (data.employees ?? [])
      .filter((e) => e.status === 'Ativo')
      .map((e) => ({ e, bal: data.leaveBalance(e.id, year) }))
      .sort((a, b) => b.bal.available - a.bal.available)
      .slice(0, 10)
      .map(({ e, bal }) => ({
        name: { text: e.name, sub: e.department || '—' },
        available: { text: `${bal.available} d` },
      }));
    return out(c, `Licenças e Férias · maior saldo · ${year}`, `Colaboradores com **maior saldo de férias por gozar** em ${year}.`, {
      table: { title: `Maior saldo — ${year}`, subtitle: 'Top 10', filename: `assistente-ferias-maior-saldo-${year}`, columns: [{ key: 'name', label: 'Colaborador', strong: true }, { key: 'available', label: 'Disponível', num: true }], rows },
    });
  }

  if (c.intent === 'leave.balanceZero') {
    const list = (data.employees ?? [])
      .filter((e) => e.status === 'Ativo')
      .map((e) => ({ e, bal: data.leaveBalance(e.id, year) }))
      .filter(({ bal }) => bal.available <= 0);
    return out(c, `Licenças e Férias · saldo esgotado · ${year}`, list.length
      ? `Há **${list.length} colaborador(es)** sem saldo de férias disponível em ${year}.`
      : `Nenhum colaborador ativo está sem saldo de férias em ${year}.`, {
      table: list.length
        ? {
            title: `Saldo esgotado — ${year}`,
            subtitle: `${list.length} colaborador(es)`,
            filename: `assistente-ferias-saldo-esgotado-${year}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'available', label: 'Disponível', num: true },
            ],
            rows: list.map(({ e, bal }): Record<string, AssistantCell> => ({
              name: { text: e.name, sub: e.department || '—' },
              available: { text: `${bal.available} d`, badgeTone: 'danger' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.withoutAttachment') {
    const list = requests.filter((r) => !r.attachmentName?.trim());
    return out(c, 'Licenças e Férias · sem comprovativo', `Há **${list.length} pedido(s)** sem comprovativo anexado.`, {
      table: list.length
        ? {
            title: 'Pedidos sem comprovativo',
            subtitle: `${list.length} pedido(s)`,
            filename: 'assistente-ferias-sem-comprovativo',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'type', label: 'Tipo' },
              { key: 'state', label: 'Estado' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              type: { text: r.type },
              state: { text: r.status, badgeTone: r.status === 'Pendente' ? 'warning' : 'neutral' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.pendingUrgent') {
    const limit = addDaysIso(today, 5);
    const list = requests
      .filter((r) => r.status === 'Pendente' && r.startDate >= today && r.startDate <= limit)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    return out(c, 'Licenças e Férias · pendentes urgentes', `Há **${list.length} pedido(s) pendente(s)** a começar nos próximos 5 dias.`, {
      table: list.length
        ? {
            title: 'Pendentes urgentes',
            subtitle: 'Início nos próximos 5 dias',
            filename: 'assistente-ferias-pendentes-urgentes',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'start', label: 'Início' },
              { key: 'type', label: 'Tipo' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              start: { text: formatDateShort(r.startDate) },
              type: { text: r.type },
            })),
          }
        : undefined,
    });
  }

  const typeFilter = c.intent === 'leave.maternity' ? 'Maternidade' : c.intent === 'leave.unpaid' ? 'Sem vencimento' : null;
  if (typeFilter) {
    const list = requests.filter((r) => r.type === typeFilter);
    return out(c, `Licenças e Férias · ${typeFilter.toLowerCase()}`, `Há **${list.length} pedido(s)** do tipo **${typeFilter}**.`, {
      table: list.length
        ? {
            title: `Licenças — ${typeFilter}`,
            subtitle: `${list.length} pedido(s)`,
            filename: `assistente-ferias-${c.intent}`,
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'period', label: 'Período' },
              { key: 'state', label: 'Estado' },
            ],
            rows: list.map((r): Record<string, AssistantCell> => ({
              name: { text: r.employee, sub: r.department || '—' },
              period: { text: `${formatDateShort(r.startDate)}–${formatDateShort(r.endDate)}` },
              state: { text: r.status, badgeTone: r.status === 'Aprovada' ? 'success' : r.status === 'Pendente' ? 'warning' : 'danger' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'leave.coverageRisk') {
    const limit = addDaysIso(today, 14);
    const map = new Map<string, string[]>();
    for (const r of requests) {
      if (r.status !== 'Aprovada') continue;
      if (!rangesOverlap(r.startDate, r.endDate, today, limit)) continue;
      const dept = r.department || 'Sem departamento';
      const list = map.get(dept) ?? [];
      list.push(r.employee);
      map.set(dept, list);
    }
    const risky = [...map.entries()].filter(([, names]) => names.length >= 2);
    return out(c, 'Licenças e Férias · risco de cobertura', risky.length
      ? `Há **${risky.length} departamento(s)** com 2 ou mais ausências aprovadas nos próximos 14 dias.`
      : 'Não há departamentos com 2 ou mais ausências aprovadas nos próximos 14 dias.', {
      table: risky.length
        ? {
            title: 'Risco de cobertura',
            subtitle: 'Próximos 14 dias',
            filename: 'assistente-ferias-cobertura',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'count', label: 'Ausentes', num: true },
              { key: 'names', label: 'Colaboradores' },
            ],
            rows: risky.map(([dept, names]): Record<string, AssistantCell> => ({
              dept: { text: dept },
              count: { text: String(names.length) },
              names: { text: names.join(', ') },
            })),
          }
        : undefined,
    });
  }

  // leave.recentDecisions
  const decided = requests
    .filter((r) => Boolean(r.decidedAt))
    .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))
    .slice(0, 10);
  return out(c, 'Licenças e Férias · decisões recentes', decided.length
    ? `As **${decided.length} decisão(ões)** mais recentes sobre pedidos de férias.`
    : 'Ainda não há decisões registadas.', {
    table: decided.length
      ? {
          title: 'Decisões recentes',
          subtitle: 'Pedidos de férias e licenças',
          filename: 'assistente-ferias-decisoes',
          columns: [
            { key: 'name', label: 'Colaborador', strong: true },
            { key: 'state', label: 'Decisão' },
            { key: 'date', label: 'Data' },
          ],
          rows: decided.map((r): Record<string, AssistantCell> => ({
            name: { text: r.employee, sub: r.department || '—' },
            state: { text: r.status, badgeTone: r.status === 'Aprovada' ? 'success' : 'danger' },
            date: { text: r.decidedAt ? formatDateShort(r.decidedAt) : '—' },
          })),
        }
      : undefined,
  });
}
