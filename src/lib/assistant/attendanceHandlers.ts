import type { AttendanceRecord, Employee } from '../../mockData';
import { formatDateShort } from '../dates';
import { canView } from '../permissions';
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
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
};

const durationHours = (entry?: string, exit?: string): number | null => {
  const a = parseHHMM(entry);
  const b = parseHHMM(exit);
  if (a === null || b === null) return null;
  let diff = b - a;
  if (diff < 0) diff += 24 * 60;
  return Math.round((diff / 60) * 100) / 100;
};

const WEEKDAY_PT = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

const denied = (moduleLabel: string, intent: AssistantIntent): AssistantResult => ({
  intent,
  source: `${moduleLabel} · acesso restrito`,
  sourceModule: moduleLabel,
  lead: `Não tem permissão de leitura para consultar **${moduleLabel}**. Peça à conta principal para ajustar o seu acesso em Configurações.`,
  denied: true,
  followUps: [],
});

const ATTENDANCE_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'attendance.summaryDay',
  'attendance.summaryWeek',
  'attendance.perfectAttendance',
  'attendance.unjustified',
  'attendance.justified',
  'attendance.lateMinutes',
  'attendance.earlyExit',
  'attendance.missingEntry',
  'attendance.sourceBreakdown',
  'attendance.noRecords',
  'attendance.byWeekday',
  'attendance.workedHours',
  'attendance.overtime',
  'attendance.onVacationRecords',
  'attendance.consecutiveAbsences',
  'attendance.punctualityRanking',
  'attendance.trendDays',
  'attendance.notesFlagged',
  'attendance.anomalies',
  'attendance.recentImports',
]);

