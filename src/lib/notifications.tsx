import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import { CURRENT_PERIOD } from '../mockData';
import type { ActivityEntry } from '../mockData';
import { formatDateRange } from './dates';
import { useHr } from '../store/hr';

export type NotificationKind = 'attendance' | 'leave' | 'payroll' | 'activity';

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  tab: string;
  kind: NotificationKind;
  /** Texto do botão de ação (ex.: "Ver pedido"). */
  actionLabel?: string;
  /** Registo da aba que a ação deve abrir. */
  entityId?: string;
}

export const ACTIVITY_TITLES: Record<ActivityEntry['kind'], string> = {
  employee: 'Colaborador',
  leave: 'Licença',
  attendance: 'Frequência',
  payroll: 'Folha',
  org: 'Organização',
  event: 'Evento',
  circular: 'Comunicado',
  settings: 'Configurações',
};

const ACTIVITY_TABS: Record<ActivityEntry['kind'], string> = {
  employee: 'employees',
  leave: 'leave',
  attendance: 'attendance',
  payroll: 'payroll',
  org: 'departments',
  event: 'events-schedule',
  circular: 'events-schedule',
  settings: 'settings',
};

const relativeTime = (iso: string) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';

  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;

  const days = Math.floor(hours / 24);
  return `há ${days} dia${days === 1 ? '' : 's'}`;
};

interface StoredState {
  read: string[];
  dismissed: string[];
  seen: string[];
}

const readStored = (key: string): StoredState => {
  if (typeof window === 'undefined') return { read: [], dismissed: [], seen: [] };

  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '{}') as Partial<StoredState>;
    return {
      read: Array.isArray(parsed.read) ? parsed.read : [],
      dismissed: Array.isArray(parsed.dismissed) ? parsed.dismissed : [],
      seen: Array.isArray(parsed.seen) ? parsed.seen : [],
    };
  } catch {
    return { read: [], dismissed: [], seen: [] };
  }
};

const writeStored = (key: string, value: StoredState) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio ou indisponível: a central continua a funcionar em memória.
  }
};

const mergeItems = (previous: NotificationItem[], next: NotificationItem[]) => {
  const map = new Map(previous.map((item) => [item.id, item]));
  for (const item of next) map.set(item.id, item);
  return Array.from(map.values()).slice(0, 40);
};

