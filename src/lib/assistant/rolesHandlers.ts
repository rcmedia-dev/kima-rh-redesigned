import {
  employeeAllowancesTotal,
  type Employee,
  type Role,
} from '../../mockData';
import { formatMoney } from '../money';
import { canView } from '../permissions';
import type {
  AssistantBadgeTone,
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
  AssistantMetric,
  AssistantResult,
} from './engine';

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();

const isoToday = () => new Date().toISOString().slice(0, 10);

const daysBetween = (fromIso: string, toIso: string): number => {
  const from = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const to = new Date(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
};

const addDaysIso = (iso: string, days: number): string => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

const missingCoreDoc = (e: Employee) =>
  !e.nif?.trim() || !e.niss?.trim() || !e.iban?.trim() || !e.documentNumber?.trim();

const findRoleInQuery = (n: string, roles: Role[]): Role | null => {
  const sorted = [...roles].sort((a, b) => b.name.length - a.name.length);
  return sorted.find((r) => n.includes(norm(r.name))) ?? null;
};

const ROLE_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'roles.summary',
  'roles.byLevel',
  'roles.byDepartment',
  'roles.inactive',
  'roles.inactiveWithPeople',
  'roles.noDescription',
  'roles.salaryGap',
  'roles.topPaid',
  'roles.salarySpread',
  'roles.unregistered',
  'roles.contractMix',
  'roles.duplicates',
  'roles.detail',
  'roles.absencesByRole',
  'roles.pendingLeaveByRole',
  'roles.portalAdoption',
  'roles.tenureByRole',
  'roles.missingDataByRole',
  'roles.singleOccupancy',
  'roles.growth',
]);

export function classifyRolesIntent(
  n: string,
  roles: Role[],
): { intent: AssistantIntent; label: string } | null {
  const mentionsRole = /\b(cargo|cargos|funcao|funcoes|senioridade)\b/.test(n);
  const matchedRole = findRoleInQuery(n, roles);

  // Evita colisões com auditoria, configurações e funções do sistema.
  if (/\b(auditoria|alterac|edit|elimin|apag|historico|atividade)\b/.test(n)) return null;

  // 1. Cargos inativos com colaboradores ativos ainda atribuídos
  if (mentionsRole && /(inativ)/.test(n) && /(com colaborador|com funcionario|com pessoa|alguem|atribu|ainda)/.test(n)) {
    return { intent: 'roles.inactiveWithPeople', label: 'Cargos inativos com colaboradores' };
  }

  // 2. Cargos inativos
  if (mentionsRole && /\b(inativ|desativad)/.test(n)) {
    return { intent: 'roles.inactive', label: 'Cargos inativos' };
  }

  // 3. Cargos sem descrição
  if (mentionsRole && /(sem descricao|descricao em falta|por preencher|sem funcoes|sem responsabilidade)/.test(n)) {
    return { intent: 'roles.noDescription', label: 'Cargos sem descrição' };
  }

  // 4. Cargos duplicados
  if (mentionsRole && /(duplicad|repetid|parecid|semelhant)/.test(n)) {
    return { intent: 'roles.duplicates', label: 'Cargos duplicados' };
  }

  // 5. Cargos não registados (colaboradores com cargo inexistente no catálogo)
  if (
    mentionsRole &&
    /(nao registad|nao exist|fora do catalogo|inconsistent|orfao|sem cadastro)/.test(n) &&
    !/departamento[s]?\s+(nao\s+registad|nao\s+exist|fora\s+do\s+cadastro)/.test(n)
  ) {
    return { intent: 'roles.unregistered', label: 'Cargos não registados no catálogo' };
  }

  // 6. Risco de ocupação única (bus factor)
  if (mentionsRole && /(apenas um|apenas 1|so um|so 1|unico colaborador|unica pessoa|ocupacao unica|risco)/.test(n)) {
    return { intent: 'roles.singleOccupancy', label: 'Cargos com ocupação única' };
  }

  // 7. Diferença entre salário de referência e real
  if (mentionsRole && /(referencia|desvio|diferenca|acima do|abaixo do|previsto|vs)/.test(n) && /(salari|remuner)/.test(n)) {
    return { intent: 'roles.salaryGap', label: 'Desvio salarial por cargo' };
  }

  // 8. Amplitude / dispersão salarial por cargo (antes de topPaid por causa de "maior variação")
  if (mentionsRole && /(amplitude|dispersao|maior variacao)/.test(n) && /(salari)/.test(n)) {
    return { intent: 'roles.salarySpread', label: 'Amplitude salarial por cargo' };
  }

  // 9. Maiores/menores salários por cargo
  if (mentionsRole && /(maior|maiores|menor|menores|mais bem pago|menos bem pago|top|ranking)/.test(n) && /(salari|remuner)/.test(n)) {
    return { intent: 'roles.topPaid', label: 'Cargos com maior salário' };
  }

  // 10. Distribuição por nível (Júnior / Pleno / Sénior)
  if (
    (mentionsRole && /(nivel|niveis|junior|pleno|senior|senioridade)/.test(n)) ||
    /(quantos?|distribuic).*(junior|pleno|senior)/.test(n)
  ) {
    return { intent: 'roles.byLevel', label: 'Cargos por nível' };
  }

  // 11. Cargos por departamento
  if (mentionsRole && /(por departamento|em cada departamento|distribuicao.*departamento|sem cargo)/.test(n)) {
    return { intent: 'roles.byDepartment', label: 'Cargos por departamento' };
  }

  // 12. Tipo de contrato por cargo
  if (mentionsRole && /(contrato|efetiv|estagi|vinculo)/.test(n)) {
    return { intent: 'roles.contractMix', label: 'Vínculos por cargo' };
  }

  // 13. Faltas e atrasos por cargo
  if (
    mentionsRole &&
    /(\bfalta\b|\bfaltas\b|atraso|assiduidade|ausenc|frequencia)/.test(n) &&
    !/(em falta|documento)/.test(n)
  ) {
    return { intent: 'roles.absencesByRole', label: 'Faltas por cargo' };
  }

  // 14. Férias pendentes por cargo
  if (mentionsRole && /(feria|licenca|pendente)/.test(n)) {
    return { intent: 'roles.pendingLeaveByRole', label: 'Férias pendentes por cargo' };
  }

  // 15. Portal por cargo
  if (mentionsRole && /(portal|acesso|conta)/.test(n)) {
    return { intent: 'roles.portalAdoption', label: 'Adesão ao portal por cargo' };
  }

  // 16. Antiguidade por cargo
  if (mentionsRole && /(antiguidade|tempo de casa|mais antig)/.test(n)) {
    return { intent: 'roles.tenureByRole', label: 'Antiguidade por cargo' };
  }

  // 17. Documentação em falta por cargo
  if (mentionsRole && /(documento|incomplet|completude|qualidade|rent)/.test(n)) {
    return { intent: 'roles.missingDataByRole', label: 'Documentação por cargo' };
  }

  // 18. Crescimento / admissões recentes por cargo
  if (mentionsRole && /(admiss|entrou|entraram|contratac|cresciment|novo|recent)/.test(n)) {
    return { intent: 'roles.growth', label: 'Admissões recentes por cargo' };
  }

  // 19. Detalhe de um cargo específico
  if (matchedRole && (mentionsRole || /(detalhe|info|sobre|ficha|resumo|quem ocupa|colaboradores de)/.test(n))) {
    return { intent: 'roles.detail', label: `Detalhes do cargo ${matchedRole.name}` };
  }

  // 20. Resumo executivo dos cargos
  if (mentionsRole && /(resumo|panorama|estatistic|visao geral|estrutura)/.test(n)) {
    return { intent: 'roles.summary', label: 'Resumo de cargos' };
  }

  return null;
}

