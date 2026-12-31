import {
  employeeAllowancesTotal,
  extraAllowancesTotal,
  type Employee,
} from '../../mockData';
import { formatDateShort } from '../dates';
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

const isoToday = () => new Date().toISOString().slice(0, 10);

const parseIsoUtc = (iso?: string): Date | null => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

const daysBetween = (fromIso: string, toIso: string): number => {
  const from = parseIsoUtc(fromIso);
  const to = parseIsoUtc(toIso);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
};

const fullYearsSince = (fromIso: string, refIso: string): number | null => {
  const from = parseIsoUtc(fromIso);
  const ref = parseIsoUtc(refIso);
  if (!from || !ref || from > ref) return null;
  let years = ref.getUTCFullYear() - from.getUTCFullYear();
  const m = ref.getUTCMonth() - from.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getUTCDate() < from.getUTCDate())) years -= 1;
  return years;
};

const tenureLabel = (joinDate: string, refIso: string): string => {
  const days = daysBetween(joinDate, refIso);
  if (days < 0) return 'Admissão futura';
  const months = Math.floor(days / 30.4375);
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  if (years === 0) return `${Math.max(0, months)} mês(es)`;
  if (remMonths === 0) return `${years} ano(s)`;
  return `${years} ano(s) e ${remMonths} mês(es)`;
};

const daysUntilNextAnniversary = (iso: string, refIso: string): number | null => {
  const orig = parseIsoUtc(iso);
  const ref = parseIsoUtc(refIso);
  if (!orig || !ref) return null;
  const year = ref.getUTCFullYear();
  const candidate = new Date(Date.UTC(year, orig.getUTCMonth(), orig.getUTCDate()));
  if (candidate < ref) candidate.setUTCFullYear(year + 1);
  return Math.round((candidate.getTime() - ref.getTime()) / 86_400_000);
};

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

interface CompletenessCheck {
  label: string;
  ok: boolean;
}

const evaluateCompleteness = (emp: Employee) => {
  const checks: CompletenessCheck[] = [
    { label: 'NIF', ok: Boolean(emp.nif?.trim()) },
    { label: 'NISS', ok: Boolean(emp.niss?.trim()) },
    { label: 'IBAN', ok: Boolean(emp.iban?.trim()) },
    { label: 'Documento (BI/Pass.)', ok: Boolean(emp.documentNumber?.trim()) },
    { label: 'Validade do doc.', ok: Boolean(emp.documentExpiresAt?.trim()) },
    { label: 'Data de nascimento', ok: Boolean(emp.birthDate?.trim()) },
    { label: 'Escolaridade', ok: Boolean(emp.educationLevel?.trim()) },
    { label: 'Categoria prof.', ok: Boolean(emp.professionalCategory?.trim()) },
    { label: 'Centro de trabalho', ok: Boolean(emp.workCenter?.trim()) },
    {
      label: 'Contacto emergência',
      ok: Boolean(emp.emergencyContactPhone?.trim() && emp.emergencyContactRelation?.trim()),
    },
  ];
  const filled = checks.filter((c) => c.ok).length;
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  const pct = Math.round((filled / checks.length) * 100);
  return { filled, total: checks.length, pct, missing };
};