export function classifyAttendanceIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  if (/\b(escala|escalas|turno|turnos|departamento|departamentos|cargo|cargos|aprovac)\b/.test(n)) {
    return null;
  }

  // 1. Resumo de ponto / frequência de hoje
  if (/(ponto|frequencia|assiduidade)/.test(n) && /\bhoje\b/.test(n) && /(resum|panorama|estado|como esta|mostra)/.test(n)) {
    return { intent: 'attendance.summaryDay', label: 'Assiduidade de hoje' };
  }

  // 2. Resumo de ponto / frequência desta semana
  if (/(ponto|frequencia|assiduidade)/.test(n) && /\bsemana\b/.test(n) && /(resum|panorama|estado|como foi|mostra)/.test(n)) {
    return { intent: 'attendance.summaryWeek', label: 'Assiduidade da semana' };
  }

  // 3. Assiduidade perfeita / zero faltas
  if (/(perfeit|zero faltas|sem faltas|nenhuma falta|100% de presenc|nunca faltou)/.test(n)) {
    return { intent: 'attendance.perfectAttendance', label: 'Assiduidade perfeita' };
  }

  // 4. Faltas consecutivas / seguidas
  if (/(consecutiv|seguid|dias seguidos)/.test(n) && /(falta|ausent|ausenc)/.test(n)) {
    return { intent: 'attendance.consecutiveAbsences', label: 'Faltas consecutivas' };
  }

  // 5. Faltas injustificadas (evita colisão com approvals.unjustifiedAbsences sobre revisão/por justificar)
  if (/(injustificad)/.test(n) && /(falta|faltas|ausenc)/.test(n) && !/(aprovac|por rever|revisao)/.test(n)) {
    return { intent: 'attendance.unjustified', label: 'Faltas injustificadas' };
  }

  // 6. Faltas justificadas e motivos
  if (/(justificad)/.test(n) && /(falta|faltas|motivo|ausenc)/.test(n) && !/(aguard|pendent|injustificad)/.test(n)) {
    return { intent: 'attendance.justified', label: 'Faltas justificadas' };
  }

  // 7. Minutos de atraso / ranking de tempo perdido
  if (/(minuto|minutos|tempo perdido|mais tempo atrasad|ranking de atraso)/.test(n)) {
    return { intent: 'attendance.lateMinutes', label: 'Minutos de atraso' };
  }

  // 8. Saída antecipada
  if (/(saida antecipad|saiu cedo|sairam cedo|antes da hora|antes das 17)/.test(n)) {
    return { intent: 'attendance.earlyExit', label: 'Saídas antecipadas' };
  }

  // 9. Sem registo de entrada
  if (/(sem entrada|sem registo de entrada|nao registou entrada|faltou a entrada|entrada em falta)/.test(n)) {
    return { intent: 'attendance.missingEntry', label: 'Sem registo de entrada' };
  }

  // 10. Origem dos registos: manual vs importado
  if (/(manual|importad|relogio de ponto|origem dos registos|fonte do ponto)/.test(n)) {
    return { intent: 'attendance.sourceBreakdown', label: 'Origem dos registos de ponto' };
  }

  // 11. Registos importados recentemente (resumo)
  if (/(importac|importou|ficheiros de ponto)/.test(n) && /(ponto|assiduidade|frequencia)/.test(n)) {
    return { intent: 'attendance.recentImports', label: 'Registos importados do ponto' };
  }

  // 12. Colaboradores sem nenhum registo de ponto
  if (/(sem registo|sem nenhum registo|sem marcacao|nunca picou|nao picou)/.test(n) && !/(saida|entrada)/.test(n)) {
    return { intent: 'attendance.noRecords', label: 'Sem registos de ponto' };
  }

  // 13. Padrão por dia da semana
  if (/(dia da semana|dias da semana|segunda|sexta|padrao de faltas|qual dia.*mais falta)/.test(n)) {
    return { intent: 'attendance.byWeekday', label: 'Padrão por dia da semana' };
  }

  // 14. Horas extra / acima da jornada
  if (/(hora[s]? extra|horas a mais|acima da jornada|jornada excessiv|mais de 8\s*h)/.test(n)) {
    return { intent: 'attendance.overtime', label: 'Horas além da jornada' };
  }

  // 15. Horas trabalhadas
  if (/(horas trabalhadas|total de horas|media de horas|quanto tempo trabalh)/.test(n)) {
    return { intent: 'attendance.workedHours', label: 'Horas trabalhadas' };
  }

  // 16. Registos em férias no módulo de frequência
  if (/(registo|registos|marcacao).*(feria)/.test(n) && /(ponto|frequencia|assiduidade)/.test(n)) {
    return { intent: 'attendance.onVacationRecords', label: 'Registos de férias na frequência' };
  }

  // 17. Ranking dos mais pontuais
  if (/(mais pontua|ranking de pontualidade|melhor assiduidade|melhores assiduidad|top presenc)/.test(n)) {
    return { intent: 'attendance.punctualityRanking', label: 'Ranking de pontualidade' };
  }

  // 18. Dias críticos (dia com mais faltas / atrasos)
  if (/(dia com mais falta|dia com mais atraso|pior dia|pico de falta|dias critico)/.test(n)) {
    return { intent: 'attendance.trendDays', label: 'Dias com mais ocorrências' };
  }

  // 19. Registos com observações / notas
  if (/(observac|nota|notas|comentario)/.test(n) && /(ponto|frequencia|assiduidade|falta|atraso)/.test(n)) {
    return { intent: 'attendance.notesFlagged', label: 'Registos com observações' };
  }

  // 20. Anomalias / inconsistências no ponto
  if (/(anomalia|inconsistenc|duplicad|erro)/.test(n) && /(ponto|frequencia|assiduidade|marcacao)/.test(n)) {
    return { intent: 'attendance.anomalies', label: 'Anomalias nos registos de ponto' };
  }

  return null;
}

