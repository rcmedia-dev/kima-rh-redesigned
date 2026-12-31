import type { CalendarEvent, Circular } from '../../mockData';
import { formatDateRange, formatDateShort } from '../dates';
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

const parseHHMM = (t?: string): number | null => {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t.trim())) return null;
  const [h, m] = t.trim().split(':').map(Number);
  return h * 60 + m;
};

const hoursBetween = (start: string, end: string): number => {
  const a = parseHHMM(start);
  const b = parseHHMM(end);
  if (a === null || b === null) return 0;
  let diff = b - a;
  if (diff < 0) diff += 24 * 60;
  return Math.round((diff / 60) * 10) / 10;
};

const isWeekend = (iso: string): boolean => {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
};

const EVENT_INTENTS: ReadonlySet<AssistantIntent> = new Set<AssistantIntent>([
  'events.summary',
  'events.next',
  'events.cancelled',
  'events.pending',
  'events.byType',
  'events.byResponsible',
  'events.conflicts',
  'events.participantsTop',
  'events.withoutParticipants',
  'events.training',
  'events.interviews',
  'events.duration',
  'events.nextWeek',
  'events.weekend',
  'circulars.drafts',
  'circulars.archived',
  'circulars.pinned',
  'circulars.expiring',
  'circulars.byCategory',
  'circulars.byAudience',
]);

export function classifyEventsIntent(
  n: string,
): { intent: AssistantIntent; label: string } | null {
  // Preserva as intenções antigas da tela antes das novas regras.
  if (/(eventos).*(esta semana|semana)/.test(n) && !/(proxima semana|fim de semana)/.test(n)) return null;
  if (/(reunioes|formacoes|eventos).*(hoje)/.test(n)) return null;
  if (/(feriados|datas importantes|faz anos|aniversari)/.test(n)) return null;
  if (
    /(comunicados|circulares)/.test(n) &&
    !/(rascunho|arquivad|fixad|no topo|expir|validade|por categoria|por publico|audiencia)/.test(n)
  ) {
    return null;
  }

  // ── Eventos ──────────────────────────────────────────────────────────────
  if (/(resumo|panorama)/.test(n) && /(evento|agenda)/.test(n) && !/(comunicado|circular)/.test(n)) {
    return { intent: 'events.summary', label: 'Resumo da agenda' };
  }
  if (/(proximo evento|evento seguinte|a seguir na agenda)/.test(n)) {
    return { intent: 'events.next', label: 'Próximo evento' };
  }
  if (/(cancelad)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.cancelled', label: 'Eventos cancelados' };
  }
  if (/(por confirmar|pendente)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.pending', label: 'Eventos por confirmar' };
  }
  if (/(por tipo|tipos de evento)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.byType', label: 'Eventos por tipo' };
  }
  if (/(responsavel|responsaveis)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.byResponsible', label: 'Eventos por responsável' };
  }
  if (/(sobreposicao|conflito|ao mesmo tempo|simultane)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.conflicts', label: 'Conflitos de agenda' };
  }
  if (/(mais participantes|participantes por evento|eventos com mais pessoas)/.test(n)) {
    return { intent: 'events.participantsTop', label: 'Eventos com mais participantes' };
  }
  if (/(sem participantes|sem convidados)/.test(n)) {
    return { intent: 'events.withoutParticipants', label: 'Eventos sem participantes' };
  }
  if (/(formacao|formacoes|treinamento)/.test(n) && /(evento|agenda|formacao)/.test(n)) {
    return { intent: 'events.training', label: 'Formações' };
  }
  if (/(entrevista)/.test(n)) {
    return { intent: 'events.interviews', label: 'Entrevistas' };
  }
  if (/(duracao|quantas horas)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.duration', label: 'Duração dos eventos' };
  }
  if (/(proxima semana)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.nextWeek', label: 'Eventos da próxima semana' };
  }
  if (/(fim de semana|sabado|domingo)/.test(n) && /(evento|agenda)/.test(n)) {
    return { intent: 'events.weekend', label: 'Eventos ao fim de semana' };
  }

  // ── Comunicados ──────────────────────────────────────────────────────────
  if (/(rascunho)/.test(n) && /(comunicado|circular)/.test(n)) {
    return { intent: 'circulars.drafts', label: 'Comunicados em rascunho' };
  }
  if (/(arquivad)/.test(n) && /(comunicado|circular)/.test(n)) {
    return { intent: 'circulars.archived', label: 'Comunicados arquivados' };
  }
  if (/(fixad|no topo)/.test(n) && /(comunicado|circular)/.test(n)) {
    return { intent: 'circulars.pinned', label: 'Comunicados fixados' };
  }
  if (/(expir|validade)/.test(n) && /(comunicado|circular)/.test(n)) {
    return { intent: 'circulars.expiring', label: 'Comunicados a expirar' };
  }
  if (/(por categoria)/.test(n) && /(comunicado|circular)/.test(n)) {
    return { intent: 'circulars.byCategory', label: 'Comunicados por categoria' };
  }
  if (/(por publico|publico-alvo|audiencia)/.test(n) && /(comunicado|circular)/.test(n)) {
    return { intent: 'circulars.byAudience', label: 'Comunicados por público' };
  }

  return null;
}

