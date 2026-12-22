import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { PortalSnapshot } from './usePortal';
import type { LeaveRequest } from './types';

export type PortalNotificationKind = 'leave' | 'circular' | 'event' | 'clock';

export interface PortalNotification {
  id: string;
  title: string;
  description: string;
  at: string;
  kind: PortalNotificationKind;
  /** Aba do portal a abrir ao tocar na notificação. */
  tab?: 'inicio' | 'ponto' | 'escalas' | 'ferias' | 'recibos';
  /** Comunicado a abrir, quando aplicável. */
  circularId?: string;
  /** Texto do botão de ação (ex.: "Marcar ponto"). */
  actionLabel?: string;
}

interface StoredNotifications {
  items: PortalNotification[];
  read: string[];
  dismissed: string[];
  seenCirculars: string[];
  seenEvents: string[];
  leaveStatuses: Record<string, LeaveRequest['status']>;
  clockReminderDate: string;
  baseline: boolean;
}

const emptyStore = (): StoredNotifications => ({
  items: [],
  read: [],
  dismissed: [],
  seenCirculars: [],
  seenEvents: [],
  leaveStatuses: {},
  clockReminderDate: '',
  baseline: false,
});

const storageKey = (employeeId: string) => `kima-portal-notifications:${employeeId}`;

const readStore = (employeeId: string): StoredNotifications => {
  if (!employeeId || typeof window === 'undefined') return emptyStore();

  try {
    const parsed = JSON.parse(window.localStorage.getItem(storageKey(employeeId)) ?? '{}') as
      Partial<StoredNotifications>;
    const base = emptyStore();
    return {
      items: Array.isArray(parsed.items) ? parsed.items : base.items,
      read: Array.isArray(parsed.read) ? parsed.read : base.read,
      dismissed: Array.isArray(parsed.dismissed) ? parsed.dismissed : base.dismissed,
      seenCirculars: Array.isArray(parsed.seenCirculars) ? parsed.seenCirculars : base.seenCirculars,
      seenEvents: Array.isArray(parsed.seenEvents) ? parsed.seenEvents : base.seenEvents,
      leaveStatuses:
        parsed.leaveStatuses && typeof parsed.leaveStatuses === 'object'
          ? parsed.leaveStatuses
          : base.leaveStatuses,
      clockReminderDate:
        typeof parsed.clockReminderDate === 'string'
          ? parsed.clockReminderDate
          : base.clockReminderDate,
      baseline: parsed.baseline === true,
    };
  } catch {
    return emptyStore();
  }
};

const writeStore = (employeeId: string, value: StoredNotifications) => {
  if (!employeeId) return;
  try {
    window.localStorage.setItem(storageKey(employeeId), JSON.stringify(value));
  } catch {
    // Sem armazenamento disponível: a central funciona apenas nesta sessão.
  }
};