export function runAttendanceQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !ATTENDANCE_INTENTS.has(c.intent)) return null;
  if (!canView(data.permissions, 'attendance')) {
    return denied('Frequência', c.intent);
  }

  const today = isoToday();
  const period = c.period;
  const active = (data.employees ?? []).filter((e) => e.status === 'Ativo');
  const empById = new Map((data.employees ?? []).map((e) => [e.id, e]));
  const periodRecs = (data.attendance ?? []).filter((r) => r.date.startsWith(period));
  const followUps = [
    'Resumo da frequência de hoje',
    'Quem tem assiduidade perfeita este mês?',
  ];

  if (c.intent === 'attendance.summaryDay' || c.intent === 'attendance.summaryWeek') {
    const isDay = c.intent === 'attendance.summaryDay';
    const bounds = weekBounds(today);
    const recs = (data.attendance ?? []).filter((r) =>
      isDay ? r.date === today : r.date >= bounds.start && r.date <= bounds.end,
    );
    const present = recs.filter((r) => r.status === 'Presente').length;
    const late = recs.filter((r) => r.status === 'Atraso').length;
    const absent = recs.filter((r) => r.status === 'Ausente').length;
    const vacation = recs.filter((r) => r.status === 'Férias').length;
    const rate = recs.length ? Math.round(((present + late) / recs.length) * 100) : 0;

    return {
      intent: c.intent,
      source: `Frequência · ${isDay ? 'hoje' : 'esta semana'}`,
      sourceModule: 'Frequência',
      lead:
        recs.length === 0
          ? `Não existem registos de frequência ${isDay ? 'hoje' : 'esta semana'}.`
          : `${isDay ? `Hoje (${formatDateShort(today)})` : `Nesta semana (${formatDateShort(bounds.start)}–${formatDateShort(bounds.end)})`} há **${present} presente(s)**, **${late} atraso(s)**, **${absent} falta(s)** e **${vacation} em férias** (assiduidade: **${rate}%**).`,
      metrics: [
        { label: 'Presentes', value: String(present) },
        { label: 'Atrasos', value: String(late) },
        { label: 'Faltas', value: String(absent) },
        { label: 'Assiduidade', value: `${rate}%` },
      ],
      table: recs.length
        ? {
            title: isDay ? `Registos de hoje (${formatDateShort(today)})` : 'Resumo da semana',
            subtitle: `${recs.length} registo(s)`,
            filename: isDay ? 'frequencia-hoje' : 'frequencia-semana',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'hours', label: 'Entrada / Saída' },
              { key: 'status', label: 'Estado' },
            ],
            rows: recs.slice(0, 25).map((r) => ({
              emp: { text: r.employee, sub: r.department || '—' },
              date: { text: formatDateShort(r.date) },
              hours: { text: `${r.entry || '—'} / ${r.exit || '—'}` },
              status: {
                text: r.status,
                badgeTone:
                  r.status === 'Presente' ? 'success' : r.status === 'Atraso' ? 'warning' : r.status === 'Ausente' ? 'danger' : 'info',
              },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.perfectAttendance') {
    const perfect = active.filter((emp) => {
      const recs = periodRecs.filter((r) => r.employeeId === emp.id);
      return recs.length > 0 && recs.every((r) => r.status !== 'Ausente' && r.status !== 'Atraso');
    });

    return {
      intent: c.intent,
      source: `Frequência · ${c.periodLabel}`,
      sourceModule: 'Frequência',
      lead: perfect.length
        ? `**${perfect.length} colaborador(es)** têm assiduidade perfeita (zero faltas e zero atrasos) em **${c.periodLabel}**.`
        : `Nenhum colaborador tem registos sem faltas nem atrasos em **${c.periodLabel}**.`,
      table: perfect.length
        ? {
            title: `Assiduidade perfeita · ${c.periodLabel}`,
            subtitle: `${perfect.length} colaborador(es)`,
            filename: 'frequencia-perfeita',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'dept', label: 'Departamento' },
              { key: 'days', label: 'Dias registados', num: true },
            ],
            rows: perfect.map((e) => ({
              emp: { text: e.name },
              dept: { text: e.department || '—' },
              days: { text: String(periodRecs.filter((r) => r.employeeId === e.id).length) },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.unjustified' || c.intent === 'attendance.justified') {
    const wantJust = c.intent === 'attendance.justified';
    const filtered = periodRecs.filter(
      (r) => r.status === 'Ausente' && (wantJust ? Boolean(r.justification?.trim()) : !r.justification?.trim()),
    );
    const byEmp = new Map<string, { name: string; count: number; reasons: string[] }>();
    for (const r of filtered) {
      const cur = byEmp.get(r.employeeId) ?? { name: r.employee, count: 0, reasons: [] };
      cur.count += 1;
      if (r.justification?.trim()) cur.reasons.push(r.justification.trim());
      byEmp.set(r.employeeId, cur);
    }
    const sorted = [...byEmp.values()].sort((a, b) => b.count - a.count);

    return {
      intent: c.intent,
      source: `Frequência · faltas ${wantJust ? 'justificadas' : 'injustificadas'}`,
      sourceModule: 'Frequência',
      lead: sorted.length
        ? `Em **${c.periodLabel}** há **${filtered.length} falta(s) ${wantJust ? 'justificada(s)' : 'injustificada(s)'}** em **${sorted.length} colaborador(es)**.`
        : `Não existem faltas ${wantJust ? 'justificadas' : 'injustificadas'} em **${c.periodLabel}**.`,
      table: sorted.length
        ? {
            title: `Faltas ${wantJust ? 'justificadas' : 'injustificadas'} · ${c.periodLabel}`,
            subtitle: `${filtered.length} ocorrência(s)`,
            filename: wantJust ? 'faltas-justificadas' : 'faltas-injustificadas',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'count', label: 'Faltas', num: true },
              ...(wantJust ? [{ key: 'reason', label: 'Motivos' }] : []),
            ],
            rows: sorted.map((x) => ({
              emp: { text: x.name },
              count: { text: String(x.count), badgeTone: wantJust ? 'info' : 'danger' },
              ...(wantJust ? { reason: { text: [...new Set(x.reasons)].join(', ') || '—' } } : {}),
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.lateMinutes') {
    const startMinByEmp = new Map<string, number>();
    for (const s of data.shifts ?? []) {
      const m = parseHHMM(s.startTime);
      if (m === null) continue;
      for (const id of s.employeeIds) startMinByEmp.set(id, m);
    }
    const map = new Map<string, { name: string; count: number; mins: number }>();
    for (const r of periodRecs) {
      if (r.status !== 'Atraso') continue;
      const entry = parseHHMM(r.entry);
      const expected = startMinByEmp.get(r.employeeId) ?? 8 * 60;
      const delay = entry !== null && entry > expected ? entry - expected : 0;
      const cur = map.get(r.employeeId) ?? { name: r.employee, count: 0, mins: 0 };
      cur.count += 1;
      cur.mins += delay;
      map.set(r.employeeId, cur);
    }
    const sorted = [...map.values()].sort((a, b) => b.mins - a.mins || b.count - a.count);
    const totalMins = sorted.reduce((s, x) => s + x.mins, 0);

    return {
      intent: c.intent,
      source: `Frequência · atrasos em minutos`,
      sourceModule: 'Frequência',
      lead: sorted.length
        ? `Em **${c.periodLabel}** acumularam-se **${totalMins} minuto(s)** de atraso em **${sorted.length} colaborador(es)** (maior: **${sorted[0].name}**, ${sorted[0].mins} min).`
        : `Não há atrasos registados em **${c.periodLabel}**.`,
      table: sorted.length
        ? {
            title: `Tempo perdido em atrasos · ${c.periodLabel}`,
            subtitle: 'Estimativa vs início do turno (ou 08:00)',
            filename: 'frequencia-minutos-atraso',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'count', label: 'Atrasos', num: true },
              { key: 'mins', label: 'Minutos', num: true },
            ],
            rows: sorted.map((x) => ({
              emp: { text: x.name },
              count: { text: String(x.count) },
              mins: { text: `${x.mins} min`, badgeTone: x.mins > 60 ? 'danger' : 'warning' },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.earlyExit') {
    const endMinByEmp = new Map<string, number>();
    for (const s of data.shifts ?? []) {
      const m = parseHHMM(s.endTime);
      if (m === null) continue;
      for (const id of s.employeeIds) endMinByEmp.set(id, m);
    }
    const early = periodRecs.filter((r) => {
      if (r.status === 'Ausente' || r.status === 'Férias') return false;
      const exit = parseHHMM(r.exit);
      const expected = endMinByEmp.get(r.employeeId) ?? 17 * 60;
      return exit !== null && exit < expected - 10;
    });

    return {
      intent: c.intent,
      source: 'Frequência · saídas antecipadas',
      sourceModule: 'Frequência',
      lead: early.length
        ? `Encontrei **${early.length} saída(s) antecipada(s)** em **${c.periodLabel}** (mais de 10 min antes do fim do turno/17:00).`
        : `Não há saídas antecipadas registadas em **${c.periodLabel}**.`,
      table: early.length
        ? {
            title: `Saídas antecipadas · ${c.periodLabel}`,
            subtitle: `${early.length} registo(s)`,
            filename: 'frequencia-saidas-antecipadas',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'exit', label: 'Saída', num: true },
            ],
            rows: early.slice(0, 25).map((r) => ({
              emp: { text: r.employee },
              date: { text: formatDateShort(r.date) },
              exit: { text: r.exit, badgeTone: 'warning' },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.missingEntry') {
    const missing = periodRecs.filter(
      (r) => r.status !== 'Ausente' && r.status !== 'Férias' && !r.entry?.trim() && Boolean(r.exit?.trim()),
    );
    return {
      intent: c.intent,
      source: 'Frequência · entradas em falta',
      sourceModule: 'Frequência',
      lead: missing.length
        ? `Encontrei **${missing.length} registo(s)** com saída mas sem hora de entrada em **${c.periodLabel}**.`
        : `Todos os registos com saída em **${c.periodLabel}** têm hora de entrada preenchida.`,
      table: missing.length
        ? {
            title: 'Registos sem hora de entrada',
            subtitle: c.periodLabel,
            filename: 'frequencia-sem-entrada',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'exit', label: 'Saída' },
            ],
            rows: missing.map((r) => ({
              emp: { text: r.employee },
              date: { text: formatDateShort(r.date) },
              exit: { text: r.exit },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.sourceBreakdown' || c.intent === 'attendance.recentImports') {
    const imported = periodRecs.filter((r) => r.source === 'importado').length;
    const manual = periodRecs.length - imported;
    const pct = periodRecs.length ? Math.round((imported / periodRecs.length) * 100) : 0;
    return {
      intent: c.intent,
      source: 'Frequência · origem dos registos',
      sourceModule: 'Frequência',
      lead: `Em **${c.periodLabel}**, **${imported} registo(s)** vieram do relógio de ponto (**${pct}%**) e **${manual}** foram lançados manualmente.`,
      metrics: [
        { label: 'Importados', value: String(imported) },
        { label: 'Manuais', value: String(manual) },
        { label: 'Total', value: String(periodRecs.length) },
      ],
      followUps,
    };
  }

  if (c.intent === 'attendance.noRecords') {
    const seen = new Set(periodRecs.map((r) => r.employeeId));
    const missing = active.filter((e) => !seen.has(e.id));
    return {
      intent: c.intent,
      source: 'Frequência · cobertura',
      sourceModule: 'Frequência',
      lead: missing.length
        ? `**${missing.length} colaborador(es) ativo(s)** não têm qualquer registo de ponto em **${c.periodLabel}**.`
        : `Todos os **${active.length} colaborador(es) ativo(s)** têm registos em **${c.periodLabel}**.`,
      table: missing.length
        ? {
            title: `Sem registos em ${c.periodLabel}`,
            subtitle: `${missing.length} colaborador(es)`,
            filename: 'frequencia-sem-registos',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'dept', label: 'Departamento' },
            ],
            rows: missing.map((e) => ({
              emp: { text: e.name },
              dept: { text: e.department || '—' },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.byWeekday' || c.intent === 'attendance.trendDays') {
    if (c.intent === 'attendance.byWeekday') {
      const counts = new Map<number, { abs: number; late: number }>();
      for (const r of periodRecs) {
        if (r.status !== 'Ausente' && r.status !== 'Atraso') continue;
        const wd = new Date(`${r.date}T00:00:00Z`).getUTCDay();
        const cur = counts.get(wd) ?? { abs: 0, late: 0 };
        if (r.status === 'Ausente') cur.abs += 1;
        else cur.late += 1;
        counts.set(wd, cur);
      }
      const rows = [...counts.entries()]
        .sort((a, b) => b[1].abs + b[1].late - (a[1].abs + a[1].late))
        .map(([wd, st]) => ({
          day: { text: WEEKDAY_PT[wd] },
          abs: { text: String(st.abs) },
          late: { text: String(st.late) },
        }));
      return {
        intent: c.intent,
        source: 'Frequência · padrão semanal',
        sourceModule: 'Frequência',
        lead: rows.length
          ? `Em **${c.periodLabel}**, o dia da semana com mais ocorrências é **${rows[0].day.text}** (${rows[0].abs.text} falta(s) e ${rows[0].late.text} atraso(s)).`
          : `Sem faltas ou atrasos registados em **${c.periodLabel}**.`,
        table: rows.length
          ? {
              title: 'Ocorrências por dia da semana',
              subtitle: c.periodLabel,
              filename: 'frequencia-dias-semana',
              columns: [
                { key: 'day', label: 'Dia da semana', strong: true },
                { key: 'abs', label: 'Faltas', num: true },
                { key: 'late', label: 'Atrasos', num: true },
              ],
              rows,
            }
          : undefined,
        followUps,
      };
    }

    const byDate = new Map<string, { abs: number; late: number }>();
    for (const r of periodRecs) {
      if (r.status !== 'Ausente' && r.status !== 'Atraso') continue;
      const cur = byDate.get(r.date) ?? { abs: 0, late: 0 };
      if (r.status === 'Ausente') cur.abs += 1;
      else cur.late += 1;
      byDate.set(r.date, cur);
    }
    const sorted = [...byDate.entries()].sort((a, b) => b[1].abs + b[1].late - (a[1].abs + a[1].late));
    return {
      intent: c.intent,
      source: 'Frequência · dias críticos',
      sourceModule: 'Frequência',
      lead: sorted.length
        ? `O dia mais crítico de **${c.periodLabel}** foi **${formatDateShort(sorted[0][0])}** (${sorted[0][1].abs} falta(s) e ${sorted[0][1].late} atraso(s)).`
        : `Sem dias críticos registados em **${c.periodLabel}**.`,
      table: sorted.length
        ? {
            title: 'Dias com mais ocorrências',
            subtitle: c.periodLabel,
            filename: 'frequencia-dias-criticos',
            columns: [
              { key: 'date', label: 'Data', strong: true },
              { key: 'abs', label: 'Faltas', num: true },
              { key: 'late', label: 'Atrasos', num: true },
            ],
            rows: sorted.slice(0, 10).map(([d, st]) => ({
              date: { text: formatDateShort(d) },
              abs: { text: String(st.abs) },
              late: { text: String(st.late) },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.workedHours' || c.intent === 'attendance.overtime') {
    const isOver = c.intent === 'attendance.overtime';
    const byEmp = new Map<string, { name: string; total: number; days: number; extra: number }>();
    for (const r of periodRecs) {
      if (r.status === 'Ausente' || r.status === 'Férias') continue;
      const hrs = durationHours(r.entry, r.exit);
      if (hrs === null) continue;
      const dailyCap = empById.get(r.employeeId)?.dailyHours || 8;
      const cur = byEmp.get(r.employeeId) ?? { name: r.employee, total: 0, days: 0, extra: 0 };
      cur.total += hrs;
      cur.days += 1;
      if (hrs > dailyCap + 0.5) cur.extra += hrs - dailyCap;
      byEmp.set(r.employeeId, cur);
    }
    const list = [...byEmp.values()]
      .filter((x) => (isOver ? x.extra > 0 : true))
      .sort((a, b) => (isOver ? b.extra - a.extra : b.total - a.total));
    const grandTotal = Math.round(list.reduce((s, x) => s + (isOver ? x.extra : x.total), 0) * 10) / 10;

    return {
      intent: c.intent,
      source: isOver ? 'Frequência · horas além da jornada' : 'Frequência · horas trabalhadas',
      sourceModule: 'Frequência',
      lead: list.length
        ? isOver
          ? `**${list.length} colaborador(es)** registaram **${grandTotal}h extra** acima da jornada diária em **${c.periodLabel}**.`
          : `Total de **${grandTotal}h** registadas em **${c.periodLabel}** entre **${list.length} colaborador(es)**.`
        : `Sem ${isOver ? 'horas acima da jornada' : 'horas calculáveis'} em **${c.periodLabel}**.`,
      table: list.length
        ? {
            title: isOver ? 'Horas acima da jornada' : 'Horas trabalhadas por colaborador',
            subtitle: c.periodLabel,
            filename: isOver ? 'frequencia-horas-extra' : 'frequencia-horas-trabalhadas',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'days', label: 'Dias', num: true },
              { key: 'hrs', label: isOver ? 'Horas extra' : 'Total horas', num: true },
            ],
            rows: list.slice(0, 20).map((x) => ({
              emp: { text: x.name },
              days: { text: String(x.days) },
              hrs: { text: `${(Math.round((isOver ? x.extra : x.total) * 10) / 10)}h` },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.onVacationRecords') {
    const vac = periodRecs.filter((r) => r.status === 'Férias');
    return {
      intent: c.intent,
      source: 'Frequência · férias registadas',
      sourceModule: 'Frequência',
      lead: `Existem **${vac.length} registo(s)** com estado **Férias** em **${c.periodLabel}**.`,
      followUps,
    };
  }

  if (c.intent === 'attendance.consecutiveAbsences') {
    const byEmp = new Map<string, string[]>();
    for (const r of periodRecs) {
      if (r.status !== 'Ausente') continue;
      const list = byEmp.get(r.employeeId) ?? [];
      list.push(r.date);
      byEmp.set(r.employeeId, list);
    }
    const streaks: { name: string; maxStreak: number; lastDate: string }[] = [];
    for (const [id, dates] of byEmp.entries()) {
      const sorted = [...new Set(dates)].sort();
      let maxS = 1;
      let curS = 1;
      for (let i = 1; i < sorted.length; i += 1) {
        const diff =
          (new Date(`${sorted[i]}T00:00:00Z`).getTime() - new Date(`${sorted[i - 1]}T00:00:00Z`).getTime()) /
          86_400_000;
        if (diff === 1) {
          curS += 1;
          if (curS > maxS) maxS = curS;
        } else {
          curS = 1;
        }
      }
      if (maxS >= 2) {
        streaks.push({ name: empById.get(id)?.name || id, maxStreak: maxS, lastDate: sorted[sorted.length - 1] });
      }
    }
    streaks.sort((a, b) => b.maxStreak - a.maxStreak);

    return {
      intent: c.intent,
      source: 'Frequência · faltas consecutivas',
      sourceModule: 'Frequência',
      lead: streaks.length
        ? `Atenção: **${streaks.length} colaborador(es)** têm sequências de **2 ou mais faltas consecutivas** em **${c.periodLabel}**.`
        : `Não foram detetadas faltas consecutivas em **${c.periodLabel}**.`,
      table: streaks.length
        ? {
            title: 'Sequências de faltas consecutivas',
            subtitle: c.periodLabel,
            filename: 'frequencia-faltas-consecutivas',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'streak', label: 'Maior sequência', num: true },
              { key: 'last', label: 'Última falta' },
            ],
            rows: streaks.map((s) => ({
              emp: { text: s.name },
              streak: { text: `${s.maxStreak} dias`, badgeTone: s.maxStreak >= 3 ? 'danger' : 'warning' },
              last: { text: formatDateShort(s.lastDate) },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.punctualityRanking') {
    const ranked = active
      .map((e) => {
        const recs = periodRecs.filter((r) => r.employeeId === e.id && r.status !== 'Férias');
        if (!recs.length) return null;
        const onTime = recs.filter((r) => r.status === 'Presente').length;
        return { emp: e, total: recs.length, onTime, pct: Math.round((onTime / recs.length) * 100) };
      })
      .filter((x): x is { emp: Employee; total: number; onTime: number; pct: number } => Boolean(x))
      .sort((a, b) => b.pct - a.pct || b.onTime - a.onTime);

    return {
      intent: c.intent,
      source: 'Frequência · ranking de pontualidade',
      sourceModule: 'Frequência',
      lead: ranked.length
        ? `Líder de pontualidade em **${c.periodLabel}**: **${ranked[0].emp.name}** (**${ranked[0].pct}%** presente a horas).`
        : `Sem registos suficientes em **${c.periodLabel}**.`,
      table: ranked.length
        ? {
            title: `Ranking de pontualidade · ${c.periodLabel}`,
            subtitle: 'Percentagem de dias no estado Presente',
            filename: 'frequencia-ranking-pontualidade',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'onTime', label: 'A horas', num: true },
              { key: 'pct', label: 'Pontualidade', num: true },
            ],
            rows: ranked.slice(0, 15).map((x) => ({
              emp: { text: x.emp.name },
              onTime: { text: `${x.onTime}/${x.total}` },
              pct: { text: `${x.pct}%`, badgeTone: x.pct >= 95 ? 'success' : x.pct >= 80 ? 'warning' : 'danger' },
            })),
          }
        : undefined,
      followUps,
    };
  }

  if (c.intent === 'attendance.notesFlagged') {
    const flagged = periodRecs.filter((r) => Boolean(r.notes?.trim()));
    return {
      intent: c.intent,
      source: 'Frequência · observações',
      sourceModule: 'Frequência',
      lead: flagged.length
        ? `Existem **${flagged.length} registo(s)** com observações preenchidas em **${c.periodLabel}**.`
        : `Não existem observações nos registos de **${c.periodLabel}**.`,
      table: flagged.length
        ? {
            title: 'Registos com observações',
            subtitle: c.periodLabel,
            filename: 'frequencia-observacoes',
            columns: [
              { key: 'emp', label: 'Colaborador', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'notes', label: 'Nota' },
            ],
            rows: flagged.slice(0, 20).map((r) => ({
              emp: { text: r.employee },
              date: { text: formatDateShort(r.date) },
              notes: { text: r.notes },
            })),
          }
        : undefined,
      followUps,
    };
  }

  // attendance.anomalies
  const seenKey = new Map<string, AttendanceRecord[]>();
  for (const r of periodRecs) {
    const key = `${r.employeeId}|${r.date}`;
    const list = seenKey.get(key) ?? [];
    list.push(r);
    seenKey.set(key, list);
  }
  const duplicates = [...seenKey.values()].filter((list) => list.length > 1);
  const openPast = periodRecs.filter(
    (r) => r.date < today && r.status !== 'Ausente' && r.status !== 'Férias' && Boolean(r.entry?.trim()) && !r.exit?.trim(),
  );
  const badOrder = periodRecs.filter((r) => {
    const a = parseHHMM(r.entry);
    const b = parseHHMM(r.exit);
    return a !== null && b !== null && b < a;
  });

  const rows: Record<string, AssistantCell>[] = [
    ...duplicates.map((list) => ({
      type: { text: 'Duplicado', badgeTone: 'danger' as const },
      emp: { text: list[0].employee },
      detail: { text: `${formatDateShort(list[0].date)} (${list.length}x)` },
    })),
    ...openPast.slice(0, 15).map((r) => ({
      type: { text: 'Sem saída (dia anterior)', badgeTone: 'warning' as const },
      emp: { text: r.employee },
      detail: { text: `${formatDateShort(r.date)} · entrada ${r.entry}` },
    })),
    ...badOrder.slice(0, 10).map((r) => ({
      type: { text: 'Saída < Entrada', badgeTone: 'info' as const },
      emp: { text: r.employee },
      detail: { text: `${formatDateShort(r.date)} · ${r.entry}–${r.exit}` },
    })),
  ];

  return {
    intent: c.intent,
    source: 'Frequência · auditoria de consistência',
    sourceModule: 'Frequência',
    lead: rows.length
      ? `Detetei **${duplicates.length} duplicado(s)**, **${openPast.length} marcação(ões) sem saída** de dias anteriores e **${badOrder.length} caso(s)** com saída anterior à entrada.`
      : `Não encontrei anomalias nos registos de ponto de **${c.periodLabel}**.`,
    metrics: [
      { label: 'Duplicados', value: String(duplicates.length) },
      { label: 'Sem saída', value: String(openPast.length) },
      { label: 'Saída < entrada', value: String(badOrder.length) },
    ] satisfies AssistantMetric[],
    table: rows.length
      ? {
          title: `Anomalias de ponto · ${c.periodLabel}`,
          subtitle: `${rows.length} ocorrência(s)`,
          filename: 'frequencia-anomalias',
          columns: [
            { key: 'type', label: 'Tipo', strong: true },
            { key: 'emp', label: 'Colaborador' },
            { key: 'detail', label: 'Detalhe' },
          ],
          rows,
        }
      : undefined,
    followUps,
  };
}
