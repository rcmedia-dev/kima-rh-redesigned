import { COMPANY_WIDE_DEPARTMENT, type Shift } from '../../mockData';
import { formatDateShort } from '../dates';
import { canView } from '../permissions';
import type {
  AssistantCell,
  AssistantClassification,
  AssistantDataContext,
  AssistantIntent,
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

const weekBounds = (refIso: string) => {
  const d = new Date(`${refIso.slice(0, 10)}T00:00:00Z`);
  const day = d.getUTCDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = addDaysIso(refIso, diffToMon);
  return { start, end: addDaysIso(start, 6) };
};

const parseHHMM = (t?: string): number | null => {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t.trim())) return null;
  const [h, m] = t.trim().split(':').map(Number);
  return h * 60 + m;
};

const netShiftHours = (s: Shift): number => {
  const a = parseHHMM(s.startTime);
  const b = parseHHMM(s.endTime);
  if (a === null || b === null) return 0;
  let diff = b - a;
  if (diff <= 0) diff += 24 * 60;
  return Math.max(0, Math.round(((diff - (s.breakMinutes || 0)) / 60) * 100) / 100);
};

const findShiftInQuery = (n: string, shifts: Shift[]): Shift | null => {
  const sorted = [...shifts].sort((a, b) => b.name.length - a.name.length);
  return sorted.find((s) => n.includes(norm(s.name))) ?? null;
};

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

const SHIFT_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'shifts.summary',
  'shifts.byPeriod',
  'shifts.inactive',
  'shifts.understaffed',
  'shifts.overstaffed',
  'shifts.coverageRate',
  'shifts.nightShifts',
  'shifts.weekendShifts',
  'shifts.tolerance',
  'shifts.duration',
  'shifts.byDepartment',
  'shifts.companyWide',
  'shifts.empty',
  'shifts.multiShift',
  'shifts.assignmentsWeek',
  'shifts.assignmentsToday',
  'shifts.absencesByShift',
  'shifts.notes',
  'shifts.detail',
  'shifts.restAlert',
]);

