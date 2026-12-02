import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface DsDialogProps {
  open: boolean;
  title: string;
  description?: ReactNode;
  footer?: ReactNode;
  children?: ReactNode;
  onClose: () => void;
  className?: string;
}

export function DsDialog({
  open,
  title,
  description,
  footer,
  children,
  onClose,
  className,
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
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(15,23,42,0.45)] p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn('w-full max-w-[420px] rounded-ds-lg border border-ds-line bg-ds-surface p-6', className)}
      >
        <h2 className="text-ds-title text-ds-ink">{title}</h2>
        {description && <div className="mt-1.5 text-ds-label leading-relaxed text-ds-muted">{description}</div>}
        {children && <div className="mt-4">{children}</div>}
        {footer && <div className="mt-5 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}
