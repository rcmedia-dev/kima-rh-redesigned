import {
  type AttendanceRecord,
  type Employee,
  type LeaveRequest,
  payrollNet,
} from '../../mockData';
import {
  formatDateRange,
  formatDateShort,
  formatPeriod,
} from '../dates';
import { formatMoney } from '../money';
import { calculateEntry, employeeAllowanceLines } from '../payroll/calculateEntry';
import { resolveRules } from '../payroll/rulesEngine';
import { canView, type ModuleId } from '../permissions';
import type {
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
  AssistantMetric,
  AssistantResult,
} from './engine';

const COVERAGE_THRESHOLD = 75;

const MONTHS_SHORT = [
  'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez',
];
const WEEKDAYS_SHORT = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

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

const isoToday = () => new Date().toISOString().slice(0, 10);

const addDaysIso = (iso: string, days: number): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const weekBounds = (refIso: string) => {
  const date = new Date(`${refIso}T00:00:00Z`);
  const day = date.getUTCDay(); // 0=Dom..6=Sáb
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = addDaysIso(refIso, diffToMon);
  const end = addDaysIso(start, 6);
  return { start, end };
};

const prevMonthPeriod = (period: string): string => {
  const [y, m] = period.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
};

const lastMonths = (refPeriod: string, count: number) => {
  const [y, m] = refPeriod.split('-').map(Number);
  const list: { key: string; label: string }[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    const date = new Date(Date.UTC(y, m - 1 - offset, 1));
    const monthIdx = date.getUTCMonth();
    list.push({
      key: `${date.getUTCFullYear()}-${String(monthIdx + 1).padStart(2, '0')}`,
      label: `${MONTHS_SHORT[monthIdx]}/${String(date.getUTCFullYear()).slice(2)}`,
    });
  }
  return list;
};

