import type { ActivityEntry } from '../../mockData';
import { formatDateShort } from '../dates';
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

const isWeekend = (iso: string): boolean => {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
};

const ACTIVITY_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'activity.summary',
  'activity.last',
  'activity.countWeek',
  'activity.countMonth',
  'activity.byModule',
  'activity.byKind',
  'activity.actorTop',
  'activity.actorList',
  'activity.owners',
  'activity.rh',
  'activity.leaves',
  'activity.attendanceChanges',
  'activity.org',
  'activity.events',
  'activity.circulars',
  'activity.payrollApproved',
  'activity.weekend',
  'activity.byDay',
  'activity.deletions',
  'activity.creations',
]);

export function classifyActivityIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  // Preserva as intenções antigas da tela antes das novas regras.
  if (/(eliminou|editou).*(ficha|colaborador|funcionario)/.test(n)) return null;
  if (/resume a atividade|resumo.*por utilizador|quem fez o que/.test(n)) return null;
  if (/(acoes|acao).*(hoje)/.test(n) && /(equipa|rh|feitas)/.test(n)) return null;

  // 1. Resumo da atividade
  if (/(resumo|panorama)/.test(n) && /(atividade|auditoria)/.test(n) && !/(por utilizador)/.test(n)) {
    return { intent: 'activity.summary', label: 'Resumo da atividade' };
  }

  // 2. Último registo
  if (/(ultima acao|acao mais recente|registo mais recente|ultimo registo)/.test(n)) {
    return { intent: 'activity.last', label: 'Última ação registada' };
  }

  // 3. Ações da semana
  if (/(quantas acoes)/.test(n) && /(semana)/.test(n)) {
    return { intent: 'activity.countWeek', label: 'Ações desta semana' };
  }

  // 4. Ações do mês
  if (/(quantas acoes)/.test(n) && /(\bmes\b|mensal)/.test(n)) {
    return { intent: 'activity.countMonth', label: 'Ações do mês' };
  }

  // 5. Por módulo / área
  if (/(por modulo|por area)/.test(n) && /(atividade|acoes)/.test(n)) {
    return { intent: 'activity.byModule', label: 'Atividade por módulo' };
  }

  // 6. Por tipo de ação
  if (/(por tipo)/.test(n) && /(atividade|acoes)/.test(n)) {
    return { intent: 'activity.byKind', label: 'Atividade por tipo' };
  }

  // 7. Utilizador mais ativo
  if (/(utilizador mais ativo|quem fez mais acoes|mais ativo)/.test(n) && /(utilizador|equipa|acoes|atividade)/.test(n)) {
    return { intent: 'activity.actorTop', label: 'Utilizador mais ativo' };
  }

  // 8. Lista por utilizador
  if (/(atividade por utilizador|lista.*utilizador|resumo por utilizador)/.test(n)) {
    return { intent: 'activity.actorList', label: 'Atividade por utilizador' };
  }

  // 9. Ações da conta principal
  if (/(owner|proprietario|conta principal)/.test(n) && /(acoes|atividade|registo)/.test(n)) {
    return { intent: 'activity.owners', label: 'Ações da conta principal' };
  }

  // 10. Ações da conta RH
  if (/(conta rh|utilizador rh|\brh\b)/.test(n) && /(acoes|atividade|registo)/.test(n)) {
    return { intent: 'activity.rh', label: 'Ações da conta RH' };
  }

  // 11. Atividade de férias e licenças
  if (/(ferias|licenca)/.test(n) && /(atividade|acoes|alterac)/.test(n)) {
    return { intent: 'activity.leaves', label: 'Atividade de férias e licenças' };
  }

  // 12. Alterações de frequência
  if (/(frequencia|ponto|assiduidade)/.test(n) && /(alterac|atividade|\bacoes\b|\bacao\b|registad)/.test(n)) {
    return { intent: 'activity.attendanceChanges', label: 'Alterações de frequência' };
  }

  // 13. Alterações de cargos e departamentos
  if (/(cargos|departamentos)/.test(n) && /(alterac|atividade|acoes)/.test(n)) {
    return { intent: 'activity.org', label: 'Alterações de estrutura' };
  }

  // 14. Atividade de eventos
  if (/(eventos)/.test(n) && /(alterac|atividade|acoes)/.test(n)) {
    return { intent: 'activity.events', label: 'Atividade de eventos' };
  }

  // 15. Atividade de comunicados
  if (/(comunicados|circulares)/.test(n) && /(alterac|atividade|acoes)/.test(n)) {
    return { intent: 'activity.circulars', label: 'Atividade de comunicados' };
  }

  // 16. Folha aprovada ou paga
  if (/(folha)/.test(n) && /(aprovad|pago)/.test(n) && /(atividade|acoes|quem|registad)/.test(n)) {
    return { intent: 'activity.payrollApproved', label: 'Folha aprovada ou paga' };
  }

  // 17. Ações ao fim de semana
  if (/(fim de semana|sabado|domingo)/.test(n) && /(acoes|atividade)/.test(n)) {
    return { intent: 'activity.weekend', label: 'Ações ao fim de semana' };
  }

  // 18. Atividade por dia
  if (/(por dia|atividade diaria)/.test(n) && /(acoes|atividade)/.test(n)) {
    return { intent: 'activity.byDay', label: 'Atividade por dia' };
  }

  // 19. Eliminações
  if (/(elimin|apagad|removid)/.test(n) && /(registo|acao|atividade)/.test(n)) {
    return { intent: 'activity.deletions', label: 'Registos eliminados' };
  }

  // 20. Criações e admissões
  if (/(admiss|contratad|criad)/.test(n) && /(registo|acao|atividade)/.test(n)) {
    return { intent: 'activity.creations', label: 'Registos criados' };
  }

  return null;
}

