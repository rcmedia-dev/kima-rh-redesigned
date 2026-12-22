import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '../../lib/utils';

interface DsPageHeaderProps {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: ReactNode;
  onBack?: () => void;
  className?: string;
}

export function DsPageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  onBack,
  className,
}: DsPageHeaderProps) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4', className)}>
      <div className="min-w-0 flex-1 basis-full sm:basis-auto">
        {breadcrumbs && <div className="mb-2">{breadcrumbs}</div>}
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label="Voltar"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-ds-sm text-ds-muted transition-colors hover:bg-ds-surface-muted hover:text-ds-ink focus-visible:ring-2 focus-visible:ring-ds-ring sm:h-8 sm:w-8"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
          <h1 className="min-w-0 break-words text-ds-display tracking-tight text-ds-ink">{title}</h1>
        </div>
        {description && <p className="mt-1 max-w-[70ch] text-ds-body text-ds-muted">{description}</p>}
      </div>
      {actions && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>
      )}
    </div>
  );
}