export function classifyShiftsIntent(
  n: string,
  shifts: Shift[],
): { intent: AssistantIntent; label: string } | null {
  const mentionsShift = /\b(escala|escalas|turno|turnos)\b/.test(n);
  const matchedShift = findShiftInQuery(n, shifts);

  if (!mentionsShift && !matchedShift) return null;

  // 1. Inativas
  if (/\b(inativ|desativad)/.test(n)) {
    return { intent: 'shifts.inactive', label: 'Escalas inativas' };
  }

  // 2. Detalhe de escala específica (antes de regras por período, para nomes
  // como "Turno da Manhã" não caírem em `shifts.byPeriod`).
  if (matchedShift && /(detalhe|info|sobre|ficha|resumo|quem esta)/.test(n)) {
    return { intent: 'shifts.detail', label: `Detalhes da escala ${matchedShift.name}` };
  }

  // 3. Abaixo da lotação / défice de cobertura
  if (/(abaixo da lotacao|sublotad|falta de pessoal|em defice|sem cobertura suficiente|abaixo do necessario)/.test(n)) {
    return { intent: 'shifts.understaffed', label: 'Escalas abaixo da lotação' };
  }

  // 3. Acima da lotação
  if (/(acima da lotacao|sobrelotad|excesso de pessoal|acima do necessario)/.test(n)) {
    return { intent: 'shifts.overstaffed', label: 'Escalas acima da lotação' };
  }

  // 4. Taxa de cobertura das escalas
  if (/(taxa de cobertura|cobertura das escalas|cobertura dos turnos)/.test(n)) {
    return { intent: 'shifts.coverageRate', label: 'Cobertura das escalas' };
  }

  // 5. Turnos noturnos
  if (/(noturn|noite)/.test(n)) {
    return { intent: 'shifts.nightShifts', label: 'Escalas noturnas' };
  }

  // 6. Fim de semana
  if (/(fim de semana|sabado|domingo)/.test(n)) {
    return { intent: 'shifts.weekendShifts', label: 'Escalas de fim de semana' };
  }

  // 7. Tolerância e pausa
  if (/(tolerancia|pausa|intervalo de almoco|descanso)/.test(n) && !/(entre turno|curto)/.test(n)) {
    return { intent: 'shifts.tolerance', label: 'Tolerância e pausas por escala' };
  }

  // 8. Alerta de descanso curto entre turnos (noite + manhã)
  if (/(descanso curto|intervalo curto|interjornada|noite e manha)/.test(n)) {
    return { intent: 'shifts.restAlert', label: 'Alertas de descanso entre turnos' };
  }

  // 9. Duração líquida
  if (/(duracao|quantas horas|carga horaria)/.test(n)) {
    return { intent: 'shifts.duration', label: 'Duração das escalas' };
  }

  // 10. Toda a empresa
  if (/(toda a empresa|gerais|abrangent)/.test(n)) {
    return { intent: 'shifts.companyWide', label: 'Escalas para toda a empresa' };
  }

  // 11. Por departamento
  if (/(por departamento|em cada departamento|departamentos sem escala)/.test(n)) {
    return { intent: 'shifts.byDepartment', label: 'Escalas por departamento' };
  }

  // 12. Escalas vazias
  if (/(vazi|sem colaborador|sem ninguem|nenhum colaborador)/.test(n)) {
    return { intent: 'shifts.empty', label: 'Escalas vazias' };
  }

  // 13. Colaboradores em múltiplas escalas
  if (/(mais de (uma|1) escala|varias escalas|dupla escala|multipl|mais de (um|1) turno)/.test(n)) {
    return { intent: 'shifts.multiShift', label: 'Colaboradores em múltiplas escalas' };
  }

  // 14. Atribuições explícitas de hoje
  if (/(atribuic|alocac)/.test(n) && /\bhoje\b/.test(n)) {
    return { intent: 'shifts.assignmentsToday', label: 'Atribuições diárias de hoje' };
  }

  // 15. Atribuições da semana
  if (/(atribuic|alocac|previst)/.test(n) && /\bsemana\b/.test(n)) {
    return { intent: 'shifts.assignmentsWeek', label: 'Escalas da semana' };
  }

  // 16. Faltas por escala
  if (/(\bfalta\b|\bfaltas\b|ausenc)/.test(n)) {
    return { intent: 'shifts.absencesByShift', label: 'Faltas por escala' };
  }

  // 17. Distribuição por período (Manhã / Tarde / Noite)
  if (
    /(manha|tarde|por periodo|por turno|distribuic)/.test(n) &&
    !/(quantas pessoas|alocad|headcount|numero de pessoas|efetivo)/.test(n)
  ) {
    return { intent: 'shifts.byPeriod', label: 'Escalas por período' };
  }

  // 18. Notas / observações
  if (/(nota|notas|observac|instruc)/.test(n)) {
    return { intent: 'shifts.notes', label: 'Notas das escalas' };
  }

  // 20. Resumo geral das escalas
  if (/(resumo|panorama|estatistic|visao geral)/.test(n)) {
    return { intent: 'shifts.summary', label: 'Resumo das escalas' };
  }

  return null;
}