const out = (
  c: AssistantClassification,
  source: string,
  lead: string,
  rest: Partial<AssistantResult> = {},
): AssistantResult => ({
  intent: c.intent,
  source,
  sourceModule: 'Atividade da equipa',
  lead,
  followUps: ['Que ações foram feitas hoje pela equipa de RH?', 'Resume a atividade por utilizador esta semana'],
  ...rest,
});

const countBy = (list: ActivityEntry[], key: (a: ActivityEntry) => string) => {
  const map = new Map<string, number>();
  for (const a of list) {
    const k = key(a) || 'Sem valor';
    map.set(k, (map.get(k) ?? 0) + 1);
  }
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
};

const tableRows = (list: ActivityEntry[]): Record<string, AssistantCell>[] =>
  list.slice(0, 25).map((a) => ({
    actor: { text: a.actor || 'Sistema' },
    message: { text: a.message },
    when: { text: formatDateShort(a.at.slice(0, 10)) },
  }));

const listTable = (title: string, filename: string, list: ActivityEntry[]) =>
  list.length
    ? {
        title,
        subtitle: `${list.length} registo(s)`,
        filename,
        columns: [
          { key: 'actor', label: 'Utilizador', strong: true },
          { key: 'message', label: 'Ação' },
          { key: 'when', label: 'Data', num: true },
        ],
        rows: tableRows(list),
      }
    : undefined;

