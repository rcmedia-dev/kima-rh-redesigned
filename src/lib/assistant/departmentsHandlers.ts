import {
  employeeAllowancesTotal,
  type Department,
  type Employee,
} from '../../mockData';
import { formatMoney } from '../money';
import { canView } from '../permissions';
import type {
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

const addDaysIso = (iso: string, days: number): string => {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const daysBetween = (fromIso: string, toIso: string): number => {
  const from = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const to = new Date(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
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

const findDeptInQuery = (n: string, departments: Department[]): Department | null => {
  const sorted = [...departments].sort((a, b) => b.name.length - a.name.length);
  return sorted.find((d) => n.includes(norm(d.name))) ?? null;
};

const DEPARTMENT_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'departments.summary',
  'departments.budgetStatus',
  'departments.overBudget',
  'departments.noBudget',
  'departments.inactive',
  'departments.noDescription',
  'departments.rolesBreakdown',
  'departments.managersList',
  'departments.contractMix',
  'departments.attendanceRate',
  'departments.avgSalary',
  'departments.costPerEmployee',
  'departments.tenure',
  'departments.recentHires',
  'departments.expiringContracts',
  'departments.portalAdoption',
  'departments.dataQuality',
  'departments.genderBreakdown',
  'departments.detail',
  'departments.unregistered',
]);

export function classifyDepartmentsIntent(
  n: string,
  departments: Department[],
): { intent: AssistantIntent; label: string } | null {
  // Deixa passar as perguntas de atividade da equipa (o "RH" no texto não é um departamento).
  if (/(acoes|acao).*(hoje)/.test(n) && /(equipa|rh|feitas)/.test(n)) return null;
  const mentionsDept = /\b(departamento|departamentos|depto|area|areas|equipa|equipas)\b/.test(n);
  const matchedDept = findDeptInQuery(n, departments);

  if (/\b(auditoria|alterac|edit|elimin|apag|historico|atividade)\b/.test(n)) return null;

  // 1. Departamentos acima do orçamento
  if (mentionsDept && /(acima do orcamento|estour|exced|ultrapass)/.test(n)) {
    return { intent: 'departments.overBudget', label: 'Departamentos acima do orçamento' };
  }

  // 2. Departamentos sem orçamento
  if (mentionsDept && /(sem orcamento|orcamento zero|orcamento por definir|nao tem orcamento)/.test(n)) {
    return { intent: 'departments.noBudget', label: 'Departamentos sem orçamento' };
  }

  // 3. Execução / comparação de orçamento por departamento
  if (mentionsDept && /(orcamento|budget)/.test(n)) {
    return { intent: 'departments.budgetStatus', label: 'Orçamento vs custo por departamento' };
  }

  // 4. Departamentos inativos
  if (mentionsDept && /\b(inativ|desativad)/.test(n)) {
    return { intent: 'departments.inactive', label: 'Departamentos inativos' };
  }

  // 5. Departamentos sem descrição
  if (mentionsDept && /(sem descricao|descricao em falta|por preencher)/.test(n)) {
    return { intent: 'departments.noDescription', label: 'Departamentos sem descrição' };
  }

  // 6. Não registados (colaboradores/cargos fora do cadastro)
  if (mentionsDept && /(nao registad|nao exist|fora do cadastro|inconsistent|orfao)/.test(n)) {
    return { intent: 'departments.unregistered', label: 'Departamentos não registados' };
  }

  // 7. Responsáveis / gestores por departamento (sem colidir com departments.noManager)
  if (
    mentionsDept &&
    /(responsavel|responsaveis|gestor|gestores|chefe|chefes|lider|lideres)/.test(n) &&
    !/(sem |nao tem |ausent|em falta)/.test(n)
  ) {
    return { intent: 'departments.managersList', label: 'Responsáveis por departamento' };
  }

  // 8. Cargos por departamento (quando focado na perspetiva de departamentos)
  if (mentionsDept && /\b(cargo|cargos)\b/.test(n) && /(lista|quais|quantos|tem|estrutura|pertenc|cada)/.test(n)) {
    return { intent: 'departments.rolesBreakdown', label: 'Cargos por departamento' };
  }

  // 9. Custo médio por colaborador
  if (mentionsDept && /(custo por|custo medio|por colaborador|por pessoa)/.test(n) && /(custo|salari|folha|despesa)/.test(n)) {
    return { intent: 'departments.costPerEmployee', label: 'Custo médio por colaborador' };
  }

  // 10. Salário médio por departamento
  if (mentionsDept && /(salario medio|salarios medios|media salarial)/.test(n)) {
    return { intent: 'departments.avgSalary', label: 'Salário médio por departamento' };
  }

  // 11. Vínculos contratuais por departamento
  if (mentionsDept && /(efetiv|estagi|contratos?|vinculo)/.test(n) && !/(termin|venc|expir|caduc)/.test(n)) {
    return { intent: 'departments.contractMix', label: 'Vínculos por departamento' };
  }

  // 12. Contratos a terminar / vencidos por departamento
  if (mentionsDept && /(contrat)/.test(n) && /(termin|venc|expir|caduc)/.test(n)) {
    return { intent: 'departments.expiringContracts', label: 'Contratos em alerta por departamento' };
  }

  // 13. Taxa de assiduidade por departamento (preserva departments.absences para "mais faltas")
  if (mentionsDept && /(taxa de assiduidade|assiduidade|presenca|taxa de frequencia)/.test(n) && !/(mais falta)/.test(n)) {
    return { intent: 'departments.attendanceRate', label: 'Assiduidade por departamento' };
  }

  // 14. Antiguidade por departamento
  if (mentionsDept && /(antiguidade|tempo de casa|mais antig)/.test(n)) {
    return { intent: 'departments.tenure', label: 'Antiguidade por departamento' };
  }

  // 15. Admissões recentes por departamento
  if (mentionsDept && /(admiss|entrou|entraram|contratac|novo|recent)/.test(n)) {
    return { intent: 'departments.recentHires', label: 'Admissões recentes por departamento' };
  }

  // 16. Portal por departamento
  if (mentionsDept && /(portal|acesso|conta)/.test(n)) {
    return { intent: 'departments.portalAdoption', label: 'Adesão ao portal por departamento' };
  }

  // 17. Qualidade documental / completude por departamento
  if (mentionsDept && /(documento|completude|qualidade|incomplet|rent)/.test(n)) {
    return { intent: 'departments.dataQuality', label: 'Documentação por departamento' };
  }

  // 18. Distribuição de género por departamento
  if (mentionsDept && /(genero|sexo|homens|mulheres|masculin|feminin)/.test(n)) {
    return { intent: 'departments.genderBreakdown', label: 'Género por departamento' };
  }

  // 19. Ficha executiva de um departamento específico
  if (
    matchedDept &&
    (mentionsDept || /(detalhe|resumo|ficha|panorama|dados de|sobre)/.test(n)) &&
    !/^(mostra|lista)\s+(os|as)\s+(funcionarios|colaboradores)\s+de\b/.test(n)
  ) {
    return { intent: 'departments.detail', label: `Resumo de ${matchedDept.name}` };
  }

  // 20. Resumo executivo dos departamentos
  if (mentionsDept && /(resumo|panorama|estatistic|estrutura|visao geral)/.test(n) && !/(com mais faltas|ferias)/.test(n)) {
    return { intent: 'departments.summary', label: 'Resumo dos departamentos' };
  }

  return null;
}

export function runDepartmentsQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !DEPARTMENT_INTENTS.has(c.intent)) return null;

  if (c.intent === 'departments.attendanceRate' && !canView(data.permissions, 'attendance')) {
    return denied('Frequência', c.intent);
  }
  if (!canView(data.permissions, 'departments')) {
    return denied('Departamentos', c.intent);
  }

  const needsPayroll =
    c.intent === 'departments.budgetStatus' ||
    c.intent === 'departments.overBudget' ||
    c.intent === 'departments.avgSalary' ||
    c.intent === 'departments.costPerEmployee';
  const canPayroll = canView(data.permissions, 'payroll');
  if (needsPayroll && !canPayroll) {
    return denied('Folha de Pagamento', c.intent);
  }

  const today = isoToday();
  const depts = data.departments ?? [];
  const rolesList = data.roles ?? [];
  const active = (data.employees ?? []).filter((e) => e.status === 'Ativo');
  const empsIn = (name: string) => active.filter((e) => norm(e.department || '') === norm(name));
  const fixedCostOf = (list: Employee[]) =>
    list.reduce((s, e) => s + (e.salary || 0) + employeeAllowancesTotal(e), 0);

  const followUps = [
    'Resumo dos departamentos',
    'Como está o orçamento por departamento?',
  ];

  if (c.intent === 'departments.summary') {
    const activeDepts = depts.filter((d) => d.status === 'Ativo');
    const noMgr = depts.filter((d) => !d.manager?.trim()).length;
    const totalBudget = depts.reduce((s, d) => s + (d.budget || 0), 0);
    const totalCost = fixedCostOf(active);

    const metrics: AssistantMetric[] = [
      { label: 'Departamentos', value: String(depts.length) },
      { label: 'Ativos', value: String(activeDepts.length) },
      { label: 'Sem gestor', value: String(noMgr) },
      ...(canPayroll
        ? [
            { label: 'Orçamento total', value: formatMoney(totalBudget) },
            { label: 'Custo fixo', value: formatMoney(totalCost) },
          ]
        : []),
    ];

    const rows: Record<string, AssistantCell>[] = depts.map((d) => {
      const list = empsIn(d.name);
      const cell: Record<string, AssistantCell> = {
        dept: { text: d.name, sub: d.manager || 'Sem responsável' },
        status: { text: d.status, badgeTone: d.status === 'Ativo' ? 'success' : 'neutral' },
        people: { text: String(list.length) },
      };
      if (canPayroll) cell.budget = { text: d.budget ? formatMoney(d.budget) : '—' };
      return cell;
    });

    return {
      intent: c.intent,
      source: 'Departamentos · resumo geral',
      sourceModule: 'Departamentos',
      lead: canPayroll
        ? `Existem **${depts.length} departamento(s)** (${activeDepts.length} ativos, ${noMgr} sem responsável). Orçamento global: **${formatMoney(totalBudget)}** vs custo fixo atual: **${formatMoney(totalCost)}**.`
        : `Existem **${depts.length} departamento(s)** (${activeDepts.length} ativos e ${noMgr} sem responsável definido).`,
      metrics,
      table: {
        title: 'Estrutura de departamentos',
        subtitle: `${depts.length} departamento(s)`,
        filename: 'departamentos-resumo',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'status', label: 'Estado' },
          { key: 'people', label: 'Ativos', num: true },
          ...(canPayroll ? [{ key: 'budget', label: 'Orçamento', num: true }] : []),
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.budgetStatus' || c.intent === 'departments.overBudget') {
    const items = depts
      .map((d) => {
        const cost = fixedCostOf(empsIn(d.name));
        const budget = d.budget || 0;
        const diff = budget - cost;
        const pct = budget > 0 ? Math.round((cost / budget) * 100) : null;
        return { d, cost, budget, diff, pct };
      })
      .filter((x) => (c.intent === 'departments.overBudget' ? x.budget > 0 && x.cost > x.budget : true))
      .sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1));

    const overCount = depts.filter((d) => d.budget > 0 && fixedCostOf(empsIn(d.name)) > d.budget).length;
    const rows: Record<string, AssistantCell>[] = items.map((x) => ({
      dept: { text: x.d.name, sub: `${empsIn(x.d.name).length} ativo(s)` },
      budget: { text: x.budget > 0 ? formatMoney(x.budget) : 'Por definir' },
      cost: { text: formatMoney(x.cost), csv: String(x.cost) },
      exec: {
        text: x.pct !== null ? `${x.pct}%` : '—',
        badgeTone: x.pct === null ? 'neutral' : x.pct > 100 ? 'danger' : x.pct >= 85 ? 'warning' : 'success',
      },
    }));

    return {
      intent: c.intent,
      source: 'Departamentos + Folha · orçamento',
      sourceModule: 'Folha de Pagamento',
      lead:
        c.intent === 'departments.overBudget'
          ? items.length === 0
            ? 'Nenhum departamento está acima do orçamento definido.'
            : `Atenção: **${items.length} departamento(s)** estão acima do orçamento mensal definido.`
          : `Execução orçamental de **${depts.length} departamento(s)**: **${overCount}** acima do orçamento.`,
      metrics: [
        { label: 'Acima do orçamento', value: String(overCount) },
        { label: 'Sem orçamento', value: String(depts.filter((d) => !d.budget || d.budget <= 0).length) },
      ],
      table: rows.length
        ? {
            title: 'Orçamento vs custo fixo mensal',
            subtitle: 'Salário base + subsídios/bónus fixos da ficha',
            filename: 'departamentos-orcamento',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'budget', label: 'Orçamento', num: true },
              { key: 'cost', label: 'Custo fixo', num: true },
              { key: 'exec', label: 'Execução', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'departments.noBudget') {
    const missing = depts.filter((d) => !d.budget || d.budget <= 0);
    const rows: Record<string, AssistantCell>[] = missing.map((d) => ({
      dept: { text: d.name, sub: d.manager || 'Sem responsável' },
      people: { text: String(empsIn(d.name).length) },
      status: { text: 'Sem orçamento', badgeTone: 'warning' },
    }));

    return {
      intent: c.intent,
      source: 'Departamentos · orçamento',
      sourceModule: 'Departamentos',
      lead: missing.length
        ? `Existem **${missing.length} de ${depts.length} departamento(s)** sem orçamento mensal definido.`
        : 'Todos os departamentos têm orçamento mensal configurado.',
      table: rows.length
        ? {
            title: 'Departamentos sem orçamento',
            subtitle: `${rows.length} registo(s)`,
            filename: 'departamentos-sem-orcamento',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'people', label: 'Ativos', num: true },
              { key: 'status', label: 'Estado' },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'departments.inactive') {
    const inactive = depts.filter((d) => d.status === 'Inativo');
    const rows: Record<string, AssistantCell>[] = inactive.map((d) => {
      const count = empsIn(d.name).length;
      return {
        dept: { text: d.name },
        status: { text: d.status, badgeTone: 'neutral' },
        people: { text: String(count), badgeTone: count > 0 ? 'danger' : 'success' },
      };
    });

    return {
      intent: c.intent,
      source: 'Departamentos · estado',
      sourceModule: 'Departamentos',
      lead: inactive.length
        ? `Existem **${inactive.length} departamento(s) inativo(s)** no cadastro.`
        : 'Todos os departamentos estão **ativos**.',
      table: rows.length
        ? {
            title: 'Departamentos inativos',
            subtitle: `${rows.length} registo(s)`,
            filename: 'departamentos-inativos',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'status', label: 'Estado' },
              { key: 'people', label: 'Ativos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'departments.noDescription') {
    const missing = depts.filter((d) => !d.description?.trim());
    const rows: Record<string, AssistantCell>[] = missing.map((d) => ({
      dept: { text: d.name, sub: d.manager || 'Sem responsável' },
      people: { text: String(empsIn(d.name).length) },
    }));

    return {
      intent: c.intent,
      source: 'Departamentos · descrições',
      sourceModule: 'Departamentos',
      lead: missing.length
        ? `Existem **${missing.length} de ${depts.length} departamento(s)** sem descrição preenchida.`
        : 'Todos os departamentos têm descrição preenchida.',
      table: rows.length
        ? {
            title: 'Departamentos sem descrição',
            subtitle: `${rows.length} registo(s)`,
            filename: 'departamentos-sem-descricao',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'people', label: 'Ativos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'departments.rolesBreakdown') {
    const rows: Record<string, AssistantCell>[] = depts.map((d) => {
      const roleList = rolesList.filter((r) => norm(r.department || '') === norm(d.name));
      return {
        dept: { text: d.name },
        count: { text: String(roleList.length), badgeTone: roleList.length === 0 ? 'warning' : undefined },
        roles: { text: roleList.map((r) => r.name).join(', ') || 'Nenhum cargo' },
      };
    });

    return {
      intent: c.intent,
      source: 'Departamentos · cargos',
      sourceModule: 'Departamentos',
      lead: `Mapa dos **${rolesList.length} cargo(s)** distribuídos pelos **${depts.length} departamento(s)**.`,
      table: {
        title: 'Cargos por departamento',
        subtitle: `${depts.length} departamento(s)`,
        filename: 'departamentos-cargos',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'count', label: 'Cargos', num: true },
          { key: 'roles', label: 'Cargos associados' },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.managersList') {
    const mgrCounts = new Map<string, number>();
    for (const d of depts) {
      const m = d.manager?.trim();
      if (m) mgrCounts.set(m, (mgrCounts.get(m) ?? 0) + 1);
    }
    const shared = [...mgrCounts.entries()].filter(([, n]) => n > 1);
    const rows: Record<string, AssistantCell>[] = depts.map((d) => ({
      dept: { text: d.name },
      manager: {
        text: d.manager?.trim() || 'Sem responsável',
        badgeTone: !d.manager?.trim() ? 'warning' : (mgrCounts.get(d.manager.trim()) ?? 0) > 1 ? 'info' : 'success',
      },
      people: { text: String(empsIn(d.name).length) },
    }));

    return {
      intent: c.intent,
      source: 'Departamentos · liderança',
      sourceModule: 'Departamentos',
      lead: `Existem **${mgrCounts.size} responsável(eis)** atribuídos em **${depts.length} departamento(s)**${shared.length ? ` (${shared.map(([m, n]) => `${m}: ${n}`).join(', ')})` : ''}.`,
      table: {
        title: 'Responsáveis por departamento',
        subtitle: `${depts.length} departamento(s)`,
        filename: 'departamentos-responsaveis',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'manager', label: 'Responsável' },
          { key: 'people', label: 'Ativos', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.contractMix') {
    const rows: Record<string, AssistantCell>[] = depts.map((d) => {
      const list = empsIn(d.name);
      return {
        dept: { text: d.name, sub: `${list.length} ativo(s)` },
        ef: { text: String(list.filter((e) => e.contract === 'Efetivo').length) },
        ct: { text: String(list.filter((e) => e.contract === 'Contrato').length) },
        es: { text: String(list.filter((e) => e.contract === 'Estágio').length) },
      };
    });

    return {
      intent: c.intent,
      source: 'Departamentos · vínculos',
      sourceModule: 'Departamentos',
      lead: `Distribuição contratual (Efetivo, Contrato, Estágio) em cada departamento.`,
      table: {
        title: 'Vínculos por departamento',
        subtitle: 'Colaboradores ativos',
        filename: 'departamentos-vinculos',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'ef', label: 'Efetivo', num: true },
          { key: 'ct', label: 'Contrato', num: true },
          { key: 'es', label: 'Estágio', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.attendanceRate') {
    const period = c.period;
    const empDept = new Map(data.employees.map((e) => [e.id, e.department || 'Sem departamento']));
    const map = new Map<string, { present: number; late: number; absent: number; total: number }>();
    for (const rec of data.attendance) {
      if (!rec.date.startsWith(period)) continue;
      const d = empDept.get(rec.employeeId) || 'Sem departamento';
      const cur = map.get(d) ?? { present: 0, late: 0, absent: 0, total: 0 };
      cur.total += 1;
      if (rec.status === 'Presente') cur.present += 1;
      else if (rec.status === 'Atraso') cur.late += 1;
      else if (rec.status === 'Ausente') cur.absent += 1;
      map.set(d, cur);
    }
    const rows: Record<string, AssistantCell>[] = [...map.entries()]
      .map(([d, st]) => {
        const rate = st.total ? Math.round(((st.present + st.late) / st.total) * 100) : 0;
        return { d, st, rate };
      })
      .sort((a, b) => a.rate - b.rate)
      .map(({ d, st, rate }) => ({
        dept: { text: d },
        rate: { text: `${rate}%`, badgeTone: rate >= 95 ? 'success' : rate >= 85 ? 'warning' : 'danger' },
        absent: { text: String(st.absent) },
        late: { text: String(st.late) },
      }));

    return {
      intent: c.intent,
      source: 'Departamentos + Frequência',
      sourceModule: 'Frequência',
      lead: rows.length
        ? `Taxa de assiduidade em **${c.periodLabel}** apurada para **${rows.length} departamento(s)**.`
        : `Não existem registos de frequência em **${c.periodLabel}**.`,
      table: rows.length
        ? {
            title: `Assiduidade por departamento · ${c.periodLabel}`,
            subtitle: 'Ordenado da menor para a maior assiduidade',
            filename: 'departamentos-assiduidade',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'rate', label: 'Assiduidade', num: true },
              { key: 'absent', label: 'Faltas', num: true },
              { key: 'late', label: 'Atrasos', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'departments.avgSalary' || c.intent === 'departments.costPerEmployee') {
    const isTotalPerEmp = c.intent === 'departments.costPerEmployee';
    const ranked = depts
      .map((d) => {
        const list = empsIn(d.name);
        const total = isTotalPerEmp
          ? fixedCostOf(list)
          : list.reduce((s, e) => s + (e.salary || 0), 0);
        const avg = list.length ? total / list.length : 0;
        return { d, count: list.length, avg, total };
      })
      .sort((a, b) => b.avg - a.avg);

    const rows: Record<string, AssistantCell>[] = ranked.map((x) => ({
      dept: { text: x.d.name },
      count: { text: String(x.count) },
      avg: { text: formatMoney(x.avg), csv: String(Math.round(x.avg)) },
      total: { text: formatMoney(x.total), csv: String(x.total) },
    }));

    return {
      intent: c.intent,
      source: 'Departamentos + Folha',
      sourceModule: 'Folha de Pagamento',
      lead: ranked.length
        ? isTotalPerEmp
          ? `Maior custo fixo médio por colaborador: **${ranked[0].d.name}** (${formatMoney(ranked[0].avg)}/mês).`
          : `Maior salário base médio: **${ranked[0].d.name}** (${formatMoney(ranked[0].avg)}/mês).`
        : 'Sem departamentos registados.',
      table: {
        title: isTotalPerEmp ? 'Custo médio por colaborador' : 'Salário base médio por departamento',
        subtitle: 'Colaboradores ativos',
        filename: isTotalPerEmp ? 'departamentos-custo-pessoa' : 'departamentos-salario-medio',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'avg', label: isTotalPerEmp ? 'Custo / pessoa' : 'Média base', num: true },
          { key: 'total', label: 'Total', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.tenure') {
    const rows: Record<string, AssistantCell>[] = depts
      .map((d) => {
        const list = empsIn(d.name).filter((e) => Boolean(e.joinDate));
        const avgMonths = list.length
          ? Math.round(list.reduce((s, e) => s + Math.max(0, daysBetween(e.joinDate, today)), 0) / list.length / 30.4375)
          : 0;
        return { d, count: list.length, avgMonths };
      })
      .sort((a, b) => b.avgMonths - a.avgMonths)
      .map((x) => ({
        dept: { text: x.d.name },
        count: { text: String(x.count) },
        tenure: {
          text: x.count === 0 ? '—' : x.avgMonths >= 12 ? `${Math.floor(x.avgMonths / 12)} ano(s) e ${x.avgMonths % 12} m.` : `${x.avgMonths} mês(es)`,
        },
      }));

    return {
      intent: c.intent,
      source: 'Departamentos · antiguidade',
      sourceModule: 'Departamentos',
      lead: `Antiguidade média dos colaboradores ativos em cada departamento.`,
      table: {
        title: 'Antiguidade média por departamento',
        subtitle: `${depts.length} departamento(s)`,
        filename: 'departamentos-antiguidade',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'tenure', label: 'Antiguidade média', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.recentHires') {
    const cutoff = addDaysIso(today, -90);
    const rows: Record<string, AssistantCell>[] = depts
      .map((d) => {
        const list = empsIn(d.name);
        const recent = list.filter((e) => e.joinDate && e.joinDate >= cutoff).length;
        return { d, recent, total: list.length };
      })
      .sort((a, b) => b.recent - a.recent)
      .map((x) => ({
        dept: { text: x.d.name },
        recent: { text: String(x.recent), badgeTone: x.recent > 0 ? 'success' : 'neutral' },
        total: { text: String(x.total) },
      }));
    const totalRecent = active.filter((e) => e.joinDate && e.joinDate >= cutoff).length;

    return {
      intent: c.intent,
      source: 'Departamentos · admissões (90 dias)',
      sourceModule: 'Departamentos',
      lead: `Nos últimos 90 dias entraram **${totalRecent} colaborador(es)** distribuídos pelos departamentos.`,
      table: {
        title: 'Admissões recentes por departamento (90 dias)',
        subtitle: `${depts.length} departamento(s)`,
        filename: 'departamentos-admissoes-90d',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'recent', label: 'Entradas 90d', num: true },
          { key: 'total', label: 'Total ativos', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.expiringContracts') {
    const limit30 = addDaysIso(today, 30);
    const rows: Record<string, AssistantCell>[] = depts
      .map((d) => {
        const list = empsIn(d.name);
        const expired = list.filter((e) => e.contractEndDate && e.contractEndDate < today).length;
        const soon = list.filter((e) => e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limit30).length;
        return { d, expired, soon };
      })
      .filter((x) => x.expired > 0 || x.soon > 0)
      .sort((a, b) => b.expired + b.soon - (a.expired + a.soon))
      .map((x) => ({
        dept: { text: x.d.name },
        expired: { text: String(x.expired), badgeTone: x.expired ? 'danger' : 'neutral' },
        soon: { text: String(x.soon), badgeTone: x.soon ? 'warning' : 'neutral' },
      }));

    return {
      intent: c.intent,
      source: 'Departamentos · contratos',
      sourceModule: 'Departamentos',
      lead: rows.length
        ? `Existem **${rows.length} departamento(s)** com contratos vencidos ou a terminar nos próximos 30 dias.`
        : 'Não há contratos vencidos nem a terminar nos próximos 30 dias em nenhum departamento.',
      table: rows.length
        ? {
            title: 'Contratos em alerta por departamento',
            subtitle: 'Janela de 30 dias',
            filename: 'departamentos-contratos',
            columns: [
              { key: 'dept', label: 'Departamento', strong: true },
              { key: 'expired', label: 'Vencidos', num: true },
              { key: 'soon', label: 'Próx. 30d', num: true },
            ],
            rows,
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'departments.portalAdoption') {
    const rows: Record<string, AssistantCell>[] = depts
      .map((d) => {
        const list = empsIn(d.name);
        const on = list.filter((e) => Boolean(e.accountUserId?.trim())).length;
        const pct = list.length ? Math.round((on / list.length) * 100) : 0;
        return { d, total: list.length, on, pct };
      })
      .sort((a, b) => a.pct - b.pct)
      .map((x) => ({
        dept: { text: x.d.name },
        on: { text: `${x.on}/${x.total}` },
        pct: {
          text: x.total ? `${x.pct}%` : '—',
          badgeTone: !x.total ? 'neutral' : x.pct >= 80 ? 'success' : 'warning',
        },
      }));

    return {
      intent: c.intent,
      source: 'Departamentos · portal',
      sourceModule: 'Departamentos',
      lead: `Taxa de adesão ao portal por departamento (**${active.filter((e) => e.accountUserId).length} de ${active.length}** ativos).`,
      table: {
        title: 'Acesso ao portal por departamento',
        subtitle: 'Ordenado da menor para a maior adesão',
        filename: 'departamentos-portal',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'on', label: 'Com acesso', num: true },
          { key: 'pct', label: 'Adesão', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.dataQuality') {
    const rows: Record<string, AssistantCell>[] = depts
      .map((d) => {
        const list = empsIn(d.name);
        const missing = list.filter(missingCoreDoc).length;
        const pct = list.length ? Math.round(((list.length - missing) / list.length) * 100) : 100;
        return { d, total: list.length, missing, pct };
      })
      .sort((a, b) => a.pct - b.pct)
      .map((x) => ({
        dept: { text: x.d.name },
        pct: { text: `${x.pct}%`, badgeTone: x.pct >= 90 ? 'success' : x.pct >= 70 ? 'warning' : 'danger' },
        missing: { text: `${x.missing}/${x.total}` },
      }));

    return {
      intent: c.intent,
      source: 'Departamentos · qualidade documental',
      sourceModule: 'Departamentos',
      lead: `Percentagem de colaboradores com BI, NIF, NISS e IBAN completos por departamento.`,
      table: {
        title: 'Documentação completa por departamento',
        subtitle: 'Ordenado do menor para o maior índice',
        filename: 'departamentos-documentacao',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'pct', label: 'Completude', num: true },
          { key: 'missing', label: 'Com falhas', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.genderBreakdown') {
    const rows: Record<string, AssistantCell>[] = depts.map((d) => {
      const list = empsIn(d.name);
      return {
        dept: { text: d.name },
        fem: { text: String(list.filter((e) => e.gender === 'Feminino').length) },
        masc: { text: String(list.filter((e) => e.gender === 'Masculino').length) },
        other: { text: String(list.filter((e) => !e.gender || e.gender === 'Outro').length) },
      };
    });

    return {
      intent: c.intent,
      source: 'Departamentos · género',
      sourceModule: 'Departamentos',
      lead: `Distribuição de género dos colaboradores ativos em cada departamento.`,
      table: {
        title: 'Género por departamento',
        subtitle: `${depts.length} departamento(s)`,
        filename: 'departamentos-genero',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'fem', label: 'Feminino', num: true },
          { key: 'masc', label: 'Masculino', num: true },
          { key: 'other', label: 'Outro / N/I', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'departments.detail') {
    const dept = findDeptInQuery(norm(c.label || ''), depts) ?? depts[0];
    if (!dept) {
      return {
        intent: c.intent,
        source: 'Departamentos · detalhe',
        sourceModule: 'Departamentos',
        lead: 'Não encontrei o departamento indicado.',
        followUps,
      };
    }
    const list = empsIn(dept.name);
    const deptRoles = rolesList.filter((r) => norm(r.department || '') === norm(dept.name));
    const pendingLeave = data.leaveRequests.filter(
      (r) => r.status === 'Pendente' && norm(r.department || '') === norm(dept.name),
    ).length;
    const cost = fixedCostOf(list);

    return {
      intent: c.intent,
      source: 'Departamentos · detalhe',
      sourceModule: 'Departamentos',
      lead: canPayroll
        ? `O departamento **${dept.name}** (responsável: **${dept.manager || 'não definido'}**) tem **${list.length} ativo(s)**, **${deptRoles.length} cargo(s)**, **${pendingLeave} pedido(s) de férias pendente(s)** e custo fixo mensal de **${formatMoney(cost)}**.`
        : `O departamento **${dept.name}** (responsável: **${dept.manager || 'não definido'}**) tem **${list.length} ativo(s)**, **${deptRoles.length} cargo(s)** e **${pendingLeave} pedido(s) de férias pendente(s)**.`,
      table: {
        title: `Ficha de ${dept.name}`,
        subtitle: dept.status,
        filename: `departamento-${dept.id}`,
        columns: [
          { key: 'field', label: 'Indicador', strong: true },
          { key: 'value', label: 'Valor' },
        ],
        rows: [
          { field: { text: 'Responsável' }, value: { text: dept.manager || 'Não definido' } },
          { field: { text: 'Colaboradores ativos' }, value: { text: String(list.length) } },
          { field: { text: 'Cargos' }, value: { text: String(deptRoles.length) } },
          { field: { text: 'Férias pendentes' }, value: { text: String(pendingLeave) } },
          { field: { text: 'Descrição' }, value: { text: dept.description || 'Sem descrição' } },
          ...(canPayroll
            ? [
                { field: { text: 'Orçamento' }, value: { text: dept.budget ? formatMoney(dept.budget) : 'Por definir' } },
                { field: { text: 'Custo fixo mensal' }, value: { text: formatMoney(cost) } },
              ]
            : []),
        ],
      },
      followUps,
    };
  }

  // departments.unregistered
  const known = new Set(depts.map((d) => norm(d.name)));
  const orphanEmps = active.filter((e) => !e.department?.trim() || !known.has(norm(e.department)));
  const orphanRoles = rolesList.filter((r) => !r.department?.trim() || !known.has(norm(r.department)));
  const rows: Record<string, AssistantCell>[] = [
    ...orphanEmps.map((e) => ({
      type: { text: 'Colaborador', badgeTone: 'warning' as const },
      name: { text: e.name },
      dept: { text: e.department || 'Sem departamento' },
    })),
    ...orphanRoles.map((r) => ({
      type: { text: 'Cargo', badgeTone: 'info' as const },
      name: { text: r.name },
      dept: { text: r.department || 'Sem departamento' },
    })),
  ];

  return {
    intent: c.intent,
    source: 'Departamentos · integridade cadastral',
    sourceModule: 'Departamentos',
    lead:
      rows.length === 0
        ? 'Todos os colaboradores e cargos apontam para departamentos registados.'
        : `Encontrei **${orphanEmps.length} colaborador(es)** e **${orphanRoles.length} cargo(s)** com departamento ausente ou fora do cadastro.`,
    table: rows.length
      ? {
          title: 'Registos com departamento não cadastrado',
          subtitle: `${rows.length} ocorrência(s)`,
          filename: 'departamentos-nao-registados',
          columns: [
            { key: 'type', label: 'Tipo', strong: true },
            { key: 'name', label: 'Nome' },
            { key: 'dept', label: 'Departamento informado' },
          ],
          rows,
        }
      : undefined,
    followUps,
  };
}