export function runRolesQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !ROLE_INTENTS.has(c.intent)) return null;

  if (c.intent === 'roles.absencesByRole' && !canView(data.permissions, 'attendance')) {
    return denied('Frequência', c.intent);
  }
  if (c.intent === 'roles.pendingLeaveByRole' && !canView(data.permissions, 'leave')) {
    return denied('Licenças e Férias', c.intent);
  }
  if (!canView(data.permissions, 'roles')) {
    return denied('Cargos', c.intent);
  }

  const canPayroll = canView(data.permissions, 'payroll');
  const today = isoToday();
  const roles = data.roles ?? [];
  const active = (data.employees ?? []).filter((e) => e.status === 'Ativo');
  const byRoleKey = new Map<string, Employee[]>();
  for (const emp of active) {
    const key = norm(emp.role || '');
    if (!key) continue;
    const list = byRoleKey.get(key) ?? [];
    list.push(emp);
    byRoleKey.set(key, list);
  }
  const empsForRole = (r: Role) => byRoleKey.get(norm(r.name)) ?? [];

  const followUps = [
    'Resumo dos cargos',
    'Quantos cargos existem por nível?',
    'Que cargos estão sem descrição?',
  ].slice(0, 2);

  if (c.intent === 'roles.summary') {
    const activeRoles = roles.filter((r) => r.status === 'Ativo');
    const inactiveRoles = roles.length - activeRoles.length;
    const empty = roles.filter((r) => empsForRole(r).length === 0).length;
    const avgRef = roles.length
      ? roles.reduce((s, r) => s + (r.salary || 0), 0) / roles.length
      : 0;

    const metrics: AssistantMetric[] = [
      { label: 'Total cargos', value: String(roles.length) },
      { label: 'Ativos', value: String(activeRoles.length) },
      { label: 'Inativos', value: String(inactiveRoles) },
      { label: 'Vazios', value: String(empty) },
      ...(canPayroll ? [{ label: 'Salário ref. médio', value: formatMoney(avgRef) }] : []),
    ];

    const levels: Role['level'][] = ['Júnior', 'Pleno', 'Sénior'];
    const rows: Record<string, AssistantCell>[] = levels.map((lvl) => {
      const rList = roles.filter((r) => r.level === lvl);
      const people = rList.reduce((s, r) => s + empsForRole(r).length, 0);
      return {
        level: { text: lvl, badgeTone: lvl === 'Sénior' ? 'brand' : lvl === 'Pleno' ? 'info' : 'neutral' },
        roles: { text: String(rList.length) },
        people: { text: String(people) },
      };
    });

    return {
      intent: c.intent,
      source: 'Cargos · resumo geral',
      sourceModule: 'Cargos',
      lead: canPayroll
        ? `A estrutura tem **${roles.length} cargo(s)** (${activeRoles.length} ativos, ${inactiveRoles} inativos, ${empty} sem colaboradores). Salário de referência médio: **${formatMoney(avgRef)}**.`
        : `A estrutura tem **${roles.length} cargo(s)** (${activeRoles.length} ativos, ${inactiveRoles} inativos e ${empty} sem colaboradores).`,
      metrics,
      table: {
        title: 'Resumo por senioridade',
        subtitle: `${roles.length} cargo(s)`,
        filename: 'cargos-resumo',
        columns: [
          { key: 'level', label: 'Nível', strong: true },
          { key: 'roles', label: 'Cargos', num: true },
          { key: 'people', label: 'Colaboradores ativos', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'roles.byLevel') {
    const levels: Role['level'][] = ['Júnior', 'Pleno', 'Sénior'];
    const rows: Record<string, AssistantCell>[] = levels.map((lvl) => {
      const rList = roles.filter((r) => r.level === lvl);
      const people = rList.reduce((s, r) => s + empsForRole(r).length, 0);
      const avg = rList.length ? rList.reduce((s, r) => s + (r.salary || 0), 0) / rList.length : 0;
      const cell: Record<string, AssistantCell> = {
        level: { text: lvl, badgeTone: lvl === 'Sénior' ? 'brand' : lvl === 'Pleno' ? 'info' : 'neutral' },
        roles: { text: String(rList.length) },
        people: { text: String(people) },
      };
      if (canPayroll) cell.avg = { text: formatMoney(avg), csv: String(Math.round(avg)) };
      return cell;
    });
    const jr = roles.filter((r) => r.level === 'Júnior').length;
    const pl = roles.filter((r) => r.level === 'Pleno').length;
    const sr = roles.filter((r) => r.level === 'Sénior').length;

    return {
      intent: c.intent,
      source: 'Cargos · senioridade',
      sourceModule: 'Cargos',
      lead: `Distribuição dos **${roles.length} cargo(s)** por nível: **${jr} Júnior**, **${pl} Pleno** e **${sr} Sénior**.`,
      metrics: [
        { label: 'Júnior', value: String(jr) },
        { label: 'Pleno', value: String(pl) },
        { label: 'Sénior', value: String(sr) },
      ],
      table: {
        title: 'Cargos e efetivo por nível',
        subtitle: canPayroll ? 'Inclui salário de referência médio' : 'Distribuição estrutural',
        filename: 'cargos-por-nivel',
        columns: [
          { key: 'level', label: 'Nível', strong: true },
          { key: 'roles', label: 'Cargos', num: true },
          { key: 'people', label: 'Ativos', num: true },
          ...(canPayroll ? [{ key: 'avg', label: 'Salário ref. médio', num: true }] : []),
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'roles.byDepartment') {
    const deptNames = new Set<string>([
      ...data.departments.map((d) => d.name),
      ...roles.map((r) => r.department || 'Sem departamento'),
    ]);
    const rows: Record<string, AssistantCell>[] = [...deptNames]
      .map((dept) => {
        const list = roles.filter((r) => (r.department || 'Sem departamento') === dept);
        const people = list.reduce((s, r) => s + empsForRole(r).length, 0);
        return {
          dept,
          count: list.length,
          people,
          names: list.map((r) => r.name).join(', ') || 'Nenhum cargo',
        };
      })
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        dept: { text: item.dept, badgeTone: item.count === 0 ? 'warning' : undefined },
        count: { text: String(item.count) },
        people: { text: String(item.people) },
        names: { text: item.names },
      }));
    const noRoleDepts = [...deptNames].filter(
      (d) => roles.filter((r) => (r.department || 'Sem departamento') === d).length === 0,
    ).length;

    return {
      intent: c.intent,
      source: 'Cargos · por departamento',
      sourceModule: 'Cargos',
      lead: `Os **${roles.length} cargo(s)** estão distribuídos por **${deptNames.size} departamento(s)**${noRoleDepts ? ` (**${noRoleDepts}** sem cargos associados)` : ''}.`,
      metrics: [
        { label: 'Departamentos', value: String(deptNames.size) },
        { label: 'Sem cargos', value: String(noRoleDepts) },
      ],
      table: {
        title: 'Cargos por departamento',
        subtitle: `${rows.length} departamento(s)`,
        filename: 'cargos-por-departamento',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'count', label: 'Cargos', num: true },
          { key: 'people', label: 'Ativos', num: true },
          { key: 'names', label: 'Lista de cargos' },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'roles.inactive' || c.intent === 'roles.inactiveWithPeople') {
    const inactive = roles.filter((r) => r.status === 'Inativo');
    const target =
      c.intent === 'roles.inactiveWithPeople'
        ? inactive.filter((r) => empsForRole(r).length > 0)
        : inactive;
    const rows: Record<string, AssistantCell>[] = target.map((r) => {
      const count = empsForRole(r).length;
      return {
        name: { text: r.name, sub: `${r.department || '—'} · ${r.level}` },
        status: { text: r.status, badgeTone: 'neutral' },
        people: { text: String(count), badgeTone: count > 0 ? 'danger' : 'success' },
      };
    });

    return {
      intent: c.intent,
      source: 'Cargos · estado',
      sourceModule: 'Cargos',
      lead:
        c.intent === 'roles.inactiveWithPeople'
          ? target.length === 0
            ? 'Nenhum cargo inativo tem colaboradores ativos associados.'
            : `Atenção: existem **${target.length} cargo(s) inativo(s)** que ainda têm colaboradores ativos atribuídos.`
          : target.length === 0
            ? 'Todos os cargos estão **ativos**.'
            : `Existem **${target.length} cargo(s) inativo(s)** no catálogo.`,
      metrics: [
        { label: 'Inativos', value: String(inactive.length) },
        { label: 'Com ativos', value: String(inactive.filter((r) => empsForRole(r).length > 0).length) },
      ],
      table: rows.length
        ? {
            title: c.intent === 'roles.inactiveWithPeople' ? 'Cargos inativos com pessoas' : 'Cargos inativos',
            subtitle: `${rows.length} cargo(s)`,
            filename: 'cargos-inativos',
            columns: [
              { key: 'name', label: 'Cargo', strong: true },
              { key: 'status', label: 'Estado' },
              { key: 'people', label: 'Ativos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.noDescription') {
    const missing = roles.filter((r) => !r.description?.trim());
    const rows: Record<string, AssistantCell>[] = missing.map((r) => ({
      name: { text: r.name, sub: r.department || '—' },
      level: { text: r.level },
      people: { text: String(empsForRole(r).length) },
    }));

    return {
      intent: c.intent,
      source: 'Cargos · descrições',
      sourceModule: 'Cargos',
      lead:
        missing.length === 0
          ? 'Todos os cargos têm descrição de funções preenchida.'
          : `Existem **${missing.length} de ${roles.length} cargo(s)** sem descrição preenchida.`,
      metrics: [
        { label: 'Sem descrição', value: String(missing.length) },
        { label: 'Completos', value: String(roles.length - missing.length) },
      ],
      table: rows.length
        ? {
            title: 'Cargos sem descrição de funções',
            subtitle: `${rows.length} registo(s)`,
            filename: 'cargos-sem-descricao',
            columns: [
              { key: 'name', label: 'Cargo', strong: true },
              { key: 'level', label: 'Nível' },
              { key: 'people', label: 'Ativos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.salaryGap') {
    if (!canPayroll) return denied('Folha de Pagamento', c.intent);
    const compared = roles
      .map((r) => {
        const list = empsForRole(r);
        if (!list.length) return null;
        const avgReal = list.reduce((s, e) => s + (e.salary || 0), 0) / list.length;
        const diff = avgReal - (r.salary || 0);
        return { r, count: list.length, avgReal, diff };
      })
      .filter((x): x is { r: Role; count: number; avgReal: number; diff: number } => Boolean(x))
      .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

    const rows: Record<string, AssistantCell>[] = compared.map((x) => ({
      role: { text: x.r.name, sub: `${x.count} ativo(s)` },
      ref: { text: formatMoney(x.r.salary || 0), csv: String(x.r.salary || 0) },
      real: { text: formatMoney(x.avgReal), csv: String(Math.round(x.avgReal)) },
      diff: {
        text: `${x.diff >= 0 ? '+' : ''}${formatMoney(x.diff)}`,
        badgeTone: Math.abs(x.diff) > (x.r.salary || 1) * 0.15 ? 'warning' : 'success',
      },
    }));

    return {
      intent: c.intent,
      source: 'Cargos + Folha · desvio salarial',
      sourceModule: 'Folha de Pagamento',
      lead: compared.length
        ? `Comparei o salário de referência com a média real em **${compared.length} cargo(s) ocupados**. Maior desvio: **${compared[0].r.name}** (${compared[0].diff >= 0 ? '+' : ''}${formatMoney(compared[0].diff)}).`
        : 'Não existem cargos ocupados para comparar salários.',
      table: rows.length
        ? {
            title: 'Salário de referência vs médio real',
            subtitle: 'Ordenado pelo maior desvio absoluto',
            filename: 'cargos-desvio-salarial',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'ref', label: 'Referência', num: true },
              { key: 'real', label: 'Média real', num: true },
              { key: 'diff', label: 'Desvio', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.topPaid') {
    if (!canPayroll) return denied('Folha de Pagamento', c.intent);
    const sorted = [...roles].sort((a, b) => (b.salary || 0) - (a.salary || 0));
    const max = sorted[0];
    const min = sorted[sorted.length - 1];
    const rows: Record<string, AssistantCell>[] = sorted.slice(0, 20).map((r) => ({
      role: { text: r.name, sub: `${r.department || '—'} · ${r.level}` },
      salary: { text: formatMoney(r.salary || 0), csv: String(r.salary || 0) },
      people: { text: String(empsForRole(r).length) },
    }));

    return {
      intent: c.intent,
      source: 'Cargos + Folha · ranking salarial',
      sourceModule: 'Folha de Pagamento',
      lead: max && min
        ? `O cargo com maior salário de referência é **${max.name}** (${formatMoney(max.salary || 0)}) e o menor é **${min.name}** (${formatMoney(min.salary || 0)}).`
        : 'Não existem cargos registados.',
      table: rows.length
        ? {
            title: 'Ranking salarial dos cargos',
            subtitle: 'Por salário de referência',
            filename: 'cargos-ranking-salarial',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'salary', label: 'Salário ref.', num: true },
              { key: 'people', label: 'Ativos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.salarySpread') {
    if (!canPayroll) return denied('Folha de Pagamento', c.intent);
    const stats = roles
      .map((r) => {
        const list = empsForRole(r);
        if (list.length < 2) return null;
        const vals = list.map((e) => e.salary || 0);
        const min = Math.min(...vals);
        const max = Math.max(...vals);
        return { r, count: list.length, min, max, spread: max - min };
      })
      .filter((x): x is { r: Role; count: number; min: number; max: number; spread: number } => Boolean(x))
      .sort((a, b) => b.spread - a.spread);

    const rows: Record<string, AssistantCell>[] = stats.map((x) => ({
      role: { text: x.r.name, sub: `${x.count} ativo(s)` },
      min: { text: formatMoney(x.min), csv: String(x.min) },
      max: { text: formatMoney(x.max), csv: String(x.max) },
      spread: { text: formatMoney(x.spread), badgeTone: x.spread > 0 ? 'warning' : 'success' },
    }));

    return {
      intent: c.intent,
      source: 'Cargos + Folha · amplitude salarial',
      sourceModule: 'Folha de Pagamento',
      lead: stats.length
        ? `Maior amplitude salarial: **${stats[0].r.name}** (**${formatMoney(stats[0].spread)}** de diferença entre mínimo e máximo).`
        : 'Não há cargos com 2 ou mais colaboradores para medir amplitude salarial.',
      table: rows.length
        ? {
            title: 'Amplitude salarial por cargo',
            subtitle: 'Cargos com pelo menos 2 colaboradores ativos',
            filename: 'cargos-amplitude-salarial',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'min', label: 'Mínimo', num: true },
              { key: 'max', label: 'Máximo', num: true },
              { key: 'spread', label: 'Amplitude', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.unregistered') {
    const known = new Set(roles.map((r) => norm(r.name)));
    const unregistered = active.filter((e) => !e.role?.trim() || !known.has(norm(e.role)));
    const rows: Record<string, AssistantCell>[] = unregistered.map((e) => ({
      emp: { text: e.name, sub: e.department || '—' },
      role: { text: e.role || 'Sem cargo', badgeTone: 'warning' },
    }));

    return {
      intent: c.intent,
      source: 'Cargos · integridade cadastral',
      sourceModule: 'Cargos',
      lead:
        unregistered.length === 0
          ? 'Todos os colaboradores ativos têm um cargo registado no catálogo.'
          : `Encontrei **${unregistered.length} colaborador(es) ativo(s)** com cargo ausente ou inexistente no catálogo de cargos.`,
      metrics: [{ label: 'Por regularizar', value: String(unregistered.length) }],
      table: rows.length
        ? {
            title: 'Colaboradores com cargo fora do catálogo',
            subtitle: `${rows.length} registo(s)`,
            filename: 'cargos-nao-registados',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'role', label: 'Cargo na ficha' },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.contractMix') {
    const rows: Record<string, AssistantCell>[] = roles.map((r) => {
      const list = empsForRole(r);
      return {
        role: { text: r.name, sub: `${list.length} ativo(s)` },
        ef: { text: String(list.filter((e) => e.contract === 'Efetivo').length) },
        ct: { text: String(list.filter((e) => e.contract === 'Contrato').length) },
        es: { text: String(list.filter((e) => e.contract === 'Estágio').length) },
      };
    });

    return {
      intent: c.intent,
      source: 'Cargos · vínculos contratuais',
      sourceModule: 'Cargos',
      lead: `Distribuição de vínculos (Efetivo, Contrato, Estágio) nos **${roles.length} cargo(s)** da empresa.`,
      table: {
        title: 'Vínculos por cargo',
        subtitle: 'Colaboradores ativos',
        filename: 'cargos-vinculos',
        columns: [
          { key: 'role', label: 'Cargo', strong: true },
          { key: 'ef', label: 'Efetivo', num: true },
          { key: 'ct', label: 'Contrato', num: true },
          { key: 'es', label: 'Estágio', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'roles.duplicates') {
    const map = new Map<string, Role[]>();
    for (const r of roles) {
      const key = norm(r.name);
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    const dups = [...map.entries()].filter(([, list]) => list.length > 1);
    const rows: Record<string, AssistantCell>[] = dups.map(([key, list]) => ({
      name: { text: key, badgeTone: 'danger' },
      count: { text: String(list.length) },
      depts: { text: list.map((r) => `${r.name} (${r.department || '—'})`).join(', ') },
    }));

    return {
      intent: c.intent,
      source: 'Cargos · duplicados',
      sourceModule: 'Cargos',
      lead:
        dups.length === 0
          ? 'Não encontrei cargos duplicados no catálogo.'
          : `Detetei **${dups.length} nome(s) de cargo duplicado(s)** no catálogo.`,
      table: rows.length
        ? {
            title: 'Possíveis cargos duplicados',
            subtitle: `${rows.length} grupo(s)`,
            filename: 'cargos-duplicados',
            columns: [
              { key: 'name', label: 'Nome normalizado', strong: true },
              { key: 'count', label: 'Ocorrências', num: true },
              { key: 'depts', label: 'Registos' },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.detail') {
    const role = findRoleInQuery(c.label ? norm(c.label) : '', roles) ?? roles[0];
    if (!role) {
      return {
        intent: c.intent,
        source: 'Cargos · detalhe',
        sourceModule: 'Cargos',
        lead: 'Não encontrei o cargo indicado no catálogo.',
        followUps,
      };
    }
    const list = empsForRole(role);
    const avgReal = list.length ? list.reduce((s, e) => s + (e.salary || 0), 0) / list.length : 0;
    const rows: Record<string, AssistantCell>[] = [
      { field: { text: 'Departamento' }, value: { text: role.department || '—' } },
      { field: { text: 'Nível' }, value: { text: role.level } },
      { field: { text: 'Estado' }, value: { text: role.status, badgeTone: role.status === 'Ativo' ? 'success' : 'neutral' } },
      { field: { text: 'Colaboradores ativos' }, value: { text: list.length ? list.map((e) => e.name).join(', ') : 'Nenhum' } },
      { field: { text: 'Descrição' }, value: { text: role.description || 'Sem descrição' } },
      ...(canPayroll
        ? [
            { field: { text: 'Salário de referência' }, value: { text: formatMoney(role.salary || 0) } },
            { field: { text: 'Salário médio real' }, value: { text: list.length ? formatMoney(avgReal) : '—' } },
          ]
        : []),
    ];

    return {
      intent: c.intent,
      source: 'Cargos · detalhe',
      sourceModule: 'Cargos',
      lead: canPayroll
        ? `O cargo **${role.name}** (${role.level}, ${role.department}) tem **${list.length} colaborador(es) ativo(s)** e salário de referência de **${formatMoney(role.salary || 0)}**.`
        : `O cargo **${role.name}** (${role.level}, ${role.department}) está **${role.status.toLowerCase()}** e tem **${list.length} colaborador(es) ativo(s)**.`,
      table: {
        title: `Ficha do cargo ${role.name}`,
        subtitle: `${role.department || '—'} · ${role.level}`,
        filename: `cargo-${role.id}`,
        columns: [
          { key: 'field', label: 'Campo', strong: true },
          { key: 'value', label: 'Valor' },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'roles.absencesByRole') {
    const period = c.period;
    const empRole = new Map(data.employees.map((e) => [e.id, e.role || 'Sem cargo']));
    const map = new Map<string, { abs: number; late: number }>();
    for (const rec of data.attendance) {
      if (!rec.date.startsWith(period)) continue;
      if (rec.status !== 'Ausente' && rec.status !== 'Atraso') continue;
      const role = empRole.get(rec.employeeId) || 'Sem cargo';
      const cur = map.get(role) ?? { abs: 0, late: 0 };
      if (rec.status === 'Ausente') cur.abs += 1;
      else cur.late += 1;
      map.set(role, cur);
    }
    const sorted = [...map.entries()].sort((a, b) => b[1].abs - a[1].abs || b[1].late - a[1].late);
    const rows: Record<string, AssistantCell>[] = sorted.map(([role, st]) => ({
      role: { text: role },
      abs: { text: String(st.abs), badgeTone: st.abs > 0 ? 'danger' : undefined },
      late: { text: String(st.late), badgeTone: st.late > 0 ? 'warning' : undefined },
    }));

    return {
      intent: c.intent,
      source: 'Cargos + Frequência',
      sourceModule: 'Frequência',
      lead: sorted.length
        ? `Em **${c.periodLabel}**, o cargo com mais faltas é **${sorted[0][0]}** (**${sorted[0][1].abs} falta(s)** e **${sorted[0][1].late} atraso(s)**).`
        : `Não existem faltas nem atrasos registados em **${c.periodLabel}**.`,
      table: rows.length
        ? {
            title: `Faltas e atrasos por cargo · ${c.periodLabel}`,
            subtitle: `${rows.length} cargo(s) com ocorrências`,
            filename: 'cargos-faltas',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'abs', label: 'Faltas', num: true },
              { key: 'late', label: 'Atrasos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.pendingLeaveByRole') {
    const empRole = new Map(data.employees.map((e) => [e.id, e.role || 'Sem cargo']));
    const map = new Map<string, number>();
    for (const req of data.leaveRequests) {
      if (req.status !== 'Pendente') continue;
      const role = empRole.get(req.employeeId) || 'Sem cargo';
      map.set(role, (map.get(role) ?? 0) + 1);
    }
    const sorted = [...map.entries()].sort((a, b) => b[1] - a[1]);
    const rows: Record<string, AssistantCell>[] = sorted.map(([role, count]) => ({
      role: { text: role },
      pending: { text: String(count), badgeTone: 'warning' },
    }));

    return {
      intent: c.intent,
      source: 'Cargos + Férias',
      sourceModule: 'Licenças e Férias',
      lead: sorted.length
        ? `Há pedidos de férias pendentes em **${sorted.length} cargo(s)** (maior volume: **${sorted[0][0]}**, ${sorted[0][1]} pedido(s)).`
        : 'Não existem pedidos de férias pendentes em nenhum cargo.',
      table: rows.length
        ? {
            title: 'Pedidos pendentes por cargo',
            subtitle: `${rows.length} cargo(s)`,
            filename: 'cargos-ferias-pendentes',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'pending', label: 'Pendentes', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.portalAdoption') {
    const rows: Record<string, AssistantCell>[] = roles
      .map((r) => {
        const list = empsForRole(r);
        const on = list.filter((e) => Boolean(e.accountUserId?.trim())).length;
        const pct = list.length ? Math.round((on / list.length) * 100) : 0;
        return { r, total: list.length, on, pct };
      })
      .sort((a, b) => a.pct - b.pct)
      .map((x) => ({
        role: { text: x.r.name },
        on: { text: `${x.on}/${x.total}` },
        pct: {
          text: x.total ? `${x.pct}%` : '—',
          badgeTone: !x.total ? 'neutral' : x.pct >= 80 ? 'success' : 'warning',
        },
      }));

    return {
      intent: c.intent,
      source: 'Cargos · portal do colaborador',
      sourceModule: 'Cargos',
      lead: `Taxa de adesão ao portal por cargo (**${active.filter((e) => e.accountUserId).length} de ${active.length}** ativos com conta).`,
      table: {
        title: 'Acesso ao portal por cargo',
        subtitle: 'Ordenado da menor para a maior adesão',
        filename: 'cargos-portal',
        columns: [
          { key: 'role', label: 'Cargo', strong: true },
          { key: 'on', label: 'Com acesso', num: true },
          { key: 'pct', label: 'Adesão', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'roles.tenureByRole') {
    const rows: Record<string, AssistantCell>[] = roles
      .map((r) => {
        const list = empsForRole(r).filter((e) => Boolean(e.joinDate));
        if (!list.length) return { r, count: 0, avgMonths: 0 };
        const avgMonths = Math.round(
          list.reduce((s, e) => s + Math.max(0, daysBetween(e.joinDate, today)), 0) / list.length / 30.4375,
        );
        return { r, count: list.length, avgMonths };
      })
      .filter((x) => x.count > 0)
      .sort((a, b) => b.avgMonths - a.avgMonths)
      .map((x) => ({
        role: { text: x.r.name },
        count: { text: String(x.count) },
        tenure: {
          text: x.avgMonths >= 12 ? `${Math.floor(x.avgMonths / 12)} ano(s) e ${x.avgMonths % 12} m.` : `${x.avgMonths} mês(es)`,
        },
      }));

    return {
      intent: c.intent,
      source: 'Cargos · antiguidade',
      sourceModule: 'Cargos',
      lead: rows.length
        ? `Antiguidade média calculada para **${rows.length} cargo(s)** com colaboradores ativos.`
        : 'Não há dados suficientes de admissão por cargo.',
      table: rows.length
        ? {
            title: 'Antiguidade média por cargo',
            subtitle: `${rows.length} cargo(s)`,
            filename: 'cargos-antiguidade',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'count', label: 'Ativos', num: true },
              { key: 'tenure', label: 'Antiguidade média', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.missingDataByRole') {
    const rows: Record<string, AssistantCell>[] = roles
      .map((r) => {
        const list = empsForRole(r);
        const missing = list.filter(missingCoreDoc).length;
        return { r, total: list.length, missing };
      })
      .filter((x) => x.missing > 0)
      .sort((a, b) => b.missing - a.missing)
      .map((x) => ({
        role: { text: x.r.name },
        missing: { text: String(x.missing), badgeTone: 'warning' },
        total: { text: String(x.total) },
      }));

    return {
      intent: c.intent,
      source: 'Cargos · documentação em falta',
      sourceModule: 'Cargos',
      lead: rows.length
        ? `Existem **${rows.length} cargo(s)** com colaboradores sem BI, NIF, NISS ou IBAN preenchidos.`
        : 'Todos os colaboradores nos cargos registados têm BI, NIF, NISS e IBAN preenchidos.',
      table: rows.length
        ? {
            title: 'Documentação em falta por cargo',
            subtitle: 'Colaboradores ativos sem BI/NIF/NISS/IBAN',
            filename: 'cargos-documentacao-falta',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'missing', label: 'Com falhas', num: true },
              { key: 'total', label: 'Total ativos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'roles.singleOccupancy') {
    const single = roles.filter((r) => empsForRole(r).length === 1);
    const rows: Record<string, AssistantCell>[] = single.map((r) => {
      const only = empsForRole(r)[0];
      return {
        role: { text: r.name, sub: `${r.department || '—'} · ${r.level}` },
        person: { text: only.name, sub: only.employeeNumber || '—' },
        risk: { text: 'Ocupação única', badgeTone: 'warning' as AssistantBadgeTone },
      };
    });

    return {
      intent: c.intent,
      source: 'Cargos · risco de dependência',
      sourceModule: 'Cargos',
      lead: single.length
        ? `Encontrei **${single.length} cargo(s)** ocupados por apenas **1 colaborador** (risco operacional em caso de ausência ou saída).`
        : 'Não há cargos com ocupação única.',
      table: rows.length
        ? {
            title: 'Cargos com apenas 1 colaborador ativo',
            subtitle: `${rows.length} cargo(s)`,
            filename: 'cargos-ocupacao-unica',
            columns: [
              { key: 'role', label: 'Cargo', strong: true },
              { key: 'person', label: 'Colaborador' },
              { key: 'risk', label: 'Risco' },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  // roles.growth
  const cutoff90 = addDaysIso(today, -90);
  const growth = roles
    .map((r) => ({
      r,
      recent: empsForRole(r).filter((e) => e.joinDate && e.joinDate >= cutoff90).length,
      total: empsForRole(r).length,
    }))
    .filter((x) => x.recent > 0)
    .sort((a, b) => b.recent - a.recent);

  const rows: Record<string, AssistantCell>[] = growth.map((x) => ({
    role: { text: x.r.name, sub: x.r.department || '—' },
    recent: { text: String(x.recent), badgeTone: 'success' },
    total: { text: String(x.total) },
    mass: canPayroll
      ? {
          text: formatMoney(
            empsForRole(x.r).reduce((s, e) => s + (e.salary || 0) + employeeAllowancesTotal(e), 0),
          ),
        }
      : { text: '—' },
  }));

  return {
    intent: c.intent,
    source: 'Cargos · crescimento (90 dias)',
    sourceModule: 'Cargos',
    lead: growth.length
      ? `Nos últimos 90 dias houve admissões em **${growth.length} cargo(s)** (destaque: **${growth[0].r.name}**, ${growth[0].recent} entrada(s)).`
      : 'Não houve novas admissões registadas nos últimos 90 dias.',
    table: rows.length
      ? {
          title: 'Admissões recentes por cargo (90 dias)',
          subtitle: `${rows.length} cargo(s)`,
          filename: 'cargos-admissoes-90d',
          columns: [
            { key: 'role', label: 'Cargo', strong: true },
            { key: 'recent', label: 'Entradas 90d', num: true },
            { key: 'total', label: 'Total ativos', num: true },
            ...(canPayroll ? [{ key: 'mass', label: 'Custo fixo', num: true }] : []),
          ],
          rows,
        }
      : undefined,
    followUps,
  };
}