export function runActivityQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !ACTIVITY_INTENTS.has(c.intent)) return null;

  const activity = data.activity ?? [];
  const today = isoToday();
  const week = weekBounds(today);
  const period = c.period;
  const periodActivity = activity.filter((a) => a.at.startsWith(period));
  const weekActivity = activity.filter((a) => a.at.slice(0, 10) >= week.start && a.at.slice(0, 10) <= week.end);

  if (c.intent === 'activity.summary') {
    const byKind = countBy(periodActivity, (a) => a.kind);
    return out(c, `Atividade da equipa · ${c.periodLabel}`, `Em **${c.periodLabel}** há **${periodActivity.length} registo(s)** de atividade, de **${new Set(periodActivity.map((a) => a.actor || 'Sistema')).size}** utilizador(es).`, {
      metrics: byKind.slice(0, 4).map(([kind, count]) => ({ label: kind, value: String(count) })),
      table: periodActivity.length
        ? {
            title: `Atividade — ${c.periodLabel}`,
            subtitle: 'Registos mais recentes primeiro',
            filename: `assistente-atividade-resumo-${period}`,
            columns: [{ key: 'actor', label: 'Utilizador', strong: true }, { key: 'message', label: 'Ação' }, { key: 'when', label: 'Data', num: true }],
            rows: tableRows(periodActivity),
          }
        : undefined,
    });
  }

  if (c.intent === 'activity.last') {
    const last = [...activity].sort((a, b) => b.at.localeCompare(a.at))[0];
    return out(c, 'Atividade da equipa · último registo', last
      ? `A última ação foi de **${last.actor || 'Sistema'}**: ${last.message} (${formatDateShort(last.at.slice(0, 10))}).`
      : 'Ainda não há registos de atividade.');
  }

  if (c.intent === 'activity.countWeek') {
    return out(c, 'Atividade da equipa · esta semana', `Foram registadas **${weekActivity.length} ação(ões)** esta semana (desde ${formatDateShort(week.start)}).`, {
      metrics: [{ label: 'Ações na semana', value: String(weekActivity.length) }],
    });
  }

  if (c.intent === 'activity.countMonth') {
    return out(c, `Atividade da equipa · ${c.periodLabel}`, `Foram registadas **${periodActivity.length} ação(ões)** em **${c.periodLabel}**.`, {
      metrics: [{ label: 'Ações no mês', value: String(periodActivity.length) }],
    });
  }

  if (c.intent === 'activity.byModule') {
    const rows: Record<string, AssistantCell>[] = countBy(periodActivity, (a) => a.module || a.kind).map(([name, count]) => ({
      module: { text: name },
      count: { text: String(count) },
    }));
    return out(c, `Atividade da equipa · módulos · ${c.periodLabel}`, `Distribuição das **${periodActivity.length} ação(ões)** de **${c.periodLabel}** por módulo.`, {
      table: { title: 'Atividade por módulo', subtitle: c.periodLabel, filename: `assistente-atividade-modulos-${period}`, columns: [{ key: 'module', label: 'Módulo', strong: true }, { key: 'count', label: 'Ações', num: true }], rows },
    });
  }

  if (c.intent === 'activity.byKind') {
    const rows: Record<string, AssistantCell>[] = countBy(periodActivity, (a) => a.kind).map(([kind, count]) => ({
      kind: { text: kind },
      count: { text: String(count) },
    }));
    return out(c, `Atividade da equipa · tipos · ${c.periodLabel}`, `Distribuição das **${periodActivity.length} ação(ões)** de **${c.periodLabel}** por tipo.`, {
      table: { title: 'Atividade por tipo', subtitle: c.periodLabel, filename: `assistente-atividade-tipos-${period}`, columns: [{ key: 'kind', label: 'Tipo', strong: true }, { key: 'count', label: 'Ações', num: true }], rows },
    });
  }

  if (c.intent === 'activity.actorTop') {
    const top = countBy(weekActivity, (a) => a.actor || 'Sistema')[0];
    return out(c, 'Atividade da equipa · utilizador mais ativo', top
      ? `O utilizador mais ativo esta semana é **${top[0]}**, com **${top[1]} ação(ões)**.`
      : 'Ainda não há atividade esta semana.');
  }

  if (c.intent === 'activity.actorList') {
    const rows: Record<string, AssistantCell>[] = countBy(weekActivity, (a) => a.actor || 'Sistema').map(([actor, count]) => ({
      actor: { text: actor },
      count: { text: String(count) },
    }));
    return out(c, 'Atividade da equipa · por utilizador', `Atividade por utilizador esta semana (desde ${formatDateShort(week.start)}).`, {
      table: { title: 'Atividade por utilizador', subtitle: `Semana de ${formatDateShort(week.start)}`, filename: `assistente-atividade-utilizadores-${today}`, columns: [{ key: 'actor', label: 'Utilizador', strong: true }, { key: 'count', label: 'Ações', num: true }], rows },
    });
  }

  if (c.intent === 'activity.owners' || c.intent === 'activity.rh') {
    const role = c.intent === 'activity.owners' ? 'owner' : 'rh';
    const list = periodActivity.filter((a) => a.actorRole === role);
    return out(c, `Atividade da equipa · ${role} · ${c.periodLabel}`, `Há **${list.length} registo(s)** da conta **${role}** em **${c.periodLabel}**.`, {
      table: listTable(`Atividade da conta ${role}`, `assistente-atividade-${role}-${period}`, list),
    });
  }

  if (c.intent === 'activity.leaves') {
    const list = periodActivity.filter((a) => a.kind === 'leave');
    return out(c, `Atividade da equipa · férias · ${c.periodLabel}`, `Há **${list.length} registo(s)** de férias e licenças em **${c.periodLabel}**.`, {
      table: listTable('Atividade de férias e licenças', `assistente-atividade-ferias-${period}`, list),
    });
  }

  if (c.intent === 'activity.attendanceChanges') {
    const list = periodActivity.filter((a) => a.kind === 'attendance');
    return out(c, `Atividade da equipa · frequência · ${c.periodLabel}`, `Há **${list.length} registo(s)** de frequência em **${c.periodLabel}**.`, {
      table: listTable('Alterações de frequência', `assistente-atividade-frequencia-${period}`, list),
    });
  }

  if (c.intent === 'activity.org') {
    const list = periodActivity.filter((a) => a.kind === 'org');
    return out(c, `Atividade da equipa · estrutura · ${c.periodLabel}`, `Há **${list.length} registo(s)** de cargos e departamentos em **${c.periodLabel}**.`, {
      table: listTable('Alterações de estrutura', `assistente-atividade-estrutura-${period}`, list),
    });
  }

  if (c.intent === 'activity.events') {
    const list = periodActivity.filter((a) => a.kind === 'event');
    return out(c, `Atividade da equipa · eventos · ${c.periodLabel}`, `Há **${list.length} registo(s)** de eventos em **${c.periodLabel}**.`, {
      table: listTable('Atividade de eventos', `assistente-atividade-eventos-${period}`, list),
    });
  }

  if (c.intent === 'activity.circulars') {
    const list = periodActivity.filter((a) => a.kind === 'circular');
    return out(c, `Atividade da equipa · comunicados · ${c.periodLabel}`, `Há **${list.length} registo(s)** de comunicados em **${c.periodLabel}**.`, {
      table: listTable('Atividade de comunicados', `assistente-atividade-comunicados-${period}`, list),
    });
  }

  if (c.intent === 'activity.payrollApproved') {
    const list = periodActivity.filter((a) => a.kind === 'payroll' && /(aprov|pag)/i.test(a.message));
    return out(c, `Atividade da equipa · folha · ${c.periodLabel}`, `Há **${list.length} registo(s)** de folha aprovada ou paga em **${c.periodLabel}**.`, {
      table: listTable('Folha aprovada ou paga', `assistente-atividade-folha-aprovada-${period}`, list),
    });
  }

  if (c.intent === 'activity.weekend') {
    const list = activity.filter((a) => isWeekend(a.at.slice(0, 10)));
    return out(c, 'Atividade da equipa · fim de semana', `Há **${list.length} ação(ões)** registadas ao fim de semana.`, {
      table: listTable('Ações ao fim de semana', 'assistente-atividade-fim-semana', list),
    });
  }

  if (c.intent === 'activity.byDay') {
    const rows: Record<string, AssistantCell>[] = countBy(periodActivity, (a) => a.at.slice(0, 10))
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([day, count]) => ({
        day: { text: formatDateShort(day) },
        count: { text: String(count) },
      }));
    return out(c, `Atividade da equipa · por dia · ${c.periodLabel}`, `Ações por dia em **${c.periodLabel}**.`, {
      table: { title: 'Atividade por dia', subtitle: c.periodLabel, filename: `assistente-atividade-dias-${period}`, columns: [{ key: 'day', label: 'Dia', strong: true }, { key: 'count', label: 'Ações', num: true }], rows },
    });
  }

  if (c.intent === 'activity.deletions') {
    const list = periodActivity.filter((a) => /(elimin|apag|remov)/i.test(a.message));
    return out(c, `Atividade da equipa · eliminações · ${c.periodLabel}`, `Há **${list.length} registo(s)** de eliminações em **${c.periodLabel}**.`, {
      table: listTable('Registos eliminados', `assistente-atividade-eliminacoes-${period}`, list),
    });
  }

  // activity.creations
  const list = periodActivity.filter((a) => /(admit|contrat|criad|adicion)/i.test(a.message));
  return out(c, `Atividade da equipa · criações · ${c.periodLabel}`, `Há **${list.length} registo(s)** de criações ou admissões em **${c.periodLabel}**.`, {
    table: listTable('Registos criados', `assistente-atividade-criacoes-${period}`, list),
  });
}
