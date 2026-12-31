import {
  type AttendanceRecord,
  type Employee,
  type LeaveRequest,
  type PayrollEntry,
  payrollNet,
} from '../../mockData';
import { formatDateRange, formatDateShort } from '../dates';
import { formatMoney } from '../money';
import { canView, type ModuleId } from '../permissions';
import type {
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
  AssistantMetric,
  AssistantResult,
} from './engine';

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

const rangesOverlap = (aStart: string, aEnd: string, bStart: string, bEnd: string) =>
  Boolean(aStart && aEnd && bStart && bEnd && aStart <= bEnd && bStart <= aEnd);

const requiresAttachment = (type: LeaveRequest['type']) =>
  type === 'Médica' || type === 'Maternidade';

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

const getPendingLeaves = (leaveRequests: LeaveRequest[]) =>
  leaveRequests
    .filter((r) => r.status === 'Pendente')
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

const getDraftPayroll = (payroll: PayrollEntry[], period: string) =>
  payroll
    .filter((e) => e.period === period && e.status === 'Rascunho')
    .sort((a, b) => a.employee.localeCompare(b.employee));

const getAttendanceExceptions = (attendance: AttendanceRecord[], period?: string) =>
  attendance
    .filter(
      (r) =>
        (!period || r.date.startsWith(period)) &&
        (r.status === 'Atraso' || r.status === 'Ausente') &&
        !r.notes?.trim(),
    )
    .sort((a, b) => b.date.localeCompare(a.date));

interface LeaveEvaluation {
  request: LeaveRequest;
  conflicts: LeaveRequest[];
  insufficientBalance: boolean;
  availableBalance: number;
  missingAttachment: boolean;
  safe: boolean;
}

function findLeaveConflicts(
  target: LeaveRequest,
  allRequests: LeaveRequest[],
): LeaveRequest[] {
  const dept = (target.department || '').trim().toLowerCase();
  if (!dept) return [];
  return allRequests.filter(
    (other) =>
      other.id !== target.id &&
      other.employeeId !== target.employeeId &&
      (other.status === 'Aprovada' || other.status === 'Pendente') &&
      (other.department || '').trim().toLowerCase() === dept &&
      rangesOverlap(target.startDate, target.endDate, other.startDate, other.endDate),
  );
}

function evaluateLeaves(
  pending: LeaveRequest[],
  allRequests: LeaveRequest[],
  data: AssistantDataContext,
): LeaveEvaluation[] {
  return pending.map((request) => {
    const conflicts = findLeaveConflicts(request, allRequests);
    const bal = data.leaveBalance(request.employeeId);
    const availableBalance = bal?.available ?? 0;
    const insufficientBalance =
      request.type === 'Férias' && request.workingDays > availableBalance;
    const missingAttachment =
      requiresAttachment(request.type) && !request.attachmentName?.trim();
    const safe =
      conflicts.length === 0 && !insufficientBalance && !missingAttachment;
    return {
      request,
      conflicts,
      insufficientBalance,
      availableBalance,
      missingAttachment,
      safe,
    };
  });
}

function entryGross(e: PayrollEntry): number {
  return e.calculation
    ? e.calculation.gross
    : (e.salary || 0) + (e.allowances || 0) + (e.overtime || 0);
}

function entryNet(e: PayrollEntry): number {
  return e.calculation ? e.calculation.net : payrollNet(e);
}

/** Classificação das 20 novas intenções da tela Aprovações. */
export function classifyApprovalsIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  // Deixa passar a pergunta de auditoria (atividade da equipa).
  if (/(aprovacoes|rejeicoes).*registad/.test(n)) return null;

  // E. Histórico, decisões e impacto
  if (/(impacto|se eu aprovar tudo|aprovar tudo)/.test(n)) {
    return { intent: 'approvals.impactSummary', label: 'Impacto das aprovações' };
  }
  if (/(taxa de aprovacao|aprovamos vs rejeitamos|quantos pedidos aprovamos|percentagem de aprovacao)/.test(n)) {
    return { intent: 'approvals.approvalRate', label: 'Taxa de aprovação' };
  }
  if (/(motivos? (mais comuns )?de rejeicao|porque (e que )?rejeitamos|pedidos rejeitados)/.test(n)) {
    return { intent: 'approvals.rejectionReasons', label: 'Motivos de rejeição' };
  }
  if (
    /(historico de decisoes|ja aprovei|aprovei ou rejeitei|decisoes recentes|ultimas decisoes)/.test(n) &&
    !/(auditoria)/.test(n)
  ) {
    return { intent: 'approvals.recentDecisions', label: 'Histórico de decisões' };
  }

  // A. Briefings e filas consolidadas
  if (
    /(aprovac|decis)/.test(n) &&
    /(hoje|do dia|diario)/.test(n) &&
    !/\b(atividade|auditoria|acao|acoes)\b/.test(n)
  ) {
    return { intent: 'approvals.briefingDay', label: 'Aprovações de hoje' };
  }
  if (
    /(aprovac|decis)/.test(n) &&
    /(semana|semanal)/.test(n) &&
    !/\b(atividade|auditoria)\b|rejeicoes foram/.test(n)
  ) {
    return { intent: 'approvals.briefingWeek', label: 'Aprovações da semana' };
  }
  if (
    /(fila de aprovac|aprovacoes? por tipo|dividida a fila)/.test(n) ||
    (/por tipo/.test(n) && /aprovac/.test(n))
  ) {
    return { intent: 'approvals.queueBreakdown', label: 'Divisão da fila' };
  }
  if (
    /(departamentos?|equipas?)/.test(n) &&
    /(mais aprovac|pendencias por equipa|aprovacoes? pendentes)/.test(n)
  ) {
    return { intent: 'approvals.byDepartment', label: 'Pendências por departamento' };
  }

  // B. Pedidos de ausência e validações
  if (/(aprovar sem risco|sem risco|prontos? para aprovacao|posso aprovar)/.test(n)) {
    return { intent: 'approvals.safeToApprove', label: 'Pedidos prontos para aprovação' };
  }
  if (/(deviam ter sido decidid|inicio atrasado|pedidos? em atraso)/.test(n)) {
    return { intent: 'approvals.overdueLeave', label: 'Pedidos em atraso' };
  }
  if (
    /(pedido[s]? pendentes?|por aprovar)/.test(n) &&
    /(conflito|sobreposicao)/.test(n)
  ) {
    return { intent: 'approvals.leaveConflicts', label: 'Conflitos em pedidos pendentes' };
  }
  if (/(excede o saldo|saldo insuficiente|verificar saldo|saldo dos pedidos)/.test(n)) {
    return { intent: 'approvals.insufficientBalance', label: 'Validação de saldo' };
  }
  if (/(sem anexo|falta comprovativo|comprovativo em falta|anexo em falta)/.test(n)) {
    return { intent: 'approvals.missingAttachments', label: 'Pedidos sem anexo' };
  }
  if (
    /(pedidos? pendentes?|por aprovar)/.test(n) &&
    /(por tipo|separa|licencas medicas)/.test(n)
  ) {
    return { intent: 'approvals.leaveByType', label: 'Pedidos pendentes por tipo' };
  }

  // C. Aprovações de folha salarial
  if (
    /(impedimento|bloqueio|sem iban|desconto alto)/.test(n) &&
    /(rascunho|aprovac|folha)/.test(n) &&
    !/(que lancamentos ainda estao)/.test(n)
  ) {
    return { intent: 'approvals.payrollBlockers', label: 'Impedimentos na folha' };
  }
  if (/(valor|total)/.test(n) && /(rascunho|folha por aprovar|por aprovar)/.test(n)) {
    return { intent: 'approvals.payrollValue', label: 'Valor da folha por aprovar' };
  }
  if (/(folha|lancamentos?).*(aguardam aprovacao|por aprovar)/.test(n)) {
    return { intent: 'approvals.payrollPending', label: 'Folha por aprovar' };
  }

  // D. Exceções de ponto
  if (/(mais excecoes|recorrentes? na fila de ponto|quem tem mais pontos)/.test(n)) {
    return { intent: 'approvals.repeatExceptions', label: 'Exceções recorrentes' };
  }
  if (/(faltas? por justificar|nao tem justificacao|ainda nao tem justificacao)/.test(n)) {
    return { intent: 'approvals.unjustifiedAbsences', label: 'Faltas sem justificação' };
  }
  if (/(excecoes? de ponto|pontos? sem observac|pontos? por rever)/.test(n)) {
    return { intent: 'approvals.attendanceExceptions', label: 'Exceções de ponto' };
  }

  return null;
}

