import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type DsBadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

const TONES: Record<DsBadgeTone, string> = {
  neutral: 'border-ds-line bg-ds-surface-muted text-ds-muted',
  brand: 'border-ds-brand-tint bg-ds-brand-soft text-ds-brand-ink',
  success: 'border-transparent bg-ds-success-soft text-ds-success-ink',
  warning: 'border-transparent bg-ds-warning-soft text-ds-warning-ink',
  danger: 'border-transparent bg-ds-danger-soft text-ds-danger-ink',
  info: 'border-transparent bg-ds-info-soft text-ds-info-ink',
};

interface DsBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: DsBadgeTone;
  dot?: boolean;
  dotClassName?: string;
}

export function DsBadge({
  tone = 'neutral',
  dot = false,
  dotClassName,
  className,
  children,
  ...props
}: DsBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap',
        TONES[tone],
        className
      )}
      {...props}
    >
      {dot && <span className={cn('h-1.5 w-1.5 rounded-full bg-current', dotClassName)} />}
      {children}
    </span>
  );
}