const isAngolanNationality = (nat?: string) => {
  const norm = (nat ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim();
  return norm === 'angolana' || norm === 'angolano' || norm === 'angola';
};

export function classifyEmployeesIntent(
  n: string,
  hasEmployee: boolean,
): { intent: AssistantIntent; label: string } | null {
  // Evita colisões com auditoria, aniversários de calendário, cargos e departamentos.
  const isAudit = /\b(auditoria|alterac|edit|elimin|apag|mexeu|historico|atividade)\b/.test(n);
  if (isAudit) return null;

  // 1. Contratos já vencidos (distinto de employees.expiringContracts que olha para próximos 30 dias)
  if (
    /(contrat)/.test(n) &&
    /(vencid|expirad|caducad|passad|terminou|ja termin)/.test(n) &&
    !/(departamento|cargo)/.test(n)
  ) {
    return { intent: 'employees.expiredContracts', label: 'Contratos vencidos' };
  }

  // 2. Documentos de identificação (BI/Passaporte/Cartão de Residente) a caducar / caducados
  if (
    /(bi|bilhete|passaporte|cartao de residente|documento)/.test(n) &&
    /(caduc|expir|validad|venc)/.test(n) &&
    !/(visao geral|panorama geral)/.test(n)
  ) {
    return { intent: 'employees.expiringIdDocs', label: 'Validade de documentos de identificação' };
  }

  // 3. Antiguidade / mais antigos / aniversário de empresa
  if (
    /(antiguidade|mais antig|tempo de casa|mais tempo|aniversario de empresa|aniversarios de empresa)/.test(n) &&
    !/\b(por cargo|por departamento|cada departamento|cada cargo)\b/.test(n)
  ) {
    return { intent: 'employees.tenure', label: 'Antiguidade da equipa' };
  }

  // 4. Completude cadastral / RENT das fichas de funcionários
  if (
    /(completude|rent|preenchiment|qualidade das fichas|fichas incompletas|dados cadastrais)/.test(n) &&
    !/(visao geral|nosso|nossos dados|sistema|rh|por departamento|por cargo|cada departamento|cada cargo)/.test(n)
  ) {
    return { intent: 'employees.dataCompleteness', label: 'Completude das fichas' };
  }

  // 5. Contacto de emergência em falta
  if (/(emergencia)/.test(n) && /(sem|falta|nao tem|ausent|por preencher|pendente|quem|lista|mostra)/.test(n)) {
    return { intent: 'employees.emergencyMissing', label: 'Contactos de emergência em falta' };
  }

  // 6. Sem fotografia de perfil
  if (/(foto|fotografia|avatar|imagem de perfil)/.test(n) && /(sem|falta|nao tem|ausent|quem|lista|mostra)/.test(n)) {
    return { intent: 'employees.noPhoto', label: 'Colaboradores sem fotografia' };
  }

  // 7. Anomalias / duplicados / carga horária
  if (
    /(duplicad|anomalia|inconsistenc|carga horaria|horas semanais|horas diarias|44\s*h|fora do padrao)/.test(n) &&
    !/(cargo|cargos|departamento|departamentos)/.test(n)
  ) {
    return { intent: 'employees.workloadAnomalies', label: 'Anomalias e duplicados nas fichas' };
  }

  // 8. Portal do colaborador: adesão / quem tem ou não conta (distinto de settings.portal sobre módulos visíveis)
  if (
    /(portal)/.test(n) &&
    !/(modulo|visive|configur|definic|por cargo|por departamento|cada cargo|cada departamento)/.test(n) &&
    /(acesso|conta|ativ|nao tem|sem acesso|adesao|quem|colaborador|funcionario|equipa)/.test(n)
  ) {
    return { intent: 'employees.portalStatus', label: 'Acesso ao portal do colaborador' };
  }

  // 9. Subsídios e bónus na ficha do colaborador
  if (
    /(subsidio|bonus|extras?)/.test(n) &&
    /(ficha|funcionario|colaborador|equipa|quem|lista|mostra|fixo|total)/.test(n)
  ) {
    return { intent: 'employees.allowancesBreakdown', label: 'Subsídios e bónus na ficha' };
  }

  // 10. Maiores/menores salários e faixa salarial da equipa (distinto de roles.salaryStats e departments.cost)
  if (
    /(maior salario|maiores salarios|menor salario|menores salarios|mais bem pago|menos bem pago|faixa salarial|top salari|ranking salari)/.test(n) &&
    !/(cargo|departamento)/.test(n)
  ) {
    return { intent: 'employees.salaryTop', label: 'Faixa e maiores salários' };
  }

  // 11. Género
  if (
    /(genero|sexo|homens|mulheres|masculin|feminin)/.test(n) &&
    !/(visao geral|por departamento|por cargo|cada departamento|cada cargo)/.test(n)
  ) {
    return { intent: 'employees.genderBreakdown', label: 'Distribuição por género' };
  }

  // 12. Escolaridade / habilitações
  if (/(escolaridade|habilitac|formacao academica|licenciatur|mestrad|doutorament|ensino medio)/.test(n)) {
    return { intent: 'employees.educationBreakdown', label: 'Escolaridade da equipa' };
  }

  // 13. Perfil etário / idade média (distinto de events.birthdays e de "antiguidade")
  if (/(\bidade\b|\betario\b|\betaria\b|mais jovem|mais novo|mais velho|mais senior|faixa etaria)/.test(n)) {
    return { intent: 'employees.ageProfile', label: 'Perfil etário da equipa' };
  }

  // 14. Nacionalidade / estrangeiros
  if (/(nacionalidade|estrangeir|expatriad|angolan)/.test(n)) {
    return { intent: 'employees.nationalityBreakdown', label: 'Distribuição por nacionalidade' };
  }

  // 15. Centros de trabalho
  if (/(centro de trabalho|centros de trabalho|unidade|local de trabalho|filial|delegacao)/.test(n)) {
    return { intent: 'employees.byWorkCenter', label: 'Colaboradores por centro de trabalho' };
  }

  // 16. Distribuição por tipo de contrato (distinto de expirar/vencidos)
  if (
    /(efetiv|estagi|tipo de contrato|tipos de contrato|por contrato|vinculo)/.test(n) &&
    !/(termin|venc|expir|caduc|por departamento|por cargo|cada departamento|cada cargo)/.test(n)
  ) {
    return { intent: 'employees.byContract', label: 'Distribuição por contrato' };
  }

  // 17. Inativos / suspensos / licença / cessados
  if (
    /(inativ|suspens|cessad|desligad|afastad)/.test(n) &&
    !/(cargo|departamento|visao geral)/.test(n)
  ) {
    return { intent: 'employees.inactive', label: 'Colaboradores inativos e situações' };
  }

  // 18. Contactos (email / telefone) individual ou em falta
  if (/(contacto|contato|telefone|telemovel|email|e-mail|numero de telefone)/.test(n) && !/(emergencia|empresa)/.test(n)) {
    return { intent: 'employees.contacts', label: 'Contactos dos colaboradores' };
  }

  // 19. Ficha individual completa de um colaborador
  if (
    hasEmployee &&
    /(ficha|perfil|dados d[aoe]|informac|detalhe|sobre|quem e|resume|resumo)/.test(n) &&
    !/(trabalhou|dias|assiduidade|frequencia|faltou|faltas|horas|atraso|presenca|feria|licenca|recibo|salario|folha)/.test(n)
  ) {
    return { intent: 'employees.profile', label: 'Ficha do colaborador' };
  }

  // 20. Resumo executivo dos funcionários
  if (
    /(resumo|panorama|estatistic|radiografia)/.test(n) &&
    /(funcionario|colaborador|equipa|quadro|pessoal|efetivo)/.test(n) &&
    !/(departamento|cargo|assiduidade|frequencia|feria|folha|aprovac|visao geral)/.test(n)
  ) {
    return { intent: 'employees.summary', label: 'Resumo dos funcionários' };
  }

  return null;
}

const EMPLOYEE_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'employees.summary',
  'employees.inactive',
  'employees.byContract',
  'employees.byWorkCenter',
  'employees.profile',
  'employees.contacts',
  'employees.emergencyMissing',
  'employees.noPhoto',
  'employees.expiredContracts',
  'employees.tenure',
  'employees.expiringIdDocs',
  'employees.dataCompleteness',
  'employees.genderBreakdown',
  'employees.educationBreakdown',
  'employees.ageProfile',
  'employees.nationalityBreakdown',
  'employees.salaryTop',
  'employees.allowancesBreakdown',
  'employees.portalStatus',
  'employees.workloadAnomalies',
]);

const FOLLOW_UPS_BASE = [
  'Resumo dos funcionários',
  'Qual é a completude das fichas de funcionários?',
  'Quem são os funcionários mais antigos?',
  'Quantos colaboradores são efetivos, contrato ou estágio?',
];

