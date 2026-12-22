import { cn } from '../lib/utils';
import type { PortalNotification, PortalNotificationKind } from '../lib/usePortalNotifications';
import { IconTile, MdIcon } from './portalUi';
import type { IconTone } from './portalUi';

const KIND_META: Record<PortalNotificationKind, { icon: string; tone: IconTone }> = {
  leave: { icon: 'fa-calendar-check', tone: 'brand' },
  circular: { icon: 'fa-bullhorn', tone: 'info' },
  event: { icon: 'fa-calendar-days', tone: 'warning' },
  clock: { icon: 'fa-clock', tone: 'danger' },
};

const relativeTime = (iso: string) => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';

  const minutes = Math.floor((Date.now() - then) / 60000);
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;

  const days = Math.floor(hours / 24);
  return `há ${days} dia${days === 1 ? '' : 's'}`;
};

interface PortalNotificationsProps {
  open: boolean;
  onClose: () => void;
  items: PortalNotification[];
  unreadCount: number;
  isUnread: (id: string) => boolean;
  onMarkAllRead: () => void;
  onDismiss: (id: string) => void;
  onOpen: (notification: PortalNotification) => void;
}

export function PortalNotifications({
  open,
  onClose,
  items,
  unreadCount,
  isUnread,
  onMarkAllRead,
  onDismiss,
  onOpen,
}: PortalNotificationsProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notificationsTitle"
      className="absolute inset-0 z-[90] flex flex-col bg-ds-canvas"
    >
      <header className="flex shrink-0 items-center gap-2.5 border-b border-ds-line bg-ds-surface px-4 py-[14px]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Voltar"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-ds-sm border border-ds-line bg-ds-surface text-ds-body transition-colors hover:bg-ds-brand-soft hover:text-ds-brand-ink"
        >
          <MdIcon name="fa-arrow-left" className="text-[18px]" />
        </button>
        <h2 id="notificationsTitle" className="flex-1 text-[15px] font-bold text-ds-ink">
          Notificações
        </h2>
        {items.length > 0 && unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="rounded-ds-sm px-1.5 py-1 text-ds-xs font-semibold text-ds-brand-ink transition-colors hover:bg-ds-brand-soft"
          >
            Marcar como lidas
          </button>
        )}
      </header>

      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <p className="mb-2 text-ds-micro uppercase text-ds-subtle">
          {unreadCount > 0 ? `${unreadCount} não lidas` : 'Tudo lido'}
        </p>

        {items.length === 0 ? (
          <p className="rounded-ds-lg border border-ds-line bg-ds-surface p-4 text-center text-ds-xs text-ds-muted">
            Sem notificações de momento. Pedidos aprovados, comunicados, eventos e lembretes de
            ponto aparecem aqui.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {items.map((notification) => {
              const meta = KIND_META[notification.kind];
              const unread = isUnread(notification.id);

              return (
                <div
                  key={notification.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpen(notification)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onOpen(notification);
                    }
                  }}
                  className="flex cursor-pointer items-start gap-3 rounded-ds-lg border border-ds-line bg-ds-surface p-3.5 transition-colors active:bg-ds-brand-soft"
                >
                  <IconTile tone={meta.tone}>
                    <MdIcon name={meta.icon} className="text-[17px]" />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        'text-[13px] text-ds-ink',
                        unread ? 'font-bold' : 'font-medium'
                      )}
                    >
                      {notification.title}
                    </p>
                    <p className="mt-0.5 text-[11.5px] leading-snug text-ds-muted">
                      {notification.description}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-ds-xs text-ds-muted">
                        {relativeTime(notification.at)}
                      </span>
                      {notification.actionLabel && (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            onOpen(notification);
                          }}
                          className="rounded-ds-sm bg-ds-brand-soft px-2.5 py-1 text-ds-xs font-semibold text-ds-brand-ink transition-colors hover:bg-ds-brand-tint"
                        >
                          {notification.actionLabel}
                        </button>
                      )}
                    </div>
                  </div>
                  {unread && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ds-brand" />}
                  <button
                    type="button"
                    aria-label="Dispensar notificação"
                    onClick={(event) => {
                      event.stopPropagation();
                      onDismiss(notification.id);
                    }}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-surface-muted hover:text-ds-body"
                  >
                    <MdIcon name="fa-xmark" className="text-[14px]" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