const denied = (intent: AssistantIntent): AssistantResult => ({
  intent,
  source: 'Eventos e Agenda · acesso restrito',
  sourceModule: 'Eventos e Agenda',
  lead: 'Não tem permissão de leitura para consultar **Eventos e Agenda**. Peça à conta principal para ajustar o seu acesso em Configurações.',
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
  sourceModule: 'Eventos e Agenda',
  lead,
  followUps: ['Que eventos estão marcados para esta semana?', 'Quais são os próximos feriados ou datas importantes?'],
  ...rest,
});

export function runEventsQuery(
  c: AssistantClassification,
  data: AssistantDataContext,
): AssistantResult | null {
  if (!c.intent || !EVENT_INTENTS.has(c.intent)) return null;
  if (!canView(data.permissions, 'events')) return denied(c.intent);

  const today = isoToday();
  const events: CalendarEvent[] = data.events ?? [];
  const circulars: Circular[] = data.circulars ?? [];
  const periodEvents = events.filter((e) => e.date.startsWith(c.period));
  const active = events.filter((e) => e.status !== 'Cancelado');

  if (c.intent === 'events.summary') {
    const confirmed = periodEvents.filter((e) => e.status === 'Confirmado');
    const pending = periodEvents.filter((e) => e.status === 'Pendente');
    const cancelled = periodEvents.filter((e) => e.status === 'Cancelado');
    return out(c, `Eventos e Agenda · ${c.periodLabel}`, `Em **${c.periodLabel}** há **${periodEvents.length} evento(s)**: **${confirmed.length} confirmado(s)**, **${pending.length} pendente(s)** e **${cancelled.length} cancelado(s)**.`, {
      metrics: [
        { label: 'Eventos', value: String(periodEvents.length) },
        { label: 'Confirmados', value: String(confirmed.length) },
        { label: 'Pendentes', value: String(pending.length) },
        { label: 'Cancelados', value: String(cancelled.length) },
      ],
    });
  }

  if (c.intent === 'events.next') {
    const next = [...active]
      .filter((e) => e.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))[0];
    return out(c, 'Eventos e Agenda · próximo evento', next
      ? `O próximo evento é **${next.title}** em **${formatDateShort(next.date)}**, às **${next.startTime}** (${next.type}).`
      : 'Não há eventos futuros agendados.', {
      table: next
        ? {
            title: 'Próximo evento',
            subtitle: formatDateRange(next.date, next.date),
            filename: 'assistente-proximo-evento',
            columns: [
              { key: 'field', label: 'Campo', strong: true },
              { key: 'value', label: 'Valor' },
            ],
            rows: [
              { field: { text: 'Evento' }, value: { text: next.title } },
              { field: { text: 'Tipo' }, value: { text: next.type } },
              { field: { text: 'Data' }, value: { text: formatDateShort(next.date) } },
              { field: { text: 'Horário' }, value: { text: `${next.startTime}–${next.endTime}` } },
              { field: { text: 'Local' }, value: { text: next.location || '—' } },
              { field: { text: 'Responsável' }, value: { text: next.responsible || '—' } },
            ],
          }
        : undefined,
    });
  }

  if (c.intent === 'events.cancelled') {
    const list = periodEvents.filter((e) => e.status === 'Cancelado');
    return out(c, `Eventos e Agenda · cancelados · ${c.periodLabel}`, `Há **${list.length} evento(s) cancelado(s)** em **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: 'Eventos cancelados',
            subtitle: c.periodLabel,
            filename: `assistente-eventos-cancelados-${c.period}`,
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'responsible', label: 'Responsável' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              date: { text: formatDateShort(e.date) },
              responsible: { text: e.responsible || '—' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'events.pending') {
    const list = periodEvents.filter((e) => e.status === 'Pendente');
    return out(c, `Eventos e Agenda · por confirmar · ${c.periodLabel}`, `Há **${list.length} evento(s) por confirmar** em **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: 'Eventos por confirmar',
            subtitle: c.periodLabel,
            filename: `assistente-eventos-pendentes-${c.period}`,
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'responsible', label: 'Responsável' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              date: { text: formatDateShort(e.date) },
              responsible: { text: e.responsible || '—' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'events.byType') {
    const map = new Map<string, number>();
    for (const e of periodEvents) map.set(e.type, (map.get(e.type) ?? 0) + 1);
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([type, count]) => ({
      type: { text: type },
      count: { text: String(count) },
    }));
    return out(c, `Eventos e Agenda · tipos · ${c.periodLabel}`, `Distribuição dos **${periodEvents.length} evento(s)** de **${c.periodLabel}** por tipo.`, {
      table: { title: 'Eventos por tipo', subtitle: c.periodLabel, filename: `assistente-eventos-tipos-${c.period}`, columns: [{ key: 'type', label: 'Tipo', strong: true }, { key: 'count', label: 'Eventos', num: true }], rows },
    });
  }

  if (c.intent === 'events.byResponsible') {
    const map = new Map<string, number>();
    for (const e of periodEvents) map.set(e.responsible || 'Sem responsável', (map.get(e.responsible || 'Sem responsável') ?? 0) + 1);
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([name, count]) => ({
      name: { text: name },
      count: { text: String(count) },
    }));
    return out(c, `Eventos e Agenda · responsáveis · ${c.periodLabel}`, `Eventos de **${c.periodLabel}** por responsável.`, {
      table: { title: 'Eventos por responsável', subtitle: c.periodLabel, filename: `assistente-eventos-responsaveis-${c.period}`, columns: [{ key: 'name', label: 'Responsável', strong: true }, { key: 'count', label: 'Eventos', num: true }], rows },
    });
  }

  if (c.intent === 'events.conflicts') {
    const byDate = new Map<string, CalendarEvent[]>();
    for (const e of active) {
      const list = byDate.get(e.date) ?? [];
      list.push(e);
      byDate.set(e.date, list);
    }
    const rows: Record<string, AssistantCell>[] = [];
    for (const [date, list] of byDate) {
      for (let i = 0; i < list.length; i += 1) {
        for (let j = i + 1; j < list.length; j += 1) {
          const a = list[i];
          const b = list[j];
          const aStart = parseHHMM(a.startTime);
          const aEnd = parseHHMM(a.endTime);
          const bStart = parseHHMM(b.startTime);
          const bEnd = parseHHMM(b.endTime);
          if (aStart === null || aEnd === null || bStart === null || bEnd === null) continue;
          const overlap = aEnd > bStart && bEnd > aStart;
          if (!overlap) continue;
          rows.push({
            date: { text: formatDateShort(date) },
            pair: { text: `${a.title} × ${b.title}` },
            time: { text: `${a.startTime}–${a.endTime} / ${b.startTime}–${b.endTime}` },
            state: { text: 'Sobreposição', badgeTone: 'warning' },
          });
        }
      }
    }
    return out(c, 'Eventos e Agenda · conflitos', rows.length
      ? `Encontrei **${rows.length} sobreposição(ões)** de horário na agenda.`
      : 'Não há eventos com horários sobrepostos.', {
      table: rows.length
        ? {
            title: 'Conflitos de agenda',
            subtitle: `${rows.length} sobreposição(ões)`,
            filename: 'assistente-eventos-conflitos',
            columns: [
              { key: 'date', label: 'Data', strong: true },
              { key: 'pair', label: 'Eventos' },
              { key: 'time', label: 'Horários' },
              { key: 'state', label: 'Estado' },
            ],
            rows,
          }
        : undefined,
    });
  }

  if (c.intent === 'events.participantsTop') {
    const list = [...periodEvents].sort((a, b) => b.participantIds.length - a.participantIds.length).slice(0, 10);
    return out(c, `Eventos e Agenda · participantes · ${c.periodLabel}`, `Eventos de **${c.periodLabel}** com mais participantes.`, {
      table: list.length
        ? {
            title: 'Eventos com mais participantes',
            subtitle: c.periodLabel,
            filename: `assistente-eventos-participantes-${c.period}`,
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'count', label: 'Participantes', num: true },
              { key: 'date', label: 'Data' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              count: { text: String(e.participantIds.length) },
              date: { text: formatDateShort(e.date) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'events.withoutParticipants') {
    const list = active.filter((e) => e.participantIds.length === 0);
    return out(c, 'Eventos e Agenda · sem participantes', `Há **${list.length} evento(s)** sem participantes convidados.`, {
      table: list.length
        ? {
            title: 'Eventos sem participantes',
            subtitle: `${list.length} evento(s)`,
            filename: 'assistente-eventos-sem-participantes',
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'type', label: 'Tipo' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              date: { text: formatDateShort(e.date) },
              type: { text: e.type },
            })),
          }
        : undefined,
    });
  }

  const typeFilter = c.intent === 'events.training' ? 'Formação' : c.intent === 'events.interviews' ? 'Entrevista' : null;
  if (typeFilter) {
    const list = periodEvents.filter((e) => e.type === typeFilter);
    return out(c, `Eventos e Agenda · ${typeFilter.toLowerCase()} · ${c.periodLabel}`, `Há **${list.length} ${typeFilter.toLowerCase()}(ões)** em **${c.periodLabel}**.`, {
      table: list.length
        ? {
            title: `${typeFilter}(ões) — ${c.periodLabel}`,
            subtitle: `${list.length} evento(s)`,
            filename: `assistente-eventos-${typeFilter.toLowerCase()}-${c.period}`,
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'responsible', label: 'Responsável' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              date: { text: formatDateShort(e.date) },
              responsible: { text: e.responsible || '—' },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'events.duration') {
    const withDuration = periodEvents.map((e) => ({ e, hours: hoursBetween(e.startTime, e.endTime) }));
    const avg = withDuration.length
      ? Math.round((withDuration.reduce((s, x) => s + x.hours, 0) / withDuration.length) * 10) / 10
      : 0;
    return out(c, `Eventos e Agenda · duração · ${c.periodLabel}`, withDuration.length
      ? `A duração média dos eventos de **${c.periodLabel}** é de **${avg} hora(s)**.`
      : `Não há eventos em **${c.periodLabel}** para calcular a duração.`, {
      table: withDuration.length
        ? {
            title: 'Duração dos eventos',
            subtitle: c.periodLabel,
            filename: `assistente-eventos-duracao-${c.period}`,
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'hours', label: 'Horas', num: true },
              { key: 'date', label: 'Data' },
            ],
            rows: withDuration.map(({ e, hours }): Record<string, AssistantCell> => ({
              title: { text: e.title },
              hours: { text: `${hours}h` },
              date: { text: formatDateShort(e.date) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'events.nextWeek') {
    const next = nextWeekBounds(today);
    const list = active.filter((e) => e.date >= next.start && e.date <= next.end);
    return out(c, 'Eventos e Agenda · próxima semana', `Há **${list.length} evento(s)** na próxima semana (${formatDateShort(next.start)}–${formatDateShort(next.end)}).`, {
      table: list.length
        ? {
            title: 'Eventos da próxima semana',
            subtitle: formatDateRange(next.start, next.end),
            filename: 'assistente-eventos-proxima-semana',
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'type', label: 'Tipo' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              date: { text: formatDateShort(e.date) },
              type: { text: e.type },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'events.weekend') {
    const list = active.filter((e) => isWeekend(e.date));
    return out(c, 'Eventos e Agenda · fim de semana', `Há **${list.length} evento(s)** ao fim de semana.`, {
      table: list.length
        ? {
            title: 'Eventos ao fim de semana',
            subtitle: `${list.length} evento(s)`,
            filename: 'assistente-eventos-fim-semana',
            columns: [
              { key: 'title', label: 'Evento', strong: true },
              { key: 'date', label: 'Data' },
              { key: 'type', label: 'Tipo' },
            ],
            rows: list.map((e): Record<string, AssistantCell> => ({
              title: { text: e.title },
              date: { text: formatDateShort(e.date) },
              type: { text: e.type },
            })),
          }
        : undefined,
    });
  }

  // ── Comunicados ──────────────────────────────────────────────────────────
  const statusFilter =
    c.intent === 'circulars.drafts'
      ? 'Rascunho'
      : c.intent === 'circulars.archived'
        ? 'Arquivado'
        : null;

  if (statusFilter) {
    const list = circulars.filter((circ) => circ.status === statusFilter);
    return out(c, `Comunicados · ${statusFilter.toLowerCase()}`, `Há **${list.length} comunicado(s)** com estado **${statusFilter}**.`, {
      table: list.length
        ? {
            title: `Comunicados — ${statusFilter}`,
            subtitle: `${list.length} comunicado(s)`,
            filename: `assistente-comunicados-${statusFilter.toLowerCase()}`,
            columns: [
              { key: 'title', label: 'Título', strong: true },
              { key: 'category', label: 'Categoria' },
              { key: 'date', label: 'Data' },
            ],
            rows: list.map((circ): Record<string, AssistantCell> => ({
              title: { text: circ.title },
              category: { text: circ.category },
              date: { text: formatDateShort(circ.publishedAt ?? circ.createdAt) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'circulars.pinned') {
    const list = circulars.filter((circ) => circ.pinned && circ.status === 'Publicado');
    return out(c, 'Comunicados · fixados', `Há **${list.length} comunicado(s) fixado(s) no topo**.`, {
      table: list.length
        ? {
            title: 'Comunicados fixados',
            subtitle: `${list.length} comunicado(s)`,
            filename: 'assistente-comunicados-fixados',
            columns: [
              { key: 'title', label: 'Título', strong: true },
              { key: 'category', label: 'Categoria' },
              { key: 'date', label: 'Data' },
            ],
            rows: list.map((circ): Record<string, AssistantCell> => ({
              title: { text: circ.title },
              category: { text: circ.category },
              date: { text: formatDateShort(circ.publishedAt ?? circ.createdAt) },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'circulars.expiring') {
    const limit = addDaysIso(today, 30);
    const list = circulars.filter(
      (circ) => circ.status === 'Publicado' && Boolean(circ.expiresAt) && circ.expiresAt! >= today && circ.expiresAt! <= limit,
    );
    return out(c, 'Comunicados · a expirar', `Há **${list.length} comunicado(s)** a expirar nos próximos 30 dias.`, {
      table: list.length
        ? {
            title: 'Comunicados a expirar',
            subtitle: 'Próximos 30 dias',
            filename: 'assistente-comunicados-expirar',
            columns: [
              { key: 'title', label: 'Título', strong: true },
              { key: 'expires', label: 'Expira' },
              { key: 'category', label: 'Categoria' },
            ],
            rows: list.map((circ): Record<string, AssistantCell> => ({
              title: { text: circ.title },
              expires: { text: circ.expiresAt ? formatDateShort(circ.expiresAt) : '—' },
              category: { text: circ.category },
            })),
          }
        : undefined,
    });
  }

  if (c.intent === 'circulars.byCategory') {
    const map = new Map<string, number>();
    for (const circ of circulars) map.set(circ.category, (map.get(circ.category) ?? 0) + 1);
    const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([category, count]) => ({
      category: { text: category },
      count: { text: String(count) },
    }));
    return out(c, 'Comunicados · por categoria', `Distribuição dos **${circulars.length} comunicado(s)** por categoria.`, {
      table: { title: 'Comunicados por categoria', subtitle: `${circulars.length} comunicado(s)`, filename: 'assistente-comunicados-categorias', columns: [{ key: 'category', label: 'Categoria', strong: true }, { key: 'count', label: 'Comunicados', num: true }], rows },
    });
  }

  // circulars.byAudience
  const map = new Map<string, number>();
  for (const circ of circulars) map.set(circ.audienceType, (map.get(circ.audienceType) ?? 0) + 1);
  const rows: Record<string, AssistantCell>[] = [...map.entries()].map(([audience, count]) => ({
    audience: { text: audience },
    count: { text: String(count) },
  }));
  return out(c, 'Comunicados · por público', `Distribuição dos **${circulars.length} comunicado(s)** por público-alvo.`, {
    table: { title: 'Comunicados por público', subtitle: `${circulars.length} comunicado(s)`, filename: 'assistente-comunicados-publico', columns: [{ key: 'audience', label: 'Público', strong: true }, { key: 'count', label: 'Comunicados', num: true }], rows },
  });
}
