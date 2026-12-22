import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

interface DsDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  onClose: () => void;
  className?: string;
  /** Ocupa toda a janela. Útil para tabelas largas (importação). */
  fullscreen?: boolean;
}

export function DsDialog({
  open,
  title,
  description,
  footer,
  children,
  onClose,
  className,
  fullscreen = false,
}: DsDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    // Guardar o foco só na abertura (ver PortalSheet): renders do pai não roubam foco.
    if (panel && !previousFocus.current) {
      previousFocus.current = document.activeElement;
      const first = panel.querySelector<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      (first ?? panel).focus({ preventScroll: true });
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const previous = previousFocus.current;
      previousFocus.current = null;
      if (previous instanceof HTMLElement && document.contains(previous)) previous.focus();
    };
    // Dependências só em `open`: um `onClose` inline novo a cada render não pode
    // desmontar a armadilha de foco nem devolver o foco ao fundo da página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={cn(
        'fixed inset-0 z-[60] flex justify-center bg-[rgba(15,23,42,0.45)]',
        fullscreen ? 'items-center' : 'items-end p-0 sm:items-center sm:p-5'
      )}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          fullscreen
            ? 'flex h-full w-full flex-col overflow-hidden bg-ds-surface'
            : 'max-h-[92dvh] w-full max-w-[420px] overflow-y-auto rounded-t-ds-lg border border-ds-line bg-ds-surface p-4 pb-[calc(16px+env(safe-area-inset-bottom))] sm:max-h-[88dvh] sm:rounded-ds-lg sm:p-6',
          className
        )}
      >
        <div className={cn('flex items-start justify-between gap-4', fullscreen && 'border-b border-ds-line px-5 py-4')}>
          <div className="min-w-0">
            <h2 id={titleId} className="text-ds-title text-ds-ink">{title}</h2>
            {description && <div className="mt-1.5 text-ds-label leading-relaxed text-ds-muted">{description}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-ds-sm text-ds-muted hover:bg-ds-surface-muted hover:text-ds-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children && (
          <div className={cn('mt-4', fullscreen && 'min-h-0 flex-1 overflow-y-auto px-5 py-4')}>
            {children}
          </div>
        )}
        {footer && (
          <div
            className={cn(
              'mt-5 flex flex-wrap justify-end gap-2',
              fullscreen && 'mt-0 border-t border-ds-line bg-ds-surface-muted px-5 py-3.5'
            )}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
