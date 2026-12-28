import { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Bell,
  Calendar,
  ClipboardCheck,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  Settings as SettingsIcon,
  Sun,
  User,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../lib/utils';
import { useNotifications } from '../lib/notifications';
import type { NotificationItem, NotificationKind } from '../lib/notifications';
import { requestFocus } from '../lib/focusTarget';
import { mediaSrc } from '../lib/media';
import { useHr } from '../store/hr';
import { useSyncStatus } from '../store/useSyncStatus';
import type { SyncState } from '../store/useSyncStatus';
import { DsAvatar, DsCard } from './ds';
import { saveDark, storedDark } from '../lib/theme';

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
  idle: 'A ligar…',
  syncing: 'A sincronizar',
  synced: 'Sincronizado',
  error: 'Sem ligação',
};

const SYNC_DOTS: Record<SyncState, string> = {
  idle: 'bg-ds-warning',
  syncing: 'bg-ds-brand animate-pulse',
  synced: 'bg-ds-success',
  error: 'bg-ds-danger',
};

/** Indicador do estado da sincronização com o Supabase. */
function SyncIndicator() {
  const { state, lastSuccessAt, lastError } = useSyncStatus();

  const time = lastSuccessAt
    ? new Intl.DateTimeFormat('pt-PT', { hour: '2-digit', minute: '2-digit' }).format(
        new Date(lastSuccessAt)
      )
    : null;

  const detail =
    state === 'syncing'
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
  onMenu?: () => void;
  /** Estado do menu lateral em ecrãs pequenos. */
  menuOpen?: boolean;
  /** Cabeçalho translúcido sobre o fundo do dashboard. */
  onCanvas?: boolean;
  /** Aba aberta pelo botão Perfil (por omissão Configurações). */
  profileTab?: string;
  /** Mostra o atalho de Configurações no menu do utilizador. */
  showSettings?: boolean;
}

export default function Header({
  onNavigate,
  title,
  user,
  onLogout,
  onMenu,
  menuOpen = false,
  onCanvas = false,
  profileTab = 'settings',
  showSettings = true,
}: HeaderProps) {
  const [dark, setDark] = useState(storedDark);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    saveDark(dark);
    return () => document.documentElement.classList.remove('dark');
  }, [dark]);
  const { items: notifications, unreadCount, isUnread, markRead, markAllRead, dismiss } = useNotifications();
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

  const openNotification = (notification: NotificationItem) => {
    markRead(notification.id);
    if (notification.entityId) {
      requestFocus(notification.tab, notification.entityId);
    }
    setNotifOpen(false);
    onNavigate(notification.tab);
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
      <header className={cn('sticky top-0 z-40 pt-[env(safe-area-inset-top)]', onCanvas ? 'dash-header' : 'border-b border-ds-line bg-ds-surface')}>
        <div className="flex min-h-14 items-center justify-between gap-3 px-3 sm:min-h-16 sm:gap-4 sm:px-4 lg:px-7">
          <div className="flex min-w-0 items-center gap-2 text-ds-sm">
            <button
              type="button"
              onClick={onMenu}
              aria-label="Abrir menu de navegação"
              aria-controls="app-sidebar"
              aria-expanded={menuOpen}
              className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-ds-sm text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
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

            <button
              type="button"
              onClick={() => setDark((value) => !value)}
              aria-label={dark ? 'Ativar tema claro' : 'Ativar tema escuro'}
              aria-pressed={dark}
              title={dark ? 'Tema claro' : 'Tema escuro'}
              className="grid h-11 w-11 place-items-center rounded-ds-sm text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
            >
              {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            {/* Notificações */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Notificações"
                aria-haspopup="true"
                aria-expanded={notifOpen}
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setUserOpen(false);
                }}
                className="relative grid h-11 w-11 place-items-center rounded-ds-sm text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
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
                                className="flex items-stretch border-b border-ds-line-soft transition-colors last:border-b-0 hover:bg-ds-surface-muted"
                              >
                                <button
                                  type="button"
                                  onClick={() => openNotification(notification)}
                                  className="flex min-w-0 flex-1 gap-3 px-4 py-3 text-left"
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
                                    <p className="mt-1.5 text-ds-xs text-ds-subtle">{notification.time}</p>
                                  </div>
                                </button>
                                <div className="flex flex-col items-end justify-end gap-1 pb-2 pr-2">
                                  {notification.actionLabel && (
                                    <button
                                      type="button"
                                      onClick={() => openNotification(notification)}
                                      className="min-h-9 rounded-ds-sm bg-ds-brand-soft px-2.5 text-ds-xs font-semibold text-ds-brand-ink transition-colors hover:bg-ds-brand-tint focus-visible:ring-2 focus-visible:ring-ds-ring"
                                    >
                                      {notification.actionLabel}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => dismissNotification(notification.id)}
                                    aria-label={`Dispensar ${notification.title}`}
                                    title="Dispensar"
                                    className="grid h-8 w-8 place-items-center rounded-ds-sm text-ds-subtle transition-colors hover:bg-ds-danger-soft hover:text-ds-danger-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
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
                  aria-haspopup="true"
                  aria-expanded={userOpen}
                  onClick={() => {
                    setUserOpen((prev) => !prev);
                    setNotifOpen(false);
                  }}
                  className="flex min-h-11 items-center gap-2 rounded-ds-sm px-2 py-1 transition-colors hover:bg-ds-brand-soft"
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
                            onNavigate(profileTab);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-ds-sm px-3 py-2 text-ds-label text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
                        >
                          <User className="h-4 w-4 text-ds-muted" />
                          Perfil
                        </button>
                        {showSettings && (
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
                        )}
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
