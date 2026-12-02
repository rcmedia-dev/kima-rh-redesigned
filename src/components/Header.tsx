import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  Bell,
  Calendar,
  Check,
  Clock,
  ClipboardCheck,
  LogOut,
  Settings as SettingsIcon,
  User,
  UserPlus,
} from 'lucide-react';
import { CURRENT_PERIOD } from '../mockData';
import type { ActivityEntry } from '../mockData';
import { formatDateRange } from '../lib/dates';
import { cn } from '../lib/utils';
import { useHr } from '../store/hr';
import { DsAvatar, DsCard } from './ds';

interface Notification {
  id: string;
  title: string;
  description: string;
  time: string;
  unread: boolean;
  icon: React.ElementType;
  tab: string;
}

interface User {
  email: string;
  name: string;
  role: 'admin' | 'employee';
}

const ACTIVITY_TITLES: Record<ActivityEntry['kind'], string> = {
  employee: 'Colaborador',
  leave: 'Licença',
  attendance: 'Frequência',
  payroll: 'Folha',
  org: 'Organização',
  event: 'Evento',
  settings: 'Configurações',
};

const ACTIVITY_ICONS: Record<ActivityEntry['kind'], React.ElementType> = {
  employee: UserPlus,
  leave: Calendar,
  attendance: ClipboardCheck,
  payroll: Banknote,
  org: UserPlus,
  event: Calendar,
  settings: SettingsIcon,
};