const daysBetween = (fromIso: string, toIso: string): number => {
  const a = new Date(`${fromIso.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toIso.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86400000);
};

const missingCoreDocs = (emp: Employee): string[] => {
  const missing: string[] = [];
  if (!emp.nif?.trim()) missing.push('NIF');
  if (!emp.documentNumber?.trim()) missing.push('BI/Doc');
  if (!emp.niss?.trim()) missing.push('NISS');
  if (!emp.iban?.trim()) missing.push('IBAN');
  return missing;
};

const missingQualityFields = (emp: Employee): string[] => {
  const missing = missingCoreDocs(emp);
  if (!emp.professionalCategory?.trim()) missing.push('Categoria');
  if (!emp.emergencyContactPhone?.trim()) missing.push('Emergência');
  return missing;
};

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

interface PayrollTotals {
  gross: number;
  net: number;
  inssEmployee: number;
  inssEmployer: number;
  irt: number;
  employerCost: number;
  drafts: number;
  approved: number;
  paid: number;
  totalEntries: number;
  estimated: boolean;
}

function computePayrollTotals(
  period: string,
  data: AssistantDataContext,
  activeEmployees: Employee[],
): PayrollTotals {
  const entries = (data.payroll ?? []).filter((e) => e.period === period);
  let gross = 0;
  let net = 0;
  let inssEmployee = 0;
  let inssEmployer = 0;
  let irt = 0;
  let drafts = 0;
  let approved = 0;
  let paid = 0;

  if (entries.length > 0) {
    for (const e of entries) {
      if (e.status === 'Rascunho') drafts += 1;
      else if (e.status === 'Aprovado') approved += 1;
      else if (e.status === 'Pago') paid += 1;

      if (e.calculation) {
        gross += e.calculation.gross;
        net += e.calculation.net;
        inssEmployee += e.calculation.inssEmployee;
        inssEmployer += e.calculation.inssEmployer;
        irt += e.calculation.irt;
      } else {
        const entryGross = (e.salary || 0) + (e.allowances || 0) + (e.overtime || 0);
        gross += entryGross;
        net += payrollNet(e);
      }
    }
    return {
      gross,
      net,
      inssEmployee,
      inssEmployer,
      irt,
      employerCost: gross + inssEmployer,
      drafts,
      approved,
      paid,
      totalEntries: entries.length,
      estimated: false,
    };
  }

  for (const emp of activeEmployees) {
    const resolved = resolveRules({
      config: data.payrollRules,
      period,
      category: emp.professionalCategory,
      employeeId: emp.id,
    });
    if (!resolved) {
      const base = (emp.salary || 0) + (emp.allowance || 0) + (emp.bonus || 0);
      gross += base;
      net += base;
      continue;
    }
    const calc = calculateEntry({
      employee: emp,
      period,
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
      gross += calc.calculation.gross;
      net += calc.calculation.net;
      inssEmployee += calc.calculation.inssEmployee;
      inssEmployer += calc.calculation.inssEmployer;
      irt += calc.calculation.irt;
    }
  }
  return {
    gross,
    net,
    inssEmployee,
    inssEmployer,
    irt,
    employerCost: gross + inssEmployer,
    drafts: 0,
    approved: 0,
    paid: 0,
    totalEntries: 0,
    estimated: true,
  };
}

function summarizeAttendance(records: AttendanceRecord[]) {
  const total = records.length;
  let present = 0;
  let late = 0;
  let absent = 0;
  let onLeave = 0;
  for (const r of records) {
    if (r.status === 'Presente') present += 1;
    else if (r.status === 'Atraso') late += 1;
    else if (r.status === 'Ausente') absent += 1;
    else onLeave += 1;
  }
  const attended = present + late;
  const presenceRate = total > 0 ? Math.round((attended / total) * 100) : 0;
  const punctualityRate = attended > 0 ? Math.round((present / attended) * 100) : 0;
  return { total, present, late, absent, onLeave, attended, presenceRate, punctualityRate };
}

function activeLeavesOn(leaveRequests: LeaveRequest[], startIso: string, endIso: string) {
  return leaveRequests.filter(
    (r) => r.status === 'Aprovada' && r.startDate <= endIso && r.endDate >= startIso,
  );
}

const isOverviewMonthName =
  /(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/;

/** Classificação das 20 novas intenções da Visão Geral. */
export function classifyOverviewIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  // A. Briefings Executivos (dia / semana / mês) e pulso semanal
  if (/pulso/.test(n) || (/(melhor|pior)\s+dia/.test(n) && /semana/.test(n))) {
    return { intent: 'overview.pulse', label: 'Pulso da equipa' };
  }
  if (
    /(visao geral|resumo executivo|briefing|panorama|relatorio executivo|resumo)/.test(n) &&
    /(hoje|diario|do dia|deste dia)/.test(n) &&
    !/(evento|agenda|atividade|auditoria)/.test(n)
  ) {
    return { intent: 'overview.briefingDay', label: 'Visão geral do dia' };
  }
  if (
    /(visao geral|resumo executivo|briefing|panorama|relatorio executivo|resumo|como correu|como foi)/.test(n) &&
    /(semana|semanal)/.test(n) &&
    !/(evento|agenda|atividade|auditoria|feria)/.test(n)
  ) {
    return { intent: 'overview.briefingWeek', label: 'Visão geral da semana' };
  }
  if (
    /(visao geral|resumo executivo|briefing|panorama|relatorio executivo|resumo)/.test(n) &&
    (/\bmes\b|mensal/.test(n) || isOverviewMonthName.test(n)) &&
    !/(assiduidade|frequencia|comunicado|folha|faltas?|atraso)/.test(n)
  ) {
    return { intent: 'overview.briefingMonth', label: 'Visão geral do mês' };
  }

  // D. Score, fila de prioridades e operações
  if (
    (/(saude|pontuacao|score|nota)/.test(n) && /(rh|geral|empresa|mes|equipa)/.test(n)) ||
    /como esta a empresa/.test(n)
  ) {
    return { intent: 'overview.healthScore', label: 'Saúde geral de RH' };
  }
  if (
    /fazer primeiro/.test(n) ||
    /prioridades? (de )?rh/.test(n) ||
    /fila de (acoes|prioridades)/.test(n) ||
    /o que priorizar/.test(n)
  ) {
    return { intent: 'overview.actionQueue', label: 'Fila de prioridades' };
  }
  if (/(acontece hoje|agenda integrada|tudo de hoje|resumo de hoje na empresa)/.test(n)) {
    return { intent: 'overview.todayAgenda', label: 'Agenda integrada de hoje' };
  }
  if (
    /(cobertura|pouca gente|equipa reduzida)/.test(n) &&
    /(hoje|departamento|equipa|area|operac)/.test(n)
  ) {
    return { intent: 'overview.coverageCheck', label: 'Cobertura operacional' };
  }
  if (
    /(o que mudou|alteracoes recentes|ultimas alteracoes)/.test(n) &&
    !/(folha|configurac|ficha)/.test(n)
  ) {
    return { intent: 'overview.recentChanges', label: 'Alterações recentes' };
  }
  if (
    /(compara|comparar|diferenca|variacao)/.test(n) &&
    /(custo|folha|massa salarial|salarial)/.test(n) &&
    !/\bcargos?\b/.test(n)
  ) {
    return { intent: 'overview.costComparison', label: 'Comparação de custos' };
  }
  if (
    /(resumo|estado|visao|snapshot)/.test(n) &&
    /folha/.test(n) &&
    !/(simul|rascunho|iban|inss|irt)/.test(n)
  ) {
    return { intent: 'overview.payrollSnapshot', label: 'Resumo da folha' };
  }

  // B. Presenças e tendências
  if (
    /(tendencia|evolucao|ultimos 6 meses|ultimos seis meses|historico)/.test(n) &&
    /(presenc|assiduidad|frequenc|falta)/.test(n)
  ) {
    return { intent: 'overview.attendanceTrend', label: 'Tendência de assiduidade' };
  }
  if (
    ((/(taxa|percentagem|media)/.test(n) && /(presenc|assiduidad|frequenc|pontualidad)/.test(n)) ||
      /\bpontualidade\b/.test(n)) &&
    !/\b(por departamento|por cargo|cada departamento|cada cargo)\b/.test(n)
  ) {
    return { intent: 'overview.attendanceRate', label: 'Taxa de assiduidade' };
  }
  if (/(quem nao veio|ausentes?|faltou|faltas?)/.test(n) && /\bhoje\b/.test(n)) {
    return { intent: 'overview.absentToday', label: 'Ausentes hoje' };
  }
  if (/(atrasad|atraso)/.test(n) && /\bhoje\b/.test(n)) {
    return { intent: 'overview.lateToday', label: 'Atrasados hoje' };
  }

  // C. Quadro, risco e qualidade dos dados
  if (
    /(documento|bi|passaporte|cartao)/.test(n) &&
    /(caduc|expir|venc)/.test(n) &&
    !/(bi ou passaporte|identificacao|cartao de residente)/.test(n)
  ) {
    return { intent: 'overview.expiringDocuments', label: 'Documentos a caducar' };
  }
  if (/(risco[s]? de (saida|renovacao|contrato|rh)|contratos? em risco)/.test(n)) {
    return { intent: 'overview.turnoverRisk', label: 'Riscos de renovação' };
  }
  if (
    /(qualidade\s+(?:dos?\s+)?(?:nossos\s+|seus\s+)?dados|qualidade\s+cadastral|completude|fichas completas|indice cadastral)/.test(n) &&
    !/(das fichas|de funcionarios|de colaboradores|\brent\b|por departamento|por cargo|cada departamento|cada cargo)/.test(n)
  ) {
    return { intent: 'overview.dataQuality', label: 'Qualidade cadastral' };
  }
  if (
    /(dividid[ao]|distribuic|percentagem)/.test(n) &&
    /departamento/.test(n) &&
    !/(contrat|efetiv|estagi|vincul|genero|sexo|homens|mulheres|cargos?)/.test(n)
  ) {
    return { intent: 'overview.departmentBreakdown', label: 'Distribuição por departamento' };
  }
  if (
    /\b(quadro|radiografia)\b/.test(n) ||
    (/(efetivos?|estagiarios?|contrato[s]? a prazo)/.test(n) &&
      /(quantos?|resum|total|distribuic|temos)/.test(n) &&
      !/(por contrato|tipos? de contrato|contrato ou estagio|efetivos?,?\s*contrato|\bvinculo\b)/.test(n))
  ) {
    return { intent: 'overview.workforceSummary', label: 'Resumo do quadro' };
  }

  return null;
}

/** Executa qualquer uma das 20 novas intenções da Visão Geral. */
export function runOverviewQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
  todayOverride?: string,
): AssistantResult | null {
  if (!c.intent || !c.intent.startsWith('overview.') || c.intent === 'overview.alerts') {
    return null;
  }

  const payroll = data.payroll ?? [];
  const events = data.events ?? [];
  const circulars = data.circulars ?? [];
  const activity = data.activity ?? [];
  const today = todayOverride ?? isoToday();
  const can = (m: ModuleId) => canView(data.permissions, m);
  const activeEmployees = data.employees.filter((e) => e.status === 'Ativo');
  const inactiveEmployees = data.employees.filter((e) => e.status !== 'Ativo');
  const mmddToday = today.slice(5, 10);
  const monthPrefix = c.period;

  switch (c.intent) {
    // ── 1. Visão geral do dia ──────────────────────────────────────────────
    case 'overview.briefingDay': {
      const rows: Record<string, AssistantCell>[] = [];
      const metrics: AssistantMetric[] = [];
      const restricted: string[] = [];

      if (can('attendance')) {
        const recs = data.attendance.filter((r) => r.date === today);
        const s = summarizeAttendance(recs);
        metrics.push({ label: 'Presentes hoje', value: String(s.attended) });
        metrics.push({ label: 'Atrasos hoje', value: String(s.late) });
        rows.push({
          area: { text: 'Assiduidade hoje' },
          detail: {
            text:
              recs.length === 0
                ? 'Sem marcações registadas até ao momento'
                : `${s.present} presentes · ${s.late} atrasos · ${s.absent} faltas`,
          },
          level: {
            text: s.absent > 0 ? 'Atenção' : recs.length === 0 ? 'Sem dados' : 'Normal',
            badgeTone: s.absent > 0 ? 'warning' : recs.length === 0 ? 'neutral' : 'success',
          },
        });
      } else restricted.push('Frequência');

      if (can('leave')) {
        const leavesToday = activeLeavesOn(data.leaveRequests, today, today);
        const pending = data.leaveRequests.filter((r) => r.status === 'Pendente').length;
        metrics.push({ label: 'De férias/licença', value: String(leavesToday.length) });
        rows.push({
          area: { text: 'Férias e licenças' },
          detail: { text: `${leavesToday.length} ausentes hoje · ${pending} pedido(s) pendente(s)` },
          level: {
            text: pending > 0 ? 'Decidir' : 'Em dia',
            badgeTone: pending > 0 ? 'warning' : 'success',
          },
        });
      } else restricted.push('Férias');

      if (can('events')) {
        const evToday = events.filter((e) => e.date === today && e.status !== 'Cancelado');
        const holiday = ANGOLA_HOLIDAYS.find((h) => h.mmdd === mmddToday);
        metrics.push({ label: 'Eventos hoje', value: String(evToday.length) });
        rows.push({
          area: { text: 'Agenda do dia' },
          detail: {
            text: holiday
              ? `Feriado: ${holiday.label} · ${evToday.length} evento(s)`
              : evToday.length > 0
                ? `${evToday.length} evento(s) agendado(s) hoje`
                : 'Sem eventos marcados para hoje',
          },
          level: {
            text: holiday ? 'Feriado' : evToday.length > 0 ? 'Agendado' : 'Livre',
            badgeTone: holiday ? 'brand' : evToday.length > 0 ? 'info' : 'neutral',
          },
        });
      }

      if (can('employees')) {
        const bdays = activeEmployees.filter((e) => e.birthDate?.slice(5, 10) === mmddToday);
        if (bdays.length > 0) {
          rows.push({
            area: { text: 'Aniversários' },
            detail: { text: bdays.map((e) => e.name.split(/\s+/)[0]).join(', ') },
            level: { text: `${bdays.length}`, badgeTone: 'brand' },
          });
        }
      }

      const recent24h = activity.filter((a) => daysBetween(a.at, today) <= 1);
      if (recent24h.length > 0) {
        rows.push({
          area: { text: 'Actividade (24h)' },
          detail: { text: `${recent24h.length} acção(ões) registada(s)` },
          level: { text: 'Auditado', badgeTone: 'info' },
        });
      }

      const attToday = can('attendance')
        ? summarizeAttendance(data.attendance.filter((r) => r.date === today))
        : null;
      const pendLeaves = can('leave')
        ? data.leaveRequests.filter((r) => r.status === 'Pendente').length
        : 0;

      return {
        intent: c.intent,
        source: `Visão Geral · ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead: attToday
          ? `Hoje estão registados **${attToday.attended} presentes**, ${attToday.late} atrasos e ${attToday.absent} faltas. Há **${pendLeaves} pedido(s) pendente(s)** de decisão.`
          : `Resumo operacional do dia **${formatDateShort(today)}** consolidado com ${rows.length} área(s).`,
        metrics: metrics.slice(0, 4),
        metricsNote: restricted.length > 0 ? `Secções omitidas por permissão: ${restricted.join(', ')}.` : undefined,
        table: rows.length
          ? {
              title: `Visão geral do dia — ${formatDateShort(today)}`,
              subtitle: 'Consolidado em tempo real',
              filename: `visao-geral-dia-${today}`,
              columns: [
                { key: 'area', label: 'Área', strong: true },
                { key: 'detail', label: 'Situação' },
                { key: 'level', label: 'Estado' },
              ],
              rows,
            }
          : undefined,
        followUps: ['Visão geral da semana', 'Quem não veio hoje?', 'O que devo fazer primeiro hoje?'],
      };
    }

    // ── 2. Visão geral da semana ───────────────────────────────────────────
    case 'overview.briefingWeek': {
      const { start, end } = weekBounds(today);
      const rows: Record<string, AssistantCell>[] = [];
      const metrics: AssistantMetric[] = [];
      const restricted: string[] = [];
      let leadText = `Consolidado da semana **${formatDateRange(start, end)}**.`;

      if (can('attendance')) {
        const recs = data.attendance.filter((r) => r.date >= start && r.date <= end);
        const s = summarizeAttendance(recs);
        metrics.push({ label: 'Presença semanal', value: recs.length ? `${s.presenceRate}%` : '—' });
        metrics.push({ label: 'Faltas na semana', value: String(s.absent) });
        rows.push({
          area: { text: 'Assiduidade semanal' },
          detail: {
            text: recs.length
              ? `${s.attended} presenças · ${s.late} atrasos · ${s.absent} faltas`
              : 'Sem registos de frequência nesta semana',
          },
          level: {
            text: recs.length === 0 ? 'Sem dados' : s.presenceRate >= 90 ? 'Saudável' : 'Atenção',
            badgeTone: recs.length === 0 ? 'neutral' : s.presenceRate >= 90 ? 'success' : 'warning',
          },
        });
        leadText = recs.length
          ? `Esta semana (**${formatDateRange(start, end)}**) a taxa de presença está em **${s.presenceRate}%**, com ${s.absent} faltas e ${s.late} atrasos.`
          : `Sem marcações de frequência ainda na semana **${formatDateRange(start, end)}**.`;
      } else restricted.push('Frequência');

      if (can('leave')) {
        const leavesWeek = activeLeavesOn(data.leaveRequests, start, end);
        const pending = data.leaveRequests.filter((r) => r.status === 'Pendente').length;
        metrics.push({ label: 'De férias na semana', value: String(leavesWeek.length) });
        rows.push({
          area: { text: 'Férias e licenças' },
          detail: { text: `${leavesWeek.length} ausência(s) aprovada(s) · ${pending} por decidir` },
          level: {
            text: pending > 0 ? 'Pendente' : 'Em dia',
            badgeTone: pending > 0 ? 'warning' : 'success',
          },
        });
      } else restricted.push('Férias');

      if (can('events')) {
        const evWeek = events.filter(
          (e) => e.date >= start && e.date <= end && e.status !== 'Cancelado',
        );
        metrics.push({ label: 'Eventos na semana', value: String(evWeek.length) });
        rows.push({
          area: { text: 'Eventos e agenda' },
          detail: { text: `${evWeek.length} evento(s) agendado(s) esta semana` },
          level: { text: evWeek.length > 0 ? 'Agendado' : 'Livre', badgeTone: evWeek.length > 0 ? 'info' : 'neutral' },
        });
      }

      if (can('employees')) {
        const expiringWeek = activeEmployees.filter(
          (e) => e.contractEndDate && e.contractEndDate >= start && e.contractEndDate <= end,
        );
        if (expiringWeek.length > 0) {
          rows.push({
            area: { text: 'Contratos' },
            detail: { text: `${expiringWeek.length} contrato(s) terminam esta semana` },
            level: { text: 'Crítico', badgeTone: 'danger' },
          });
        }
      }

      return {
        intent: c.intent,
        source: `Visão Geral · Semana (${formatDateRange(start, end)})`,
        sourceModule: 'Visão Geral',
        lead: leadText,
        metrics: metrics.slice(0, 4),
        metricsNote: restricted.length > 0 ? `Secções omitidas por permissão: ${restricted.join(', ')}.` : undefined,
        table: {
          title: `Visão geral da semana — ${formatDateRange(start, end)}`,
          subtitle: 'Segunda a domingo',
          filename: `visao-geral-semana-${start}`,
          columns: [
            { key: 'area', label: 'Área', strong: true },
            { key: 'detail', label: 'Situação' },
            { key: 'level', label: 'Estado' },
          ],
          rows,
        },
        followUps: ['Como está o pulso da equipa esta semana?', 'Gera a visão geral do mês', 'Visão geral de hoje'],
      };
    }

    // ── 3. Visão geral do mês ──────────────────────────────────────────────
    case 'overview.briefingMonth': {
      const prev = prevMonthPeriod(monthPrefix);
      const rows: Record<string, AssistantCell>[] = [];
      const metrics: AssistantMetric[] = [];
      const restricted: string[] = [];
      let leadParts: string[] = [];

      if (can('employees')) {
        const hires = activeEmployees.filter((e) => e.joinDate?.startsWith(monthPrefix)).length;
        const limit30 = addDaysIso(today, 30);
        const expiring = activeEmployees.filter(
          (e) => e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limit30,
        ).length;
        metrics.push({ label: 'Quadro ativo', value: String(activeEmployees.length) });
        rows.push({
          area: { text: 'Colaboradores' },
          detail: { text: `${activeEmployees.length} ativos · ${hires} admissão(ões) no mês · ${expiring} contratos (30d)` },
          level: {
            text: expiring > 0 ? 'Atenção' : 'Estável',
            badgeTone: expiring > 0 ? 'warning' : 'success',
          },
        });
        leadParts.push(`**${activeEmployees.length} colaboradores ativos**`);
      } else restricted.push('Funcionários');

      if (can('attendance')) {
        const cur = summarizeAttendance(data.attendance.filter((r) => r.date.startsWith(monthPrefix)));
        const prv = summarizeAttendance(data.attendance.filter((r) => r.date.startsWith(prev)));
        const delta = prv.total > 0 && cur.total > 0 ? cur.presenceRate - prv.presenceRate : null;
        metrics.push({ label: 'Presença no mês', value: cur.total > 0 ? `${cur.presenceRate}%` : '—' });
        rows.push({
          area: { text: 'Assiduidade' },
          detail: {
            text: cur.total
              ? `${cur.presenceRate}% presença (${cur.absent} faltas, ${cur.late} atrasos)${
                  delta !== null ? ` · ${delta >= 0 ? '+' : ''}${delta} p.p. vs mês anterior` : ''
                }`
              : `Sem marcações em ${c.periodLabel}`,
          },
          level: {
            text: cur.total === 0 ? 'Sem dados' : cur.presenceRate >= 90 ? 'Saudável' : 'Acompanhar',
            badgeTone: cur.total === 0 ? 'neutral' : cur.presenceRate >= 90 ? 'success' : 'warning',
          },
        });
        if (cur.total > 0) leadParts.push(`presença de **${cur.presenceRate}%**`);
      } else restricted.push('Frequência');

      if (can('leave')) {
        const pending = data.leaveRequests.filter((r) => r.status === 'Pendente').length;
        metrics.push({ label: 'Férias pendentes', value: String(pending) });
        rows.push({
          area: { text: 'Férias e licenças' },
          detail: { text: `${pending} pedido(s) à espera de decisão` },
          level: { text: pending > 0 ? 'Decidir' : 'Em dia', badgeTone: pending > 0 ? 'warning' : 'success' },
        });
      } else restricted.push('Férias');

      if (can('payroll')) {
        const pt = computePayrollTotals(monthPrefix, data, activeEmployees);
        metrics.push({
          label: pt.estimated ? 'Folha est. líquida' : 'Folha líquida',
          value: `${formatMoney(pt.net)} AOA`,
        });
        rows.push({
          area: { text: 'Folha salarial' },
          detail: {
            text: pt.estimated
              ? `Estimativa em memória: ${formatMoney(pt.net)} AOA líquidos`
              : `${pt.paid + pt.approved}/${pt.totalEntries} fechados · ${pt.drafts} em rascunho`,
          },
          level: {
            text: pt.drafts > 0 ? 'Rascunho' : pt.estimated ? 'Estimada' : 'Validada',
            badgeTone: pt.drafts > 0 ? 'warning' : pt.estimated ? 'info' : 'success',
          },
        });
      } else restricted.push('Folha');

      return {
        intent: c.intent,
        source: `Visão Geral · ${c.periodLabel}`,
        sourceModule: 'Visão Geral',
        lead:
          leadParts.length > 0
            ? `Visão geral de **${c.periodLabel}**: ${leadParts.join(' e ')}.`
            : `Visão geral executiva de **${c.periodLabel}** gerada com os módulos disponíveis.`,
        metrics: metrics.slice(0, 4),
        metricsNote: restricted.length > 0 ? `Secções omitidas por permissão: ${restricted.join(', ')}.` : undefined,
        table: {
          title: `Resumo executivo — ${c.periodLabel}`,
          subtitle: 'Indicadores consolidados',
          filename: `visao-geral-mes-${monthPrefix}`,
          columns: [
            { key: 'area', label: 'Área', strong: true },
            { key: 'detail', label: 'Resumo' },
            { key: 'level', label: 'Estado' },
          ],
          rows,
        },
        followUps: ['Qual é a saúde geral do RH?', 'Compara o custo de pessoal com o mês passado', 'Visão geral da semana'],
      };
    }

    // ── 4. Pulso da equipa (Seg–Dom) ───────────────────────────────────────
    case 'overview.pulse': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const { start } = weekBounds(today);
      const days = Array.from({ length: 7 }, (_, idx) => {
        const iso = addDaysIso(start, idx);
        const recs = data.attendance.filter((r) => r.date === iso);
        const s = summarizeAttendance(recs);
        return { iso, label: `${WEEKDAYS_SHORT[idx]} (${iso.slice(8, 10)})`, ...s };
      });
      const withData = days.filter((d) => d.total > 0);
      const best = [...withData].sort((a, b) => b.presenceRate - a.presenceRate)[0];
      const worst = [...withData].sort((a, b) => a.presenceRate - b.presenceRate || b.absent - a.absent)[0];

      return {
        intent: c.intent,
        source: `Visão Geral · Pulso (${formatDateRange(start, addDaysIso(start, 6))})`,
        sourceModule: 'Visão Geral',
        lead: best && worst
          ? `Melhor dia da semana: **${best.label}** (${best.presenceRate}% presença). Dia mais fraco: **${worst.label}** (${worst.presenceRate}%).`
          : 'Ainda não há marcações suficientes nesta semana para calcular o pulso da equipa.',
        metrics: [
          { label: 'Dias com registo', value: `${withData.length}/7` },
          { label: 'Melhor dia', value: best ? `${best.presenceRate}%` : '—' },
          { label: 'Pior dia', value: worst ? `${worst.presenceRate}%` : '—' },
          { label: 'Faltas na semana', value: String(days.reduce((s, d) => s + d.absent, 0)) },
        ],
        table: {
          title: 'Pulso semanal por dia',
          subtitle: 'Segunda a domingo',
          filename: `visao-geral-pulso-${start}`,
          columns: [
            { key: 'day', label: 'Dia', strong: true },
            { key: 'detail', label: 'Presenças / Atrasos / Faltas' },
            { key: 'rate', label: 'Presença', num: true },
          ],
          rows: days.map((d) => ({
            day: { text: d.label, sub: d.iso === today ? 'Hoje' : undefined },
            detail: { text: d.total ? `${d.present}P · ${d.late}A · ${d.absent}F` : 'Sem registo' },
            rate:
              d.total === 0
                ? { text: '—', badgeTone: 'neutral' }
                : {
                    text: `${d.presenceRate}%`,
                    badgeTone: d.presenceRate >= 90 ? 'success' : d.presenceRate >= 75 ? 'warning' : 'danger',
                  },
          })),
        },
        followUps: ['Visão geral da semana', 'Qual é a tendência de presenças nos últimos 6 meses?'],
      };
    }

    // ── 5. Taxa de assiduidade e pontualidade ──────────────────────────────
    case 'overview.attendanceRate': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const prev = prevMonthPeriod(monthPrefix);
      const cur = summarizeAttendance(data.attendance.filter((r) => r.date.startsWith(monthPrefix)));
      const prv = summarizeAttendance(data.attendance.filter((r) => r.date.startsWith(prev)));
      const delta = cur.total > 0 && prv.total > 0 ? cur.presenceRate - prv.presenceRate : null;

      return {
        intent: c.intent,
        source: `Visão Geral · ${c.periodLabel}`,
        sourceModule: 'Visão Geral',
        lead:
          cur.total === 0
            ? `Não há registos de frequência em **${c.periodLabel}**.`
            : `Em **${c.periodLabel}**, a taxa de presença é de **${cur.presenceRate}%** e a pontualidade está em **${cur.punctualityRate}%**${
                delta !== null ? ` (${delta >= 0 ? '+' : ''}${delta} p.p. face a ${formatPeriod(prev)})` : ''
              }.`,
        metrics: [
          { label: 'Presença', value: cur.total ? `${cur.presenceRate}%` : '—' },
          { label: 'Pontualidade', value: cur.attended ? `${cur.punctualityRate}%` : '—' },
          { label: 'Variação', value: delta !== null ? `${delta >= 0 ? '+' : ''}${delta} p.p.` : '—' },
          { label: 'Registos', value: String(cur.total) },
        ],
        table: {
          title: `Comparação ${c.periodLabel} vs ${formatPeriod(prev)}`,
          subtitle: 'Taxas consolidadas',
          filename: `visao-geral-assiduidade-${monthPrefix}`,
          columns: [
            { key: 'metric', label: 'Indicador', strong: true },
            { key: 'current', label: c.periodLabel, num: true },
            { key: 'previous', label: formatPeriod(prev), num: true },
          ],
          rows: [
            { metric: { text: 'Taxa de presença' }, current: { text: `${cur.presenceRate}%` }, previous: { text: prv.total ? `${prv.presenceRate}%` : '—' } },
            { metric: { text: 'Pontualidade' }, current: { text: `${cur.punctualityRate}%` }, previous: { text: prv.attended ? `${prv.punctualityRate}%` : '—' } },
            { metric: { text: 'Atrasos' }, current: { text: String(cur.late) }, previous: { text: String(prv.late) } },
            { metric: { text: 'Faltas' }, current: { text: String(cur.absent) }, previous: { text: String(prv.absent) } },
          ],
        },
        followUps: ['Qual é a tendência de presenças nos últimos 6 meses?', 'Quem faltou mais de 3 vezes este mês?'],
      };
    }

    // ── 6. Tendência de assiduidade (6 meses) ──────────────────────────────
    case 'overview.attendanceTrend': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const months = lastMonths(monthPrefix, 6).map((m) => ({
        ...m,
        ...summarizeAttendance(data.attendance.filter((r) => r.date.startsWith(m.key))),
      }));
      const active = months.filter((m) => m.total > 0);
      const peak = [...active].sort((a, b) => b.presenceRate - a.presenceRate)[0];
      const low = [...active].sort((a, b) => a.presenceRate - b.presenceRate)[0];
      const trend =
        active.length >= 2
          ? active[active.length - 1].presenceRate - active[0].presenceRate > 2
            ? 'Em melhoria'
            : active[active.length - 1].presenceRate - active[0].presenceRate < -2
              ? 'Em queda'
              : 'Estável'
          : 'Insuficiente';

      return {
        intent: c.intent,
        source: 'Visão Geral · Últimos 6 meses',
        sourceModule: 'Visão Geral',
        lead:
          active.length === 0
            ? 'Sem histórico de frequência nos últimos 6 meses para traçar a tendência.'
            : `Tendência **${trend.toLowerCase()}**: pico em **${peak.label}** (${peak.presenceRate}%) e mínimo em **${low.label}** (${low.presenceRate}%).`,
        metrics: [
          { label: 'Tendência', value: trend },
          { label: 'Pico', value: peak ? `${peak.presenceRate}%` : '—' },
          { label: 'Mínimo', value: low ? `${low.presenceRate}%` : '—' },
          { label: 'Meses c/ dados', value: `${active.length}/6` },
        ],
        table: {
          title: 'Evolução de assiduidade (6 meses)',
          subtitle: 'Espelha o gráfico da Visão Geral',
          filename: `visao-geral-tendencia-${monthPrefix}`,
          columns: [
            { key: 'month', label: 'Mês', strong: true },
            { key: 'detail', label: 'Presenças / Faltas' },
            { key: 'rate', label: 'Taxa', num: true },
          ],
          rows: months.map((m) => ({
            month: { text: m.label },
            detail: { text: m.total ? `${m.attended} presenças · ${m.absent} faltas` : 'Sem registos' },
            rate:
              m.total === 0
                ? { text: '—', badgeTone: 'neutral' }
                : { text: `${m.presenceRate}%`, badgeTone: m.presenceRate >= 90 ? 'success' : 'warning' },
          })),
        },
        followUps: ['Qual é a taxa de assiduidade este mês?', 'Como está o pulso da equipa esta semana?'],
      };
    }

    // ── 7. Ausentes hoje ───────────────────────────────────────────────────
    case 'overview.absentToday': {
      if (!can('attendance') && !can('leave')) return denied('Frequência', c.intent);
      const absIds = new Set<string>();
      const rows: Record<string, AssistantCell>[] = [];
      let faltaCount = 0;
      let feriasCount = 0;

      if (can('attendance')) {
        for (const r of data.attendance) {
          if (r.date !== today || r.status !== 'Ausente') continue;
          absIds.add(r.employeeId);
          faltaCount += 1;
          rows.push({
            name: { text: r.employee, sub: r.department || 'Sem depto.' },
            reason: { text: r.justification ? `Justificada: ${r.justification}` : 'Falta registada' },
            status: { text: r.justification ? 'Justificada' : 'Falta', badgeTone: r.justification ? 'warning' : 'danger' },
          });
        }
      }
      if (can('leave')) {
        for (const l of activeLeavesOn(data.leaveRequests, today, today)) {
          if (absIds.has(l.employeeId)) continue;
          absIds.add(l.employeeId);
          feriasCount += 1;
          rows.push({
            name: { text: l.employee, sub: l.department || 'Sem depto.' },
            reason: { text: `${l.type} (${formatDateRange(l.startDate, l.endDate)})` },
            status: { text: l.type, badgeTone: 'info' },
          });
        }
      }

      return {
        intent: c.intent,
        source: `Visão Geral · ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead:
          rows.length === 0
            ? 'Não há ausências nem férias registadas para hoje.'
            : `Hoje estão ausentes **${rows.length} colaboradores** (${faltaCount} por falta registada e ${feriasCount} em férias/licença).`,
        metrics: [
          { label: 'Total ausentes', value: String(rows.length) },
          { label: 'Faltas hoje', value: String(faltaCount) },
          { label: 'Férias/licenças', value: String(feriasCount) },
        ],
        table: rows.length
          ? {
              title: `Ausências de hoje — ${formatDateShort(today)}`,
              subtitle: 'Faltas registadas e licenças aprovadas',
              filename: `visao-geral-ausentes-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'reason', label: 'Motivo' },
                { key: 'status', label: 'Tipo' },
              ],
              rows,
            }
          : undefined,
        followUps: ['Quem chegou atrasado hoje?', 'Há algum departamento com pouca gente hoje?'],
      };
    }

    // ── 8. Atrasados hoje ──────────────────────────────────────────────────
    case 'overview.lateToday': {
      if (!can('attendance')) return denied('Frequência', c.intent);
      const lateToday = data.attendance.filter((r) => r.date === today && r.status === 'Atraso');
      const monthLateByEmp = new Map<string, number>();
      for (const r of data.attendance) {
        if (r.date.startsWith(monthPrefix) && r.status === 'Atraso') {
          monthLateByEmp.set(r.employeeId, (monthLateByEmp.get(r.employeeId) ?? 0) + 1);
        }
      }

      const defaultTolerance = data.shifts[0]?.toleranceMinutes;
      return {
        intent: c.intent,
        source: `Visão Geral · ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead:
          lateToday.length === 0
            ? 'Nenhum atraso registado hoje.'
            : `Hoje **${lateToday.length} ${lateToday.length === 1 ? 'colaborador chegou' : 'colaboradores chegaram'} atrasado(s)**.`,
        metrics: [
          { label: 'Atrasados hoje', value: String(lateToday.length) },
          { label: 'Tolerância', value: defaultTolerance !== undefined ? `${defaultTolerance} min` : '—' },
        ],
        table: lateToday.length
          ? {
              title: `Atrasos de hoje — ${formatDateShort(today)}`,
              subtitle: `Acumulado de ${c.periodLabel}`,
              filename: `visao-geral-atrasos-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'entry', label: 'Entrada' },
                { key: 'month', label: 'No mês', num: true },
              ],
              rows: lateToday.map((r) => ({
                name: { text: r.employee, sub: r.department || 'Sem depto.' },
                entry: { text: r.entry || '—' },
                month: {
                  text: `${monthLateByEmp.get(r.employeeId) ?? 1}x`,
                  badgeTone: (monthLateByEmp.get(r.employeeId) ?? 1) >= 3 ? 'danger' : 'warning',
                },
              })),
            }
          : undefined,
        followUps: ['Quem não veio hoje?', 'Quem chegou atrasado mais de 3 vezes este mês?'],
      };
    }

    // ── 9. Resumo do quadro ────────────────────────────────────────────────
    case 'overview.workforceSummary': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const efetivos = activeEmployees.filter((e) => e.contract === 'Efetivo').length;
      const prazo = activeEmployees.filter((e) => e.contract === 'Contrato').length;
      const estagio = activeEmployees.filter((e) => e.contract === 'Estágio').length;
      const recent90 = activeEmployees.filter(
        (e) => e.joinDate && e.joinDate >= addDaysIso(today, -90),
      ).length;

      return {
        intent: c.intent,
        source: 'Visão Geral · Quadro de pessoal',
        sourceModule: 'Visão Geral',
        lead: `A empresa tem **${activeEmployees.length} colaboradores ativos** (${efetivos} efetivos, ${prazo} a contrato e ${estagio} estágios) e ${inactiveEmployees.length} inativos.`,
        metrics: [
          { label: 'Ativos', value: String(activeEmployees.length) },
          { label: 'Efetivos', value: String(efetivos) },
          { label: 'Contrato', value: String(prazo) },
          { label: 'Estágios', value: String(estagio) },
        ],
        table: {
          title: 'Composição do quadro',
          subtitle: `Admissões nos últimos 90 dias: ${recent90}`,
          filename: `visao-geral-quadro-${today}`,
          columns: [
            { key: 'cat', label: 'Vínculo', strong: true },
            { key: 'share', label: 'Peso' },
            { key: 'count', label: 'Total', num: true },
          ],
          rows: [
            { cat: { text: 'Efetivo' }, share: { text: `${activeEmployees.length ? Math.round((efetivos / activeEmployees.length) * 100) : 0}%` }, count: { text: String(efetivos) } },
            { cat: { text: 'Contrato a prazo' }, share: { text: `${activeEmployees.length ? Math.round((prazo / activeEmployees.length) * 100) : 0}%` }, count: { text: String(prazo) } },
            { cat: { text: 'Estágio' }, share: { text: `${activeEmployees.length ? Math.round((estagio / activeEmployees.length) * 100) : 0}%` }, count: { text: String(estagio) } },
            { cat: { text: 'Inativos' }, share: { text: 'Fora do quadro ativo' }, count: { text: String(inactiveEmployees.length) } },
          ],
        },
        followUps: ['Como está a equipa dividida por departamento?', 'Que riscos de renovação ou saída temos?'],
      };
    }

    // ── 10. Distribuição por departamento ──────────────────────────────────
    case 'overview.departmentBreakdown': {
      if (!can('employees') && !can('departments')) return denied('Departamentos', c.intent);
      const counts = new Map<string, number>();
      for (const e of activeEmployees) {
        const key = e.department?.trim() || 'Sem departamento';
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const list = [...counts.entries()]
        .map(([name, count]) => ({
          name,
          count,
          pct: activeEmployees.length > 0 ? Math.round((count / activeEmployees.length) * 100) : 0,
        }))
        .sort((a, b) => b.count - a.count);

      return {
        intent: c.intent,
        source: 'Visão Geral · Departamentos',
        sourceModule: 'Visão Geral',
        lead: list.length
          ? `A equipa está distribuída por **${list.length} departamento(s)**. Maior equipa: **${list[0].name}** (${list[0].count} pessoas, ${list[0].pct}%).`
          : 'Ainda não há colaboradores ativos atribuídos a departamentos.',
        metrics: [
          { label: 'Departamentos', value: String(list.length) },
          { label: 'Maior área', value: list[0]?.name ?? '—' },
          { label: 'Ativos', value: String(activeEmployees.length) },
        ],
        table: list.length
          ? {
              title: 'Distribuição por departamento',
              subtitle: 'Espelha o gráfico da Visão Geral',
              filename: `visao-geral-departamentos-${today}`,
              columns: [
                { key: 'name', label: 'Departamento', strong: true },
                { key: 'pct', label: 'Peso', num: true },
                { key: 'count', label: 'Ativos', num: true },
              ],
              rows: list.map((d) => ({
                name: { text: d.name },
                pct: { text: `${d.pct}%` },
                count: { text: String(d.count) },
              })),
            }
          : undefined,
        followUps: ['Resume o quadro da empresa', 'Há algum departamento com pouca gente hoje?'],
      };
    }

    // ── 11. Risco de renovação / saída ─────────────────────────────────────
    case 'overview.turnoverRisk': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const limit30 = addDaysIso(today, 30);
      const limit60 = addDaysIso(today, 60);
      const rows: Record<string, AssistantCell>[] = [];
      let d30 = 0;
      let d60 = 0;
      let docsExpiring = 0;

      for (const e of activeEmployees) {
        if (e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limit60) {
          const days = daysBetween(today, e.contractEndDate);
          if (e.contractEndDate <= limit30) d30 += 1;
          else d60 += 1;
          rows.push({
            name: { text: e.name, sub: `${e.contract} · ${e.department || 'Sem depto.'}` },
            detail: { text: `Termina em ${days} dia(s) (${formatDateShort(e.contractEndDate)})` },
            risk: { text: days <= 30 ? 'Urgente' : 'Planear', badgeTone: days <= 30 ? 'danger' : 'warning' },
          });
        }
        if (e.documentExpiresAt && e.documentExpiresAt <= limit60) {
          docsExpiring += 1;
        }
      }

      return {
        intent: c.intent,
        source: 'Visão Geral · Riscos de renovação',
        sourceModule: 'Visão Geral',
        lead:
          d30 + d60 + docsExpiring === 0
            ? 'Nenhum risco imediato de expiração de contrato ou documento nos próximos 60 dias.'
            : `Há **${d30} contrato(s) a terminar em 30 dias**, ${d60} entre 31–60 dias e **${docsExpiring} documento(s)** caducados ou a vencer.`,
        metrics: [
          { label: 'Contratos (30d)', value: String(d30) },
          { label: 'Contratos (31–60d)', value: String(d60) },
          { label: 'Docs. (60d)', value: String(docsExpiring) },
        ],
        table: rows.length
          ? {
              title: 'Contratos próximos do vencimento',
              subtitle: 'Próximos 60 dias',
              filename: `visao-geral-riscos-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'detail', label: 'Prazo' },
                { key: 'risk', label: 'Risco' },
              ],
              rows: rows.slice(0, 10),
            }
          : undefined,
        followUps: ['Que documentos estão a caducar?', 'O que devo fazer primeiro hoje?'],
      };
    }

    // ── 12. Documentos a caducar ───────────────────────────────────────────
    case 'overview.expiringDocuments': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const limit60 = addDaysIso(today, 60);
      const list = activeEmployees
        .filter((e) => e.documentExpiresAt && e.documentExpiresAt <= limit60)
        .map((e) => ({ emp: e, days: daysBetween(today, e.documentExpiresAt!) }))
        .sort((a, b) => a.days - b.days);
      const expired = list.filter((item) => item.days < 0).length;

      return {
        intent: c.intent,
        source: 'Visão Geral · Validade documental',
        sourceModule: 'Visão Geral',
        lead:
          list.length === 0
            ? 'Todos os documentos com validade registada estão em dia para os próximos 60 dias.'
            : `Encontrei **${list.length} documento(s)** em alerta (${expired} já caducados e ${list.length - expired} a vencer em 60 dias).`,
        metrics: [
          { label: 'Caducados', value: String(expired) },
          { label: 'A vencer (60d)', value: String(list.length - expired) },
        ],
        table: list.length
          ? {
              title: 'Documentos caducados ou a caducar',
              subtitle: 'BI, passaporte e cartão de residente',
              filename: `visao-geral-docs-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'doc', label: 'Documento' },
                { key: 'state', label: 'Estado' },
              ],
              rows: list.slice(0, 10).map(({ emp, days }) => ({
                name: { text: emp.name, sub: emp.department || 'Sem depto.' },
                doc: { text: `${emp.documentType || 'Documento'} · ${formatDateShort(emp.documentExpiresAt!)}` },
                state: {
                  text: days < 0 ? `Vencido há ${Math.abs(days)}d` : `Em ${days}d`,
                  badgeTone: days < 0 || days <= 15 ? 'danger' : 'warning',
                },
              })),
            }
          : undefined,
        followUps: ['Qual é a qualidade dos nossos dados?', 'Que riscos de renovação ou saída temos?'],
      };
    }

    // ── 13. Qualidade cadastral ────────────────────────────────────────────
    case 'overview.dataQuality': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const fields = [
        { label: 'NIF', count: activeEmployees.filter((e) => Boolean(e.nif?.trim())).length },
        { label: 'BI / Documento', count: activeEmployees.filter((e) => Boolean(e.documentNumber?.trim())).length },
        { label: 'NISS', count: activeEmployees.filter((e) => Boolean(e.niss?.trim())).length },
        { label: 'IBAN', count: activeEmployees.filter((e) => Boolean(e.iban?.trim())).length },
        { label: 'Categoria prof.', count: activeEmployees.filter((e) => Boolean(e.professionalCategory?.trim())).length },
        { label: 'Contacto emerg.', count: activeEmployees.filter((e) => Boolean(e.emergencyContactPhone?.trim())).length },
      ];
      const totalSlots = activeEmployees.length * fields.length;
      const filledSlots = fields.reduce((s, f) => s + f.count, 0);
      const score = totalSlots > 0 ? Math.round((filledSlots / totalSlots) * 100) : 100;
      const completeCount = activeEmployees.filter((e) => missingQualityFields(e).length === 0).length;

      return {
        intent: c.intent,
        source: 'Visão Geral · Qualidade dos dados',
        sourceModule: 'Visão Geral',
        lead: `O índice de completude cadastral está em **${score}%**, com **${completeCount}/${activeEmployees.length} fichas completas** nos campos essenciais.`,
        metrics: [
          { label: 'Completude', value: `${score}%` },
          { label: 'Fichas completas', value: `${completeCount}/${activeEmployees.length}` },
          { label: 'Em falta', value: String(activeEmployees.length - completeCount) },
        ],
        table: {
          title: 'Preenchimento por campo',
          subtitle: 'Base: colaboradores ativos',
          filename: `visao-geral-qualidade-dados-${today}`,
          columns: [
            { key: 'field', label: 'Campo', strong: true },
            { key: 'ratio', label: 'Preenchidos' },
            { key: 'pct', label: 'Taxa', num: true },
          ],
          rows: fields.map((f) => {
            const pct = activeEmployees.length ? Math.round((f.count / activeEmployees.length) * 100) : 100;
            return {
              field: { text: f.label },
              ratio: { text: `${f.count}/${activeEmployees.length}` },
              pct: { text: `${pct}%`, badgeTone: pct >= 90 ? 'success' : pct >= 70 ? 'warning' : 'danger' },
            };
          }),
        },
        followUps: ['Qual é a saúde geral do RH?', 'Que documentos estão a caducar?'],
      };
    }

    // ── 14. Fila priorizada de acções ──────────────────────────────────────
    case 'overview.actionQueue': {
      const queue: { priority: number; area: string; action: string; tone: 'danger' | 'warning' | 'info'; badge: string }[] = [];

      if (can('leave')) {
        const pend = data.leaveRequests.filter((r) => r.status === 'Pendente').length;
        if (pend > 0) {
          queue.push({ priority: 1, area: 'Aprovações', action: `Decidir ${pend} pedido(s) de férias/licença pendente(s)`, tone: 'danger', badge: 'Crítico' });
        }
      }
      if (can('employees')) {
        const limit30 = addDaysIso(today, 30);
        const expiring = activeEmployees.filter(
          (e) => e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limit30,
        ).length;
        if (expiring > 0) {
          queue.push({ priority: 2, area: 'Contratos', action: `Rever ${expiring} contrato(s) a terminar em 30 dias`, tone: 'danger', badge: 'Urgente' });
        }
        const docsMissing = activeEmployees.filter((e) => missingCoreDocs(e).length > 0).length;
        if (docsMissing > 0) {
          queue.push({ priority: 4, area: 'Fichas', action: `Completar NIF/BI/NISS/IBAN de ${docsMissing} colaborador(es)`, tone: 'info', badge: 'Regularizar' });
        }
      }
      if (can('payroll')) {
        const drafts = payroll.filter((e) => e.period === monthPrefix && e.status === 'Rascunho').length;
        if (drafts > 0) {
          queue.push({ priority: 3, area: 'Folha', action: `Validar ${drafts} lançamento(s) em rascunho de ${c.periodLabel}`, tone: 'warning', badge: 'Atenção' });
        }
      }
      if (can('attendance')) {
        const abs = data.attendance.filter((r) => r.date.startsWith(monthPrefix) && r.status === 'Ausente').length;
        if (abs > 0) {
          queue.push({ priority: 3, area: 'Frequência', action: `Acompanhar ${abs} falta(s) registada(s) em ${c.periodLabel}`, tone: abs >= 5 ? 'danger' : 'warning', badge: abs >= 5 ? 'Crítico' : 'Atenção' });
        }
      }
      queue.sort((a, b) => a.priority - b.priority);

      return {
        intent: c.intent,
        source: `Visão Geral · Prioridades de ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead:
          queue.length === 0
            ? 'Sem pendências prioritárias hoje — todos os módulos visíveis estão em dia.'
            : `Tens **${queue.length} prioridade(s)** hoje. Primeira acção recomendada: **${queue[0].action}**.`,
        metrics: [
          { label: 'Total na fila', value: String(queue.length) },
          { label: 'Críticas/urgentes', value: String(queue.filter((q) => q.tone === 'danger').length) },
        ],
        table: queue.length
          ? {
              title: 'O que fazer primeiro hoje',
              subtitle: 'Ordenado por criticidade',
              filename: `visao-geral-prioridades-${today}`,
              columns: [
                { key: 'area', label: 'Área', strong: true },
                { key: 'action', label: 'Acção recomendada' },
                { key: 'level', label: 'Prioridade' },
              ],
              rows: queue.map((q) => ({
                area: { text: q.area },
                action: { text: q.action },
                level: { text: q.badge, badgeTone: q.tone },
              })),
            }
          : undefined,
        followUps: ['Visão geral de hoje', 'Qual é a saúde geral do RH?'],
      };
    }

    // ── 15. Resumo executivo da folha ──────────────────────────────────────
    case 'overview.payrollSnapshot': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      const pt = computePayrollTotals(monthPrefix, data, activeEmployees);
      const closedPct =
        pt.totalEntries > 0 ? Math.round(((pt.approved + pt.paid) / pt.totalEntries) * 100) : 0;

      return {
        intent: c.intent,
        source: `Visão Geral · Folha ${c.periodLabel}`,
        sourceModule: 'Visão Geral',
        lead: pt.estimated
          ? `A folha de **${c.periodLabel}** ainda não tem lançamentos oficiais. Estimativa atual: **${formatMoney(pt.net)} AOA líquidos** (${formatMoney(pt.employerCost)} AOA custo total).`
          : `Folha de **${c.periodLabel}**: **${formatMoney(pt.net)} AOA líquidos**, ${closedPct}% validados e ${pt.drafts} em rascunho.`,
        metrics: [
          { label: 'Total líquido', value: `${formatMoney(pt.net)} AOA` },
          { label: 'Custo empresa', value: `${formatMoney(pt.employerCost)} AOA` },
          { label: 'INSS + IRT', value: `${formatMoney(pt.inssEmployee + pt.inssEmployer + pt.irt)} AOA` },
          { label: 'Fechado', value: pt.estimated ? 'Estim.' : `${closedPct}%` },
        ],
        table: {
          title: `Snapshot financeiro — ${c.periodLabel}`,
          subtitle: pt.estimated ? 'Cálculo estimado em memória' : `${pt.totalEntries} lançamento(s)`,
          filename: `visao-geral-folha-${monthPrefix}`,
          columns: [
            { key: 'item', label: 'Rubrica', strong: true },
            { key: 'value', label: 'Valor (AOA)', num: true },
          ],
          rows: [
            { item: { text: 'Total bruto' }, value: { text: formatMoney(pt.gross) } },
            { item: { text: 'INSS trabalhador' }, value: { text: formatMoney(pt.inssEmployee) } },
            { item: { text: 'INSS empresa' }, value: { text: formatMoney(pt.inssEmployer) } },
            { item: { text: 'IRT retido' }, value: { text: formatMoney(pt.irt) } },
            { item: { text: 'Total líquido' }, value: { text: formatMoney(pt.net) } },
            { item: { text: 'Estado' }, value: { text: pt.estimated ? 'Por gerar' : `${pt.drafts} Rasc. / ${pt.approved} Apr. / ${pt.paid} Pagos` } },
          ],
        },
        followUps: ['Compara o custo de pessoal com o mês passado', 'Gera a visão geral do mês'],
      };
    }

    // ── 16. Comparação de custo salarial ───────────────────────────────────
    case 'overview.costComparison': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      const prev = prevMonthPeriod(monthPrefix);
      const cur = computePayrollTotals(monthPrefix, data, activeEmployees);
      const prv = computePayrollTotals(prev, data, activeEmployees);
      const diff = cur.employerCost - prv.employerCost;
      const pct = prv.employerCost > 0 ? Math.round((diff / prv.employerCost) * 1000) / 10 : 0;

      return {
        intent: c.intent,
        source: `Visão Geral · ${c.periodLabel} vs ${formatPeriod(prev)}`,
        sourceModule: 'Visão Geral',
        lead: `O custo total estimado em **${c.periodLabel}** é de **${formatMoney(cur.employerCost)} AOA**, uma variação de **${diff >= 0 ? '+' : ''}${formatMoney(diff)} AOA (${pct >= 0 ? '+' : ''}${pct}%)** face a ${formatPeriod(prev)}.`,
        metrics: [
          { label: c.periodLabel, value: `${formatMoney(cur.employerCost)} AOA` },
          { label: formatPeriod(prev), value: `${formatMoney(prv.employerCost)} AOA` },
          { label: 'Diferença', value: `${diff >= 0 ? '+' : ''}${formatMoney(diff)} AOA` },
          { label: 'Variação', value: `${pct >= 0 ? '+' : ''}${pct}%` },
        ],
        table: {
          title: 'Comparação mensal de custos',
          subtitle: 'Bruto, líquido e custo total da empresa',
          filename: `visao-geral-custos-${monthPrefix}`,
          columns: [
            { key: 'label', label: 'Rubrica', strong: true },
            { key: 'cur', label: c.periodLabel, num: true },
            { key: 'prv', label: formatPeriod(prev), num: true },
          ],
          rows: [
            { label: { text: 'Bruto' }, cur: { text: formatMoney(cur.gross) }, prv: { text: formatMoney(prv.gross) } },
            { label: { text: 'Líquido' }, cur: { text: formatMoney(cur.net) }, prv: { text: formatMoney(prv.net) } },
            { label: { text: 'INSS empresa' }, cur: { text: formatMoney(cur.inssEmployer) }, prv: { text: formatMoney(prv.inssEmployer) } },
            { label: { text: 'Custo total' }, cur: { text: formatMoney(cur.employerCost) }, prv: { text: formatMoney(prv.employerCost) } },
          ],
        },
        followUps: ['Resumo da folha deste mês', 'Gera a visão geral do mês'],
      };
    }

    // ── 17. Agenda integrada de hoje ───────────────────────────────────────
    case 'overview.todayAgenda': {
      const rows: Record<string, AssistantCell>[] = [];
      const holiday = ANGOLA_HOLIDAYS.find((h) => h.mmdd === mmddToday);
      if (holiday) {
        rows.push({
          type: { text: 'Feriado', badgeTone: 'brand' },
          title: { text: holiday.label },
          detail: { text: 'Feriado nacional de Angola' },
        });
      }
      if (can('events')) {
        for (const ev of events.filter((e) => e.date === today && e.status !== 'Cancelado')) {
          rows.push({
            type: { text: ev.type, badgeTone: 'info' },
            title: { text: ev.title },
            detail: { text: `${ev.startTime || '—'} · ${ev.location || 'Sem local'}` },
          });
        }
        const recentCirc = circulars.filter(
          (circ) => circ.status === 'Publicado' && circ.publishedAt && daysBetween(circ.publishedAt, today) <= 3,
        );
        for (const circ of recentCirc.slice(0, 3)) {
          rows.push({
            type: { text: 'Comunicado', badgeTone: 'neutral' },
            title: { text: circ.title },
            detail: { text: formatDateShort(circ.publishedAt!.slice(0, 10)) },
          });
        }
      }
      if (can('employees')) {
        for (const emp of activeEmployees.filter((e) => e.birthDate?.slice(5, 10) === mmddToday)) {
          rows.push({
            type: { text: 'Aniversário', badgeTone: 'success' },
            title: { text: emp.name },
            detail: { text: emp.department || 'Equipa' },
          });
        }
      }

      return {
        intent: c.intent,
        source: `Visão Geral · Agenda ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead:
          rows.length === 0
            ? 'Dia tranquilo — sem feriados, eventos, aniversários ou comunicados recentes para hoje.'
            : `Hoje tens **${rows.length} item(ns)** na agenda integrada${holiday ? `, incluindo o feriado **${holiday.label}**` : ''}.`,
        metrics: [{ label: 'Itens de hoje', value: String(rows.length) }],
        table: rows.length
          ? {
              title: `Agenda integrada — ${formatDateShort(today)}`,
              subtitle: 'Eventos, feriados, aniversários e comunicados',
              filename: `visao-geral-agenda-${today}`,
              columns: [
                { key: 'title', label: 'Assunto', strong: true },
                { key: 'detail', label: 'Detalhe' },
                { key: 'type', label: 'Tipo' },
              ],
              rows,
            }
          : undefined,
        followUps: ['Visão geral de hoje', 'Quem não veio hoje?'],
      };
    }

    // ── 18. Cobertura operacional hoje ─────────────────────────────────────
    case 'overview.coverageCheck': {
      if (!can('employees')) return denied('Funcionários', c.intent);
      const absentIds = new Set<string>();
      if (can('leave')) {
        for (const l of activeLeavesOn(data.leaveRequests, today, today)) absentIds.add(l.employeeId);
      }
      if (can('attendance')) {
        for (const r of data.attendance) {
          if (r.date === today && r.status === 'Ausente') absentIds.add(r.employeeId);
        }
      }
      const byDept = new Map<string, { total: number; out: number }>();
      for (const e of activeEmployees) {
        const key = e.department?.trim() || 'Sem departamento';
        const cur = byDept.get(key) ?? { total: 0, out: 0 };
        cur.total += 1;
        if (absentIds.has(e.id)) cur.out += 1;
        byDept.set(key, cur);
      }
      const list = [...byDept.entries()]
        .map(([dept, v]) => ({
          dept,
          available: v.total - v.out,
          total: v.total,
          pct: v.total > 0 ? Math.round(((v.total - v.out) / v.total) * 100) : 100,
        }))
        .sort((a, b) => a.pct - b.pct);
      const lowCoverage = list.filter((d) => d.pct < COVERAGE_THRESHOLD);

      return {
        intent: c.intent,
        source: `Visão Geral · Cobertura ${formatDateShort(today)}`,
        sourceModule: 'Visão Geral',
        lead:
          lowCoverage.length === 0
            ? `Todos os departamentos estão com cobertura igual ou superior a **${COVERAGE_THRESHOLD}%** hoje.`
            : `**${lowCoverage.length} departamento(s)** abaixo de ${COVERAGE_THRESHOLD}% de cobertura hoje (mínimo: **${lowCoverage[0].dept}** com ${lowCoverage[0].pct}%).`,
        metrics: [
          { label: 'Limiar', value: `${COVERAGE_THRESHOLD}%` },
          { label: 'Em alerta', value: String(lowCoverage.length) },
          { label: 'Ausentes hoje', value: String(absentIds.size) },
        ],
        table: {
          title: `Cobertura por departamento — ${formatDateShort(today)}`,
          subtitle: `Alerta abaixo de ${COVERAGE_THRESHOLD}%`,
          filename: `visao-geral-cobertura-${today}`,
          columns: [
            { key: 'dept', label: 'Departamento', strong: true },
            { key: 'ratio', label: 'Disponíveis' },
            { key: 'pct', label: 'Cobertura', num: true },
          ],
          rows: list.map((d) => ({
            dept: { text: d.dept },
            ratio: { text: `${d.available}/${d.total}` },
            pct: {
              text: `${d.pct}%`,
              badgeTone: d.pct < COVERAGE_THRESHOLD ? 'danger' : d.pct < 90 ? 'warning' : 'success',
            },
          })),
        },
        followUps: ['Quem não veio hoje?', 'Visão geral de hoje'],
      };
    }

    // ── 19. Alterações recentes (24h / 7 dias) ─────────────────────────────
    case 'overview.recentChanges': {
      const recent = activity.filter((a) => daysBetween(a.at, today) <= 7);
      const last24 = recent.filter((a) => daysBetween(a.at, today) <= 1).length;
      const byKind = new Map<string, number>();
      for (const a of recent) {
        byKind.set(a.kind, (byKind.get(a.kind) ?? 0) + 1);
      }

      return {
        intent: c.intent,
        source: 'Visão Geral · Últimos 7 dias',
        sourceModule: 'Visão Geral',
        lead:
          recent.length === 0
            ? 'Sem alterações registadas na aplicação nos últimos 7 dias.'
            : `Foram registadas **${recent.length} alteração(ões)** nos últimos 7 dias (${last24} nas últimas 24h).`,
        metrics: [
          { label: 'Últimos 7 dias', value: String(recent.length) },
          { label: 'Últimas 24h', value: String(last24) },
          { label: 'Áreas tocadas', value: String(byKind.size) },
        ],
        table: recent.length
          ? {
              title: 'Registos recentes de actividade',
              subtitle: 'Últimos 7 dias',
              filename: `visao-geral-alteracoes-${today}`,
              columns: [
                { key: 'msg', label: 'Acção', strong: true },
                { key: 'actor', label: 'Utilizador' },
                { key: 'when', label: 'Data' },
              ],
              rows: recent.slice(0, 8).map((a) => ({
                msg: { text: a.message },
                actor: { text: a.actor || 'Sistema' },
                when: { text: formatDateShort(a.at.slice(0, 10)) },
              })),
            }
          : undefined,
        followUps: ['Visão geral da semana', 'O que devo fazer primeiro hoje?'],
      };
    }

    // ── 20. Saúde geral do RH (Score 0–100) ────────────────────────────────
    case 'overview.healthScore': {
      // Ponderação aprovada: 30 assiduidade / 20 aprovações / 20 dados / 15 contratos / 15 folha
      const attRecs = can('attendance')
        ? data.attendance.filter((r) => r.date.startsWith(monthPrefix))
        : [];
      const attPct = attRecs.length > 0 ? summarizeAttendance(attRecs).presenceRate : 100;
      const attScore = Math.round((attPct / 100) * 30);

      const pendingLeaves = can('leave')
        ? data.leaveRequests.filter((r) => r.status === 'Pendente').length
        : 0;
      const apprScore = Math.max(0, 20 - pendingLeaves * 4);

      const totalDocSlots = activeEmployees.length * 4;
      const filledDocSlots = activeEmployees.reduce(
        (sum, e) => sum + (4 - missingCoreDocs(e).length),
        0,
      );
      const dataPct = can('employees') && totalDocSlots > 0
        ? Math.round((filledDocSlots / totalDocSlots) * 100)
        : 100;
      const dataScore = Math.round((dataPct / 100) * 20);

      const limit30 = addDaysIso(today, 30);
      const expiring = can('employees')
        ? activeEmployees.filter(
            (e) => e.contractEndDate && e.contractEndDate >= today && e.contractEndDate <= limit30,
          ).length
        : 0;
      const contractScore = Math.max(0, 15 - expiring * 3);

      const payrollEntries = can('payroll')
        ? payroll.filter((e) => e.period === monthPrefix)
        : [];
      const drafts = payrollEntries.filter((e) => e.status === 'Rascunho').length;
      const payrollScore =
        !can('payroll') || payrollEntries.length === 0
          ? 12
          : Math.round(((payrollEntries.length - drafts) / payrollEntries.length) * 15);

      const totalScore = Math.min(100, Math.max(0, attScore + apprScore + dataScore + contractScore + payrollScore));
      const rating = totalScore >= 85 ? 'Excelente' : totalScore >= 65 ? 'Saudável' : totalScore >= 45 ? 'Atenção' : 'Crítico';
      const tone = totalScore >= 85 ? 'success' : totalScore >= 65 ? 'info' : totalScore >= 45 ? 'warning' : 'danger';

      return {
        intent: c.intent,
        source: `Visão Geral · Saúde de RH (${c.periodLabel})`,
        sourceModule: 'Visão Geral',
        lead: `A pontuação geral de saúde de RH em **${c.periodLabel}** é de **${totalScore}/100** (**${rating}**).`,
        metrics: [
          { label: 'Pontuação global', value: `${totalScore}/100` },
          { label: 'Classificação', value: rating },
          { label: 'Assiduidade', value: `${attScore}/30` },
          { label: 'Dados', value: `${dataScore}/20` },
        ],
        table: {
          title: 'Decomposição do score de RH',
          subtitle: 'Pesos: 30 / 20 / 20 / 15 / 15',
          filename: `visao-geral-saude-rh-${monthPrefix}`,
          columns: [
            { key: 'pillar', label: 'Pilar', strong: true },
            { key: 'detail', label: 'Base do cálculo' },
            { key: 'score', label: 'Pontos', num: true },
          ],
          rows: [
            { pillar: { text: 'Assiduidade' }, detail: { text: attRecs.length ? `${attPct}% presença` : 'Sem registos (neutro)' }, score: { text: `${attScore}/30` } },
            { pillar: { text: 'Aprovações em dia' }, detail: { text: `${pendingLeaves} pendente(s)` }, score: { text: `${apprScore}/20` } },
            { pillar: { text: 'Qualidade dos dados' }, detail: { text: `${dataPct}% preenchido` }, score: { text: `${dataScore}/20` } },
            { pillar: { text: 'Contratos' }, detail: { text: `${expiring} a vencer em 30d` }, score: { text: `${contractScore}/15` } },
            { pillar: { text: 'Fecho da folha' }, detail: { text: payrollEntries.length ? `${drafts} rascunho(s)` : 'Sem lançamentos' }, score: { text: `${payrollScore}/15`, badgeTone: tone } },
          ],
        },
        followUps: ['O que devo fazer primeiro hoje?', 'Gera a visão geral do mês'],
      };
    }

    default:
      return null;
  }
}