interface NotificationsContextValue {
  items: NotificationItem[];
  unreadCount: number;
  isUnread: (id: string) => boolean;
  markRead: (id: string) => void;
  markAllRead: () => void;
  dismiss: (id: string) => void;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(null);

/**
 * Central de notificações do desktop. Deriva as notificações do domínio
 * (frequência, licenças, folha e atividade recente) e mostra um toast Sonner
 * no canto superior direito quando surge uma nova ocorrência relevante.
 */
export function NotificationProvider({
  tenantId,
  children,
}: {
  tenantId: string;
  children: ReactNode;
}) {
  const { attendance, leaveRequests, payroll, activity } = useHr();
  const storageKey = `kima-notifications:${tenantId}`;
  const stored = useMemo(() => readStored(storageKey), [storageKey]);

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [read, setRead] = useState<string[]>(stored.read);
  const [dismissed, setDismissed] = useState<string[]>(stored.dismissed);
  const seenRef = useRef<Set<string>>(new Set(stored.seen));
  const hydratedRef = useRef(false);

  const derived = useMemo<NotificationItem[]>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const next: NotificationItem[] = [];

    attendance
      .filter(
        (record) =>
          record.date === today && (record.status === 'Atraso' || record.status === 'Ausente')
      )
      .slice(0, 3)
      .forEach((record) => {
        next.push({
          id: `attendance-${record.id}`,
          title: record.status === 'Atraso' ? 'Atraso registado' : 'Ausência registada',
          description:
            record.status === 'Atraso'
              ? `${record.employee} entrou às ${record.entry} (${record.department}).`
              : `${record.employee} está ausente hoje (${record.department}).`,
          time: 'hoje',
          tab: 'attendance',
          kind: 'attendance',
          actionLabel: 'Justificar',
          entityId: record.id,
        });
      });

    leaveRequests
      .filter((request) => request.status === 'Pendente')
      .slice(0, 4)
      .forEach((request) => {
        next.push({
          id: `leave-${request.id}`,
          title: 'Pedido de licença pendente',
          description: `${request.employee} — ${request.type} · ${formatDateRange(
            request.startDate,
            request.endDate
          )}.${request.reason ? ` Motivo: ${request.reason}` : ''}`,
          time: 'aguarda decisão',
          tab: 'leave',
          kind: 'leave',
          actionLabel: 'Ver pedido',
          entityId: request.id,
        });
      });

    payroll
      .filter((entry) => entry.period === CURRENT_PERIOD && entry.status === 'Rascunho')
      .slice(0, 3)
      .forEach((entry) => {
        next.push({
          id: `payroll-${entry.id}`,
          title: 'Folha por aprovar',
          description: `${entry.employee} ainda não foi aprovado em ${entry.period}.`,
          time: 'por aprovar',
          tab: 'payroll',
          kind: 'payroll',
          actionLabel: 'Ver folha',
          entityId: entry.id,
        });
      });

    activity.slice(0, 8).forEach((entry) => {
      next.push({
        id: `activity-${entry.id}`,
        title: ACTIVITY_TITLES[entry.kind],
        description: `${entry.actor} ${entry.message}`,
        time: relativeTime(entry.at),
        tab: ACTIVITY_TABS[entry.kind],
        kind: 'activity',
      });
    });

    return next;
  }, [attendance, leaveRequests, payroll, activity]);

  useEffect(() => {
    setItems((prev) => mergeItems(prev, derived));

    if (!hydratedRef.current) {
      hydratedRef.current = true;
      for (const item of derived) seenRef.current.add(item.id);
      writeStored(storageKey, {
        read,
        dismissed,
        seen: Array.from(seenRef.current).slice(-300),
      });
      return;
    }

    const fresh = derived.filter((item) => !seenRef.current.has(item.id));
    if (fresh.length === 0) return;

    for (const item of fresh) seenRef.current.add(item.id);

    // Só atrasos/ausências geram toast automático. As confirmações de ações do
    // utilizador são emitidas diretamente pelos ecrãs, evitando duplicação.
    for (const item of fresh.filter((entry) => entry.kind === 'attendance')) {
      toast(item.title, { description: item.description, duration: 6000 });
    }

    writeStored(storageKey, {
      read,
      dismissed,
      seen: Array.from(seenRef.current).slice(-300),
    });
  }, [derived, dismissed, read, storageKey]);

  const markRead = useCallback(
    (id: string) => {
      setRead((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        writeStored(storageKey, {
          read: next,
          dismissed,
          seen: Array.from(seenRef.current).slice(-300),
        });
        return next;
      });
    },
    [dismissed, storageKey]
  );

  const markAllRead = useCallback(() => {
    setRead((prev) => {
      const next = Array.from(new Set([...prev, ...items.map((item) => item.id)]));
      writeStored(storageKey, {
        read: next,
        dismissed,
        seen: Array.from(seenRef.current).slice(-300),
      });
      return next;
    });
  }, [dismissed, items, storageKey]);

  const dismiss = useCallback(
    (id: string) => {
      setDismissed((prev) => {
        const next = Array.from(new Set([...prev, id]));
        writeStored(storageKey, {
          read,
          dismissed: next,
          seen: Array.from(seenRef.current).slice(-300),
        });
        return next;
      });
    },
    [read, storageKey]
  );

  const visible = items.filter((item) => !dismissed.includes(item.id));
  const unreadCount = visible.filter((item) => !read.includes(item.id)).length;

  const value = useMemo(
    () => ({
      items: visible,
      unreadCount,
      isUnread: (id: string) => !read.includes(id),
      markRead,
      markAllRead,
      dismiss,
    }),
    [visible, unreadCount, read, markRead, markAllRead, dismiss]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error('useNotifications deve ser usado dentro de NotificationProvider.');
  return context;
}