const ACTIVITY_TABS: Record<ActivityEntry['kind'], string> = {
  employee: 'employees',
  leave: 'leave',
  attendance: 'attendance',
  payroll: 'payroll',
  org: 'departments',
  event: 'events-schedule',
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


interface HeaderProps {
  onNavigate: (tab: string) => void;
  title: string;
  user?: User;
  onLogout?: () => void;
}

export default function Header({ onNavigate, title, user, onLogout }: HeaderProps) {
  const { attendance, leaveRequests, payroll, activity } = useHr();
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [read, setRead] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

  // Notificações derivadas do domínio: nada aqui é inventado.
  const notifications = useMemo<Notification[]>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const items: Notification[] = [];

    attendance
      .filter(
        (record) =>
          record.date === today && (record.status === 'Atraso' || record.status === 'Ausente')
      )
      .slice(0, 2)
      .forEach((record) => {
        items.push({
          id: `attendance-${record.id}`,
          title: record.status === 'Atraso' ? 'Atraso registado' : 'Ausência registada',
          description:
            record.status === 'Atraso'
              ? `${record.employee} entrou às ${record.entry} (${record.department}).`
              : `${record.employee} está ausente hoje (${record.department}).`,
          time: 'hoje',
          unread: true,
          icon: Clock,
          tab: 'attendance',
        });
      });

    leaveRequests
      .filter((request) => request.status === 'Pendente')
      .slice(0, 3)
      .forEach((request) => {
        items.push({
          id: `leave-${request.id}`,
          title: 'Pedido de licença pendente',
          description: `${request.employee} — ${request.type} · ${formatDateRange(
            request.startDate,
            request.endDate
          )}.`,
          time: 'aguarda decisão',
          unread: true,
          icon: Calendar,
          tab: 'leave',
        });
      });

    payroll
      .filter(
        (entry) =>
          entry.period === CURRENT_PERIOD &&
          (entry.status === 'Rascunho' || entry.status === 'Em revisão')
      )
      .slice(0, 2)
      .forEach((entry) => {
        items.push({
          id: `payroll-${entry.id}`,
          title: 'Folha por processar',
          description: `${entry.employee} ainda não foi processado em ${entry.period}.`,
          time: 'por processar',
          unread: false,
          icon: Banknote,
          tab: 'payroll',
        });
      });

    activity
      .filter((entry) =>
        ['employee', 'org', 'event', 'settings'].includes(entry.kind)
      )
      .slice(0, 2)
      .forEach((entry) => {
        items.push({
          id: `activity-${entry.id}`,
          title: ACTIVITY_TITLES[entry.kind],
          description: `${entry.actor} ${entry.message}`,
          time: relativeTime(entry.at),
          unread: false,
          icon: ACTIVITY_ICONS[entry.kind],
          tab: ACTIVITY_TABS[entry.kind],
        });
      });

    return items;
  }, [attendance, leaveRequests, payroll, activity]);

  const visibleNotifications = notifications.filter((item) => !dismissed.includes(item.id));
  const unreadCount = visibleNotifications.filter(
    (item) => item.unread && !read.includes(item.id)
  ).length;


  useEffect(() => {
    if (!notifOpen && !userOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (notifOpen && notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (userOpen && userRef.current && !userRef.current.contains(target)) {
        setUserOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotifOpen(false);
        setUserOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notifOpen, userOpen]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const markAllRead = () => {
    setRead((prev) => Array.from(new Set([...prev, ...visibleNotifications.map((item) => item.id)])));
  };

  const dismissNotification = (id: string) => {
    setDismissed((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const handleLogout = () => {
    setUserOpen(false);
    if (onLogout) {
      onLogout();
    } else {
      setToast('Sessão terminada com sucesso.');
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-ds-line bg-ds-surface">
        <div className="flex h-16 items-center justify-between gap-4 px-4 lg:px-7">
          <div className="flex min-w-0 items-center gap-2 text-ds-sm">
            <span className="font-semibold text-ds-muted">Kima RH</span>
            <span className="text-ds-subtle">/</span>
            <span className="truncate font-semibold text-ds-ink">{title}</span>
          </div>

          <div className="flex items-center gap-2">
            {/* Notificações */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Notificações"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setUserOpen(false);
                }}
                className="relative grid h-9 w-9 place-items-center rounded-ds-sm text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
              >
                <Bell className="h-[18px] w-[18px]" />
                {unreadCount > 0 && (
                  <span className="absolute right-1.5 top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ds-danger px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-[360px] max-w-[calc(100vw-32px)]">
                  <DsCard className="overflow-hidden shadow-none">
                    <div className="flex items-center justify-between border-b border-ds-line-soft px-4 py-3">
                      <div>
                        <p className="text-ds-label font-bold text-ds-ink">Notificações</p>
                        <p className="text-ds-xs text-ds-muted">
                          {unreadCount > 0 ? `${unreadCount} não lidas` : 'Tudo lido'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-ds-xs font-semibold text-ds-brand-ink hover:underline focus-visible:ring-2 focus-visible:ring-ds-ring"
                      >
                        Marcar como lidas
                      </button>
                    </div>

                    <div className="max-h-[360px] overflow-y-auto">
                      {visibleNotifications.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                          <p className="text-ds-label text-ds-muted">Sem notificações.</p>
                        </div>
                      ) : (
                        <div>
                          {visibleNotifications.map((notification) => {
                            const Icon = notification.icon;
                            const isUnread = notification.unread && !read.includes(notification.id);
                            return (
                              <div
                                key={notification.id}
                                role="button"
                                tabIndex={0}
                                onClick={() => {
                                  setNotifOpen(false);
                                  onNavigate(notification.tab);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === 'Enter' || event.key === ' ') {
                                    event.preventDefault();
                                    setNotifOpen(false);
                                    onNavigate(notification.tab);
                                  }
                                }}
                                className="flex cursor-pointer gap-3 border-b border-ds-line-soft px-4 py-3 transition-colors last:border-b-0 hover:bg-ds-surface-muted focus-visible:ring-2 focus-visible:ring-ds-ring"
                              >
                                <div
                                  className={cn(
                                    'mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-ds-sm',
                                    isUnread
                                      ? 'bg-ds-brand-soft text-ds-brand-ink'
                                      : 'bg-ds-surface-muted text-ds-muted'
                                  )}
                                >
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="text-ds-label font-semibold text-ds-ink">
                                      {notification.title}
                                    </p>
                                    {isUnread && (
                                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ds-brand" />
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-ds-sm text-ds-muted">{notification.description}</p>
                                  <div className="mt-1.5 flex items-center justify-between">
                                    <span className="text-ds-xs text-ds-subtle">{notification.time}</span>
                                    <button
                                      type="button"
                                      onClick={(event) => {
                                        event.stopPropagation();
                                        dismissNotification(notification.id);
                                      }}
                                      aria-label={`Dispensar ${notification.title}`}
                                      className="text-ds-xs font-medium text-ds-muted hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                                    >
                                      Dispensar
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </DsCard>
                </div>
              )}
            </div>

            {/* Avatar / utilizador */}
            {user && (
              <div className="relative" ref={userRef}>
                <button
                  type="button"
                  aria-label="Menu do utilizador"
                  aria-expanded={userOpen}
                  onClick={() => {
                    setUserOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-ds-sm px-1.5 py-1 transition-colors hover:bg-ds-brand-soft focus-visible:ring-2 focus-visible:ring-ds-ring"
                >
                  <DsAvatar name={user.name} size="sm" />
                  <span className="hidden text-ds-label font-semibold text-ds-ink md:inline">{user.name}</span>
                </button>

                {userOpen && (
                  <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-56">
                    <DsCard className="overflow-hidden shadow-none">
                      <div className="border-b border-ds-line-soft px-4 py-3">
                        <p className="text-ds-label font-semibold text-ds-ink">{user.name}</p>
                        <p className="text-ds-xs text-ds-muted">{user.role} • {user.email}</p>
                      </div>
                      <div className="p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setUserOpen(false);
                            onNavigate('settings');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-ds-sm px-3 py-2 text-ds-label text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                        >
                          <User className="h-4 w-4 text-ds-muted" />
                          Perfil
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setUserOpen(false);
                            onNavigate('settings');
                          }}
                          className="flex w-full items-center gap-2.5 rounded-ds-sm px-3 py-2 text-ds-label text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                        >
                          <SettingsIcon className="h-4 w-4 text-ds-muted" />
                          Configurações
                        </button>
                        <div className="my-1 border-t border-ds-line-soft" />
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex w-full items-center gap-2.5 rounded-ds-sm px-3 py-2 text-ds-label text-ds-danger-ink transition-colors hover:bg-ds-danger-soft focus-visible:ring-2 focus-visible:ring-ds-ring"
                        >
                          <LogOut className="h-4 w-4" />
                          Terminar sessão
                        </button>
                      </div>
                    </DsCard>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 z-[80] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-[#0f172a] px-4 py-2.5 text-ds-sm font-medium text-white"
        >
          <Check className="h-3.5 w-3.5 text-emerald-300" />
          {toast}
        </div>
      )}
    </>
  );
}