export function runShiftsQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !SHIFT_INTENTS.has(c.intent)) return null;
  if (c.intent === 'shifts.absencesByShift' && !canView(data.permissions, 'attendance')) {
    return denied('Frequência', c.intent);
  }
  if (!canView(data.permissions, 'shifts')) {
    return denied('Escalas', c.intent);
  }

  const today = isoToday();
  const shifts = data.shifts ?? [];
  const activeShifts = shifts.filter((s) => s.status === 'Ativa');
  const assignments = data.shiftAssignments ?? [];
  const empById = new Map((data.employees ?? []).map((e) => [e.id, e]));
  const followUps = [
    'Resumo das escalas',
    'Que escalas estão abaixo da lotação?',
  ];

  if (c.intent === 'shifts.summary') {
    const uniqueEmps = new Set(activeShifts.flatMap((s) => s.employeeIds));
    const totalReq = activeShifts.reduce((s, sh) => s + (sh.requiredHeadcount || 0), 0);
    const totalAssigned = activeShifts.reduce((s, sh) => s + sh.employeeIds.length, 0);
    const cov = totalReq > 0 ? Math.round((totalAssigned / totalReq) * 100) : 100;
    return {
      intent: c.intent,
      source: 'Escalas · resumo geral',
      sourceModule: 'Escalas',
      lead: `Existem **${shifts.length} escala(s)** (**${activeShifts.length} ativa(s)**), com **${uniqueEmps.size} colaborador(es)** alocados e taxa de cobertura global de **${cov}%**.`,
      metrics: [
        { label: 'Ativas', value: String(activeShifts.length) },
        { label: 'Inativas', value: String(shifts.length - activeShifts.length) },
        { label: 'Alocados', value: String(uniqueEmps.size) },
        { label: 'Cobertura', value: `${cov}%` },
      ],
      table: activeShifts.length
        ? {
            title: 'Escalas ativas',
            subtitle: `${activeShifts.length} turno(s)`,
            filename: 'escalas-resumo',
            columns: [
              { key: 'name', label: 'Escala', strong: true },
              { key: 'time', label: 'Horário' },
              { key: 'cov', label: 'Lotação', num: true },
            ],
            rows: activeShifts.map((s) => ({
              name: { text: s.name, sub: `${s.shift} · ${s.department}` },
              time: { text: `${s.startTime}–${s.endTime}` },
              cov: {
                text: `${s.employeeIds.length}/${s.requiredHeadcount || 0}`,
                badgeTone: s.requiredHeadcount && s.employeeIds.length < s.requiredHeadcount ? 'warning' : 'success',
              },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.byPeriod') {
    const periods: Shift['shift'][] = ['Manhã', 'Tarde', 'Noite'];
    const rows: Record<string, AssistantCell>[] = periods.map((p) => {
      const list = activeShifts.filter((s) => s.shift === p);
      return {
        period: { text: p },
        shifts: { text: String(list.length) },
        people: { text: String(list.reduce((s, sh) => s + sh.employeeIds.length, 0)) },
      };
    });
    return {
      intent: c.intent,
      source: 'Escalas · por período',
      sourceModule: 'Escalas',
      lead: `Distribuição das **${activeShifts.length} escala(s) ativa(s)** por Manhã, Tarde e Noite.`,
      table: {
        title: 'Escalas por período do dia',
        subtitle: 'Apenas escalas ativas',
        filename: 'escalas-periodos',
        columns: [
          { key: 'period', label: 'Período', strong: true },
          { key: 'shifts', label: 'Escalas', num: true },
          { key: 'people', label: 'Pessoas', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'shifts.inactive') {
    const inactive = shifts.filter((s) => s.status === 'Inativa');
    return {
      intent: c.intent,
      source: 'Escalas · inativas',
      sourceModule: 'Escalas',
      lead: inactive.length
        ? `Existem **${inactive.length} escala(s) inativa(s)**.`
        : 'Todas as escalas estão **ativas**.',
      table: inactive.length
        ? {
            title: 'Escalas inativas',
            subtitle: `${inactive.length} registo(s)`,
            filename: 'escalas-inativas',
            columns: [
              { key: 'name', label: 'Escala', strong: true },
              { key: 'dept', label: 'Departamento' },
              { key: 'people', label: 'No template', num: true },
            ],
            rows: inactive.map((s) => ({
              name: { text: s.name },
              dept: { text: s.department },
              people: { text: String(s.employeeIds.length), badgeTone: s.employeeIds.length ? 'warning' : 'neutral' },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.understaffed' || c.intent === 'shifts.overstaffed' || c.intent === 'shifts.coverageRate') {
    const isUnder = c.intent === 'shifts.understaffed';
    const isOver = c.intent === 'shifts.overstaffed';
    const list = activeShifts.filter((s) =>
      isUnder
        ? s.requiredHeadcount > 0 && s.employeeIds.length < s.requiredHeadcount
        : isOver
          ? s.requiredHeadcount > 0 && s.employeeIds.length > s.requiredHeadcount
          : true,
    );
    const totalReq = activeShifts.reduce((s, sh) => s + (sh.requiredHeadcount || 0), 0);
    const totalAss = activeShifts.reduce((s, sh) => s + sh.employeeIds.length, 0);
    const pct = totalReq > 0 ? Math.round((totalAss / totalReq) * 100) : 100;

    return {
      intent: c.intent,
      source: 'Escalas · lotação e cobertura',
      sourceModule: 'Escalas',
      lead: isUnder
        ? list.length
          ? `Atenção: **${list.length} escala(s)** estão abaixo da lotação necessária.`
          : 'Todas as escalas ativas cumprem a lotação mínima.'
        : isOver
          ? list.length
            ? `**${list.length} escala(s)** têm mais pessoas do que a lotação prevista.`
            : 'Nenhuma escala está acima da lotação prevista.'
          : `A cobertura global das escalas ativas é de **${pct}%** (${totalAss} de ${totalReq} vaga(s)).`,
      table: list.length
        ? {
            title: isUnder ? 'Escalas abaixo da lotação' : isOver ? 'Escalas acima da lotação' : 'Cobertura por escala',
            subtitle: `${list.length} escala(s)`,
            filename: 'escalas-cobertura',
            columns: [
              { key: 'name', label: 'Escala', strong: true },
              { key: 'have', label: 'Alocados', num: true },
              { key: 'need', label: 'Necessários', num: true },
              { key: 'diff', label: 'Diferença', num: true },
            ],
            rows: list.map((s) => {
              const diff = s.employeeIds.length - (s.requiredHeadcount || 0);
              return {
                name: { text: s.name },
                have: { text: String(s.employeeIds.length) },
                need: { text: String(s.requiredHeadcount || 0) },
                diff: {
                  text: `${diff >= 0 ? '+' : ''}${diff}`,
                  badgeTone: diff < 0 ? 'danger' : diff > 0 ? 'info' : 'success',
                },
              };
            }),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.nightShifts' || c.intent === 'shifts.weekendShifts') {
    const isNight = c.intent === 'shifts.nightShifts';
    const list = activeShifts.filter((s) =>
      isNight
        ? s.shift === 'Noite' || (parseHHMM(s.endTime) ?? 0) < (parseHHMM(s.startTime) ?? 0)
        : s.days.some((d) => d === 'Sáb' || d === 'Dom'),
    );
    return {
      intent: c.intent,
      source: isNight ? 'Escalas · noturnas' : 'Escalas · fim de semana',
      sourceModule: 'Escalas',
      lead: list.length
        ? `Existem **${list.length} escala(s) ${isNight ? 'noturna(s)' : 'de fim de semana'}** ativa(s).`
        : `Não há escalas ${isNight ? 'noturnas' : 'de fim de semana'} ativas.`,
      table: list.length
        ? {
            title: isNight ? 'Escalas noturnas' : 'Escalas com fim de semana',
            subtitle: `${list.length} escala(s)`,
            filename: isNight ? 'escalas-noturnas' : 'escalas-fim-semana',
            columns: [
              { key: 'name', label: 'Escala', strong: true },
              { key: 'time', label: 'Horário' },
              { key: 'days', label: 'Dias' },
              { key: 'people', label: 'Pessoas', num: true },
            ],
            rows: list.map((s) => ({
              name: { text: s.name },
              time: { text: `${s.startTime}–${s.endTime}` },
              days: { text: s.days.join(', ') },
              people: { text: String(s.employeeIds.length) },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.tolerance' || c.intent === 'shifts.duration') {
    const isDur = c.intent === 'shifts.duration';
    return {
      intent: c.intent,
      source: isDur ? 'Escalas · duração líquida' : 'Escalas · tolerância e pausa',
      sourceModule: 'Escalas',
      lead: shifts.length
        ? isDur
          ? `Duração líquida (já descontando a pausa) das **${shifts.length} escala(s)** configuradas.`
          : `Tolerância de atraso e pausa configuradas nas **${shifts.length} escala(s)**.`
        : 'Não existem escalas configuradas.',
      table: shifts.length
        ? {
            title: isDur ? 'Duração líquida por escala' : 'Tolerância e pausa por escala',
            subtitle: `${shifts.length} escala(s)`,
            filename: isDur ? 'escalas-duracao' : 'escalas-tolerancia',
            columns: isDur
              ? [
                  { key: 'name', label: 'Escala', strong: true },
                  { key: 'time', label: 'Horário' },
                  { key: 'hours', label: 'Duração líquida', num: true },
                ]
              : [
                  { key: 'name', label: 'Escala', strong: true },
                  { key: 'tol', label: 'Tolerância', num: true },
                  { key: 'brk', label: 'Pausa', num: true },
                ],
            rows: shifts.map((s): Record<string, AssistantCell> =>
              isDur
                ? {
                    name: { text: s.name },
                    time: { text: `${s.startTime}–${s.endTime}` },
                    hours: {
                      text: `${netShiftHours(s)}h`,
                      badgeTone: netShiftHours(s) > 8 ? 'warning' : 'success',
                    },
                  }
                : {
                    name: { text: s.name },
                    tol: { text: `${s.toleranceMinutes} min` },
                    brk: { text: `${s.breakMinutes} min` },
                  },
            ),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.byDepartment' || c.intent === 'shifts.companyWide') {
    if (c.intent === 'shifts.companyWide') {
      const list = activeShifts.filter((s) => s.department === COMPANY_WIDE_DEPARTMENT);
      return {
        intent: c.intent,
        source: 'Escalas · toda a empresa',
        sourceModule: 'Escalas',
        lead: list.length
          ? `Existem **${list.length} escala(s)** configuradas para **Toda a empresa**.`
          : 'Não há escalas abrangentes para Toda a empresa.',
        followUps,
      };
    }
    const map = new Map<string, number>();
    for (const d of data.departments ?? []) map.set(d.name, 0);
    for (const s of activeShifts) {
      map.set(s.department, (map.get(s.department) ?? 0) + 1);
    }
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([dept, count]) => ({
      dept: { text: dept, badgeTone: count === 0 ? 'warning' : undefined },
      count: { text: String(count) },
    }));
    return {
      intent: c.intent,
      source: 'Escalas · por departamento',
      sourceModule: 'Escalas',
      lead: `Distribuição das **${activeShifts.length} escala(s) ativa(s)** por departamento.`,
      table: {
        title: 'Escalas por departamento',
        subtitle: `${rows.length} grupo(s)`,
        filename: 'escalas-departamentos',
        columns: [
          { key: 'dept', label: 'Departamento', strong: true },
          { key: 'count', label: 'Escalas ativas', num: true },
        ],
        rows,
      },
      followUps,
    };
  }

  if (c.intent === 'shifts.empty') {
    const empty = activeShifts.filter((s) => s.employeeIds.length === 0);
    return {
      intent: c.intent,
      source: 'Escalas · vazias',
      sourceModule: 'Escalas',
      lead: empty.length
        ? `Existem **${empty.length} escala(s) ativa(s)** sem nenhum colaborador atribuído.`
        : 'Todas as escalas ativas têm colaboradores atribuídos.',
      followUps,
    };
  }

  if (c.intent === 'shifts.multiShift' || c.intent === 'shifts.restAlert') {
    const empShifts = new Map<string, Shift[]>();
    for (const s of activeShifts) {
      for (const id of s.employeeIds) {
        const list = empShifts.get(id) ?? [];
        list.push(s);
        empShifts.set(id, list);
      }
    }
    const multi = [...empShifts.entries()].filter(([, list]) => list.length > 1);
    const flagged =
      c.intent === 'shifts.restAlert'
        ? multi.filter(([, list]) => list.some((s) => s.shift === 'Noite') && list.some((s) => s.shift === 'Manhã'))
        : multi;

    return {
      intent: c.intent,
      source: c.intent === 'shifts.restAlert' ? 'Escalas · descanso entre turnos' : 'Escalas · múltiplas atribuições',
      sourceModule: 'Escalas',
      lead: flagged.length
        ? c.intent === 'shifts.restAlert'
          ? `Atenção: **${flagged.length} colaborador(es)** estão atribuídos simultaneamente a turno de **Noite** e **Manhã**.`
          : `Encontrei **${flagged.length} colaborador(es)** atribuídos a mais de uma escala ativa.`
        : c.intent === 'shifts.restAlert'
          ? 'Não há alertas de descanso curto (Noite + Manhã) nas escalas ativas.'
          : 'Nenhum colaborador está atribuído a múltiplas escalas ativas.',
      table: flagged.length
        ? {
            title: c.intent === 'shifts.restAlert' ? 'Risco de descanso curto' : 'Múltiplas escalas',
            subtitle: `${flagged.length} colaborador(es)`,
            filename: 'escalas-multiplas',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'shifts', label: 'Escalas' },
            ],
            rows: flagged.map(([id, list]) => ({
              emp: { text: empById.get(id)?.name || id },
              shifts: { text: list.map((s) => `${s.name} (${s.shift})`).join(', ') },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.assignmentsToday' || c.intent === 'shifts.assignmentsWeek') {
    const isDay = c.intent === 'shifts.assignmentsToday';
    const bounds = weekBounds(today);
    const list = assignments.filter((a) =>
      isDay ? a.date === today : a.date >= bounds.start && a.date <= bounds.end,
    );
    return {
      intent: c.intent,
      source: `Escalas · atribuições ${isDay ? 'de hoje' : 'da semana'}`,
      sourceModule: 'Escalas',
      lead: list.length
        ? `Existem **${list.length} atribuição(ões) diária(s)** ${isDay ? `hoje (${formatDateShort(today)})` : `esta semana (${formatDateShort(bounds.start)}–${formatDateShort(bounds.end)})`}.`
        : `Não há atribuições diárias explícitas ${isDay ? 'hoje' : 'esta semana'}.`,
      followUps,
    };
  }

  if (c.intent === 'shifts.absencesByShift') {
    const counts = new Map<string, number>();
    for (const r of data.attendance ?? []) {
      if (!r.date.startsWith(c.period) || r.status !== 'Ausente') continue;
      const sh = activeShifts.find((s) => s.employeeIds.includes(r.employeeId));
      const label = sh?.name || 'Sem escala';
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    return {
      intent: c.intent,
      source: 'Escalas + Frequência',
      sourceModule: 'Frequência',
      lead: sorted.length
        ? `Em **${c.periodLabel}**, a escala com mais faltas é **${sorted[0][0]}** (**${sorted[0][1]} falta(s)**).`
        : `Sem faltas registadas em **${c.periodLabel}**.`,
      table: sorted.length
        ? {
            title: `Faltas por escala · ${c.periodLabel}`,
            subtitle: `${sorted.length} grupo(s)`,
            filename: 'escalas-faltas',
            columns: [
              { key: 'shift', label: 'Escala', strong: true },
              { key: 'abs', label: 'Faltas', num: true },
            ],
            rows: sorted.map(([shift, abs]) => ({
              shift: { text: shift },
              abs: { text: String(abs), badgeTone: 'danger' },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'shifts.notes') {
    const withNotes = shifts.filter((s) => Boolean(s.notes?.trim()));
    return {
      intent: c.intent,
      source: 'Escalas · observações',
      sourceModule: 'Escalas',
      lead: withNotes.length
        ? `**${withNotes.length} de ${shifts.length} escala(s)** têm notas operacionais preenchidas.`
        : 'Nenhuma escala tem notas operacionais preenchidas.',
      followUps,
    };
  }

  // shifts.detail
  const shift = findShiftInQuery(norm(c.label || ''), shifts) ?? shifts[0];
  if (!shift) {
    return {
      intent: c.intent,
      source: 'Escalas · detalhe',
      sourceModule: 'Escalas',
      lead: 'Não existem escalas configuradas.',
      followUps,
    };
  }
  return {
    intent: c.intent,
    source: 'Escalas · detalhe',
    sourceModule: 'Escalas',
    lead: `A escala **${shift.name}** (${shift.shift}, ${shift.startTime}–${shift.endTime}) cobre **${shift.department}** nos dias **${shift.days.join(', ')}**, com **${shift.employeeIds.length}/${shift.requiredHeadcount || 0}** colaborador(es).`,
    table: {
      title: `Detalhes de ${shift.name}`,
      subtitle: shift.status,
      filename: `escala-${shift.id}`,
      columns: [
        { key: 'field', label: 'Campo', strong: true },
        { key: 'value', label: 'Valor' },
      ],
      rows: [
        { field: { text: 'Período' }, value: { text: shift.shift } },
        { field: { text: 'Horário' }, value: { text: `${shift.startTime}–${shift.endTime} (${netShiftHours(shift)}h líq.)` } },
        { field: { text: 'Dias' }, value: { text: shift.days.join(', ') } },
        { field: { text: 'Pausa / Tolerância' }, value: { text: `${shift.breakMinutes} min / ${shift.toleranceMinutes} min` } },
        { field: { text: 'Lotação' }, value: { text: `${shift.employeeIds.length}/${shift.requiredHeadcount || 0}` } },
        { field: { text: 'Notas' }, value: { text: shift.notes || 'Sem notas' } },
      ],
    },
    followUps,
  };
}