/** Executa qualquer uma das 20 novas intenções da tela Aprovações. */
export function runApprovalsQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
  todayOverride?: string,
): AssistantResult | null {
  if (
    !c.intent ||
    !c.intent.startsWith('approvals.') ||
    c.intent === 'approvals.summary' ||
    c.intent === 'approvals.stale' ||
    c.intent === 'approvals.priority'
  ) {
    return null;
  }

  const today = todayOverride ?? isoToday();
  const can = (m: ModuleId) => canView(data.permissions, m);
  const canApprovals = can('approvals');
  const payroll = data.payroll ?? [];
  const empById = new Map<string, Employee>(data.employees.map((e) => [e.id, e]));

  const pendingLeaves = can('leave') || canApprovals ? getPendingLeaves(data.leaveRequests) : [];
  const draftPayroll = can('payroll') ? getDraftPayroll(payroll, c.period) : [];
  const attExceptions = can('attendance') || canApprovals
    ? getAttendanceExceptions(data.attendance, c.period)
    : [];

  switch (c.intent) {
    // ── 1. Briefing de aprovações de hoje ──────────────────────────────────
    case 'approvals.briefingDay': {
      if (!canApprovals && !can('leave') && !can('payroll') && !can('attendance')) {
        return denied('Aprovações', c.intent);
      }
      const soonLimit = addDaysIso(today, 3);
      const urgentLeaves = pendingLeaves.filter((r) => r.startDate <= soonLimit);
      const todayExceptions = attExceptions.filter((r) => r.date === today);
      const rows: Record<string, AssistantCell>[] = [];
      const metrics: AssistantMetric[] = [];
      const restricted: string[] = [];

      if (can('leave') || canApprovals) {
        metrics.push({ label: 'Ausências urg. (≤3d)', value: String(urgentLeaves.length) });
        rows.push({
          queue: { text: 'Pedidos de ausência' },
          detail: { text: `${urgentLeaves.length} urgente(s) de ${pendingLeaves.length} pendente(s)` },
          status: {
            text: urgentLeaves.length > 0 ? 'Urgente' : pendingLeaves.length > 0 ? 'Normal' : 'Em dia',
            badgeTone: urgentLeaves.length > 0 ? 'danger' : pendingLeaves.length > 0 ? 'warning' : 'success',
          },
        });
      }
      if (can('payroll')) {
        metrics.push({ label: 'Folha rascunho', value: String(draftPayroll.length) });
        rows.push({
          queue: { text: 'Folha salarial' },
          detail: { text: `${draftPayroll.length} lançamento(s) por aprovar em ${c.periodLabel}` },
          status: {
            text: draftPayroll.length > 0 ? 'Por aprovar' : 'Em dia',
            badgeTone: draftPayroll.length > 0 ? 'warning' : 'success',
          },
        });
      } else restricted.push('Folha');

      if (can('attendance') || canApprovals) {
        metrics.push({ label: 'Pontos hoje', value: String(todayExceptions.length) });
        rows.push({
          queue: { text: 'Exceções de ponto' },
          detail: { text: `${todayExceptions.length} hoje · ${attExceptions.length} no período` },
          status: {
            text: todayExceptions.length > 0 ? 'Rever' : attExceptions.length > 0 ? 'Acompanhar' : 'Em dia',
            badgeTone: todayExceptions.length > 0 ? 'warning' : attExceptions.length > 0 ? 'info' : 'success',
          },
        });
      }

      const totalToday = urgentLeaves.length + draftPayroll.length + todayExceptions.length;
      return {
        intent: c.intent,
        source: `Aprovações · ${formatDateShort(today)}`,
        sourceModule: 'Aprovações',
        lead:
          totalToday === 0
            ? 'Nada urgente à espera da sua decisão hoje nas filas disponíveis.'
            : `Hoje tem **${urgentLeaves.length} ausência(s) urgentes**, **${draftPayroll.length} lançamento(s) de folha** e **${todayExceptions.length} exceção(ões) de ponto de hoje** para decidir.`,
        metrics: metrics.slice(0, 4),
        metricsNote: restricted.length ? `Secções omitidas por permissão: ${restricted.join(', ')}.` : undefined,
        table: {
          title: `Resumo de aprovações — ${formatDateShort(today)}`,
          subtitle: 'As 3 filas reais de decisão',
          filename: `aprovacoes-hoje-${today}`,
          columns: [
            { key: 'queue', label: 'Fila', strong: true },
            { key: 'detail', label: 'Situação' },
            { key: 'status', label: 'Estado' },
          ],
          rows,
          note: 'O Assistente é só leitura — decida na tela Aprovações.',
        },
        followUps: [
          'Que pedidos posso aprovar sem risco?',
          'Qual é o impacto total se eu aprovar tudo?',
          'Aprovações desta semana',
        ],
      };
    }

    // ── 2. Aprovações desta semana ─────────────────────────────────────────
    case 'approvals.briefingWeek': {
      if (!canApprovals && !can('leave') && !can('payroll') && !can('attendance')) {
        return denied('Aprovações', c.intent);
      }
      const { start, end } = weekBounds(today);
      const weekLeaves = pendingLeaves.filter((r) => rangesOverlap(r.startDate, r.endDate, start, end));
      const weekExceptions = attExceptions.filter((r) => r.date >= start && r.date <= end);
      const rows: Record<string, AssistantCell>[] = [
        {
          queue: { text: 'Ausências na semana' },
          detail: { text: `${weekLeaves.length} pedido(s) pendente(s) cruzam esta semana` },
          status: { text: weekLeaves.length ? 'Decidir' : 'Livre', badgeTone: weekLeaves.length ? 'warning' : 'success' },
        },
        {
          queue: { text: 'Exceções de ponto (semana)' },
          detail: { text: `${weekExceptions.length} atraso(s)/falta(s) sem observações` },
          status: { text: weekExceptions.length ? 'Rever' : 'Limpo', badgeTone: weekExceptions.length ? 'info' : 'success' },
        },
      ];
      if (can('payroll')) {
        rows.push({
          queue: { text: 'Folha do período' },
          detail: { text: `${draftPayroll.length} lançamento(s) em rascunho` },
          status: { text: draftPayroll.length ? 'Por aprovar' : 'Validada', badgeTone: draftPayroll.length ? 'warning' : 'success' },
        });
      }

      return {
        intent: c.intent,
        source: `Aprovações · Semana (${formatDateRange(start, end)})`,
        sourceModule: 'Aprovações',
        lead: `Para a semana **${formatDateRange(start, end)}**, há **${weekLeaves.length} pedido(s) de ausência**, **${weekExceptions.length} exceção(ões) de ponto** e **${draftPayroll.length} rascunho(s) de folha**.`,
        metrics: [
          { label: 'Ausências', value: String(weekLeaves.length) },
          { label: 'Pontos (sem.)', value: String(weekExceptions.length) },
          { label: 'Folha rascunho', value: can('payroll') ? String(draftPayroll.length) : '—' },
        ],
        table: {
          title: `Aprovações da semana — ${formatDateRange(start, end)}`,
          subtitle: 'Segunda a domingo',
          filename: `aprovacoes-semana-${start}`,
          columns: [
            { key: 'queue', label: 'Fila', strong: true },
            { key: 'detail', label: 'Situação' },
            { key: 'status', label: 'Estado' },
          ],
          rows,
        },
        followUps: ['Resumo de aprovações de hoje', 'Como está dividida a fila de aprovações?'],
      };
    }

    // ── 3. Divisão da fila (3 barras) ──────────────────────────────────────
    case 'approvals.queueBreakdown': {
      if (!canApprovals && !can('leave') && !can('payroll') && !can('attendance')) {
        return denied('Aprovações', c.intent);
      }
      const pLeave = pendingLeaves.length;
      const pPay = can('payroll') ? draftPayroll.length : 0;
      const pAtt = attExceptions.length;
      const total = pLeave + pPay + pAtt;
      const pct = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);

      return {
        intent: c.intent,
        source: `Aprovações · ${c.periodLabel}`,
        sourceModule: 'Aprovações',
        lead:
          total === 0
            ? 'A fila de aprovações está completamente vazia.'
            : `Há **${total} item(ns)** em fila: ${pLeave} ausência(s) (${pct(pLeave)}%), ${pPay} folha(s) (${pct(pPay)}%) e ${pAtt} ponto(s) (${pct(pAtt)}%).`,
        metrics: [
          { label: 'Total na fila', value: String(total) },
          { label: 'Ausências', value: `${pLeave} (${pct(pLeave)}%)` },
          { label: 'Folha', value: can('payroll') ? `${pPay} (${pct(pPay)}%)` : '—' },
          { label: 'Ponto', value: `${pAtt} (${pct(pAtt)}%)` },
        ],
        table: {
          title: 'Composição das 3 filas',
          subtitle: 'Espelha a barra de progresso de Aprovações',
          filename: `aprovacoes-fila-${today}`,
          columns: [
            { key: 'queue', label: 'Fila', strong: true },
            { key: 'pct', label: 'Peso', num: true },
            { key: 'count', label: 'Pendentes', num: true },
          ],
          rows: [
            { queue: { text: 'Pedidos de ausência' }, pct: { text: `${pct(pLeave)}%` }, count: { text: String(pLeave), badgeTone: pLeave ? 'warning' : 'success' } },
            ...(can('payroll')
              ? [{ queue: { text: 'Folha em rascunho' }, pct: { text: `${pct(pPay)}%` }, count: { text: String(pPay), badgeTone: (pPay ? 'brand' : 'success') as AssistantCell['badgeTone'] } }]
              : []),
            { queue: { text: 'Exceções de ponto' }, pct: { text: `${pct(pAtt)}%` }, count: { text: String(pAtt), badgeTone: pAtt ? 'info' : 'success' } },
          ],
        },
        followUps: ['Que departamentos têm mais aprovações pendentes?', 'Qual é o impacto total se eu aprovar tudo?'],
      };
    }

    // ── 4. Pendências por departamento ─────────────────────────────────────
    case 'approvals.byDepartment': {
      if (!canApprovals && !can('leave') && !can('payroll') && !can('attendance')) {
        return denied('Aprovações', c.intent);
      }
      const map = new Map<string, { leave: number; payroll: number; att: number }>();
      const bump = (deptRaw: string, field: 'leave' | 'payroll' | 'att') => {
        const key = deptRaw?.trim() || 'Sem departamento';
        const cur = map.get(key) ?? { leave: 0, payroll: 0, att: 0 };
        cur[field] += 1;
        map.set(key, cur);
      };
      for (const r of pendingLeaves) bump(r.department, 'leave');
      for (const e of draftPayroll) bump(e.department, 'payroll');
      for (const a of attExceptions) bump(a.department, 'att');

      const sorted = [...map.entries()]
        .map(([dept, v]) => ({ dept, ...v, total: v.leave + v.payroll + v.att }))
        .sort((a, b) => b.total - a.total);

      return {
        intent: c.intent,
        source: `Aprovações · Por departamento`,
        sourceModule: 'Aprovações',
        lead:
          sorted.length === 0
            ? 'Sem aprovações pendentes em nenhum departamento.'
            : `Departamento com maior carga: **${sorted[0].dept}** (${sorted[0].total} pendência(s)).`,
        metrics: [
          { label: 'Departamentos c/ fila', value: String(sorted.length) },
          { label: 'Maior fila', value: sorted[0]?.dept ?? '—' },
          { label: 'Total itens', value: String(sorted.reduce((s, d) => s + d.total, 0)) },
        ],
        table: sorted.length
          ? {
              title: 'Aprovações pendentes por departamento',
              subtitle: 'Ausências + folha + exceções de ponto',
              filename: `aprovacoes-departamentos-${today}`,
              columns: [
                { key: 'dept', label: 'Departamento', strong: true },
                { key: 'detail', label: 'Detalhe' },
                { key: 'total', label: 'Total', num: true },
              ],
              rows: sorted.map((d) => ({
                dept: { text: d.dept },
                detail: { text: `${d.leave} aus. · ${d.payroll} folha · ${d.att} ponto` },
                total: { text: String(d.total), badgeTone: d.total >= 5 ? 'danger' : 'warning' },
              })),
            }
          : undefined,
        followUps: ['Como está dividida a fila de aprovações?', 'Que pedidos pendentes têm conflito de equipa?'],
      };
    }

    // ── 5. Pedidos em atraso (<= 48h ou passados) ──────────────────────────
    case 'approvals.overdueLeave': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const limit48 = addDaysIso(today, 2);
      const list = pendingLeaves.filter((r) => r.startDate <= limit48);

      return {
        intent: c.intent,
        source: `Aprovações · Prazos críticos`,
        sourceModule: 'Aprovações',
        lead:
          list.length === 0
            ? 'Nenhum pedido pendente começa nas próximas 48 horas ou está em atraso.'
            : `Há **${list.length} pedido(s) pendente(s)** que já passaram da data de início ou começam nas próximas 48 horas.`,
        metrics: [
          { label: 'Já iniciados', value: String(list.filter((r) => r.startDate < today).length) },
          { label: 'Em até 48h', value: String(list.filter((r) => r.startDate >= today).length) },
        ],
        table: list.length
          ? {
              title: 'Pedidos urgentes ou em atraso',
              subtitle: 'Ordenado por data de início',
              filename: `aprovacoes-atraso-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'period', label: 'Período' },
                { key: 'state', label: 'Urgência' },
              ],
              rows: list.map((r) => ({
                name: { text: r.employee, sub: `${r.type} · ${r.department || '—'}` },
                period: { text: formatDateRange(r.startDate, r.endDate) },
                state: {
                  text: r.startDate < today ? 'Em atraso' : 'Começa em ≤48h',
                  badgeTone: 'danger',
                },
              })),
            }
          : undefined,
        followUps: ['Que pedidos posso aprovar sem risco?', 'Que pedidos pendentes têm conflito de equipa?'],
      };
    }

    // ── 6. Conflitos nos pedidos pendentes ─────────────────────────────────
    case 'approvals.leaveConflicts': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const evaluated = evaluateLeaves(pendingLeaves, data.leaveRequests, data).filter(
        (ev) => ev.conflicts.length > 0,
      );

      return {
        intent: c.intent,
        source: 'Aprovações · Conflitos de equipa',
        sourceModule: 'Aprovações',
        lead:
          evaluated.length === 0
            ? 'Nenhum pedido pendente tem conflito de datas no mesmo departamento.'
            : `**${evaluated.length} pedido(s) pendente(s)** sobrepõem-se a outras ausências do mesmo departamento.`,
        metrics: [
          { label: 'Com conflito', value: String(evaluated.length) },
          { label: 'Total pendentes', value: String(pendingLeaves.length) },
        ],
        table: evaluated.length
          ? {
              title: 'Pedidos pendentes com sobreposição',
              subtitle: 'Cruzado com ausências aprovadas e pendentes do mesmo departamento',
              filename: `aprovacoes-conflitos-${today}`,
              columns: [
                { key: 'name', label: 'Pedido', strong: true },
                { key: 'with', label: 'Sobrepõe-se a' },
                { key: 'status', label: 'Risco' },
              ],
              rows: evaluated.map((ev) => ({
                name: {
                  text: ev.request.employee,
                  sub: `${ev.request.department} · ${formatDateRange(ev.request.startDate, ev.request.endDate)}`,
                },
                with: {
                  text: ev.conflicts
                    .map((cf) => `${cf.employee.split(/\s+/)[0]} (${cf.status})`)
                    .join(', '),
                },
                status: {
                  text: ev.conflicts.some((cf) => cf.status === 'Aprovada') ? 'Alto' : 'Atenção',
                  badgeTone: ev.conflicts.some((cf) => cf.status === 'Aprovada') ? 'danger' : 'warning',
                },
              })),
            }
          : undefined,
        followUps: ['Que pedidos posso aprovar sem risco?', 'Algum pedido pendente excede o saldo de férias?'],
      };
    }

    // ── 7. Validação de saldo de férias ────────────────────────────────────
    case 'approvals.insufficientBalance': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const vacationPending = pendingLeaves.filter((r) => r.type === 'Férias');
      const evaluated = evaluateLeaves(vacationPending, data.leaveRequests, data);
      const over = evaluated.filter((ev) => ev.insufficientBalance);

      return {
        intent: c.intent,
        source: 'Aprovações · Validação de saldo',
        sourceModule: 'Aprovações',
        lead:
          over.length === 0
            ? `Todos os **${vacationPending.length} pedido(s) de férias pendentes** cabem no saldo disponível.`
            : `**${over.length} pedido(s) de férias** excedem o saldo disponível do colaborador.`,
        metrics: [
          { label: 'Excedem saldo', value: String(over.length) },
          { label: 'Férias pendentes', value: String(vacationPending.length) },
        ],
        table: over.length
          ? {
              title: 'Pedidos com saldo insuficiente',
              subtitle: 'Comparação dias úteis pedidos vs saldo disponível',
              filename: `aprovacoes-saldo-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'detail', label: 'Pedido / Saldo' },
                { key: 'diff', label: 'Défice', num: true },
              ],
              rows: over.map((ev) => ({
                name: { text: ev.request.employee, sub: ev.request.department || '—' },
                detail: { text: `${ev.request.workingDays} d pedidos · ${ev.availableBalance} d disp.` },
                diff: {
                  text: `-${ev.request.workingDays - ev.availableBalance} d`,
                  badgeTone: 'danger',
                },
              })),
            }
          : undefined,
        followUps: ['Que pedidos posso aprovar sem risco?', 'Que pedidos pendentes estão sem anexo?'],
      };
    }

    // ── 8. Pedidos sem anexo ───────────────────────────────────────────────
    case 'approvals.missingAttachments': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const noAttach = pendingLeaves.filter((r) => !r.attachmentName?.trim());
      const critical = noAttach.filter((r) => requiresAttachment(r.type));

      return {
        intent: c.intent,
        source: 'Aprovações · Comprovativos',
        sourceModule: 'Aprovações',
        lead:
          critical.length === 0
            ? noAttach.length === 0
              ? 'Todos os pedidos pendentes têm anexo.'
              : `Nenhuma licença médica/maternidade sem comprovativo. Há ${noAttach.length} outro(s) pedido(s) sem anexo (não obrigatório).`
            : `Há **${critical.length} licença(s) médica(s)/maternidade sem anexo obrigatório**.`,
        metrics: [
          { label: 'Obrigatório em falta', value: String(critical.length) },
          { label: 'Total sem anexo', value: String(noAttach.length) },
        ],
        table: noAttach.length
          ? {
              title: 'Pedidos pendentes sem anexo',
              subtitle: 'Anexo obrigatório em Médica e Maternidade',
              filename: `aprovacoes-sem-anexo-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'type', label: 'Tipo' },
                { key: 'req', label: 'Exigência' },
              ],
              rows: noAttach.map((r) => ({
                name: { text: r.employee, sub: formatDateRange(r.startDate, r.endDate) },
                type: { text: r.type },
                req: requiresAttachment(r.type)
                  ? { text: 'Obrigatório', badgeTone: 'danger' }
                  : { text: 'Opcional', badgeTone: 'neutral' },
              })),
            }
          : undefined,
        followUps: ['Que pedidos posso aprovar sem risco?', 'Separa os pedidos pendentes por tipo'],
      };
    }

    // ── 9. Pedidos pendentes por tipo ──────────────────────────────────────
    case 'approvals.leaveByType': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const byType = new Map<LeaveRequest['type'], { count: number; days: number }>();
      for (const r of pendingLeaves) {
        const cur = byType.get(r.type) ?? { count: 0, days: 0 };
        cur.count += 1;
        cur.days += r.workingDays;
        byType.set(r.type, cur);
      }
      const list = [...byType.entries()].sort((a, b) => b[1].count - a[1].count);

      return {
        intent: c.intent,
        source: 'Aprovações · Tipos de ausência',
        sourceModule: 'Aprovações',
        lead:
          list.length === 0
            ? 'Não há pedidos de ausência pendentes neste momento.'
            : `Estão pendentes **${pendingLeaves.length} pedido(s)** em ${list.length} tipo(s), somando **${pendingLeaves.reduce((s, r) => s + r.workingDays, 0)} dias úteis**.`,
        metrics: [
          { label: 'Total pendentes', value: String(pendingLeaves.length) },
          { label: 'Dias úteis', value: String(pendingLeaves.reduce((s, r) => s + r.workingDays, 0)) },
        ],
        table: list.length
          ? {
              title: 'Pedidos pendentes por tipo',
              subtitle: 'Contagem e soma de dias úteis',
              filename: `aprovacoes-tipos-${today}`,
              columns: [
                { key: 'type', label: 'Tipo', strong: true },
                { key: 'count', label: 'Pedidos', num: true },
                { key: 'days', label: 'Dias úteis', num: true },
              ],
              rows: list.map(([type, v]) => ({
                type: { text: type },
                count: { text: String(v.count) },
                days: { text: `${v.days} d` },
              })),
            }
          : undefined,
        followUps: ['Qual é a taxa de aprovação de pedidos?', 'Que pedidos pendentes estão sem anexo?'],
      };
    }

    // ── 10. Pedidos seguros para aprovar ───────────────────────────────────
    case 'approvals.safeToApprove': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const evaluated = evaluateLeaves(pendingLeaves, data.leaveRequests, data);
      const safe = evaluated.filter((ev) => ev.safe);
      const blocked = evaluated.length - safe.length;

      return {
        intent: c.intent,
        source: 'Aprovações · Pré-validação',
        sourceModule: 'Aprovações',
        lead:
          evaluated.length === 0
            ? 'Não existem pedidos pendentes para avaliar.'
            : `**${safe.length} de ${evaluated.length} pedido(s)** passam em todas as verificações (sem conflito, saldo OK e anexo obrigatório presente)${blocked > 0 ? `. ${blocked} pedem atenção` : ''}.`,
        metrics: [
          { label: 'Prontos', value: String(safe.length) },
          { label: 'Com alertas', value: String(blocked) },
          { label: 'Total pendentes', value: String(evaluated.length) },
        ],
        table: evaluated.length
          ? {
              title: 'Validação dos pedidos pendentes',
              subtitle: 'Anexo obrigatório em Médica e Maternidade',
              filename: `aprovacoes-seguros-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'check', label: 'Verificação' },
                { key: 'status', label: 'Estado' },
              ],
              rows: evaluated.map((ev) => {
                const issues: string[] = [];
                if (ev.conflicts.length) issues.push('conflito');
                if (ev.insufficientBalance) issues.push('saldo');
                if (ev.missingAttachment) issues.push('anexo');
                return {
                  name: {
                    text: ev.request.employee,
                    sub: `${ev.request.type} · ${formatDateRange(ev.request.startDate, ev.request.endDate)}`,
                  },
                  check: { text: ev.safe ? 'Sem impedimentos' : `Rever: ${issues.join(', ')}` },
                  status: ev.safe
                    ? { text: 'Pronto', badgeTone: 'success' }
                    : { text: 'Atenção', badgeTone: 'danger' },
                };
              }),
            }
          : undefined,
        followUps: ['Qual é o impacto total se eu aprovar tudo?', 'Que pedidos pendentes têm conflito de equipa?'],
      };
    }

    // ── 11. Lançamentos de folha por aprovar ───────────────────────────────
    case 'approvals.payrollPending': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      return {
        intent: c.intent,
        source: `Aprovações · Folha ${c.periodLabel}`,
        sourceModule: 'Aprovações',
        lead:
          draftPayroll.length === 0
            ? `Não há lançamentos de folha em rascunho por aprovar em **${c.periodLabel}**.`
            : `Há **${draftPayroll.length} lançamento(s) de folha** em rascunho à espera de aprovação em **${c.periodLabel}**.`,
        metrics: [
          { label: 'Por aprovar', value: String(draftPayroll.length) },
          { label: 'Líquido total', value: `${formatMoney(draftPayroll.reduce((s, e) => s + entryNet(e), 0))} AOA` },
        ],
        table: draftPayroll.length
          ? {
              title: `Folha por aprovar — ${c.periodLabel}`,
              subtitle: 'Lançamentos em estado Rascunho',
              filename: `aprovacoes-folha-${c.period}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'gross', label: 'Bruto (AOA)', num: true },
                { key: 'net', label: 'Líquido (AOA)', num: true },
              ],
              rows: draftPayroll.slice(0, 12).map((e) => ({
                name: { text: e.employee, sub: `${e.department || '—'} · ${e.role || '—'}` },
                gross: { text: formatMoney(entryGross(e)) },
                net: { text: formatMoney(entryNet(e)), badgeTone: 'brand' },
              })),
            }
          : undefined,
        followUps: ['Qual é o valor total da folha por aprovar?', 'Há algum impedimento nos rascunhos da folha?'],
      };
    }

    // ── 12. Valor total da folha por aprovar ───────────────────────────────
    case 'approvals.payrollValue': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      const gross = draftPayroll.reduce((s, e) => s + entryGross(e), 0);
      const net = draftPayroll.reduce((s, e) => s + entryNet(e), 0);
      const overtime = draftPayroll.reduce((s, e) => s + (e.overtime || 0), 0);
      const absDed = draftPayroll.reduce((s, e) => s + (e.absenceDeductions || 0), 0);

      return {
        intent: c.intent,
        source: `Aprovações · Totais em rascunho`,
        sourceModule: 'Aprovações',
        lead:
          draftPayroll.length === 0
            ? `Não há valor em rascunho por aprovar em **${c.periodLabel}**.`
            : `Os **${draftPayroll.length} lançamento(s) por aprovar** somam **${formatMoney(net)} AOA líquidos** (${formatMoney(gross)} AOA brutos).`,
        metrics: [
          { label: 'Líquido', value: `${formatMoney(net)} AOA` },
          { label: 'Bruto', value: `${formatMoney(gross)} AOA` },
          { label: 'Horas extra', value: `${formatMoney(overtime)} AOA` },
          { label: 'Desc. faltas', value: `${formatMoney(absDed)} AOA` },
        ],
        table: {
          title: `Composição dos rascunhos — ${c.periodLabel}`,
          subtitle: `${draftPayroll.length} lançamento(s)`,
          filename: `aprovacoes-folha-totais-${c.period}`,
          columns: [
            { key: 'item', label: 'Rubrica', strong: true },
            { key: 'val', label: 'Valor (AOA)', num: true },
          ],
          rows: [
            { item: { text: 'Total bruto' }, val: { text: formatMoney(gross) } },
            { item: { text: 'Horas extra' }, val: { text: formatMoney(overtime) } },
            { item: { text: 'Descontos por faltas' }, val: { text: formatMoney(absDed) } },
            { item: { text: 'Total líquido' }, val: { text: formatMoney(net), badgeTone: 'brand' } },
          ],
        },
        followUps: ['Há algum impedimento nos rascunhos da folha?', 'Qual é o impacto total se eu aprovar tudo?'],
      };
    }

    // ── 13. Impedimentos nos rascunhos da folha ────────────────────────────
    case 'approvals.payrollBlockers': {
      if (!can('payroll')) return denied('Folha de Pagamento', c.intent);
      const blockers: Record<string, AssistantCell>[] = [];
      for (const e of draftPayroll) {
        const emp = empById.get(e.employeeId);
        const issues: string[] = [];
        if (emp && !emp.iban?.trim()) issues.push('sem IBAN');
        if (emp && !emp.nif?.trim()) issues.push('sem NIF');
        if ((e.salary || 0) <= 0) issues.push('salário zero');
        if (e.salary > 0 && (e.absenceDeductions || 0) / e.salary >= 0.25) issues.push('desconto faltas ≥25%');
        if (issues.length > 0) {
          blockers.push({
            name: { text: e.employee, sub: e.department || '—' },
            issue: { text: issues.join(', ') },
            level: {
              text: issues.some((i) => i.includes('salário') || i.includes('IBAN')) ? 'Crítico' : 'Rever',
              badgeTone: issues.some((i) => i.includes('salário') || i.includes('IBAN')) ? 'danger' : 'warning',
            },
          });
        }
      }

      return {
        intent: c.intent,
        source: `Aprovações · Auditoria pré-aprovação`,
        sourceModule: 'Aprovações',
        lead:
          blockers.length === 0
            ? `Os **${draftPayroll.length} rascunho(s)** de ${c.periodLabel} não apresentam impedimentos críticos.`
            : `Encontrei **${blockers.length} rascunho(s) com alerta** antes da aprovação da folha.`,
        metrics: [
          { label: 'Com alertas', value: String(blockers.length) },
          { label: 'Rascunhos', value: String(draftPayroll.length) },
        ],
        table: blockers.length
          ? {
              title: 'Rascunhos com impedimentos',
              subtitle: 'IBAN, NIF, salário zero ou descontos elevados',
              filename: `aprovacoes-impedimentos-folha-${c.period}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'issue', label: 'Alerta' },
                { key: 'level', label: 'Risco' },
              ],
              rows: blockers,
            }
          : undefined,
        followUps: ['Que lançamentos de folha aguardam aprovação?', 'Qual é o valor total da folha por aprovar?'],
      };
    }

    // ── 14. Exceções de ponto ──────────────────────────────────────────────
    case 'approvals.attendanceExceptions': {
      if (!can('attendance') && !canApprovals) return denied('Frequência', c.intent);
      const late = attExceptions.filter((r) => r.status === 'Atraso').length;
      const absent = attExceptions.filter((r) => r.status === 'Ausente').length;

      return {
        intent: c.intent,
        source: `Aprovações · Exceções de ponto (${c.periodLabel})`,
        sourceModule: 'Aprovações',
        lead:
          attExceptions.length === 0
            ? `Todas as marcações de **${c.periodLabel}** têm observações ou estão regulares.`
            : `Há **${attExceptions.length} exceção(ões) de ponto** sem observações em **${c.periodLabel}** (${absent} falta(s) e ${late} atraso(s)).`,
        metrics: [
          { label: 'Total por rever', value: String(attExceptions.length) },
          { label: 'Faltas', value: String(absent) },
          { label: 'Atrasos', value: String(late) },
        ],
        table: attExceptions.length
          ? {
              title: `Exceções de ponto — ${c.periodLabel}`,
              subtitle: 'Atrasos e faltas sem observações (total do período)',
              filename: `aprovacoes-excecoes-ponto-${c.period}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'date', label: 'Data' },
                { key: 'type', label: 'Tipo' },
              ],
              rows: attExceptions.slice(0, 12).map((r) => ({
                name: { text: r.employee, sub: r.department || '—' },
                date: { text: formatDateShort(r.date) },
                type: { text: r.status, badgeTone: r.status === 'Ausente' ? 'danger' : 'warning' },
              })),
            }
          : undefined,
        followUps: ['Quem tem mais exceções de ponto por rever?', 'Que faltas ainda não têm justificação?'],
      };
    }

    // ── 15. Faltas sem justificação nem notas ──────────────────────────────
    case 'approvals.unjustifiedAbsences': {
      if (!can('attendance') && !canApprovals) return denied('Frequência', c.intent);
      const list = attExceptions.filter(
        (r) => r.status === 'Ausente' && !r.justification?.trim(),
      );

      return {
        intent: c.intent,
        source: `Aprovações · Faltas sem justificação`,
        sourceModule: 'Aprovações',
        lead:
          list.length === 0
            ? `Nenhuma falta pendente sem justificação em **${c.periodLabel}**.`
            : `Existem **${list.length} falta(s) sem justificação** nem observações em **${c.periodLabel}**.`,
        metrics: [
          { label: 'Sem justificação', value: String(list.length) },
          { label: 'Exceções totais', value: String(attExceptions.length) },
        ],
        table: list.length
          ? {
              title: 'Faltas por justificar',
              subtitle: `Período: ${c.periodLabel}`,
              filename: `aprovacoes-faltas-sem-justif-${c.period}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'date', label: 'Data' },
                { key: 'state', label: 'Impacto' },
              ],
              rows: list.slice(0, 12).map((r) => ({
                name: { text: r.employee, sub: r.department || '—' },
                date: { text: formatDateShort(r.date) },
                state: { text: 'Sujeita a desconto', badgeTone: 'danger' },
              })),
            }
          : undefined,
        followUps: ['Que exceções de ponto preciso de rever?', 'Quem tem mais exceções de ponto por rever?'],
      };
    }

    // ── 16. Exceções recorrentes por colaborador ───────────────────────────
    case 'approvals.repeatExceptions': {
      if (!can('attendance') && !canApprovals) return denied('Frequência', c.intent);
      const counts = new Map<string, { name: string; dept: string; absent: number; late: number }>();
      for (const r of attExceptions) {
        const cur = counts.get(r.employeeId) ?? {
          name: r.employee,
          dept: r.department || '—',
          absent: 0,
          late: 0,
        };
        if (r.status === 'Ausente') cur.absent += 1;
        else cur.late += 1;
        counts.set(r.employeeId, cur);
      }
      const list = [...counts.values()]
        .map((v) => ({ ...v, total: v.absent + v.late }))
        .sort((a, b) => b.total - a.total || b.absent - a.absent);
      const recurring = list.filter((i) => i.total >= 2);

      return {
        intent: c.intent,
        source: `Aprovações · Recorrência (${c.periodLabel})`,
        sourceModule: 'Aprovações',
        lead:
          recurring.length === 0
            ? 'Nenhum colaborador acumula 2 ou mais exceções de ponto pendentes neste período.'
            : `**${recurring.length} colaborador(es)** acumulam 2 ou mais exceções pendentes. Maior volume: **${recurring[0].name}** (${recurring[0].total}).`,
        metrics: [
          { label: 'Recorrentes (≥2)', value: String(recurring.length) },
          { label: 'Colaboradores c/ exceção', value: String(list.length) },
        ],
        table: list.length
          ? {
              title: 'Colaboradores com exceções pendentes',
              subtitle: `Período: ${c.periodLabel}`,
              filename: `aprovacoes-recorrencia-${c.period}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'detail', label: 'Detalhe' },
                { key: 'total', label: 'Total', num: true },
              ],
              rows: list.slice(0, 10).map((i) => ({
                name: { text: i.name, sub: i.dept },
                detail: { text: `${i.absent} falta(s) · ${i.late} atraso(s)` },
                total: { text: String(i.total), badgeTone: i.total >= 2 ? 'danger' : 'warning' },
              })),
            }
          : undefined,
        followUps: ['Que exceções de ponto preciso de rever?', 'Que faltas ainda não têm justificação?'],
      };
    }

    // ── 17. Histórico de decisões recentes ─────────────────────────────────
    case 'approvals.recentDecisions': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const decided = data.leaveRequests
        .filter((r) => r.status === 'Aprovada' || r.status === 'Rejeitada')
        .sort((a, b) => (b.decidedAt || b.endDate).localeCompare(a.decidedAt || a.endDate));

      return {
        intent: c.intent,
        source: 'Aprovações · Histórico de decisões',
        sourceModule: 'Aprovações',
        lead:
          decided.length === 0
            ? 'Ainda não há pedidos aprovados ou rejeitados registados.'
            : `Foram decididos **${decided.length} pedido(s)** (${decided.filter((r) => r.status === 'Aprovada').length} aprovados e ${decided.filter((r) => r.status === 'Rejeitada').length} rejeitados).`,
        metrics: [
          { label: 'Total decididos', value: String(decided.length) },
          { label: 'Aprovados', value: String(decided.filter((r) => r.status === 'Aprovada').length) },
          { label: 'Rejeitados', value: String(decided.filter((r) => r.status === 'Rejeitada').length) },
        ],
        table: decided.length
          ? {
              title: 'Decisões mais recentes',
              subtitle: 'Com nota registada quando existente',
              filename: `aprovacoes-historico-${today}`,
              columns: [
                { key: 'name', label: 'Colaborador', strong: true },
                { key: 'note', label: 'Nota / Data' },
                { key: 'status', label: 'Decisão' },
              ],
              rows: decided.slice(0, 10).map((r) => ({
                name: { text: r.employee, sub: `${r.type} · ${formatDateRange(r.startDate, r.endDate)}` },
                note: {
                  text: r.decisionNote?.trim() || 'Sem nota registada',
                  sub: r.decidedAt ? formatDateShort(r.decidedAt.slice(0, 10)) : undefined,
                },
                status: {
                  text: r.status,
                  badgeTone: r.status === 'Aprovada' ? 'success' : 'danger',
                },
              })),
            }
          : undefined,
        followUps: ['Qual é a taxa de aprovação de pedidos?', 'Porque é que rejeitamos pedidos?'],
      };
    }

    // ── 18. Motivos de rejeição ────────────────────────────────────────────
    case 'approvals.rejectionReasons': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const rejected = data.leaveRequests.filter((r) => r.status === 'Rejeitada');
      const byNote = new Map<string, number>();
      for (const r of rejected) {
        const key = r.decisionNote?.trim() || 'Sem motivo registado';
        byNote.set(key, (byNote.get(key) ?? 0) + 1);
      }
      const grouped = [...byNote.entries()].sort((a, b) => b[1] - a[1]);

      return {
        intent: c.intent,
        source: 'Aprovações · Motivos de rejeição',
        sourceModule: 'Aprovações',
        lead:
          rejected.length === 0
            ? 'Não existem pedidos rejeitados registados.'
            : `Há **${rejected.length} pedido(s) rejeitado(s)**. Motivo mais frequente: **${grouped[0][0]}** (${grouped[0][1]}x).`,
        metrics: [
          { label: 'Total rejeitados', value: String(rejected.length) },
          { label: 'Motivos distintos', value: String(grouped.length) },
        ],
        table: grouped.length
          ? {
              title: 'Agrupamento dos motivos de rejeição',
              subtitle: 'Baseado nas notas de decisão',
              filename: `aprovacoes-rejeicoes-${today}`,
              columns: [
                { key: 'reason', label: 'Motivo', strong: true },
                { key: 'count', label: 'Ocorrências', num: true },
              ],
              rows: grouped.map(([reason, count]) => ({
                reason: { text: reason },
                count: { text: String(count), badgeTone: 'danger' },
              })),
            }
          : undefined,
        followUps: ['Qual é a taxa de aprovação de pedidos?', 'Que pedidos já aprovei ou rejeitei recentemente?'],
      };
    }

    // ── 19. Taxa de aprovação ──────────────────────────────────────────────
    case 'approvals.approvalRate': {
      if (!can('leave') && !canApprovals) return denied('Aprovações', c.intent);
      const decided = data.leaveRequests.filter(
        (r) => r.status === 'Aprovada' || r.status === 'Rejeitada',
      );
      const approved = decided.filter((r) => r.status === 'Aprovada').length;
      const rejected = decided.length - approved;
      const rate = decided.length > 0 ? Math.round((approved / decided.length) * 100) : 0;

      const byType = new Map<LeaveRequest['type'], { ok: number; total: number }>();
      for (const r of decided) {
        const cur = byType.get(r.type) ?? { ok: 0, total: 0 };
        cur.total += 1;
        if (r.status === 'Aprovada') cur.ok += 1;
        byType.set(r.type, cur);
      }

      return {
        intent: c.intent,
        source: 'Aprovações · Taxa de aprovação',
        sourceModule: 'Aprovações',
        lead:
          decided.length === 0
            ? 'Ainda não existem decisões concluídas para calcular a taxa de aprovação.'
            : `A taxa de aprovação é de **${rate}%** (${approved} aprovados e ${rejected} rejeitados em ${decided.length} decisões).`,
        metrics: [
          { label: 'Aprovação', value: decided.length ? `${rate}%` : '—' },
          { label: 'Aprovados', value: String(approved) },
          { label: 'Rejeitados', value: String(rejected) },
        ],
        table: byType.size
          ? {
              title: 'Taxa de aprovação por tipo',
              subtitle: 'Apenas pedidos já decididos',
              filename: `aprovacoes-taxa-${today}`,
              columns: [
                { key: 'type', label: 'Tipo', strong: true },
                { key: 'ratio', label: 'Aprov./Total' },
                { key: 'pct', label: 'Taxa', num: true },
              ],
              rows: [...byType.entries()].map(([type, v]) => {
                const pct = Math.round((v.ok / v.total) * 100);
                return {
                  type: { text: type },
                  ratio: { text: `${v.ok}/${v.total}` },
                  pct: { text: `${pct}%`, badgeTone: pct >= 70 ? 'success' : 'warning' },
                };
              }),
            }
          : undefined,
        followUps: ['Porque é que rejeitamos pedidos?', 'Que pedidos já aprovei ou rejeitei recentemente?'],
      };
    }

    // ── 20. Impacto consolidado se aprovar tudo ────────────────────────────
    case 'approvals.impactSummary': {
      if (!canApprovals && !can('leave') && !can('payroll') && !can('attendance')) {
        return denied('Aprovações', c.intent);
      }
      const totalDays = pendingLeaves.reduce((s, r) => s + r.workingDays, 0);
      const payrollNetTotal = can('payroll')
        ? draftPayroll.reduce((s, e) => s + entryNet(e), 0)
        : 0;
      const evaluated = evaluateLeaves(pendingLeaves, data.leaveRequests, data);
      const warningsCount = evaluated.filter((ev) => !ev.safe).length;

      return {
        intent: c.intent,
        source: `Aprovações · Simulação de impacto`,
        sourceModule: 'Aprovações',
        lead: `Aprovar toda a fila hoje equivale a **${totalDays} dias úteis de ausência**, **${
          can('payroll') ? `${formatMoney(payrollNetTotal)} AOA líquidos em folha` : 'folha restrita'
        }** e **${attExceptions.length} ponto(s)** por fechar${
          warningsCount > 0 ? `. Atenção: ${warningsCount} ausência(s) têm alerta.` : '.'
        }`,
        metrics: [
          { label: 'Dias úteis aus.', value: `${totalDays} d` },
          { label: 'Folha líquida', value: can('payroll') ? `${formatMoney(payrollNetTotal)} AOA` : '—' },
          { label: 'Alertas ausência', value: String(warningsCount) },
          { label: 'Pontos pendentes', value: String(attExceptions.length) },
        ],
        table: {
          title: 'Resumo do impacto por fila',
          subtitle: 'Simulação só leitura — nenhuma aprovação foi feita',
          filename: `aprovacoes-impacto-${today}`,
          columns: [
            { key: 'area', label: 'Fila', strong: true },
            { key: 'impact', label: 'Impacto' },
            { key: 'note', label: 'Cuidado' },
          ],
          rows: [
            {
              area: { text: 'Pedidos de ausência' },
              impact: { text: `${pendingLeaves.length} pedido(s) · ${totalDays} dias úteis` },
              note: warningsCount
                ? { text: `${warningsCount} c/ alerta`, badgeTone: 'danger' }
                : { text: 'Sem alertas', badgeTone: 'success' },
            },
            ...(can('payroll')
              ? [{
                  area: { text: 'Folha salarial' },
                  impact: { text: `${draftPayroll.length} lançamento(s) · ${formatMoney(payrollNetTotal)} AOA` },
                  note: {
                    text: draftPayroll.length ? 'Passa a Aprovado' : 'Vazia',
                    badgeTone: (draftPayroll.length ? 'brand' : 'success') as AssistantCell['badgeTone'],
                  },
                }]
              : []),
            {
              area: { text: 'Exceções de ponto' },
              impact: { text: `${attExceptions.length} registo(s) sem observações` },
              note: {
                text: attExceptions.length ? 'Requer nota' : 'Em dia',
                badgeTone: (attExceptions.length ? 'warning' : 'success') as AssistantCell['badgeTone'],
              },
            },
          ],
        },
        followUps: ['Que pedidos posso aprovar sem risco?', 'Há algum impedimento nos rascunhos da folha?'],
      };
    }

    default:
      return null;
  }
}