const isoToday = (now = new Date()) => {
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const minutesOf = (clock: string) => {
  const [hours, minutes] = clock.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
};

const isWeekday = (date: Date) => date.getDay() !== 0 && date.getDay() !== 6;

const shortDate = (iso: string) => {
  const [year, month, day] = iso.split('-');
  return year && month && day ? `${day}/${month}/${year}` : iso;
};

/**
 * Central de notificações do portal do colaborador.
 *
 * Compara cada leitura da BD (o portal já atualiza a cada 15 s) com o estado
 * guardado no dispositivo para detetar pedidos aprovados/rejeitados, novos
 * comunicados, novos eventos e falta de registo de ponto após a hora prevista.
 */
export function usePortalNotifications(snapshot: PortalSnapshot | null) {
  const employeeId = snapshot?.employee.id ?? '';
  const storeRef = useRef<StoredNotifications>(emptyStore());
  const [items, setItems] = useState<PortalNotification[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [readyFor, setReadyFor] = useState('');
  const snapshotRef = useRef<PortalSnapshot | null>(snapshot);
  snapshotRef.current = snapshot;

  // Carrega a central do colaborador ativo.
  useEffect(() => {
    if (!employeeId || employeeId === readyFor) return;

    const stored = readStore(employeeId);
    storeRef.current = stored;
    setItems(stored.items);
    setRead(stored.read);
    setDismissed(stored.dismissed);
    setReadyFor(employeeId);
  }, [employeeId, readyFor]);

  const persist = () => {
    const store = storeRef.current;
    store.items = items;
    store.read = read;
    store.dismissed = dismissed;
    writeStore(employeeId, store);
  };

  const add = (notification: PortalNotification) => {
    setItems((prev) => {
      if (prev.some((item) => item.id === notification.id)) return prev;
      const next = [notification, ...prev].slice(0, 50);
      storeRef.current.items = next;
      writeStore(employeeId, storeRef.current);
      return next;
    });
    toast(notification.title, { description: notification.description, duration: 6000 });
  };

  // Diferenças entre leituras da BD.
  useEffect(() => {
    if (!snapshot || readyFor !== employeeId) return;

    const store = storeRef.current;
    const firstRun = !store.baseline;

    const leaveStatuses: Record<string, LeaveRequest['status']> = {};
    for (const request of snapshot.leaveRequests) {
      leaveStatuses[request.id] = request.status;

      if (firstRun) continue;
      const previous = store.leaveStatuses[request.id];
      if (!previous || previous === request.status || request.status === 'Pendente') continue;

      add({
        id: `leave-${request.id}-${request.status}`,
        title: request.status === 'Aprovada' ? 'Pedido aprovado' : 'Pedido rejeitado',
        description: `${request.type} · ${shortDate(request.startDate)} a ${shortDate(request.endDate)}.${
          request.decisionNote ? ` Motivo: ${request.decisionNote}` : ''
        }`,
        at: new Date().toISOString(),
        kind: 'leave',
        tab: 'ferias',
        actionLabel: request.status === 'Aprovada' ? 'Ver pedido' : 'Ver motivo',
      });
    }

    const circularIds = snapshot.circulars.map((circular) => circular.id);
    const newCirculars = snapshot.circulars.filter(
      (circular) => !store.seenCirculars.includes(circular.id)
    );
    if (!firstRun) {
      for (const circular of newCirculars.slice(0, 3)) {
        add({
          id: `circular-${circular.id}`,
          title: 'Novo comunicado',
          description: circular.title,
          at: new Date().toISOString(),
          kind: 'circular',
          tab: 'inicio',
          circularId: circular.id,
          actionLabel: 'Ler comunicado',
        });
      }
    }

    const eventIds = snapshot.events.map((event) => event.id);
    const today = isoToday();
    const newEvents = snapshot.events.filter(
      (event) => !store.seenEvents.includes(event.id) && event.date >= today
    );
    if (!firstRun) {
      for (const event of newEvents.slice(0, 3)) {
        add({
          id: `event-${event.id}`,
          title: 'Novo evento',
          description: `${event.title} · ${shortDate(event.date)} às ${event.startTime}.`,
          at: new Date().toISOString(),
          kind: 'event',
          tab: 'inicio',
          actionLabel: 'Ver agenda',
        });
      }
    }

    store.seenCirculars = Array.from(new Set([...store.seenCirculars, ...circularIds])).slice(-200);
    store.seenEvents = Array.from(new Set([...store.seenEvents, ...eventIds])).slice(-200);
    store.leaveStatuses = leaveStatuses;
    store.baseline = true;
    writeStore(employeeId, store);
  }, [snapshot, employeeId, readyFor]);

  // Lembrete de ponto: uma vez por dia, depois da hora de entrada + tolerância.
  // No modo biométrico o ponto é registado no leitor da empresa, por isso não há lembrete.
  useEffect(() => {
    if (!snapshot) return;
    if (snapshot.pointSettings.method === 'Biométrico') return;

    const check = () => {
      const store = storeRef.current;
      const now = new Date();
      const today = isoToday(now);
      if (store.clockReminderDate === today) return;

      const record = snapshot.attendance.find((item) => item.date === today);
      if (record) return;

      const assignment = snapshot.shiftAssignments.find((item) => item.date === today);
      const shift = assignment
        ? snapshot.shifts.find((item) => item.id === assignment.shiftId)
        : undefined;
      const start = shift?.startTime ?? '09:00';

      if (!shift && !isWeekday(now)) return;

      const startMinutes = minutesOf(start);
      if (startMinutes === null) return;

      const tolerance = shift?.toleranceMinutes ?? 10;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      if (nowMinutes <= startMinutes + tolerance) return;

      store.clockReminderDate = today;
      writeStore(employeeId, store);
      add({
        id: `clock-${today}`,
        title: 'Registe o seu ponto',
        description: `Ainda não há entrada registada hoje. Hora prevista: ${start}.`,
        at: now.toISOString(),
        kind: 'clock',
        tab: 'ponto',
        actionLabel: 'Marcar ponto',
      });
    };

    check();
    const timer = window.setInterval(check, 30000);
    return () => window.clearInterval(timer);
  }, [snapshot, employeeId]);

  useEffect(() => {
    if (!employeeId || readyFor !== employeeId) return;
    persist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, read, dismissed, employeeId, readyFor]);

  const visible = items.filter((item) => !dismissed.includes(item.id));
  const unreadCount = visible.filter((item) => !read.includes(item.id)).length;

  return {
    items: visible,
    unreadCount,
    isUnread: (id: string) => !read.includes(id),
    markRead: (id: string) =>
      setRead((prev) => (prev.includes(id) ? prev : [...prev, id])),
    markAllRead: () =>
      setRead((prev) => Array.from(new Set([...prev, ...items.map((item) => item.id)]))),
    dismiss: (id: string) =>
      setDismissed((prev) => (prev.includes(id) ? prev : [...prev, id])),
  };
}
