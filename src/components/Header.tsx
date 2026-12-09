import { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Bell,
  Calendar,
  ClipboardCheck,
  LogOut,
  Megaphone,
  Settings as SettingsIcon,
  User,
  UserPlus,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { useNotifications } from '../lib/notifications';
import type { NotificationKind } from '../lib/notifications';
import { mediaSrc } from '../lib/media';
import { useHr } from '../store/hr';
import { useSyncStatus } from '../store/useSyncStatus';
import type { SyncState } from '../store/useSyncStatus';
import { DsAvatar, DsCard } from './ds';

const NOTIFICATION_ICONS: Record<NotificationKind, React.ElementType> = {
  attendance: ClipboardCheck,
  leave: Calendar,
  payroll: Banknote,
  activity: UserPlus,
};

const ACTIVITY_ICON_OVERRIDES: Partial<Record<string, React.ElementType>> = {
  Evento: Calendar,
  Comunicado: Megaphone,
  Configurações: SettingsIcon,
  Folha: Banknote,
  Frequência: ClipboardCheck,
  Licença: Calendar,
  Organização: UserPlus,
  Colaborador: UserPlus,
};

const SYNC_LABELS: Record<SyncState, string> = {
  disabled: 'Local',
  idle: 'A ligar…',
  syncing: 'A sincronizar',
  synced: 'Sincronizado',
  error: 'Sem ligação',
};

const SYNC_DOTS: Record<SyncState, string> = {
  disabled: 'bg-ds-subtle',
  idle: 'bg-ds-warning',
  syncing: 'bg-ds-brand animate-pulse',
  synced: 'bg-ds-success',
  error: 'bg-ds-danger',
};

/** Indicador do estado da sincronização com o Appwrite. */
function SyncIndicator() {
  const { state, lastSuccessAt, lastError } = useSyncStatus();

  const time = lastSuccessAt
    ? new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' }).format(
        new Date(lastSuccessAt)
      )
    : null;

  const detail =
    state === 'disabled'
      ? 'Appwrite não configurado — os dados ficam apenas neste dispositivo.'
      : state === 'syncing'
        ? 'A enviar e receber alterações do servidor…'
        : state === 'error'
          ? `Sem ligação ao servidor.${lastError ? ` ${lastError}` : ''}`
          : state === 'synced'
            ? `Sincronizado${time ? ` às ${time}` : ''}.`
            : 'A ligar ao servidor…';

  return (
    <span
      role="status"
      aria-live="polite"
      title={detail}
      className="hidden items-center gap-1.5 rounded-full border border-ds-line-soft bg-ds-surface-muted px-2.5 py-1 text-ds-xs font-semibold text-ds-muted sm:flex"
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', SYNC_DOTS[state])} />
      {SYNC_LABELS[state]}
    </span>
  );
}

interface User {
  email: string;
  name: string;
  role: 'admin' | 'employee';
}

interface HeaderProps {
  onNavigate: (tab: string) => void;
  title: string;
  user?: User;
  onLogout?: () => void;
}

export default function Header({ onNavigate, title, user, onLogout }: HeaderProps) {
  const { items: notifications, unreadCount, isUnread, markAllRead, dismiss } = useNotifications();
  const { settings } = useHr();
  const logoSrc = mediaSrc(settings.logoUrl);
  const [notifOpen, setNotifOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);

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

  const dismissNotification = (id: string) => {
    dismiss(id);
  };

  const handleLogout = () => {
    setUserOpen(false);
    if (onLogout) {
      onLogout();
    } else {
      toast('Sessão terminada com sucesso.');
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-ds-line bg-ds-surface">
        <div className="flex h-16 items-center justify-between gap-4 px-4 lg:px-7">
          <div className="flex min-w-0 items-center gap-2 text-ds-sm">
            {logoSrc && (
              <img
                src={logoSrc}
                alt={settings.name}
                className="h-6 w-6 shrink-0 rounded object-contain"
              />
            )}
            <span className="truncate font-semibold text-ds-muted">{settings.name || 'Kima RH'}</span>
            <span className="text-ds-subtle">/</span>
            <span className="truncate font-semibold text-ds-ink">{title}</span>
          </div>

          <div className="flex items-center gap-2">
            <SyncIndicator />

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
                      {notifications.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                          <p className="text-ds-label text-ds-muted">Sem notificações.</p>
                        </div>
                      ) : (
                        <div>
                          {notifications.map((notification) => {
                            const Icon =
                              notification.kind === 'activity'
                                ? (ACTIVITY_ICON_OVERRIDES[notification.title] ??
                                  NOTIFICATION_ICONS.activity)
                                : NOTIFICATION_ICONS[notification.kind];
                            const unread = isUnread(notification.id);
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
                                    unread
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
                                    {unread && (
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

    </>
  );
}
