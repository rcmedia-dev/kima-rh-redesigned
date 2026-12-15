import { useEffect } from 'react';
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
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={cn(
        'fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.45)]',
        fullscreen ? '' : 'p-5'
      )}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          fullscreen
            ? 'flex h-full w-full flex-col overflow-hidden bg-ds-surface'
            : 'w-full max-w-[420px] rounded-ds-lg border border-ds-line bg-ds-surface p-6',
          className
        )}
      >
        <div className={cn('flex items-start justify-between gap-4', fullscreen && 'border-b border-ds-line px-5 py-4')}>
          <div className="min-w-0">
            <h2 className="text-ds-title text-ds-ink">{title}</h2>
            {description && <div className="mt-1.5 text-ds-label leading-relaxed text-ds-muted">{description}</div>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-ds-sm text-ds-muted hover:bg-ds-surface-muted hover:text-ds-ink focus-visible:ring-2 focus-visible:ring-ds-ring"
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
              'mt-5 flex justify-end gap-2',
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