export function runEmployeesQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !EMPLOYEE_INTENTS.has(c.intent)) return null;

  if (!canView(data.permissions, 'employees')) {
    return denied('Funcionários', c.intent);
  }

  const canPayroll = canView(data.permissions, 'payroll');
  const today = isoToday();
  const all = data.employees;
  const active = all.filter((e) => e.status === 'Ativo');
  const sampleFirst = active[0]?.name.split(/\s+/)[0] ?? '';

  const baseFollowUps = (current: AssistantIntent): string[] => {
    const out: string[] = [];
    if (current !== 'employees.summary') out.push(FOLLOW_UPS_BASE[0]);
    if (current !== 'employees.dataCompleteness') out.push(FOLLOW_UPS_BASE[1]);
    if (current !== 'employees.tenure' && out.length < 2) out.push(FOLLOW_UPS_BASE[2]);
    if (current !== 'employees.byContract' && out.length < 2) out.push(FOLLOW_UPS_BASE[3]);
    return out.slice(0, 2);
  };

  // 1. Resumo executivo dos funcionários
  if (c.intent === 'employees.summary') {
    const inactive = all.length - active.length;
    const byContract = {
      Efetivo: active.filter((e) => e.contract === 'Efetivo').length,
      Contrato: active.filter((e) => e.contract === 'Contrato').length,
      Estágio: active.filter((e) => e.contract === 'Estágio').length,
    };
    const centers = new Set(active.map((e) => e.workCenter?.trim()).filter(Boolean));
    const completeCount = active.filter((e) => evaluateCompleteness(e).pct === 100).length;
    const completePct = active.length ? Math.round((completeCount / active.length) * 100) : 0;
    const avgSalary =
      canPayroll && active.length
        ? active.reduce((sum, e) => sum + (e.salary || 0), 0) / active.length
        : null;

    const metrics: AssistantMetric[] = [
      { label: 'Ativos', value: String(active.length)},
      { label: 'Inativos', value: String(inactive)},
      { label: 'Efetivos', value: String(byContract.Efetivo)},
      { label: 'Fichas 100%', value: `${completePct}%`},
      ...(avgSalary !== null
        ? [{ label: 'Salário médio', value: formatMoney(avgSalary)}]
        : [{ label: 'Centros', value: String(centers.size)}]),
    ];

    const deptCounts = new Map<string, number>();
    for (const emp of active) {
      const dept = emp.department?.trim() || 'Sem departamento';
      deptCounts.set(dept, (deptCounts.get(dept) ?? 0) + 1);
    }
    const rows: Record<string, AssistantCell>[] = [...deptCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([dept, count]) => ({
        dept: { text: dept },
        count: { text: String(count) },
        share: { text: `${active.length ? Math.round((count / active.length) * 100) : 0}%` },
      }));

    return {
      intent: c.intent,
      source: 'Funcionários · resumo geral',
      sourceModule: 'Funcionários',
      lead:
        avgSalary !== null
          ? `A empresa tem **${active.length} funcionário(s) ativo(s)** e **${inactive} inativo(s)** (${byContract.Efetivo} efetivos, ${byContract.Contrato} contrato, ${byContract.Estágio} estágio). Salário base médio: **${formatMoney(avgSalary)}**. Completude total das fichas: **${completePct}%**.`
          : `A empresa tem **${active.length} funcionário(s) ativo(s)** e **${inactive} inativo(s)** (${byContract.Efetivo} efetivos, ${byContract.Contrato} contrato, ${byContract.Estágio} estágio). Completude total das fichas: **${completePct}%**.`,
      metrics,
      table: {
        title: 'Distribuição por departamento',
        subtitle: `${deptCounts.size} departamento(s) · ${centers.size} centro(s) de trabalho`,
        filename: 'funcionarios-resumo',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'share', label: 'Peso', num: true },
        ],
        rows,
      },
      followUps: baseFollowUps(c.intent),
    };
  }

  // 2. Inativos, suspensos, licença ou cessados
  if (c.intent === 'employees.inactive') {
    const flagged = all.filter(
      (e) =>
        e.status === 'Inativo' ||
        (e.professionalSituation && e.professionalSituation !== 'Ativo'),
    );
    const situationTone = (s?: string): AssistantBadgeTone => {
      if (s === 'Cessado') return 'danger';
      if (s === 'Suspenso') return 'warning';
      if (s === 'Licença') return 'info';
      return 'neutral';
    };
    const countOf = (sit: string) =>
      flagged.filter((e) => (e.professionalSituation || (e.status === 'Inativo' ? 'Cessado' : 'Ativo')) === sit).length;

    const rows: Record<string, AssistantCell>[] = flagged.map((emp) => {
      const situation = emp.professionalSituation || (emp.status === 'Inativo' ? 'Inativo' : 'Ativo');
      return {
        name: { text: emp.name, sub: `${emp.employeeNumber || '—'} · ${emp.department || 'Sem dept.'}` },
        status: { text: emp.status, badgeTone: emp.status === 'Ativo' ? 'success' : 'neutral' },
        situation: { text: situation, badgeTone: situationTone(emp.professionalSituation) },
        contract: { text: emp.contract },
      };
    });

    return {
      intent: c.intent,
      source: 'Funcionários · estado e situação profissional',
      sourceModule: 'Funcionários',
      lead:
        flagged.length === 0
          ? 'Todos os colaboradores registados estão **ativos** e sem suspensões ou licenças.'
          : `Encontrei **${flagged.length} colaborador(es)** inativo(s) ou em situação especial (${countOf('Suspenso')} suspenso(s), ${countOf('Licença')} em licença, ${countOf('Cessado')} cessado(s)).`,
      metrics: [
        { label: 'Total sinalizado', value: String(flagged.length)},
        { label: 'Inativos', value: String(all.filter((e) => e.status === 'Inativo').length)},
        { label: 'Suspensos', value: String(countOf('Suspenso'))},
        { label: 'Em licença', value: String(countOf('Licença'))},
      ],
      table: rows.length
        ? {
            title: 'Colaboradores inativos ou em situação especial',
            subtitle: `${rows.length} registo(s)`,
            filename: 'funcionarios-inativos',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'status', label: 'Estado' },
              { key: 'situation', label: 'Situação prof.' },
              { key: 'contract', label: 'Vínculo' },
            ],
            rows,
          }
        : undefined,
      followUps: baseFollowUps(c.intent),
    };
  }

  // 3. Distribuição por tipo de contrato
  if (c.intent === 'employees.byContract') {
    const types: Employee['contract'][] = ['Efetivo', 'Contrato', 'Estágio'];
    const rows: Record<string, AssistantCell>[] = types.map((type) => {
      const list = active.filter((e) => e.contract === type);
      const pct = active.length ? Math.round((list.length / active.length) * 100) : 0;
      const cell: Record<string, AssistantCell> = {
        type: { text: type, badgeTone: type === 'Efetivo' ? 'success' : type === 'Contrato' ? 'info' : 'warning' },
        count: { text: String(list.length) },
        pct: { text: `${pct}%` },
      };
      if (canPayroll) {
        const mass = list.reduce((sum, e) => sum + (e.salary || 0), 0);
        cell.mass = { text: formatMoney(mass), csv: String(mass) };
      }
      return cell;
    });

    const ef = active.filter((e) => e.contract === 'Efetivo').length;
    const ct = active.filter((e) => e.contract === 'Contrato').length;
    const es = active.filter((e) => e.contract === 'Estágio').length;

    return {
      intent: c.intent,
      source: 'Funcionários · vínculos contratuais',
      sourceModule: 'Funcionários',
      lead: `Dos **${active.length} funcionário(s) ativo(s)**, **${ef}** são efetivos, **${ct}** a contrato e **${es}** em estágio.`,
      metrics: [
        { label: 'Efetivos', value: String(ef)},
        { label: 'Contrato', value: String(ct)},
        { label: 'Estágio', value: String(es)},
        { label: 'Total ativo', value: String(active.length)},
      ],
      table: {
        title: 'Distribuição por tipo de contrato',
        subtitle: canPayroll ? 'Inclui massa salarial base (AOA)' : 'Colaboradores ativos',
        filename: 'funcionarios-por-contrato',
        columns: [
          { key: 'type', label: 'Contrato', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'pct', label: 'Peso', num: true },
          ...(canPayroll ? [{ key: 'mass', label: 'Massa base', num: true }] : []),
        ],
        rows,
      },
      followUps: ['Há contratos vencidos ainda ativos?', ...baseFollowUps(c.intent)].slice(0, 2),
    };
  }

  // 4. Distribuição por centro de trabalho
  if (c.intent === 'employees.byWorkCenter') {
    const map = new Map<string, number>();
    let missing = 0;
    for (const emp of active) {
      const center = emp.workCenter?.trim();
      if (!center) {
        missing += 1;
        map.set('Sem centro definido', (map.get('Sem centro definido') ?? 0) + 1);
      } else {
        map.set(center, (map.get(center) ?? 0) + 1);
      }
    }
    const rows: Record<string, AssistantCell>[] = [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([center, count]) => ({
        center: {
          text: center,
          badgeTone: center === 'Sem centro definido' ? 'warning' : undefined,
        },
        count: { text: String(count) },
        pct: { text: `${active.length ? Math.round((count / active.length) * 100) : 0}%` },
      }));

    return {
      intent: c.intent,
      source: 'Funcionários · centros de trabalho',
      sourceModule: 'Funcionários',
      lead:
        missing > 0
          ? `Existem **${Math.max(0, map.size - 1)} centro(s) de trabalho** com colaboradores atribuídos e **${missing} funcionário(s) ativo(s)** sem centro definido.`
          : `Todos os **${active.length} funcionário(s) ativo(s)** estão alocados em **${map.size} centro(s) de trabalho**.`,
      metrics: [
        { label: 'Centros', value: String(missing > 0 ? map.size - 1 : map.size)},
        { label: 'Sem centro', value: String(missing)},
        { label: 'Ativos', value: String(active.length)},
      ],
      table: {
        title: 'Efetivo por centro de trabalho',
        subtitle: `${rows.length} grupo(s)`,
        filename: 'funcionarios-centros-trabalho',
        columns: [
          { key: 'center', label: 'Centro de trabalho', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'pct', label: 'Peso', num: true },
        ],
        rows,
      },
      followUps: baseFollowUps(c.intent),
    };
  }

  // 5. Ficha individual completa
  if (c.intent === 'employees.profile') {
    const emp = c.employee ?? active[0];
    if (!emp) {
      return {
        intent: c.intent,
        source: 'Funcionários · ficha individual',
        sourceModule: 'Funcionários',
        lead: 'Não existem colaboradores registados para apresentar ficha.',
        followUps: baseFollowUps(c.intent),
      };
    }
    const comp = evaluateCompleteness(emp);
    const allowances = employeeAllowancesTotal(emp);
    const rows: Record<string, AssistantCell>[] = [
      { field: { text: 'Número' }, value: { text: emp.employeeNumber || '—' } },
      { field: { text: 'Cargo' }, value: { text: emp.role || '—' } },
      { field: { text: 'Departamento' }, value: { text: emp.department || '—' } },
      { field: { text: 'Estado / Situação' }, value: { text: `${emp.status} · ${emp.professionalSituation || 'Ativo'}` } },
      { field: { text: 'Contrato' }, value: { text: emp.contract + (emp.contractEndDate ? ` (até ${formatDateShort(emp.contractEndDate)})` : '') } },
      { field: { text: 'Admissão' }, value: { text: emp.joinDate ? `${formatDateShort(emp.joinDate)} (${tenureLabel(emp.joinDate, today)})` : '—' } },
      { field: { text: 'E-mail' }, value: { text: emp.email || 'Em falta' } },
      { field: { text: 'Telefone' }, value: { text: emp.phone || 'Em falta' } },
      { field: { text: 'Centro de trabalho' }, value: { text: emp.workCenter || 'Em falta' } },
      { field: { text: 'Portal' }, value: { text: emp.accountUserId ? 'Conta ativada' : 'Sem acesso' } },
      ...(canPayroll
        ? [
            { field: { text: 'Salário base' }, value: { text: formatMoney(emp.salary || 0) } },
            { field: { text: 'Subsídios / bónus fixos' }, value: { text: formatMoney(allowances) } },
          ]
        : []),
    ];

    return {
      intent: c.intent,
      source: 'Funcionários · ficha individual',
      sourceModule: 'Funcionários',
      lead: canPayroll
        ? `**${emp.name}** (${emp.employeeNumber || '—'}) é **${emp.role}** em **${emp.department}**, com vínculo **${emp.contract}** e salário base de **${formatMoney(emp.salary || 0)}**. Completude da ficha: **${comp.pct}%**.`
        : `**${emp.name}** (${emp.employeeNumber || '—'}) é **${emp.role}** em **${emp.department}**, com vínculo **${emp.contract}** (${emp.status}). Completude da ficha: **${comp.pct}%**.`,
      metrics: [
        { label: 'Estado', value: emp.status},
        { label: 'Antiguidade', value: emp.joinDate ? tenureLabel(emp.joinDate, today) : '—'},
        { label: 'Completude', value: `${comp.pct}%`},
      ],
      table: {
        title: `Ficha de ${emp.name}`,
        subtitle: comp.missing.length ? `Em falta: ${comp.missing.join(', ')}` : 'Ficha RENT completa',
        filename: `ficha-${(emp.employeeNumber || emp.id).toLowerCase()}`,
        columns: [
          { key: 'field', label: 'Campo', strong: true },
          { key: 'value', label: 'Valor' },
        ],
        rows,
      },
      followUps: sampleFirst
        ? [`Qual é o contacto de ${sampleFirst}?`, 'Qual é a completude das fichas de funcionários?']
        : baseFollowUps(c.intent),
    };
  }

  // 6. Contactos (individual ou em falta)
  if (c.intent === 'employees.contacts') {
    if (c.employee) {
      const emp = c.employee;
      return {
        intent: c.intent,
        source: 'Funcionários · contactos',
        sourceModule: 'Funcionários',
        lead: `Contactos de **${emp.name}**: e-mail **${emp.email || 'em falta'}** · telefone **${emp.phone || 'em falta'}**.`,
        table: {
          title: `Contactos de ${emp.name}`,
          subtitle: emp.department || '—',
          filename: `contacto-${(emp.employeeNumber || emp.id).toLowerCase()}`,
          columns: [
            { key: 'field', label: 'Tipo', strong: true },
            { key: 'value', label: 'Contacto' },
          ],
          rows: [
            { field: { text: 'E-mail' }, value: { text: emp.email || 'Em falta', badgeTone: emp.email ? undefined : 'warning' } },
            { field: { text: 'Telefone' }, value: { text: emp.phone || 'Em falta', badgeTone: emp.phone ? undefined : 'warning' } },
            { field: { text: 'Emergência' }, value: { text: emp.emergencyContactPhone ? `${emp.emergencyContactPhone} (${emp.emergencyContactRelation || '—'})` : 'Em falta' } },
          ],
        },
        followUps: baseFollowUps(c.intent),
      };
    }

    const missing = active.filter((e) => !e.email?.trim() || !e.phone?.trim());
    const rows: Record<string, AssistantCell>[] = (missing.length ? missing : active.slice(0, 25)).map((emp) => ({
      name: { text: emp.name, sub: `${emp.employeeNumber || '—'} · ${emp.department || '—'}` },
      email: { text: emp.email || 'Em falta', badgeTone: emp.email ? undefined : 'warning' },
      phone: { text: emp.phone || 'Em falta', badgeTone: emp.phone ? undefined : 'warning' },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · contactos',
      sourceModule: 'Funcionários',
      lead:
        missing.length === 0
          ? `Todos os **${active.length} funcionário(s) ativo(s)** têm e-mail e telefone preenchidos.`
          : `Encontrei **${missing.length} funcionário(s) ativo(s)** com e-mail ou telefone em falta.`,
      metrics: [
        { label: 'Completos', value: String(active.length - missing.length)},
        { label: 'Com falhas', value: String(missing.length)},
      ],
      table: {
        title: missing.length ? 'Contactos em falta' : 'Contactos da equipa',
        subtitle: `${rows.length} registo(s)`,
        filename: 'funcionarios-contactos',
        columns: [
          { key: 'name', label: 'Colaborador', strong: true },
          { key: 'email', label: 'E-mail' },
          { key: 'phone', label: 'Telefone' },
        ],
        rows,
      },
      followUps: ['Quem não tem contacto de emergência?', ...baseFollowUps(c.intent)].slice(0, 2),
    };
  }

  // 7. Contacto de emergência em falta
  if (c.intent === 'employees.emergencyMissing') {
    const missing = active.filter(
      (e) => !e.emergencyContactPhone?.trim() || !e.emergencyContactRelation?.trim(),
    );
    const rows: Record<string, AssistantCell>[] = missing.map((emp) => ({
      name: { text: emp.name, sub: `${emp.employeeNumber || '—'} · ${emp.department || '—'}` },
      relation: {
        text: emp.emergencyContactRelation || 'Em falta',
        badgeTone: emp.emergencyContactRelation ? undefined : 'warning',
      },
      phone: {
        text: emp.emergencyContactPhone || 'Em falta',
        badgeTone: emp.emergencyContactPhone ? undefined : 'warning',
      },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · contactos de emergência',
      sourceModule: 'Funcionários',
      lead:
        missing.length === 0
          ? `Todos os **${active.length} funcionário(s) ativo(s)** têm contacto de emergência completo.`
          : `Existem **${missing.length} funcionário(s) ativo(s)** sem contacto de emergência completo (parentesco ou telefone).`,
      metrics: [
        { label: 'Sem emergência', value: String(missing.length)},
        { label: 'Cobertura', value: `${active.length ? Math.round(((active.length - missing.length) / active.length) * 100) : 100}%`},
      ],
      table: rows.length
        ? {
            title: 'Contactos de emergência incompletos',
            subtitle: `${rows.length} colaborador(es)`,
            filename: 'funcionarios-emergencia-em-falta',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'relation', label: 'Relação' },
              { key: 'phone', label: 'Telefone' },
            ],
            rows,
          }
        : undefined,
      followUps: baseFollowUps(c.intent),
    };
  }

  // 8. Sem foto de perfil
  if (c.intent === 'employees.noPhoto') {
    const missing = active.filter((e) => !e.photoUrl?.trim());
    const coverage = active.length
      ? Math.round(((active.length - missing.length) / active.length) * 100)
      : 100;
    const rows: Record<string, AssistantCell>[] = missing.slice(0, 30).map((emp) => ({
      name: { text: emp.name, sub: emp.employeeNumber || '—' },
      dept: { text: emp.department || '—' },
      role: { text: emp.role || '—' },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · fotografias de perfil',
      sourceModule: 'Funcionários',
      lead:
        missing.length === 0
          ? `Todos os **${active.length} funcionário(s) ativo(s)** têm fotografia de perfil.`
          : `Existem **${missing.length} funcionário(s) ativo(s)** sem fotografia de perfil (cobertura atual: **${coverage}%**).`,
      metrics: [
        { label: 'Sem foto', value: String(missing.length)},
        { label: 'Com foto', value: String(active.length - missing.length)},
        { label: 'Cobertura', value: `${coverage}%`},
      ],
      table: rows.length
        ? {
            title: 'Colaboradores sem fotografia',
            subtitle: `${missing.length} registo(s)`,
            filename: 'funcionarios-sem-foto',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'dept', label: 'Departamento' },
              { key: 'role', label: 'Cargo' },
            ],
            rows,
          }
        : undefined,
      followUps: baseFollowUps(c.intent),
    };
  }

  // 9. Contratos já vencidos ainda ativos
  if (c.intent === 'employees.expiredContracts') {
    const expired = active
      .filter((e) => Boolean(e.contractEndDate && e.contractEndDate < today))
      .sort((a, b) => (a.contractEndDate ?? '').localeCompare(b.contractEndDate ?? ''));

    const rows: Record<string, AssistantCell>[] = expired.map((emp) => {
      const overdue = daysBetween(emp.contractEndDate!, today);
      return {
        name: { text: emp.name, sub: `${emp.employeeNumber || '—'} · ${emp.department || '—'}` },
        contract: { text: emp.contract },
        endDate: { text: formatDateShort(emp.contractEndDate!) },
        overdue: { text: `${overdue} dia(s)`, badgeTone: 'danger' },
      };
    });

    return {
      intent: c.intent,
      source: 'Funcionários · contratos vencidos',
      sourceModule: 'Funcionários',
      lead:
        expired.length === 0
          ? 'Não existem contratos **vencidos** em colaboradores ativos.'
          : `Atenção: encontrei **${expired.length} contrato(s) vencido(s)** em colaboradores que ainda aparecem ativos.`,
      metrics: [
        { label: 'Vencidos ativos', value: String(expired.length)},
        { label: 'Ativos verificados', value: String(active.length)},
      ],
      table: rows.length
        ? {
            title: 'Contratos vencidos ainda ativos',
            subtitle: `Referência: ${formatDateShort(today)}`,
            filename: 'funcionarios-contratos-vencidos',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'contract', label: 'Vínculo' },
              { key: 'endDate', label: 'Fim do contrato' },
              { key: 'overdue', label: 'Atraso' },
            ],
            rows,
          }
        : undefined,
      followUps: ['Quem tem o contrato a terminar nos próximos 30 dias?', ...baseFollowUps(c.intent)].slice(0, 2),
    };
  }

  // 10. Antiguidade e aniversários de empresa
  if (c.intent === 'employees.tenure') {
    const withJoin = active
      .filter((e) => Boolean(parseIsoUtc(e.joinDate)))
      .map((emp) => ({
        emp,
        days: daysBetween(emp.joinDate, today),
        annivDays: daysUntilNextAnniversary(emp.joinDate, today),
      }))
      .sort((a, b) => b.days - a.days);

    const avgMonths = withJoin.length
      ? Math.round(withJoin.reduce((sum, x) => sum + Math.max(0, x.days), 0) / withJoin.length / 30.4375)
      : 0;
    const avgLabel =
      avgMonths >= 12
        ? `${Math.floor(avgMonths / 12)} ano(s) e ${avgMonths % 12} mês(es)`
        : `${avgMonths} mês(es)`;
    const upcomingAnniv = withJoin.filter(
      (x) => x.annivDays !== null && x.annivDays <= 30 && x.days >= 300,
    );

    const rows: Record<string, AssistantCell>[] = withJoin.slice(0, 20).map((item) => ({
      name: { text: item.emp.name, sub: `${item.emp.department || '—'} · ${item.emp.role || '—'}` },
      join: { text: formatDateShort(item.emp.joinDate) },
      tenure: { text: tenureLabel(item.emp.joinDate, today), badgeTone: 'brand' },
      anniv: {
        text: item.annivDays !== null && item.annivDays <= 30 ? `Em ${item.annivDays} dia(s)` : '—',
        badgeTone: item.annivDays !== null && item.annivDays <= 30 ? 'success' : undefined,
      },
    }));

    const oldest = withJoin[0];
    return {
      intent: c.intent,
      source: 'Funcionários · antiguidade',
      sourceModule: 'Funcionários',
      lead: oldest
        ? `A antiguidade média da equipa ativa é de **${avgLabel}**. Colaborador mais antigo: **${oldest.emp.name}** (${tenureLabel(oldest.emp.joinDate, today)}).${upcomingAnniv.length ? ` Há **${upcomingAnniv.length}** aniversário(s) de empresa nos próximos 30 dias.` : ''}`
        : 'Não há datas de admissão válidas para calcular antiguidade.',
      metrics: [
        { label: 'Antiguidade média', value: avgLabel},
        { label: 'Aniv. empresa (30d)', value: String(upcomingAnniv.length)},
      ],
      table: rows.length
        ? {
            title: 'Ranking de antiguidade',
            subtitle: `Top ${rows.length} colaboradores ativos`,
            filename: 'funcionarios-antiguidade',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'join', label: 'Admissão' },
              { key: 'tenure', label: 'Tempo de casa' },
              { key: 'anniv', label: 'Próx. aniversário' },
            ],
            rows,
          }
        : undefined,
      followUps: ['Quem entrou na empresa nos últimos 90 dias?', ...baseFollowUps(c.intent)].slice(0, 2),
    };
  }

  // 11. Documentos de identificação caducados / a caducar (60 dias)
  if (c.intent === 'employees.expiringIdDocs') {
    const flagged = active
      .filter((e) => Boolean(e.documentExpiresAt))
      .map((emp) => ({ emp, left: daysBetween(today, emp.documentExpiresAt!) }))
      .filter((item) => item.left <= 60)
      .sort((a, b) => a.left - b.left);

    const expiredCount = flagged.filter((x) => x.left < 0).length;
    const rows: Record<string, AssistantCell>[] = flagged.map(({ emp, left }) => ({
      name: { text: emp.name, sub: emp.employeeNumber || '—' },
      doc: { text: emp.documentType || 'Documento', sub: emp.documentNumber || '—' },
      expires: { text: formatDateShort(emp.documentExpiresAt!) },
      status: {
        text: left < 0 ? `Caducado há ${Math.abs(left)} dia(s)` : `Caduca em ${left} dia(s)`,
        badgeTone: left < 0 ? 'danger' : left <= 30 ? 'warning' : 'info',
      },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · validade documental',
      sourceModule: 'Funcionários',
      lead:
        flagged.length === 0
          ? 'Nenhum documento de identificação (BI/Passaporte) está caducado ou a caducar nos próximos 60 dias.'
          : `Encontrei **${flagged.length} documento(s)** de identificação com atenção necessária: **${expiredCount} caducado(s)** e **${flagged.length - expiredCount} a caducar** nos próximos 60 dias.`,
      metrics: [
        { label: 'Caducados', value: String(expiredCount)},
        { label: 'A caducar (60d)', value: String(flagged.length - expiredCount)},
      ],
      table: rows.length
        ? {
            title: 'Documentos de identificação caducados / a caducar',
            subtitle: 'Janela de 60 dias',
            filename: 'funcionarios-validade-documentos',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'doc', label: 'Documento' },
              { key: 'expires', label: 'Validade' },
              { key: 'status', label: 'Estado' },
            ],
            rows,
          }
        : undefined,
      followUps: ['Que colaboradores estão com documentos (BI/NIF/NISS/IBAN) em falta?', ...baseFollowUps(c.intent)].slice(0, 2),
    };
  }

  // 12. Completude cadastral (RENT) das fichas
  if (c.intent === 'employees.dataCompleteness') {
    const scored = active
      .map((emp) => ({ emp, comp: evaluateCompleteness(emp) }))
      .sort((a, b) => a.comp.pct - b.comp.pct || a.emp.name.localeCompare(b.emp.name));
    const avgPct = scored.length
      ? Math.round(scored.reduce((sum, x) => sum + x.comp.pct, 0) / scored.length)
      : 100;
    const perfect = scored.filter((x) => x.comp.pct === 100).length;
    const critical = scored.filter((x) => x.comp.pct < 60).length;

    const rows: Record<string, AssistantCell>[] = scored.slice(0, 25).map(({ emp, comp }) => ({
      name: { text: emp.name, sub: `${emp.employeeNumber || '—'} · ${emp.department || '—'}` },
      pct: {
        text: `${comp.pct}%`,
        badgeTone: comp.pct === 100 ? 'success' : comp.pct >= 70 ? 'warning' : 'danger',
      },
      missing: { text: comp.missing.length ? comp.missing.join(', ') : 'Nenhum' },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · completude RENT',
      sourceModule: 'Funcionários',
      lead: `A completude cadastral média das fichas ativas é de **${avgPct}%** (**${perfect}** ficha(s) a 100% e **${critical}** abaixo de 60%).`,
      metrics: [
        { label: 'Média RENT', value: `${avgPct}%`},
        { label: 'Fichas 100%', value: String(perfect)},
        { label: 'Críticas (<60%)', value: String(critical)},
      ],
      table: {
        title: 'Completude por colaborador (10 campos RENT)',
        subtitle: 'Ordenado das fichas mais incompletas para as mais completas',
        filename: 'funcionarios-completude-rent',
        columns: [
          { key: 'name', label: 'Colaborador', strong: true },
          { key: 'pct', label: 'Completude', num: true },
          { key: 'missing', label: 'Campos em falta' },
        ],
        rows,
      },
      followUps: baseFollowUps(c.intent),
    };
  }

  // 13. Distribuição por género
  if (c.intent === 'employees.genderBreakdown') {
    const counts = new Map<string, number>();
    for (const emp of active) {
      const g = emp.gender || 'Não informado';
      counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    const rows: Record<string, AssistantCell>[] = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([g, n]) => ({
        gender: { text: g },
        count: { text: String(n) },
        pct: { text: `${active.length ? Math.round((n / active.length) * 100) : 0}%` },
      }));

    return {
      intent: c.intent,
      source: 'Funcionários · caracterização demográfica',
      sourceModule: 'Funcionários',
      lead: `Distribuição por género dos **${active.length} funcionário(s) ativo(s)**: **${counts.get('Feminino') ?? 0} Feminino**, **${counts.get('Masculino') ?? 0} Masculino**${counts.get('Outro') ? `, **${counts.get('Outro')} Outro**` : ''}${counts.get('Não informado') ? ` e **${counts.get('Não informado')}** sem registo` : ''}.`,
      metrics: [
        { label: 'Feminino', value: String(counts.get('Feminino') ?? 0)},
        { label: 'Masculino', value: String(counts.get('Masculino') ?? 0)},
        { label: 'Não informado', value: String(counts.get('Não informado') ?? 0)},
      ],
      table: {
        title: 'Distribuição por género',
        subtitle: 'Colaboradores ativos',
        filename: 'funcionarios-genero',
        columns: [
          { key: 'gender', label: 'Género', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'pct', label: 'Peso', num: true },
        ],
        rows,
      },
      followUps: ['Qual é o nível de escolaridade da equipa?', 'Qual é a idade média dos funcionários?'],
    };
  }

  // 14. Escolaridade
  if (c.intent === 'employees.educationBreakdown') {
    const counts = new Map<string, number>();
    for (const emp of active) {
      const level = emp.educationLevel || 'Não informado';
      counts.set(level, (counts.get(level) ?? 0) + 1);
    }
    const rows: Record<string, AssistantCell>[] = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([level, n]) => ({
        level: { text: level, badgeTone: level === 'Não informado' ? 'warning' : undefined },
        count: { text: String(n) },
        pct: { text: `${active.length ? Math.round((n / active.length) * 100) : 0}%` },
      }));
    const higher =
      (counts.get('Licenciatura') ?? 0) +
      (counts.get('Mestrado') ?? 0) +
      (counts.get('Doutoramento') ?? 0);

    return {
      intent: c.intent,
      source: 'Funcionários · escolaridade',
      sourceModule: 'Funcionários',
      lead: `Dos **${active.length} funcionário(s) ativo(s)**, **${higher}** possuem ensino superior (Licenciatura/Mestrado/Doutoramento) e **${counts.get('Não informado') ?? 0}** estão sem escolaridade preenchida.`,
      metrics: [
        { label: 'Ensino superior', value: String(higher)},
        { label: 'Sem registo', value: String(counts.get('Não informado') ?? 0)},
      ],
      table: {
        title: 'Distribuição por escolaridade',
        subtitle: 'Mapa RENT',
        filename: 'funcionarios-escolaridade',
        columns: [
          { key: 'level', label: 'Nível de escolaridade', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'pct', label: 'Peso', num: true },
        ],
        rows,
      },
      followUps: baseFollowUps(c.intent),
    };
  }

  // 15. Perfil etário
  if (c.intent === 'employees.ageProfile') {
    const ages = active
      .map((emp) => ({ emp, age: emp.birthDate ? fullYearsSince(emp.birthDate, today) : null }))
      .filter((x): x is { emp: Employee; age: number } => x.age !== null)
      .sort((a, b) => a.age - b.age);

    const missing = active.length - ages.length;
    const avg = ages.length ? Math.round((ages.reduce((s, x) => s + x.age, 0) / ages.length) * 10) / 10 : null;
    const brackets = [
      { label: 'Menos de 25 anos', count: ages.filter((x) => x.age < 25).length },
      { label: '25 a 34 anos', count: ages.filter((x) => x.age >= 25 && x.age <= 34).length },
      { label: '35 a 44 anos', count: ages.filter((x) => x.age >= 35 && x.age <= 44).length },
      { label: '45 a 54 anos', count: ages.filter((x) => x.age >= 45 && x.age <= 54).length },
      { label: '55 anos ou mais', count: ages.filter((x) => x.age >= 55).length },
    ];
    const rows: Record<string, AssistantCell>[] = brackets.map((b) => ({
      bracket: { text: b.label },
      count: { text: String(b.count) },
      pct: { text: `${ages.length ? Math.round((b.count / ages.length) * 100) : 0}%` },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · perfil etário',
      sourceModule: 'Funcionários',
      lead:
        avg !== null
          ? `A idade média dos colaboradores ativos é de **${avg} anos** (mais jovem: **${ages[0].emp.name}**, ${ages[0].age} anos; mais sénior: **${ages[ages.length - 1].emp.name}**, ${ages[ages.length - 1].age} anos).${missing ? ` **${missing}** ficha(s) sem data de nascimento.` : ''}`
          : 'Não existem datas de nascimento preenchidas para calcular o perfil etário.',
      metrics: [
        { label: 'Idade média', value: avg !== null ? `${avg} anos` : '—'},
        { label: 'Com data', value: String(ages.length)},
        { label: 'Sem data', value: String(missing)},
      ],
      table: ages.length
        ? {
            title: 'Faixas etárias',
            subtitle: `${ages.length} colaborador(es) com data de nascimento`,
            filename: 'funcionarios-faixas-etarias',
            columns: [
              { key: 'bracket', label: 'Faixa etária', strong: true },
              { key: 'count', label: 'Ativos', num: true },
              { key: 'pct', label: 'Peso', num: true },
            ],
            rows,
          }
        : undefined,
      followUps: baseFollowUps(c.intent),
    };
  }

  // 16. Nacionalidade
  if (c.intent === 'employees.nationalityBreakdown') {
    const counts = new Map<string, number>();
    let foreign = 0;
    let unknown = 0;
    for (const emp of active) {
      const nat = emp.nationality?.trim();
      if (!nat) {
        unknown += 1;
        counts.set('Não informado', (counts.get('Não informado') ?? 0) + 1);
      } else {
        if (!isAngolanNationality(nat)) foreign += 1;
        counts.set(nat, (counts.get(nat) ?? 0) + 1);
      }
    }
    const rows: Record<string, AssistantCell>[] = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([nat, n]) => ({
        nat: { text: nat, badgeTone: nat === 'Não informado' ? 'warning' : undefined },
        count: { text: String(n) },
        pct: { text: `${active.length ? Math.round((n / active.length) * 100) : 0}%` },
      }));

    return {
      intent: c.intent,
      source: 'Funcionários · nacionalidade',
      sourceModule: 'Funcionários',
      lead: `Existem **${foreign} colaborador(es) estrangeiro(s)** entre os **${active.length} ativos**${unknown ? ` e **${unknown}** sem nacionalidade preenchida` : ''}.`,
      metrics: [
        { label: 'Estrangeiros', value: String(foreign)},
        { label: 'Sem registo', value: String(unknown)},
      ],
      table: {
        title: 'Distribuição por nacionalidade',
        subtitle: `${counts.size} registo(s)`,
        filename: 'funcionarios-nacionalidade',
        columns: [
          { key: 'nat', label: 'Nacionalidade', strong: true },
          { key: 'count', label: 'Ativos', num: true },
          { key: 'pct', label: 'Peso', num: true },
        ],
        rows,
      },
      followUps: baseFollowUps(c.intent),
    };
  }

  // 17. Maiores / menores salários e faixa salarial (exige employees + payroll)
  if (c.intent === 'employees.salaryTop') {
    if (!canPayroll) {
      return denied('Folha de Pagamento', c.intent);
    }
    const sorted = [...active].sort((a, b) => (b.salary || 0) - (a.salary || 0));
    const max = sorted[0];
    const min = sorted[sorted.length - 1];
    const avg = sorted.length ? sorted.reduce((s, e) => s + (e.salary || 0), 0) / sorted.length : 0;

    const rows: Record<string, AssistantCell>[] = sorted.slice(0, 15).map((emp) => {
      const allowances = employeeAllowancesTotal(emp);
      const total = (emp.salary || 0) + allowances;
      return {
        name: { text: emp.name, sub: `${emp.role} · ${emp.department}` },
        base: { text: formatMoney(emp.salary || 0), csv: String(emp.salary || 0) },
        allowances: { text: formatMoney(allowances), csv: String(allowances) },
        total: { text: formatMoney(total), csv: String(total) },
      };
    });

    return {
      intent: c.intent,
      source: 'Funcionários + Folha · faixa salarial',
      sourceModule: 'Folha de Pagamento',
      lead:
        max && min
          ? `A faixa salarial base dos ativos vai de **${formatMoney(min.salary || 0)}** (${min.name}) a **${formatMoney(max.salary || 0)}** (${max.name}), com média de **${formatMoney(avg)}**.`
          : 'Não existem colaboradores ativos para calcular a faixa salarial.',
      metrics: [
        { label: 'Maior base', value: formatMoney(max?.salary ?? 0)},
        { label: 'Menor base', value: formatMoney(min?.salary ?? 0)},
        { label: 'Média base', value: formatMoney(avg)},
      ],
      table: rows.length
        ? {
            title: 'Maiores remunerações fixas',
            subtitle: 'Salário base + subsídios/bónus fixos da ficha',
            filename: 'funcionarios-faixa-salarial',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'base', label: 'Base', num: true },
              { key: 'allowances', label: 'Subsídios/bónus', num: true },
              { key: 'total', label: 'Total fixo', num: true },
            ],
            rows,
          }
        : undefined,
      followUps: ['Que funcionários têm subsídios ou bónus na ficha?', 'Simula a folha deste mês'],
    };
  }

  // 18. Subsídios, bónus e extras fixos na ficha (exige employees + payroll)
  if (c.intent === 'employees.allowancesBreakdown') {
    if (!canPayroll) {
      return denied('Folha de Pagamento', c.intent);
    }
    const withAllowances = active
      .map((emp) => ({
        emp,
        allowance: emp.allowance ?? 0,
        bonus: emp.bonus ?? 0,
        extras: extraAllowancesTotal(emp),
        total: employeeAllowancesTotal(emp),
      }))
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
    const grandTotal = withAllowances.reduce((s, x) => s + x.total, 0);

    const rows: Record<string, AssistantCell>[] = withAllowances.map((x) => ({
      name: { text: x.emp.name, sub: x.emp.department || '—' },
      allowance: { text: formatMoney(x.allowance), csv: String(x.allowance) },
      bonus: { text: formatMoney(x.bonus), csv: String(x.bonus) },
      extras: { text: formatMoney(x.extras), csv: String(x.extras) },
      total: { text: formatMoney(x.total), csv: String(x.total) },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários + Folha · subsídios e bónus fixos',
      sourceModule: 'Folha de Pagamento',
      lead:
        withAllowances.length === 0
          ? 'Nenhum funcionário ativo tem subsídios, bónus ou extras fixos configurados na ficha.'
          : `**${withAllowances.length} funcionário(s) ativo(s)** têm subsídios/bónus fixos na ficha, somando **${formatMoney(grandTotal)}** por mês antes da folha.`,
      metrics: [
        { label: 'Com adicionais', value: String(withAllowances.length)},
        { label: 'Total mensal', value: formatMoney(grandTotal)},
      ],
      table: rows.length
        ? {
            title: 'Subsídios, bónus e extras fixos por colaborador',
            subtitle: 'Valores configurados na ficha',
            filename: 'funcionarios-subsidios-bonus',
            columns: [
              { key: 'name', label: 'Colaborador', strong: true },
              { key: 'allowance', label: 'Subsídio', num: true },
              { key: 'bonus', label: 'Bónus', num: true },
              { key: 'extras', label: 'Extras', num: true },
              { key: 'total', label: 'Total', num: true },
            ],
            rows,
          }
        : undefined,
      followUps: ['Quem tem o maior salário?', 'Simula a folha deste mês'],
    };
  }

  // 19. Estado de ativação no portal do colaborador
  if (c.intent === 'employees.portalStatus') {
    const activated = active.filter((e) => Boolean(e.accountUserId?.trim()));
    const pending = active.filter((e) => !e.accountUserId?.trim());
    const rate = active.length ? Math.round((activated.length / active.length) * 100) : 0;

    const rows: Record<string, AssistantCell>[] = active.map((emp) => ({
      name: { text: emp.name, sub: emp.email || 'Sem e-mail' },
      dept: { text: emp.department || '—' },
      portal: emp.accountUserId
        ? { text: 'Ativado', badgeTone: 'success' }
        : { text: 'Sem acesso', badgeTone: 'warning' },
    }));

    return {
      intent: c.intent,
      source: 'Funcionários · portal do colaborador',
      sourceModule: 'Funcionários',
      lead: `**${activated.length} de ${active.length}** colaboradores ativos (**${rate}%**) já têm conta ligada ao portal do colaborador. **${pending.length}** ainda não têm acesso.`,
      metrics: [
        { label: 'Com acesso', value: String(activated.length)},
        { label: 'Sem acesso', value: String(pending.length)},
        { label: 'Adesão', value: `${rate}%`},
      ],
      table: {
        title: 'Acesso ao portal por colaborador',
        subtitle: `${active.length} ativo(s)`,
        filename: 'funcionarios-portal',
        columns: [
          { key: 'name', label: 'Colaborador', strong: true },
          { key: 'dept', label: 'Departamento' },
          { key: 'portal', label: 'Portal' },
        ],
        rows,
      },
      followUps: ['Que módulos estão visíveis no portal do colaborador?', ...baseFollowUps(c.intent)].slice(0, 2),
    };
  }

  // 20. Anomalias de carga horária e registos duplicados
  const dupMap = (getter: (e: Employee) => string | undefined) => {
    const map = new Map<string, Employee[]>();
    for (const emp of all) {
      const val = getter(emp)?.trim().toLowerCase();
      if (!val) continue;
      const list = map.get(val) ?? [];
      list.push(emp);
      map.set(val, list);
    }
    return [...map.entries()].filter(([, list]) => list.length > 1);
  };

  const dupNif = dupMap((e) => e.nif);
  const dupEmail = dupMap((e) => e.email);
  const dupDoc = dupMap((e) => e.documentNumber);
  const hoursIssues = active.filter(
    (e) =>
      (e.dailyHours !== undefined && e.dailyHours > 8) ||
      (e.weeklyHours !== undefined && e.weeklyHours > 44) ||
      !e.dailyHours ||
      !e.weeklyHours,
  );

  const rows: Record<string, AssistantCell>[] = [
    ...dupNif.map(([val, list]) => ({
      issue: { text: 'NIF duplicado', badgeTone: 'danger' as const },
      detail: { text: val },
      who: { text: list.map((e) => e.name).join(', ') },
    })),
    ...dupEmail.map(([val, list]) => ({
      issue: { text: 'E-mail duplicado', badgeTone: 'danger' as const },
      detail: { text: val },
      who: { text: list.map((e) => e.name).join(', ') },
    })),
    ...dupDoc.map(([val, list]) => ({
      issue: { text: 'Documento duplicado', badgeTone: 'danger' as const },
      detail: { text: val },
      who: { text: list.map((e) => e.name).join(', ') },
    })),
    ...hoursIssues.slice(0, 15).map((emp) => ({
      issue: {
        text: (emp.dailyHours ?? 0) > 8 || (emp.weeklyHours ?? 0) > 44 ? 'Carga acima de 8h/44h' : 'Carga horária por preencher',
        badgeTone: 'warning' as const,
      },
      detail: { text: `${emp.dailyHours ?? '—'}h/dia · ${emp.weeklyHours ?? '—'}h/sem` },
      who: { text: emp.name },
    })),
  ];

  const totalDups = dupNif.length + dupEmail.length + dupDoc.length;
  return {
    intent: c.intent,
    source: 'Funcionários · auditoria de integridade',
    sourceModule: 'Funcionários',
    lead:
      totalDups === 0 && hoursIssues.length === 0
        ? 'Não encontrei duplicados de NIF/e-mail/documento nem anomalias de carga horária nas fichas.'
        : `Encontrei **${totalDups} duplicado(s)** (NIF/e-mail/documento) e **${hoursIssues.length} colaborador(es) ativo(s)** com carga horária por preencher ou acima do padrão (8h/dia · 44h/sem).`,
    metrics: [
      { label: 'Duplicados', value: String(totalDups)},
      { label: 'Carga horária', value: String(hoursIssues.length)},
    ],
    table: rows.length
      ? {
          title: 'Anomalias e duplicados detetados',
          subtitle: `${rows.length} ocorrência(s)`,
          filename: 'funcionarios-anomalias',
          columns: [
            { key: 'issue', label: 'Tipo', strong: true },
            { key: 'detail', label: 'Detalhe' },
            { key: 'who', label: 'Colaborador(es)' },
          ],
          rows,
        }
      : undefined,
    followUps: baseFollowUps(c.intent),
  };
}
