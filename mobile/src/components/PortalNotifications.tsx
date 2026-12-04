import type { PortalNotification, PortalNotificationKind } from '../lib/usePortalNotifications';
import { MdIcon, PortalButton, PortalSheet } from './portalUi';

const KIND_ICONS: Record<PortalNotificationKind, { icon: string; className: string }> = {
  leave: { icon: 'fa-calendar-check', className: 'bg-ds-brand-soft text-ds-brand' },
  circular: { icon: 'fa-bullhorn', className: 'bg-ds-info-soft text-ds-info' },
  event: { icon: 'fa-calendar-days', className: 'bg-ds-warning-soft text-ds-warning' },
  clock: { icon: 'fa-clock', className: 'bg-ds-danger-soft text-ds-danger-ink' },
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
  return (
    <PortalSheet open={open} onClose={onClose} labelledBy="notificationsSheetTitle">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 id="notificationsSheetTitle" className="text-[20px] font-semibold text-ds-ink">
            Notificações
          </h2>
          <p className="mb-4 mt-1 text-[12px] text-ds-muted">
            {unreadCount > 0 ? `${unreadCount} não lidas` : 'Está tudo em dia.'}
          </p>
        </div>
        {items.length > 0 && unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="mt-1 text-[12px] font-semibold text-ds-brand-ink hover:underline"
          >
            Marcar como lidas
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-[18px] border border-ds-line bg-ds-surface-muted p-4 text-[11.5px] text-ds-muted">
          Sem notificações de momento. Pedidos aprovados, comunicados, eventos e lembretes de
          ponto aparecem aqui.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((notification) => {
            const meta = KIND_ICONS[notification.kind];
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
                className="flex cursor-pointer gap-3 rounded-[18px] border border-ds-line bg-ds-surface p-3.5 transition-colors active:bg-ds-surface-muted"
              >
                <span
                  className={`grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[13px] ${meta.className}`}
                >
                  <MdIcon name={meta.icon} className="text-[17px]" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <strong className="text-[13px] font-semibold text-ds-ink">
                      {notification.title}
                    </strong>
                    {unread && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-ds-brand" />
                    )}
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-ds-muted">
                    {notification.description}
                  </p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="text-[10.5px] text-ds-subtle">
                      {relativeTime(notification.at)}
                    </span>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        onDismiss(notification.id);
                      }}
                      className="text-[10.5px] font-semibold text-ds-muted hover:text-ds-danger-ink"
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

      <div className="mt-4">
        <PortalButton variant="secondary" block onClick={onClose}>
          Fechar
        </PortalButton>
      </div>
    </PortalSheet>
  );
}
